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
    for w in ["$10,000 flat · about 4 days", "2 of 4 days worked", "About 6 days", "Ready to bill: $6,950"]:
        if w not in t: errors.append(f"estimate missing {w!r}")
    shot(pg, "estimate")
    pg.click("main [data-act=est-log]"); pg.wait_for_timeout(400); mt = pg.inner_text("#modal")
    if "Deck build labor" not in mt or "2 of 4 days so far · flat price" not in mt: errors.append("Log today flat line: " + mt[:300])
    pg.fill("#modal #q_el6", "1"); pg.dispatch_event("#modal #q_el6", "input"); pg.wait_for_timeout(200)
    if "Adds $2,500 to Ready to bill (1 day of 4 days at the flat price)" not in pg.inner_text("#modal"): errors.append("no per-day share note: " + pg.inner_text("#modal")[:400])
    pg.fill("#modal #q_el6", "3"); pg.dispatch_event("#modal #q_el6", "input"); pg.wait_for_timeout(200)
    if "Flat price stays $10,000" not in pg.inner_text("#modal"): errors.append("no flat-price-stays note")
    shot(pg, "log-flat", False)
    pg.click("#modal #eLs") if pg.locator("#modal #eLs").count() else pg.click("#modal .btn.primary"); pg.wait_for_timeout(900)
    u = [x for x in calls(pg, "estimate_usage", "insert") if x.get("line_id") == "el6"]
    if not u or u[0].get("qty") != 3: errors.append(f"flat days not logged: {u}")
    if any(x.get("line_id") == "el6" for x in calls(pg, "estimate_notices", "insert")): errors.append("family heads-up sent for a flat line")
    # The flat price is still waiting to be billed after days are logged
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800)
    t2 = pg.inner_text("main")
    if "Works out to $2,000/day (planned $2,500/day)" not in t2 or "1 day past the plan" not in t2: errors.append("flat job check line: " + t2[t2.find("Deck build"):t2.find("Deck build")+300])
    pg.goto(f"http://127.0.0.1:{PORT}/#billing"); pg.wait_for_timeout(800); pg.click("main [data-act=est-bill]"); pg.wait_for_timeout(400)
    bt = pg.inner_text("#modal")
    if "Deck build labor" not in bt or "5 of 4 days done" not in bt: errors.append("flat price not offered in Bill it: " + bt[:400])
    if pg.input_value("#modal [data-amt=fel6]") != "10000": errors.append("days done past plan should fill the full price: " + pg.input_value("#modal [data-amt=fel6]"))
    pg.fill("#modal [data-amt=fel6]", "5000"); pg.dispatch_event("#modal [data-amt=fel6]", "input"); pg.wait_for_timeout(150)
    shot(pg, "bill-it", False)
    pg.click("#modal #ebS"); pg.wait_for_timeout(900)
    mk = [x for x in calls(pg, "estimate_usage", "insert") if x.get("line_id") == "el6" and x.get("billed_schedule_id")]
    if not mk or abs(mk[0].get("qty") - 0.5) > 1e-6 or "50% billed" not in (mk[0].get("note") or ""): errors.append(f"half billing marker wrong: {mk}")
    ps = calls(pg, "payment_schedule", "insert")
    if not ps or ps[-1].get("amount_cents") != 695000: errors.append(f"payment line wrong: {ps[-1:] }")
    ctx.close()
    # Before more days are logged: 2 of 4 days done fills $5,000 ("For days done")
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=FD); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#billing"); pg.wait_for_timeout(800); pg.click("main [data-act=est-bill]"); pg.wait_for_timeout(400)
    if pg.input_value("#modal [data-amt=fel6]") != "5000": errors.append("2 of 4 days should fill $5,000: " + pg.input_value("#modal [data-amt=fel6]"))
    pg.click("#modal [data-fill=fel6] >> nth=1"); pg.wait_for_timeout(100)
    if pg.input_value("#modal [data-amt=fel6]") != "10000": errors.append("All should fill $10,000")
    ctx.close()
    # Family: progress bar on the flat line, no per-day price
    ctx, pg = ctx_for("family", "decision", "kim@x.com", extra=FD); into_smith(pg)
    pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(800)
    if pg.locator("main [data-act=bin-tab][data-k=budget]").count(): pg.click("main [data-act=bin-tab][data-k=budget]"); pg.wait_for_timeout(400)
    ft = pg.inner_text("main")
    if "2 of 4 days done · flat price, never more" not in ft: errors.append("family flat progress missing: " + ft[:600])
    if "/day" in ft: errors.append("family sees a day rate")
    shot(pg, "family-budget")
    ctx.close()
    # Per-day line → one tap to a flat price
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra="window.__EST='draft';"); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800); pg.click("main [data-act=est-line][data-id=el1]"); pg.wait_for_timeout(300)
    if "Make it a flat price: $3,000 for 2 days" not in pg.inner_text("#modal"): errors.append("no make-it-flat button")
    pg.click("#modal #elFlat"); pg.wait_for_timeout(150)
    if pg.input_value("#modal #elU") != "lump" or pg.input_value("#modal #elP") != "3000" or pg.input_value("#modal #elDy") != "2": errors.append("make-it-flat didn't fill the form")
    pg.click("#modal #elSave"); pg.wait_for_timeout(800)
    up = [x for x in calls(pg, "estimate_lines", "update") if x.get("unit") == "lump"]
    if not up or up[0].get("unit_price_cents") != 300000 or up[0].get("est_days") != 2: errors.append(f"make-it-flat not saved: {up}")
    ctx.close()
    # Lead without money: flat line shows its days and can be logged
    ctx, pg = ctx_for("owner", "lead", "tony@x.com", extra=FD); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800)
    if pg.locator("main [data-act=est-log]").count():
        pg.click("main [data-act=est-log]"); pg.wait_for_timeout(300)
        if "2 of 4 days so far" not in pg.inner_text("#modal"): errors.append("lead can't log flat days: " + pg.inner_text("#modal")[:200])
        if "$" in pg.inner_text("#modal"): errors.append("no-money lead sees a price in Log today")
    ctx.close()
    # Line form: days only for flat price; save sends est_days
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra="window.__EST='draft';window.__FLAT_DAYS=true;"); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900)
    pg.click("main [data-act=est-line]"); pg.wait_for_timeout(300)
    if pg.locator("#modal #elDw").is_visible(): errors.append("days box shown for per-day")
    long = "Materials will be billed separately with receipts, and the homeowner keeps all excess materials at the end. Materials include decomposed granite, road base, concrete, quickset bags for deck posts, nails and screws."
    h0 = pg.evaluate("document.querySelector('#modal #elD').offsetHeight"); pg.fill("#modal #elD", long); pg.wait_for_timeout(100)
    h1 = pg.evaluate("document.querySelector('#modal #elD').offsetHeight"); sw = pg.evaluate("(()=>{const t=document.querySelector('#modal #elD');return t.scrollWidth<=t.clientWidth+1})()")
    if not (h1 > h0 and sw): errors.append(f"details box doesn't wrap/grow: {h0}->{h1} fits={sw}")
    pg.fill("#modal #elT", "Deck framing labor and the long name that keeps going past the edge of the box"); pg.wait_for_timeout(100)
    if not pg.evaluate("(()=>{const t=document.querySelector('#modal #elT');return t.scrollWidth<=t.clientWidth+1 && t.offsetHeight>50})()"): errors.append("title doesn't wrap")
    pg.press("#modal #elT", "Enter")
    if "\n" in pg.input_value("#modal #elT"): errors.append("Enter made a new line in the title")
    shot(pg, "line-form-long", False)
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
