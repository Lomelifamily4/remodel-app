# Estimate vs actual: real cost per line, logging with date and time, going past the estimate (heads-up + the family's OK),
# billing flat and at-cost items, the receipt line picker. (setup shared with the estimate test) Estimate: team builds it (read a proposal PDF, lines, your cost and margin), sends it to sign, logs days and loads,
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
PORT = int(os.environ.get("PORT", "8795"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-eva"; os.makedirs(OUT, exist_ok=True)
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

    OVER = "window.__EST_OVER=true;"
    # See and fix what's logged: change a half-day mistake into a full day (old entry archived, corrected one added)
    ctx2, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800)
    assert "logged entries this phase" in pg.inner_text("main"), "no See and fix row"
    pg.click("main [data-act=est-logged]"); pg.wait_for_timeout(300); tl = pg.inner_text("#modal")
    assert "What's logged" in tl and "Not billed yet" in tl, tl
    shot(pg, "owner-whats-logged", False)
    pg.click("#modal [data-fix=eu1]"); pg.wait_for_timeout(250); pg.fill("#modal #ufQ", "1.5"); pg.click("#modal #ufS"); pg.wait_for_timeout(800)
    ins_ = pg.evaluate("window.__CALLS.filter(c => c[0]==='estimate_usage' && c[1]==='insert').map(c => c[2])")
    upd_ = pg.evaluate("window.__CALLS.filter(c => c[0]==='estimate_usage' && c[1]==='update').map(c => c[2])")
    assert any((x if isinstance(x, dict) else x[0]).get("qty") == 1.5 for x in ins_), f"corrected entry not added: {ins_}"
    assert any(x.get("archived_at") for x in upd_), f"old entry not archived: {upd_}"
    ctx2.close()
    # ---------- Owner: scorecard Estimate vs actual
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER)
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#scorecard"); pg.wait_for_timeout(900); t = pg.inner_text("main")
    for want in ["Estimate vs actual", "Earned so far", "Margin so far", "By line", "1 line over", "3 of 2 loads", "$900", "$360", "2 receipts", "crew days", "Flat", "At cost", "Receipts not on a line", "$48", "waiting for their OK", "ready to bill · Billing"]:
        assert want in t, f"owner scorecard missing {want!r}: " + t[:900]
    shot(pg, "owner-scorecard-eva")
    # bill it: 1 day ($1,500) + 3 loads ($900) + restroom flat ($150) + HD at cost ($212) = $2,762
    pg.click("main [data-go=billing]"); pg.wait_for_timeout(900); pg.click("main [data-act=est-bill]"); pg.wait_for_timeout(400); tb = pg.inner_text("#modal")
    assert "$2,762.00" in tb or "$2,762" in tb, "bill total: " + tb
    assert "Portable restroom" in tb and "Home Depot" in tb, tb
    shot(pg, "owner-bill-all", False)
    pg.uncheck("#modal [data-k=fel3]"); pg.wait_for_timeout(100); assert "$2,612" in pg.inner_text("#modal #ebS"), pg.inner_text("#modal #ebS")
    pg.click("#ebS"); pg.wait_for_timeout(700)
    assert calls(pg, "request_payment"), "no payment request"
    up = pg.evaluate("window.__CALLS.filter(c => c[0]==='costs' && c[1]==='update').map(c => c[2])")
    assert any(x.get("billed_schedule_id") for x in up), "at-cost receipt not marked billed"
    # loose receipt -> pick line
    pg.goto(f"http://127.0.0.1:{PORT}/#scorecard"); pg.wait_for_timeout(700)
    pg.click("main [data-act=est-link]"); pg.wait_for_timeout(300); assert "Chevron" in pg.inner_text("#modal"); pg.click("#modal [data-x]"); pg.wait_for_timeout(150)
    # estimate page shows actual + over chip
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(700); t = pg.inner_text("main")
    assert "1 load over" in t and "Actual" in t and "Waiting for Kim's OK" in t, t[:800]
    shot(pg, "owner-estimate-eva")
    # log today: time field, over note when going past
    pg.click("[data-act=est-log]"); pg.wait_for_timeout(300)
    assert pg.locator("#eLt").count() == 1, "time field missing"
    pg.click("#modal [data-inc=el1]"); pg.click("#modal [data-inc=el1]"); pg.click("#modal [data-inc=el1]"); pg.wait_for_timeout(150)
    assert "more than estimated" in pg.inner_text("#modal") or "heads-up" in pg.inner_text("#modal"), pg.inner_text("#modal")
    shot(pg, "owner-log-over", False)
    pg.click("#eLs"); pg.wait_for_timeout(600)
    ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='estimate_usage' && c[1]==='insert').map(c => c[2])")
    assert ins and ins[-1][0].get("logged_at"), "usage saved without a time"
    nt = pg.evaluate("window.__CALLS.filter(c => c[0]==='estimate_notices' && c[1]==='insert').map(c => c[2])")
    assert nt and nt[-1][0]["line_id"] == "el1" and nt[-1][0]["used_qty"] == 2.5, nt
    # receipt form: landfill suggests haul-off
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('[data-act=add-cost]') && document.querySelector('[data-act=add-cost]').click()"); pg.wait_for_timeout(400)
    if pg.locator("#cEL").count():
        pg.fill("#cV", "Miramar Landfill"); pg.wait_for_timeout(150)
        assert pg.input_value("#cEL") == "el4", "landfill should suggest the haul-off line: " + pg.input_value("#cEL")
        shot(pg, "owner-receipt-picker", False)
    else: raise AssertionError("receipt form has no estimate line picker")
    ctx.close()

    # ---------- Family: heads-up with OK, actual on the line, dated entries, no costs
    ctx, pg = ctx_for("family", "decision", "kim@x.com", extra=OVER)
    into_smith(pg); pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(700); t = pg.inner_text("main")
    for want in ["Heads-up", "1 load more than estimated", "OK, got it", "Ask a question", "$4,050", "3 loads used", "est. $600", "When (3)"]:
        assert want in t, f"family missing {want!r}: " + t[:900]
    for bad in ["Your cost", "margin", "Miramar", "$180", "Chevron", "JMB", "Home Depot", "Receipts not"]:
        assert bad not in t, f"family sees {bad!r}"
    pg.click("main details summary >> text=When (3)"); pg.wait_for_timeout(200)
    shot(pg, "family-budget-eva")
    pg.click("[data-act=est-ack]"); pg.wait_for_timeout(600)
    assert calls(pg, "ack_estimate_notice"), "OK not recorded"
    ctx.close()

    # ---------- Lead without money: quantities, over chip, no dollars
    ctx, pg = ctx_for("lead2", "lead", "ramon@x.com", extra=OVER)
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#scorecard"); pg.wait_for_timeout(900); t = pg.inner_text("main")
    assert "Estimate vs used" in t and "3 of 2 loads used" in t and "1 load over" in t and not MONEY.search(t), "lead scorecard: " + str(MONEY.findall(t)) + t[:400]
    shot(pg, "lead-scorecard-eva")
    ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
