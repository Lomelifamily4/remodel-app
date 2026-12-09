# Subcontractor view: limited tabs, own work, crew status through the safe RPC, crew chat.
import http.server, functools, threading, os, sys, json
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), "..")
PUB = os.path.join(ROOT, "public")
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.startswith("/vendor/supabase.js"):
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers()
            self.wfile.write(open(os.path.join(ROOT,"test","mock-supabase.js"),"rb").read()); return
        if self.path.startswith("/config.js"):
            self.send_response(200); self.send_header("content-type", "application/javascript"); self.end_headers()
            self.wfile.write(b'window.RA_CONFIG={supabaseUrl:"https://x.supabase.co",supabaseAnonKey:"k"};'); return
        return super().do_GET()
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8798), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    ctx.add_init_script("window.__ROLE='sub';window.__ME='omar@x.com';window.__LANG='es-MX-SON';localStorage.clear();")
    ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
    ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.goto("http://127.0.0.1:8798/"); pg.wait_for_timeout(1200)
    pg.screenshot(path="/tmp/ra-shots/sub-home.png", full_page=True)
    tabs = pg.locator("nav.tabs [data-tab]").count()
    if tabs != 4: errors.append(f"sub: expected 4 tabs, got {tabs}")
    body = pg.inner_text("main")
    if "Pizarrón" in body or "Job board" in body: errors.append("sub: sees job board")
    if "Tu trabajo en esta obra" not in body: errors.append("sub: no 'your work' card")
    if not pg.locator("[data-act=quick][data-k=arrived]").count(): errors.append("sub: no crew buttons")
    else:
        pg.click("[data-act=quick][data-k=arrived]"); pg.wait_for_timeout(500)
        n = pg.evaluate("window.__CALLS.filter(c => c[0]==='rpc' && c[1]==='crew_status').length")
        if n != 1: errors.append(f"sub: crew_status rpc calls {n}")
        if pg.evaluate("window.__CALLS.filter(c => c[0]==='visits' && c[1]==='update').length"): errors.append("sub: wrote visits directly")
    pg.goto("http://127.0.0.1:8798/#visit/" + pg.evaluate("window.__DB.visits[0].id")); pg.wait_for_timeout(500)
    pg.screenshot(path="/tmp/ra-shots/sub-visit.png", full_page=True)
    vb = pg.inner_text("main")
    if "Chat con el equipo" not in vb: errors.append("sub: no crew chat on visit")
    if "Chat de la visita" in vb: errors.append("sub: sees family visit thread")
    ctx.close(); b.close()
srv.shutdown()
print("\n".join(errors) if errors else "SUB VIEW OK"); sys.exit(1 if errors else 0)
