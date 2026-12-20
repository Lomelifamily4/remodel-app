# Remove a room made by mistake: shows what's tied to it, archives it (never deletes), leaves the Rooms list.
import sys, os, json, re, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), ".."); PUB = os.path.join(ROOT, "public")
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.startswith("/vendor/supabase.js"):
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers(); self.wfile.write(open(os.path.join(ROOT,"test","mock-supabase.js"),"rb").read()); return
        if self.path.startswith("/config.js"):
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers(); self.wfile.write(b'window.RA_CONFIG={supabaseUrl:"https://x.supabase.co",supabaseAnonKey:"k"};'); return
        return super().do_GET()
PORT = int(os.environ.get("PORT", "8799"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-rm"; os.makedirs(OUT, exist_ok=True)
errors = []; shots = []; MONEY = re.compile(r"\$\s?\d")
READ = json.dumps({"ok": True, "lines": [{"title": "Demolition and removal", "details": "Demo crew removes hardscape", "unit": "day", "section": "base", "unit_price": 1500, "est_qty": 2}, {"title": "Debris haul-off", "details": None, "unit": "load", "section": "base", "unit_price": 300, "est_qty": 2}, {"title": "Materials", "details": None, "unit": "at_cost", "section": "base", "unit_price": 0, "est_qty": 1}], "not_included": ["Electrical, plumbing and gas work", "Drywall"], "est_days": 2, "note": None})
def api(route):
    u = route.request.url
    if "/api/upload" in u: return route.fulfill(status=200, content_type="application/json", body='{"ok":true,"attachment":{"id":"att-prop"}}')
    if "/api/estimate-read" in u: return route.fulfill(status=200, content_type="application/json", body=READ)
    return route.fulfill(status=200, content_type="application/json", body='{"ok":true}')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def ctx_for(multi, role, me, est="accepted", extra=""):
        ctx = b.new_context(viewport={"width": W, "height": 844}, device_scale_factor=2, timezone_id="UTC")
        ctx.add_init_script(f"window.__MULTI={json.dumps(multi)};window.__ROLE='{role}';window.__ME='{me}';window.__LANG='en';window.__EST={json.dumps(est)};{extra}localStorage.clear();")
        ctx.route("**/api/**", api); ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page(); tag = f"{multi}-{est}"
        pg.on("console", lambda m, tag=tag: errors.append(f"{tag} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, tag=tag: errors.append(f"{tag} pageerror: {e}"))
        return ctx, pg
    def shot(pg, name, full=True): f = f"{OUT}/{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)
    def calls(pg, fn): return pg.evaluate(f"window.__CALLS.filter(c => c[1] === {json.dumps(fn)})")
    def into_smith(pg):
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
        if pg.locator(".jobcard").count(): pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)

    ctx, pg = ctx_for("", "owner", "marc@x.com"); pg.goto(f"http://127.0.0.1:{PORT}/#rooms"); pg.wait_for_timeout(1300)
    pg.click("text=Kids' room"); pg.wait_for_timeout(700)
    pg.click("main [data-act=edit-room]"); pg.wait_for_timeout(300)
    if "Remove this room" not in pg.inner_text("#modal"): errors.append("no Remove this room")
    pg.click("#modal #rRm"); pg.wait_for_timeout(300); mt = pg.inner_text("#modal")
    if "Remove Kids' room?" not in mt or "Nothing is deleted" not in mt: errors.append("confirm text: " + mt[:300])
    shot(pg, "confirm", False)
    pg.click("#modal #rRmY"); pg.wait_for_timeout(900)
    up = pg.evaluate("window.__CALLS.filter(c => c[0]==='rooms' && c[1]==='update').map(c => c[2])")
    if not any(x.get("archived_at") for x in up): errors.append(f"room not archived: {up}")
    if pg.evaluate("window.__CALLS.some(c => c[0]==='rooms' && c[1]==='delete')"): errors.append("room was deleted")
    ctx.close()
    # the family can't remove rooms? decision-makers can edit rooms, so they can remove too; viewers can't
    ctx, pg = ctx_for("", "viewer", "v@x.com"); pg.goto(f"http://127.0.0.1:{PORT}/#rooms"); pg.wait_for_timeout(1300)
    pg.click("text=Kids' room"); pg.wait_for_timeout(700)
    if pg.locator("main [data-act=edit-room]").count():
        pg.click("main [data-act=edit-room]"); pg.wait_for_timeout(300)
        if pg.locator("#modal #rRm").count(): errors.append("viewer can remove a room")
    ctx.close()
    b.close()
print("\n".join(errors) if errors else f"ROOM REMOVE OK ({len(shots)} shots)")
sys.exit(1 if errors else 0)
