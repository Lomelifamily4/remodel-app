# The old send-to-sign flow (before the contracts SQL); the contract flow is tested in contract-screens.py.
# Estimate: team builds it (read a proposal PDF, lines, your cost and margin), sends it to sign, logs days and loads,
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
PORT = int(os.environ.get("PORT", "8793"))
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
        ctx.add_init_script(f"window.__MULTI={json.dumps(multi)};window.__ROLE='{role}';window.__ME='{me}';window.__LANG='en';window.__EST={json.dumps(est)};window.__NO_CT=true;{extra}localStorage.clear();")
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

    # ---------- Owner, signed estimate: page, margin, log, bill, schedule
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com")
    into_smith(pg)
    pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(500)
    assert "Estimate" in pg.inner_text("main") and "$3,750" in pg.inner_text("main"), "Office Estimate area"
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(700); t = pg.inner_text("main")
    for want in ["Signed", "$3,750", "About 2 days", "1 day worked", "Your cost", "margin", "Ready to bill", "$1,800", "Paver patio", "$7,200", "Put it on the schedule", "Light leveling", "included", "at cost"]:
        assert want in t, f"owner estimate missing {want!r}: " + t[:500]
    assert "Read proposal" not in t and "Send to" not in t, "signed estimate must not offer re-reading or resending base"
    shot(pg, "owner-estimate-signed")
    pg.click("[data-act=est-log]"); pg.wait_for_timeout(300); shot(pg, "owner-log-today", False)
    pg.click("#modal [data-inc=el4]"); pg.click("#eLs"); pg.wait_for_timeout(500)
    assert pg.evaluate("window.__CALLS.some(c => c[0]==='estimate_usage' && c[1]==='insert')")
    pg.goto(pg.url.split("#")[0] + "#billing"); pg.wait_for_timeout(900); pg.click("main [data-act=est-bill]"); pg.wait_for_timeout(300); tb = pg.inner_text("#modal")
    assert "Request" in tb and "$2,250" in tb and "Portable restroom" in tb, "bill should be 1 day + 2 loads + flat restroom = $2,250: " + tb
    shot(pg, "owner-bill", False)
    pg.click("#ebS"); pg.wait_for_timeout(600)
    assert calls(pg, "request_payment"), "payment request not sent"
    pg.goto(pg.url.split("#")[0] + "#estimate"); pg.wait_for_timeout(900)
    pg.click("[data-act=est-sched]"); pg.wait_for_timeout(300); pg.click("#esS"); pg.wait_for_timeout(600)
    assert "on the schedule" in pg.inner_text("main"), "day line should show on the schedule"
    pg.click("[data-act=est-line][data-id=ea1]"); pg.wait_for_timeout(300); shot(pg, "owner-edit-addon", False); pg.click("#modal [data-x]"); pg.wait_for_timeout(150)
    ctx.close()

    # ---------- Owner, draft: read a proposal PDF, check lines, send to sign
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", est=None)
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(700)
    assert "Read proposal" in pg.inner_text("main")
    shot(pg, "owner-estimate-empty")
    pg.set_input_files("#estPdf", {"name": "proposal.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}); pg.wait_for_timeout(1200)
    ti = pg.inner_text("#modal"); assert "Check the lines" in pg.inner_text("#modal") and "Demolition and removal" in ti and "Drywall" in ti, ti
    shot(pg, "owner-import-check", False)
    pg.click("#eiSave"); pg.wait_for_timeout(900)
    t = pg.inner_text("main"); assert "Demolition and removal" in t and "$3,600" in t and "Send to Kim to sign" in t, t[:600]
    shot(pg, "owner-estimate-draft")
    pg.click("[data-act=est-send]"); pg.wait_for_timeout(900)
    ag = pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert').map(c => c[2])")
    assert ag and ag[-1]["kind"] == "contract" and ag[-1]["body"]["estimate"] and ag[-1]["amount_cents"] == 360000, ag
    assert "Sign and send" in pg.inner_text("#modal"), "Sign and send should open"
    shot(pg, "owner-send-estimate", False)
    ctx.close()

    # ---------- Family: budget card, used so far, add-ons, no cost or margin
    ctx, pg = ctx_for("family", "decision", "kim@x.com")
    into_smith(pg); pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(700)
    if pg.locator("main [data-act=bin-tab][data-k=budget]").count(): pg.click("main [data-act=bin-tab][data-k=budget]"); pg.wait_for_timeout(400)
    t = pg.inner_text("main")
    for want in ["Your budget", "Signed", "$3,750", "About 2 days of work", "Used so far", "$1,800", "Add-ons you might want", "Paver patio", "I'm interested", "Not included"]:
        assert want in t, f"family missing {want!r}: " + t[:700]
    for bad in ["Your cost", "margin", "$900", "Ready to bill"]:
        assert bad not in t, f"family sees {bad!r}"
    shot(pg, "family-budget")
    pg.click("[data-act=est-want][data-id=ea1]"); pg.wait_for_timeout(700)
    assert calls(pg, "request_addon"), "request_addon not called"
    ctx.close()
    # Family, estimate sent but not signed: budget shows waiting for signature, no usage
    ctx, pg = ctx_for("family", "decision", "kim@x.com", est="sent")
    into_smith(pg); pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(700)
    if pg.locator("main [data-act=bin-tab][data-k=budget]").count(): pg.click("main [data-act=bin-tab][data-k=budget]"); pg.wait_for_timeout(400)
    t = pg.inner_text("main")
    assert "Waiting for your signature" in t and "Used so far" not in t, t[:400]
    ctx.close()
    # Family, draft: nothing shown
    ctx, pg = ctx_for("family", "decision", "kim@x.com", est="draft")
    into_smith(pg); pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(700)
    assert "Your budget" not in pg.inner_text("main"), "draft estimate shown to the family"
    ctx.close()

    # ---------- Lead without money (company job): scope and quantities, no prices
    ctx, pg = ctx_for("lead2", "lead", "ramon@x.com")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800); t = pg.inner_text("main")
    assert "Demolition and removal" in t and "Log today" in t and not MONEY.search(t), "lead sees prices: " + str(MONEY.findall(t))
    assert "Bill it" not in t and "Read proposal" not in t
    shot(pg, "lead-estimate-scope")
    ctx.close()

    # ---------- Office team: scope only, no prices, can't edit
    ctx, pg = ctx_for("office", "admin", "donna@x.com")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800); t = pg.inner_text("main")
    assert "Demolition and removal" in t and not MONEY.search(t) and "Read proposal" not in t and "Bill it" not in t, "office estimate: " + t[:300]
    ctx.close()

    # ---------- Owner: family asked for an add-on -> Office to-do -> change order to sign
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra="window.__ADDON_REQ=true;")
    into_smith(pg); pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(600)
    assert "is interested in: Paver patio" in pg.inner_text("main"), "add-on request not on the to-do list"
    shot(pg, "owner-office-addon-todo")
    pg.click("[data-act=est-addon]"); pg.wait_for_timeout(1200)
    ch = pg.evaluate("window.__CALLS.filter(c => c[0]==='change_versions' && c[1]==='insert').map(c => c[2])")
    assert ch and ch[-1]["price_cents"] == 720000, ch
    ctx.close()

    # ---------- Jamison (single job) still fine: no estimate area errors
    ctx, pg = ctx_for(None, "lead", "ramon@x.com", est=None)
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1200); pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(500)
    ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
