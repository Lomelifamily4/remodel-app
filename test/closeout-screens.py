# Phases and close-out: checklist, sorting receipts into job expenses (tools at a share), billing, the final bill the family confirms,
# closing a phase with its saved report, starting the next phase (fresh estimate), closing the whole job. Owners only.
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
PORT = int(os.environ.get("PORT", "8806"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-close"; os.makedirs(OUT, exist_ok=True)
errors = []; shots = []; MONEY = re.compile(r"\$\s?\d")
READ = json.dumps({"ok": True, "lines": [{"title": "Demolition and removal", "details": "Demo crew removes hardscape", "unit": "day", "section": "base", "unit_price": 1500, "est_qty": 2}, {"title": "Debris haul-off", "details": None, "unit": "load", "section": "base", "unit_price": 300, "est_qty": 2}, {"title": "Materials", "details": None, "unit": "at_cost", "section": "base", "unit_price": 0, "est_qty": 1}], "not_included": ["Electrical, plumbing and gas work", "Drywall"], "est_days": 2, "note": None})
PREV = []; API_BODIES = []
def api(route):
    u = route.request.url
    API_BODIES.append(route.request.post_data or "")
    if "/api/agreement-pdf" in u and "preview_final_bill" in (route.request.post_data or ""):
        PREV.append(json.loads(route.request.post_data)); return route.fulfill(status=200, content_type="application/pdf", body=b"%PDF-1.4 preview")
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
    # ---------- Owner: scorecard Estimate vs actual
    OVER = "window.__EST_OVER=true;"
    def ins(pg, table): return pg.evaluate(f"window.__CALLS.filter(c => c[0] === {json.dumps(table)} && c[1] === 'insert').map(c => c[2])")
    def upd(pg, table): return pg.evaluate(f"window.__CALLS.filter(c => c[0] === {json.dumps(table)} && c[1] === 'update').map(c => c[2])")
    def modal_close(pg):
        if pg.locator("#modal").count(): pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
        if pg.locator("#modal [data-d=y]").count(): pg.click("#modal [data-d=y]"); pg.wait_for_timeout(200)

    # ---------- Owner closes Phase 1 and starts Phase 2
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER)
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900)
    area = pg.locator("main [data-go=closeout]")
    if area.count() != 1: errors.append("Office has no Phases and close-out")
    else:
        if "Phase 1" not in area.inner_text(): errors.append("area doesn't name Phase 1: " + area.inner_text())
        area.click(); pg.wait_for_timeout(700)
    t = pg.inner_text("main")
    for want in ["Phase 1", "Before you close it", "Every receipt sorted", "All work billed", "Final bill confirmed", "How it did", "Profit", "Close out Phase 1"]:
        if want not in t: errors.append(f"close-out page missing {want!r}")
    shot(pg, "1-checklist")
    hd = t[t.find("How it did"):t.find("How it did")+900]
    open(f"{OUT}/how-it-did.txt", "w").write(hd)
    if "at cost" in hd and ("passed straight through" not in hd or "Materials and receipts" in hd): errors.append("at-cost materials still shown as a cost: " + hd[:300])
    # Sort the Chevron receipt into Gas
    pg.click("main [data-act=est-link]"); pg.wait_for_timeout(400)
    sel = pg.locator("#modal .lk2[data-id=cl1]")
    if sel.count() != 1: errors.append("Chevron receipt not in the sort list")
    else:
        if sel.input_value() != "exp_gas": errors.append("Chevron not suggested as gas: " + sel.input_value())
        shot(pg, "2-sort", False)
        pg.click("#modal #save"); pg.wait_for_timeout(900)
        u = [x for x in upd(pg, "costs") if x.get("category") == "exp_gas"]
        if not u: errors.append("receipt not marked gas")
    t = pg.inner_text("main")
    if "Gas" not in t or "Job expenses" not in t: errors.append("report doesn't itemize gas under job expenses")
    # Bill the rest
    if pg.locator("main [data-go=billing]").count():
        pg.click("main [data-go=billing] >> nth=0"); pg.wait_for_timeout(900)
        if pg.locator("main [data-act=est-bill]").count(): pg.click("main [data-act=est-bill]"); pg.wait_for_timeout(400); pg.click("#modal #ebS"); pg.wait_for_timeout(1000)
        if pg.locator("main [data-act=est-bill]").count(): errors.append("still work to bill after Bill it")
        pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(900)
    # Final bill
    pg.click("main [data-act=final-bill] >> nth=0"); pg.wait_for_timeout(400)
    mt = pg.inner_text("#modal")
    for want in ["Final bill", "Demolition and removal", "Balance due", "Send the final bill"]:
        if want not in mt: errors.append(f"final bill missing {want!r}: " + mt[-400:])
    shot(pg, "3-final-bill", False)
    pg.click("#modal #fbS"); pg.wait_for_timeout(1000)
    fb = [a for a in ins(pg, "agreements") if a.get("kind") == "final_signoff"]
    if not fb: errors.append("final bill agreement not made")
    else:
        a = fb[-1]
        if a["level"] != 1 or a["amount_cents"] != 0 or a["body"]["final_bill"]["phase"] != 1 or "Balance due" not in a["summary"]: errors.append(f"final bill wrong: {a}")
    if not calls(pg, "send_agreement"): errors.append("final bill not sent")
    chat = [m for m in ins(pg, "messages") if isinstance(m, dict) and (m.get("meta") or {}).get("agreement_id")]
    if chat and "$" in chat[-1]["body"]: errors.append("final bill chat message shows amounts: " + chat[-1]["body"])
    if not any('"email":"final_bill"' in (d or "") for d in API_BODIES): errors.append("family final bill email not sent")
    # Close Phase 1
    pg.click("main [data-act=phase-close]"); pg.wait_for_timeout(400)
    pg.fill("#modal #pcN", "Demo"); shot(pg, "4-close", False)
    pg.click("#modal #pcS"); pg.wait_for_timeout(1200)
    cp = calls(pg, "close_phase")
    if not cp: errors.append("close_phase not called")
    else:
        rep = cp[-1][2]["p_report"]
        if cp[-1][2]["p_n"] != 1 or cp[-1][2]["p_name"] != "Demo" or "profit" not in rep or rep.get("exp", {}).get("exp_gas") != 4800: errors.append(f"report wrong: {cp[-1][2]}")
    t = pg.inner_text("main")
    for want in ["Phase 1: Demo", "Closed", "Start Phase 2", "Close the whole job", "Closed phases"]:
        if want not in t: errors.append(f"after closing missing {want!r}")
    shot(pg, "5-closed")
    # Start Phase 2
    pg.click("main [data-act=phase-start]"); pg.wait_for_timeout(400)
    pg.click("#modal #psS"); pg.wait_for_timeout(300)
    pg.fill("#modal #psN", "Landscaping"); pg.click("#modal #psS"); pg.wait_for_timeout(1200)
    if not calls(pg, "start_phase"): errors.append("start_phase not called")
    t = pg.inner_text("main")
    if "Phase 2: Landscaping" not in t or "In progress" not in t: errors.append("Phase 2 not in progress: " + t[:300])
    if "Phase 1: Demo" not in t: errors.append("closed Phase 1 report not listed")
    shot(pg, "6-phase2")
    # Estimate is fresh for Phase 2
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(800)
    if "Phase 2: Landscaping" not in pg.inner_text("main"): errors.append("Office doesn't show Phase 2")
    pg.locator("main [data-go=estimate]").first.click() if pg.locator("main [data-go=estimate]").count() else None; pg.wait_for_timeout(700)
    if "Demolition and removal" in pg.inner_text("main"): errors.append("Phase 1 lines still on the Phase 2 estimate")
    shot(pg, "7-estimate-phase2")
    # Close the whole job: refused while Phase 2 is open
    pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(700)
    if pg.locator("main [data-act=job-close]").count(): errors.append("Close the whole job offered while a phase is open")
    # Receipt form: tools at a share
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(600)
    pg.click("main [data-act=add-cost] >> nth=0"); pg.wait_for_timeout(400)
    pg.fill("#modal #cV", "Harbor Freight"); pg.wait_for_timeout(150)
    if pg.input_value("#modal #cK") != "exp_tools": errors.append("Harbor Freight not suggested as tools: " + pg.input_value("#modal #cK"))
    if pg.locator("#modal #cPctW").is_hidden(): errors.append("percent not shown for tools")
    if pg.locator("#modal #cEL").count() and pg.locator("#modal #cEL").is_visible(): errors.append("estimate line still shown for a job expense")
    pg.click("#modal [data-pc='25']"); pg.fill("#modal #cT", "200"); shot(pg, "8-tool-receipt", False)
    pg.click("#modal #save"); pg.wait_for_timeout(900)
    c = [x for x in ins(pg, "costs") if x.get("vendor") == "Harbor Freight"]
    if not c or c[-1].get("category") != "exp_tools" or c[-1].get("job_pct") != 25 or c[-1].get("estimate_line_id"): errors.append(f"tool receipt saved wrong: {c}")
    ctx.close()

    # ---------- Phase 1 already closed: close the whole job
    # A phase closed before its final bill was sent: send it from Closed phases, from the saved report, billing nothing new.
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER + "window.__PHASE1_CLOSED=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(900)
    if pg.locator("main [data-act=final-bill][data-n='1']").count() != 1: errors.append("closed phase has no Send the final bill")
    else:
        pg.click("main [data-act=final-bill][data-n='1']"); pg.wait_for_timeout(400); mt = pg.inner_text("#modal")
        for want in ["Final bill · Phase 1", "6.5 loads × $300", "$1,950", "Send the final bill"]:
            if want not in mt: errors.append(f"closed-phase final bill missing {want!r}: {mt[:300]}")
        if "Send and request" in mt or "isn't billed yet" in mt: errors.append("closed phase tries to bill again")
        shot(pg, "8b-closed-phase-bill", False)
        pg.click("#modal #fbS"); pg.wait_for_timeout(1200)
        fbx = [a for a in ins(pg, "agreements") if a.get("kind") == "final_signoff"]
        if not fbx or fbx[-1]["body"]["final_bill"]["phase"] != 1 or fbx[-1]["body"]["final_bill"]["total_cents"] != 495000: errors.append(f"closed-phase final bill wrong: {fbx[-1]['body'] if fbx else None}")
        if ins(pg, "payment_schedule"): errors.append("closed-phase final bill billed again")
        if not calls(pg, "send_agreement"): errors.append("closed-phase final bill not sent")
    ctx.close()
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER + "window.__PHASE1_CLOSED=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(900)
    pg.on("dialog", lambda dlg: dlg.accept())
    if pg.locator("main [data-act=job-close]").count() != 1: errors.append("no Close the whole job after the last phase")
    else:
        pg.click("main [data-act=job-close]"); pg.wait_for_timeout(1200)
        if not calls(pg, "close_job"): errors.append("close_job not called")
        if "The whole job is closed" not in pg.inner_text("main"): errors.append("page doesn't say the job is closed")
        shot(pg, "9-job-closed")
    ctx.close()

    # ---------- No phases SQL yet: the page says so, the estimate still works
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER + "window.__NO_PHASES=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(900)
    if "database update" not in pg.inner_text("main"): errors.append("no-SQL message missing")
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(600)
    if "Estimate" not in pg.inner_text("main"): errors.append("estimate gone without phases SQL")
    ctx.close()

    # ---------- Lead without money and the family: no close-out
    for multi, role, me in [("lead2", "lead", "ramon@x.com"), ("family", "decision", "kim@x.com"), ("office", "admin", "donna@x.com")]:
        ctx, pg = ctx_for(multi, role, me, extra=OVER)
        into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(900)
        t = pg.inner_text("main")
        if "How it did" in t or "Profit" in t or "Close out" in t: errors.append(f"{role} sees the close-out")
        ctx.close()
    # Half loads: 6.5 loads shows as "6.5 loads" and bills $1,950 at $300 a load.
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER)
    into_smith(pg); pg.wait_for_timeout(300)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900); pg.click("main [data-act=est-log]"); pg.wait_for_timeout(300)
    pg.fill("#modal #q_el4", "3.5"); pg.click("#modal #eLs"); pg.wait_for_timeout(1500)
    u = [y for x in ins(pg, "estimate_usage") for y in (x if isinstance(x, list) else [x]) if y.get("line_id") == "el4"]
    if not u or float(u[-1]["qty"]) != 3.5: errors.append(f"half load not logged: {u}")
    pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(1000); pg.click("main [data-act=final-bill] >> nth=0"); pg.wait_for_timeout(400); mt = pg.inner_text("#modal")
    if "6.5 loads × $300" not in mt or "$1,950" not in mt: errors.append("6.5 loads not on the final bill: " + mt[:400])
    shot(pg, "3c-half-loads", False); ctx.close()
    # One step: work not billed yet is billed and requested when the final bill is sent; the preview saves nothing.
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=OVER + "window.open=()=>({});")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(1200)
    pg.click("main [data-act=final-bill] >> nth=0"); pg.wait_for_timeout(400); mt = pg.inner_text("#modal")
    for want in ["isn't billed yet", "Send and request $", "Zelle is currently the suggested payment method ((760) 505-7766)", "Preview the final bill", "letterhead"]:
        if want not in mt: errors.append(f"one-step final bill missing {want!r}: {mt[:300]}")
    import re as _re
    tot = _re.search(r"Total for Phase 1\s*\$([\d,]+)", mt); req = _re.search(r"Send and request \$([\d,]+)", mt)
    if not tot or not req or tot.group(1) != req.group(1): errors.append(f"bill total and request differ: {tot and tot.group(1)} vs {req and req.group(1)}")
    shot(pg, "3b-final-bill-one-step", False)
    pg.click("#modal #fbP"); pg.wait_for_timeout(700)
    if pg.locator("#pdfLayer").count(): pg.click("#pdfLayer [data-px]"); pg.wait_for_timeout(200)
    if not PREV or PREV[-1]["preview_final_bill"]["items"] == [] or "qty_txt" not in PREV[-1]["preview_final_bill"]["items"][0]: errors.append(f"preview not asked right: {PREV[-1] if PREV else None}")
    if [a for a in ins(pg, "agreements") if a.get("kind") == "final_signoff"]: errors.append("preview saved an agreement")
    if not pg.locator("#modal #fbS").count(): errors.append("preview closed the sheet")
    pg.click("#modal #fbS"); pg.wait_for_timeout(1500)
    order = pg.evaluate("window.__CALLS.map(c => c[0] + ':' + c[1]).filter(x => ['payment_schedule:insert','agreements:insert','request_payment:rpc','send_agreement:rpc'].includes(x) || x.endsWith('request_payment') || x.endsWith('send_agreement'))")
    rq, sa = calls(pg, "request_payment"), calls(pg, "send_agreement")
    if not ins(pg, "payment_schedule") or not rq: errors.append("unbilled work wasn't billed and requested")
    fb2 = [a for a in ins(pg, "agreements") if a.get("kind") == "final_signoff"]
    if not fb2 or not sa: errors.append("final bill not sent in the same step")
    elif "qty_txt" not in fb2[-1]["body"]["final_bill"]["items"][0]: errors.append("final bill items lack done/price columns")
    ctx.close()
    # Phase hub: Phase 2 just started with no prices. Copy Phase 1's, send a 1-page change order, rename the phase.
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra="window.__PHASE1_CLOSED=true;window.__PHASE2_OPEN=true;window.__CT_PHOTOS=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(1200); t = pg.inner_text("main")
    for want in ["This phase", "1. Prices for this phase", "Copy Phase 1's prices", "2. Kim signs", "3. Log the work", "4. Final bill and close", "Rename"]:
        if want not in t: errors.append(f"phase hub missing {want!r}")
    shot(pg, "12-hub-empty")
    if pg.locator("main [data-act=phase-co]").count(): errors.append("change order offered before any prices")
    pg.click("main [data-act=phase-copy]"); pg.wait_for_timeout(1200)
    cp = [y for x in ins(pg, "estimate_lines") for y in (x if isinstance(x, list) else [x])]
    if not cp or any(r.get("phase") != 2 for r in cp) or not any(r["title"] == "Debris haul-off" for r in cp): errors.append(f"prices not copied into Phase 2: {cp}")
    t = pg.inner_text("main")
    if "Send as a change order" not in t or "contract A-3" not in t: errors.append("change order step not ready after copying: " + t[t.find("2. "):t.find("2. ")+200])
    shot(pg, "13-hub-priced")
    # Extra labor (2026-12-27): charge the days you choose as a flat line on this phase; more days worked keep the price
    pg.click("main [data-act=extra-labor]"); pg.wait_for_timeout(300); mt = pg.inner_text("#modal")
    if "Extra labor" not in mt or "price stays the same" not in mt or "Explanation Kim sees" not in mt or "separate from the contract" not in mt: errors.append(f"extra labor sheet: {mt[:220]!r}")
    pg.fill("#modal #xlT", "Extra labor: grading the back yard"); pg.fill("#modal #xlN", "2"); pg.fill("#modal #xlR", "1500"); pg.wait_for_timeout(100)
    if "$3,000" not in pg.inner_text("#modal #xlTot"): errors.append("extra labor day-rate fill: " + pg.inner_text("#modal #xlTot"))
    pg.fill("#modal #xlA", "1800"); pg.fill("#modal #xlD", "Ground was harder than expected. Two days of grading, charging $1,800."); pg.wait_for_timeout(100)
    if "$1,800" not in pg.inner_text("#modal #xlTot") or "about 2 days" not in pg.inner_text("#modal #xlSub"): errors.append("extra labor amount: " + pg.inner_text("#modal #xlTot"))
    shot(pg, "13b-extra-labor", False)
    pg.evaluate("window.__CALLS.length=0"); pg.click("#modal #xlS"); pg.wait_for_timeout(1000)
    xl = [r for r in ins(pg, "estimate_lines") if not isinstance(r, list)]
    if not xl or not (xl[-1].get("unit") == "lump" and xl[-1].get("est_days") == 2 and xl[-1].get("unit_price_cents") == 180000 and "harder than expected" in (xl[-1].get("details") or "") and xl[-1].get("phase") == 2 and xl[-1].get("section") == "base"): errors.append(f"extra labor line wrong: {xl}")
    if "Extra labor: grading the back yard" not in pg.inner_text("main"): errors.append("extra labor not listed in the phase prices")
    pg.click("main [data-act=phase-co]"); pg.wait_for_timeout(300); mt = pg.inner_text("#modal")
    if "Adds this work to Kim" not in mt or "contract A-3" not in mt: errors.append("change order sheet text: " + mt[:200])
    pg.fill("#modal #coW", "Demolish and haul off the front yard hardscape")
    pg.fill("#modal #coS", "Break out the front walkway and haul it off.\nLight grading after.")
    pg.click("#modal #coPick"); pg.wait_for_timeout(200)
    if pg.locator("#modal [data-pk]").count(): pg.click("#modal [data-pk] >> nth=0"); pg.wait_for_timeout(150); pg.fill("#modal #coc_0", "Front walkway today")
    else: errors.append("no job photos to pick in the change order")
    shot(pg, "14-change-order", False)
    pg.click("#modal #coN"); pg.wait_for_timeout(1500)
    ag = [a for a in ins(pg, "agreements") if (a.get("body") or {}).get("change_order")]
    if not ag: errors.append("change order not saved")
    else:
        b2 = ag[-1]["body"]
        if not (ag[-1]["kind"] == "contract" and b2.get("estimate") and b2.get("phase") == 2 and b2["change_order"]["of_number"] == 3 and len(b2["contract"]["lines"]) >= 1): errors.append(f"change order shape wrong: {b2}")
        if "Light grading" not in b2["contract"].get("scope", "") or len(b2["contract"].get("photos") or []) != 1 or b2["contract"]["photos"][0].get("caption") != "Front walkway today": errors.append(f"change order scope/photos not saved: {b2['contract'].get('scope')!r} {b2['contract'].get('photos')}")
    if "Sign and send" not in (pg.inner_text("#modal") if pg.locator("#modal").count() else ""): errors.append("change order didn't go on to signing")
    pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
    if pg.locator("#modal .discard").count(): pg.click("#modal [data-d=y]")
    pg.click("main [data-act=phase-rename]"); pg.wait_for_timeout(300); pg.fill("#modal #prN", "Front yard demo"); pg.click("#modal #prS"); pg.wait_for_timeout(900)
    rn = calls(pg, "rename_phase")
    if not rn or rn[-1][2]["p_name"] != "Front yard demo": errors.append("rename not called")
    if "Phase 2: Front yard demo" not in pg.inner_text("main"): errors.append("new name not shown")
    ctx.close()
    # Marc's case: the estimate still says signed from Phase 1. Phase 2 must open as a draft and take new lines.
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra="window.__PHASE1_CLOSED=true;window.__PHASE2_OPEN=true;window.__P2_STALE=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(1500)
    if not calls(pg, "estimate_open_phase"): errors.append("stale Phase 1 estimate not reopened")
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(1200)
    if "signed" in pg.inner_text("main").lower()[:400]: errors.append("Phase 2 estimate still shows signed: " + pg.inner_text("main")[:300])
    if "going past the estimate" in pg.inner_text("main"): errors.append("Phase 1 heads-up still showing in Phase 2")
    pg.click("main [data-act=est-line]"); pg.wait_for_timeout(300)
    pg.fill("#modal input[name=title], #modal #elT", "Front yard demolition") if pg.locator("#modal #elT").count() else None
    shot(pg, "15-p2-new-line", False)
    ctx.close()
    # Stacked previews: drafts show as Draft (no number) with Set aside; the change order sheet keeps working on the
    # phase's draft; sending takes the next number after the last one sent (A-4), not A-5.
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra="window.__PHASE1_CLOSED=true;window.__PHASE2_OPEN=true;window.__DRAFT_STACK=true;")
    into_smith(pg); pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(900); t = pg.inner_text("main")
    if "A-4 ·" in t or "A-5 ·" in t or "Set aside" not in t: errors.append("drafts still numbered or no Set aside: " + t[t.find("Waiting"):t.find("Waiting")+300])
    shot(pg, "15-drafts")
    pg.click("main [data-act=agreement-void][data-id=dr4]"); pg.wait_for_timeout(200); pg.click("#modal #daY"); pg.wait_for_timeout(600)
    if not any(x.get("status") == "void" for x in pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='update').map(c => c[2])")): errors.append("Set aside didn't void the draft")
    pg.goto(f"http://127.0.0.1:{PORT}/#closeout"); pg.wait_for_timeout(900)
    if pg.locator("main [data-act=phase-copy]").count(): pg.click("main [data-act=phase-copy]"); pg.wait_for_timeout(900)
    pg.click("main [data-act=phase-co]"); pg.wait_for_timeout(300)
    if pg.input_value("#modal #coS") != "Old scope": errors.append("change order sheet didn't pick up the draft's scope")
    if pg.input_value("#modal #coNo") != "4": errors.append("document number not filled in: " + pg.input_value("#modal #coNo"))
    pg.fill("#modal #coNo", "3"); pg.click("#modal #coN"); pg.wait_for_timeout(600)
    if not pg.locator("#modal #coN").count() or "already used" not in pg.inner_text("body"): errors.append("a used number was accepted")
    pg.fill("#modal #coNo", "7")
    n_ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert').length")
    pg.click("#modal #coN"); pg.wait_for_timeout(1500)
    if pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert').length") != n_ins: errors.append("a new draft was stacked instead of reusing the phase's draft")
    ups = pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='update').map(c => c[2])")
    if not any(x.get("number") == 7 for x in ups): errors.append(f"sent change order not numbered A-7 as typed: {ups}")
    ctx.close()
    # The family pays: one card for the bill (phase + amount), and one sheet with the items, Zelle with Copy, Venmo with the amount filled in, one "I sent it".
    ctx, pg = ctx_for("family", "decision", "kim@x.com", extra="window.__PAYDUE=true;window.__PAYDUE_VENMO=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(1000); t = pg.inner_text("main")
    for want in ["Phase 1 bill", "Due now", "$5,100", "Review and pay"]:
        if want not in t: errors.append(f"bill card missing {want!r}")
    if pg.locator("main .paycard").count() != 1: errors.append("not exactly one bill card")
    if pg.locator("main [data-act=pay-sent]").count(): errors.append("old per-request pay buttons still shown")
    if pg.locator("main section:has(.paycard) [data-act=agreement][data-id=agf]").count(): errors.append("final bill still listed separately to confirm in Waiting for you")
    shot(pg, "10-family-pay")
    pg.click("main .paycard [data-act=bill-pay]"); pg.wait_for_timeout(400); mt = pg.inner_text("#modal")
    for want in ["Pay with Zelle (suggested)", "(760) 505-7766", "memo: Smith Kitchen Phase 1", "I sent $5,100", "Or pay with Venmo (@MasonPacific)", "This also confirms you received the bill"]:
        if want not in mt: errors.append(f"pay sheet missing {want!r}")
    vh = pg.get_attribute("#modal a[href*='venmo.com']", "href") or ""
    if "amount=5100.00" not in vh or "MasonPacific" not in vh: errors.append("Venmo link wrong: " + vh)
    shot(pg, "11-pay-sheet", False)
    pg.click("#modal #paGo"); pg.wait_for_timeout(600)
    if calls(pg, "mark_payment_sent"): errors.append("paid without agreeing to e-bills")
    if pg.locator("#modal #paC").count(): pg.check("#modal #paC")
    pg.click("#modal #paGo"); pg.wait_for_timeout(1200)
    ms = calls(pg, "mark_payment_sent")
    if [round(c[2]["p_amount"]) for c in ms] != [300000, 210000]: errors.append(f"payments not each marked sent: {[c[2] for c in ms]}")
    if not calls(pg, "sign_agreement"): errors.append("final bill not confirmed by paying")
    ctx.close()
    # From the email's I sent it link: the pay sheet opens by itself; with no Venmo handle, no Venmo button.
    ctx, pg = ctx_for("family", "decision", "kim@x.com", extra="window.__PAYDUE=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/#pay"); pg.wait_for_timeout(1800)
    if pg.locator("#modal").count() and "Venmo" in pg.inner_text("#modal"): errors.append("Venmo shown without a handle")
    if not pg.locator("#modal #paGo").count(): errors.append("#pay link didn't open the pay sheet")
    ctx.close()
    b.close()
errors = [e for e in errors if "accounts.google" not in e and "ERR_" not in e]
if errors: print("\n".join(errors)); sys.exit(1)
print(f"CLOSEOUT SCREENS OK ({len(shots)} shots)")
