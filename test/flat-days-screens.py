# Flat price for a set number of labor days: shows the days, logs days, never bills per day or warns the family.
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
PORT = int(os.environ.get("PORT", "8798"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-fd"; os.makedirs(OUT, exist_ok=True)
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

    def calls(pg, t, op): return [y for c in pg.evaluate(f"window.__CALLS.filter(c => c[0]==={json.dumps(t)} && c[1]==={json.dumps(op)}).map(c => c[2])") for y in (c if isinstance(c, list) else [c])]
    FD = "window.__EST='accepted';window.__FLAT_DAYS=true;"
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=FD); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900); t = pg.inner_text("main")
    for w in ["$10,000 flat · about 4 days", "2 of 4 days worked", "About 6 days"]:
        if w not in t: errors.append(f"estimate missing {w!r}")
    shot(pg, "estimate")
    pg.click("main [data-act=est-log]"); pg.wait_for_timeout(400); mt = pg.inner_text("#modal")
    if "Deck build labor" not in mt or "2 of 4 days so far · flat price" not in mt: errors.append("Log today flat line: " + mt[:300])
    pg.fill("#modal #q_el6", "3"); pg.dispatch_event("#modal #q_el6", "input"); pg.wait_for_timeout(200)
    if "Flat price stays $10,000" not in pg.inner_text("#modal"): errors.append("no flat-price-stays note")
    shot(pg, "log-flat", False)
    pg.click("#modal #eLs") if pg.locator("#modal #eLs").count() else pg.click("#modal .btn.primary"); pg.wait_for_timeout(900)
    u = [x for x in calls(pg, "estimate_usage", "insert") if x.get("line_id") == "el6"]
    if not u or u[0].get("qty") != 3: errors.append(f"flat days not logged: {u}")
    if any(x.get("line_id") == "el6" for x in calls(pg, "estimate_notices", "insert")): errors.append("family heads-up sent for a flat line")
    # The flat price is still waiting to be billed after days are logged
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800)
    pg.click("main [data-act=est-bill]") if pg.locator("main [data-act=est-bill]").count() else None; pg.wait_for_timeout(400)
    bt = pg.inner_text("#modal") if pg.locator("#modal").count() else ""
    if "Deck build labor" not in bt or "flat price" not in bt.lower(): errors.append("flat price not offered in Bill it: " + bt[:300])
    if "3 days" in bt or "5 days" in bt: errors.append("flat days billed per day")
    shot(pg, "bill-it", False)
    ctx.close()
    # Line form: days only for flat price; save sends est_days
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra="window.__EST='draft';window.__FLAT_DAYS=true;"); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900)
    pg.click("main [data-act=est-line]"); pg.wait_for_timeout(300)
    if pg.locator("#modal #elDw").is_visible(): errors.append("days box shown for per-day")
    pg.fill("#modal #elT", "Deck framing labor"); pg.select_option("#modal #elU", "lump"); pg.fill("#modal #elP", "10000"); pg.fill("#modal #elDy", "4"); pg.dispatch_event("#modal #elDy", "input")
    if "about 4 days of labor" not in pg.inner_text("#modal"): errors.append("form total text: " + pg.inner_text("#modal #elTot"))
    shot(pg, "line-form", False)
    pg.click("#modal #elSave"); pg.wait_for_timeout(900)
    li = [x for x in calls(pg, "estimate_lines", "insert") if x.get("title") == "Deck framing labor"]
    if not li: print("DBG", pg.inner_text("body")[:600], pg.evaluate("JSON.stringify(window.__CALLS.slice(-5))")[:800])
    if not li or li[0].get("est_days") != 4 or li[0].get("unit") != "lump" or li[0].get("unit_price_cents") != 1000000: errors.append(f"flat line not saved: {li}")
    ctx.close()
    b.close()
print("\n".join(errors) if errors else f"FLAT DAYS SCREENS OK ({len(shots)} shots)")
sys.exit(1 if errors else 0)
