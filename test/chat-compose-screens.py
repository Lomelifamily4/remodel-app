# Chat box: after Send the box is empty (it used to keep the sent text), Send/microphone swap, the box grows.
# (setup copied from the estimate test) Estimate: team builds it (read a proposal PDF, lines, your cost and margin), sends it to sign, logs days and loads,
# bills the work done, puts per-day work on the schedule; the family sees the budget and asks for add-ons; a lead
# without money sees scope and quantities only. Privacy: no cost or margin for the family, no prices for that lead.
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
PORT = int(os.environ.get("PORT", "8794"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-estimate"; os.makedirs(OUT, exist_ok=True)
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

    for multi, role, me in [("owner", "owner", "marc@masonpacificconstruction.com"), (None, "decision", "annabel@x.com"), (None, "lead", "ramon@x.com")]:
        ctx, pg = ctx_for(multi, role, me, est=None)
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
        if pg.locator(".jobcard").count(): pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
        pg.click("nav.tabs [data-tab=chat]"); pg.wait_for_timeout(600)
        assert pg.is_visible("#cMic") and not pg.is_visible("#cSend"), "empty box should show the microphone"
        pg.click("#msg"); pg.type("#msg", "Hello from the test, line one", delay=5); pg.wait_for_timeout(200)
        assert pg.is_visible("#cSend") and not pg.is_visible("#cMic"), "typing should show Send"
        pg.click("#cSend"); pg.wait_for_timeout(900)
        assert pg.input_value("#msg") == "", f"{role}: box kept the sent text: {pg.input_value('#msg')!r}"
        assert "Hello from the test, line one" in pg.inner_text("main"), f"{role}: message not in the chat"
        assert pg.is_visible("#cMic"), "after sending, the microphone comes back"
        # keyboard Send key too
        pg.click("#msg"); pg.type("#msg", "Second one", delay=5); pg.press("#msg", "Enter"); pg.wait_for_timeout(900)
        assert pg.input_value("#msg") == "" and "Second one" in pg.inner_text("main"), f"{role}: Enter send"
        # a background refresh while typing keeps the text
        pg.click("#msg"); pg.type("#msg", "still typing", delay=5); pg.evaluate("window.dispatchEvent(new Event('online'))"); pg.wait_for_timeout(600)
        assert pg.input_value("#msg") == "still typing", "background refresh lost what was being typed"
        shots.append(role); ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, chat box checked for {len(shots)} people")
