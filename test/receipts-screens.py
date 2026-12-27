# Receipts page (2026-12-21): list with photo and tags, filters, search, receipt sheet with read items, duplicate, billed lock, remove (archive), sort several, budgets by phase.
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
PORT = int(os.environ.get("PORT", "8796"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-rcp"; os.makedirs(OUT, exist_ok=True)
errors = []; shots = []; MONEY = re.compile(r"\$\s?\d")
READ = json.dumps({"ok": True, "lines": [{"title": "Demolition and removal", "details": "Demo crew removes hardscape", "unit": "day", "section": "base", "unit_price": 1500, "est_qty": 2}, {"title": "Debris haul-off", "details": None, "unit": "load", "section": "base", "unit_price": 300, "est_qty": 2}, {"title": "Materials", "details": None, "unit": "at_cost", "section": "base", "unit_price": 0, "est_qty": 1}], "not_included": ["Electrical, plumbing and gas work", "Drywall"], "est_days": 2, "note": None})
import base64
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
def api(route):
    u = route.request.url
    if "/api/upload" in u: return route.fulfill(status=200, content_type="application/json", body='{"ok":true,"attachment":{"id":"att-prop"}}')
    if "/api/file" in u: return route.fulfill(status=200, content_type="image/png", body=PNG)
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
    RC = "window.__EST='accepted';window.__RCP=true;"
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=RC); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900)
    tile = pg.locator("main .otile[data-go=receipts]")
    if tile.count() != 1: errors.append("no Receipts tile in Office")
    elif "not sorted" not in tile.inner_text(): errors.append("Receipts tile doesn't say what's not sorted: " + tile.inner_text())
    else: tile.click(); pg.wait_for_timeout(800)
    t = pg.inner_text("main")
    for w in ["Dixieline", "Materials (at cost)", "Not billed yet", "Possible duplicate", "Job expense: gas", "Not sorted", "Billed"]:
        if w not in t: errors.append(f"list missing {w!r}")
    if pg.locator("main #rcQ").count() != 1: errors.append("no search box")
    if pg.locator("main .rcrow img.rcimg").count() < 1: errors.append("no receipt photo thumbnail")
    shot(pg, "1-list")
    # Search filters in place
    pg.fill("main #rcQ", "chevron"); pg.wait_for_timeout(200)
    vis = pg.evaluate("[...document.querySelectorAll('#rcList .rcrow')].filter(r=>!r.hidden).length")
    if vis != 1: errors.append(f"search shows {vis} rows")
    pg.fill("main #rcQ", ""); pg.wait_for_timeout(100)
    # Not sorted filter
    pg.click("main [data-act=rc-f][data-f=unsorted]"); pg.wait_for_timeout(400)
    ids = pg.evaluate("[...document.querySelectorAll('main [data-act=rc-open]')].map(b=>b.dataset.id)")
    if "r3" not in ids or "r5" not in ids or "r1" in ids or "r4" in ids: errors.append(f"not sorted shows {ids}")
    # Receipt sheet: photo, read items, phase/line/work
    pg.click("main [data-act=rc-f][data-f='']"); pg.wait_for_timeout(300)
    pg.click("main [data-act=rc-open][data-id=r1]"); pg.wait_for_timeout(500)
    mt = pg.inner_text("#modal")
    for w in ["Read from the receipt", "2x6x12 pressure treated", "$342", "Estimate line", "Where it counts", "Remove this receipt"]:
        if w not in mt: errors.append(f"sheet missing {w!r}")
    if pg.locator("#modal img.rcimg").count() != 1: errors.append("sheet has no photo")
    shot(pg, "2-sheet", False)
    pg.evaluate("window.__CALLS.length=0")
    pg.select_option("#modal .rLw[data-id=rl3]", index=1); pg.fill("#modal #rN", "Palapa post bases split"); pg.click("#modal #save"); pg.wait_for_timeout(800)
    up = calls(pg, "costs", "update")
    if not up or up[-1].get("note") != "Palapa post bases split" or up[-1].get("estimate_line_id") != "el5": errors.append(f"receipt save {up}")
    if not [x for x in calls(pg, "cost_lines", "update") if x.get("activity_id")]: errors.append("read item's work not saved")
    # Billed receipt is locked; no remove
    pg.click("main [data-act=rc-open][data-id=r2]"); pg.wait_for_timeout(400)
    if not pg.locator("#modal #rT").is_disabled() or pg.locator("#modal #rRm").count(): errors.append("billed receipt not locked")
    if "Billed to the family" not in pg.inner_text("#modal"): errors.append("billed note missing")
    pg.reload(); pg.wait_for_timeout(1300); pg.goto(f"http://127.0.0.1:{PORT}/#receipts"); pg.wait_for_timeout(800)
    # Duplicate: open it, Not a duplicate
    pg.click("main [data-act=rc-open][data-id=r3]"); pg.wait_for_timeout(400)
    if "Possible duplicate" not in pg.inner_text("#modal"): errors.append("dup box missing in sheet")
    pg.evaluate("window.__CALLS.length=0"); pg.click("#modal #rNd"); pg.wait_for_timeout(700)
    if not any(x.get("not_dup") for x in calls(pg, "costs", "update")): errors.append("not a duplicate not saved")
    # Remove (archive) the Lowe's receipt
    pg.click("main [data-act=rc-open][data-id=r5]"); pg.wait_for_timeout(400); pg.click("#modal #rRm"); pg.wait_for_timeout(300)
    pg.fill("#modal #rmWhy", "Entered twice"); pg.evaluate("window.__CALLS.length=0"); pg.click("#modal #rmY"); pg.wait_for_timeout(700)
    up = calls(pg, "costs", "update")
    if not up or not up[-1].get("archived_at") or "Entered twice" not in (up[-1].get("note") or ""): errors.append(f"remove didn't archive {up}")
    if pg.evaluate("window.__CALLS.some(c=>c[1]==='delete')"): errors.append("something deleted")
    # Sort several
    pg.goto(f"http://127.0.0.1:{PORT}/#receipts"); pg.wait_for_timeout(700)
    pg.click("main [data-act=rc-selon]"); pg.wait_for_timeout(300)
    pg.click("main [data-act=rc-sel][data-id=r3]"); pg.wait_for_timeout(300); pg.click("main [data-act=rc-sel][data-id=r4]"); pg.wait_for_timeout(300)
    if pg.locator("main #rcBulk").count() != 1: errors.append("no bulk bar")
    else:
        shot(pg, "3-sort-several")
        pg.select_option("main #rbL", "el5"); pg.evaluate("window.__CALLS.length=0"); pg.click("main [data-act=rc-bulk]"); pg.wait_for_timeout(900)
        up = calls(pg, "costs", "update")
        if len([x for x in up if x.get("estimate_line_id") == "el5"]) != 2: errors.append(f"bulk sort {up}")
        if not any(x.get("category") == "materials" for x in up): errors.append("gas receipt put on a line kept its job-expense kind")
    # Budgets
    pg.goto(f"http://127.0.0.1:{PORT}/#receipts"); pg.wait_for_timeout(700)
    pg.click("main [data-act=rc-view][data-v=budgets]"); pg.wait_for_timeout(500)
    t = pg.inner_text("main")
    for w in ["Materials", "Billed to the family", "Not billed yet", "Job expenses", "Not sorted", "Demolition and removal"]:
        if w not in t: errors.append(f"budgets missing {w!r}")
    shot(pg, "4-budgets")
    pg.click("main [data-act=rc-open-f][data-k=el5]"); pg.wait_for_timeout(500)
    if pg.locator("main .rcrow").count() < 1 or "Showing one budget" not in pg.inner_text("main"): errors.append("budget row doesn't open its receipts")
    ctx.close()
    # Final bill (2026-12-26): at-cost receipts listed, copies attached, shared with the family when sent
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=RC); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(1000)
    fb = pg.locator("main [data-act=final-bill]")
    if fb.count() < 1: errors.append("no final bill button")
    else:
        fb.first.click(); pg.wait_for_timeout(500); mt = pg.inner_text("#modal")
        for w in ["Receipts on this bill · 2", "Dixieline", "Home Depot", "Attach copies of the receipts", "Binder", "2 receipts listed on the bill"]:
            if w not in mt: errors.append(f"final bill sheet missing {w!r}")
        if "Chevron" in mt: errors.append("job expense receipt on the final bill")
        shot(pg, "8-final-bill", False)
        sent = []
        pg.on("request", lambda r: sent.append(r.post_data) if "/api/agreement-pdf" in r.url and r.method == "POST" else None)
        pg.uncheck("#modal #fbRc"); pg.evaluate("window.open=()=>null")
        pg.click("#modal #fbP"); pg.wait_for_timeout(800)
        if pg.locator("#pdfLayer").count(): pg.click("#pdfLayer [data-px]"); pg.wait_for_timeout(200)
        body = json.loads(sent[-1]) if sent else {}
        pf = body.get("preview_final_bill", {})
        if len(pf.get("receipts", [])) != 2 or pf.get("attach_receipts") is not False: errors.append(f"preview payload receipts {pf.get('receipts')} attach {pf.get('attach_receipts')}")
        pg.check("#modal #fbRc"); pg.evaluate("window.__CALLS.length=0"); pg.click("#modal #fbS"); pg.wait_for_timeout(1500)
        ins = calls(pg, "agreements", "insert")
        fbb = ((ins[-1] if ins else {}).get("body") or {}).get("final_bill", {})
        if len(fbb.get("receipts", [])) != 2 or fbb.get("attach_receipts") is not True: errors.append(f"sent bill receipts {fbb.get('receipts')}")
        shares = [x for x in calls(pg, "costs", "update") if x.get("share") == "shown"]
        if len(shares) != 2: errors.append(f"bill receipts not shared with the family: {calls(pg, 'costs', 'update')}")
    ctx.close()
    # Receipts from this phase that won't be billed (2026-12-27): flagged on the final bill sheet, "Sort them" opens just those
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=RC); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(1000)
    pg.locator("main [data-act=final-bill]").first.click(); pg.wait_for_timeout(500); mt = pg.inner_text("#modal")
    for w in ["won't be on this bill", "Lowe's", "not sorted", "Sort them"]:
        if w not in mt: errors.append(f"off-bill check missing {w!r}")
    if mt.count("Chevron"): errors.append("job expense flagged as off the bill")
    shot(pg, "9-off-bill", False)
    pg.click("#modal #fbOff"); pg.wait_for_timeout(800); t = pg.inner_text("main")
    if "final bill" not in t or "Lowe's" not in t or "Chevron" in t or "Dixieline" in t: errors.append("Sort them didn't open just the off-bill receipts")
    ctx.close()
    # Lead without full money on the Smith job: list yes, budgets no
    ctx, pg = ctx_for("lead2", "lead", "ramon@x.com", extra=RC); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#receipts"); pg.wait_for_timeout(900)
    t = pg.inner_text("main")
    if "Budgets" in t: errors.append("lead without money sees Budgets")
    ctx.close()
    # Family, nothing shared: no Receipts page and no Receipts section in the Binder
    ctx, pg = ctx_for("family", "decision", "kim@x.com", extra=RC); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#receipts"); pg.wait_for_timeout(900)
    if "Dixieline" in pg.inner_text("main"): errors.append("family sees the team's receipts page")
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900)
    if "Shared with you" in pg.inner_text("main") or "Dixieline" in pg.inner_text("main"): errors.append("family sees receipts nobody shared")
    ctx.close()
    # Owner shares Dixieline from the receipt sheet; job setting; share-all button
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=RC); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#receipts"); pg.wait_for_timeout(900)
    t = pg.inner_text("main")
    if "Receipts the family sees: only the ones you share" not in t: errors.append("no family-sharing line for the owner")
    if "Team only" not in t: errors.append("rows don't say Team only")
    if "Share all at-cost receipts" not in t: errors.append("no share-all button")
    pg.click("main [data-act=rc-open][data-id=r1]"); pg.wait_for_timeout(400)
    if "can see this receipt" not in pg.inner_text("#modal"): errors.append("no share switch on the receipt")
    pg.check("#modal #rSh"); pg.evaluate("window.__CALLS.length=0"); pg.click("#modal #save"); pg.wait_for_timeout(800)
    up = calls(pg, "costs", "update")
    if not up or up[-1].get("share") != "shown" or not up[-1].get("shared_at"): errors.append(f"share not saved {up}")
    if "can see" not in pg.inner_text("main"): errors.append("row doesn't show it's shared")
    shot(pg, "5-shared-list")
    pg.click("main [data-act=rc-sharemode]"); pg.wait_for_timeout(300)
    pg.check("#modal input[name=rsm][value=none]"); pg.click("#modal #save"); pg.wait_for_timeout(700)
    if "none (set price)" not in pg.inner_text("main"): errors.append("share mode not saved")
    if "Team only" in pg.inner_text("main"): errors.append("share marks still shown with sharing off")
    ctx.close()
    # Family sees only the shared one, with photo and items
    ctx, pg = ctx_for("family", "decision", "kim@x.com", extra=RC + "window.__RCP_SHARED=true;"); into_smith(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(1000)
    t = pg.inner_text("main")
    if "Dixieline" not in t or "Shared with you" not in t: errors.append("family doesn't see the shared receipt")
    for bad in ["Home Depot", "Chevron", "Lowe's", "margin", "Job expense"]:
        if bad in t: errors.append(f"family sees {bad!r}")
    shot(pg, "6-family-binder")
    pg.click("main [data-act=fam-rc][data-id=r1]"); pg.wait_for_timeout(400)
    mt = pg.inner_text("#modal")
    if "2x6x12" not in mt or pg.locator("#modal img.rcimg").count() != 1: errors.append("family receipt sheet missing photo or items")
    shot(pg, "7-family-receipt", False)
    ctx.close()
    b.close()
errors = [e for e in errors if "accounts.google" not in e and "ERR_" not in e]
if errors: print("\n".join(errors)); sys.exit(1)
print(f"RECEIPTS SCREENS OK ({len(shots)} shots)")
