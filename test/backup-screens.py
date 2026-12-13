# Office tab: the team's hub (quick buttons, Waiting on you, money snapshot, Everything else). Family keeps Agreements; subs have no 5th tab.
import sys, os, json, threading, http.server, functools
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
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers()
            self.wfile.write(b'window.RA_CONFIG={supabaseUrl:"https://x.supabase.co",supabaseAnonKey:"k"};'); return
        return super().do_GET()
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8790), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-backup"; os.makedirs(OUT, exist_ok=True)
BK = json.dumps({"ok": True, "key": "backups/manual/2026-12-12-2052.json", "bytes": 2400000, "tables": 47, "counts": {"messages": 312, "agreements": 2, "store_finds": 3}, "errors": {}})
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me in [("owner", "marc@masonpacificconstruction.com"), ("lead", "ramon@x.com"), ("decision", "annabel@x.com")]:
        ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='en';localStorage.clear();")
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body=BK if "/api/backup" in r.request.url else '{"ok":true}'))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m, role=role: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, role=role: errors.append(f"{role} pageerror: {e}"))
        pg.goto("http://127.0.0.1:8790/"); pg.wait_for_timeout(900)
        pg.click("header [data-act=settings]"); pg.wait_for_timeout(300)
        has = pg.locator("#modal #bk").count()
        if role != "owner":
            assert has == 0, f"{role} sees Back up now"; ctx.close(); continue
        assert has == 1, "owner can't see Back up now"
        pg.click("#modal #bk"); pg.wait_for_timeout(600)
        t = pg.locator("#modal #bkOut").inner_text()
        assert "Backup saved" in t and "backups/manual/2026-12-12-2052.json" in t and "47 tables" in t and "317 rows" in t, t
        assert pg.locator("#modal #bkDl").count() == 1
        pg.locator("#modal #bkOut").scroll_into_view_if_needed(); f = f"{OUT}/owner-backup.png"; pg.screenshot(path=f); shots.append(f)
        ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
