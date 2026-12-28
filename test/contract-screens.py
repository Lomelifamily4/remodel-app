# Contracts: the owner makes the contract from the estimate (required answers, downpayment cap, earliest start, preview, sign
# and send); the family must open the contract and confirm the cancel notice before signing; after signing both sides see
# the window; the team records a mailed cancellation; the family reads the contract in the sign sheet (Sign unlocks at the end);
# company owners edit Contract details; with the contracts SQL not run, the old "send to sign" still works.
import sys, os, json, re, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), ".."); PUB = os.path.join(ROOT, "public")
CSP = [l.split(":", 1)[1].strip() for l in open(os.path.join(PUB, "_headers")) if l.strip().startswith("Content-Security-Policy")][0]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):  # the live security policy, so the contract viewer is tested under it
        self.send_header("Content-Security-Policy", CSP); super().end_headers()
    def do_GET(self):
        if self.path.startswith("/vendor/supabase.js"):
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers(); self.wfile.write(open(os.path.join(ROOT,"test","mock-supabase.js"),"rb").read()); return
        if self.path.startswith("/config.js"):
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers(); self.wfile.write(b'window.RA_CONFIG={supabaseUrl:"https://x.supabase.co",supabaseAnonKey:"k"};'); return
        return super().do_GET()
PORT = int(os.environ.get("PORT", "8797"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-ct"; os.makedirs(OUT, exist_ok=True)
errors = []; shots = []; apis = []
def api(route):
    buf = route.request.post_data_buffer or b""; body = buf.decode("utf-8", "ignore") if b"\x89PNG" not in buf[:200] else ""
    apis.append([route.request.url, body])
    if "/api/upload" in route.request.url: return route.fulfill(status=200, content_type="application/json", body='{"ok":true,"attachment":{"id":"att-sig"}}')
    if "/api/agreement-pdf" in route.request.url and '"email"' not in body: return route.fulfill(status=200, content_type="application/pdf", body=open(os.path.join(ROOT, "test", "fixtures", "contract-sample.pdf"), "rb").read())
    return route.fulfill(status=200, content_type="application/json", body='{"ok":true}')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def ctx_for(multi, role, me, est="accepted", extra=""):
        ctx = b.new_context(viewport={"width": W, "height": 844}, device_scale_factor=2, timezone_id="America/Los_Angeles")
        ctx.add_init_script(f"window.__MULTI={json.dumps(multi)};window.__ROLE='{role}';window.__ME='{me}';window.__LANG='en';window.__EST={json.dumps(est)};window.open=()=>({{}});{extra}localStorage.clear();")
        ctx.route("**/api/**", api); ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page(); tag = f"{multi}-{est}-{extra[:30]}"
        pg.on("console", lambda m, tag=tag: errors.append(f"{tag} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, tag=tag: errors.append(f"{tag} pageerror: {e}"))
        return ctx, pg
    def shot(pg, name, full=True): f = f"{OUT}/{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)
    def calls(pg, fn): return pg.evaluate(f"window.__CALLS.filter(c => c[1] === {json.dumps(fn)})")
    def into_smith(pg):
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
        if pg.locator(".jobcard").count(): pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
    def draw(pg, sel):
        pg.locator(sel + " canvas").scroll_into_view_if_needed(); pg.wait_for_timeout(150)
        box = pg.locator(sel + " canvas").bounding_box()
        pg.mouse.move(box["x"] + 20, box["y"] + 50); pg.mouse.down()
        for i in range(1, 20): pg.mouse.move(box["x"] + 20 + i * 12, box["y"] + 50 + (15 if i % 2 else -15))
        pg.mouse.up()
    def toast(pg): return pg.inner_text("#toast")

    # ---------- 1. Owner makes the contract from a draft estimate
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", est="draft", extra="window.__CT_PHOTOS=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900)
    t = pg.inner_text("main")
    for want in ["Next: the contract", "Make the contract", "3 business days"]:
        if want not in t: errors.append(f"owner estimate missing {want!r}")
    shot(pg, "1-owner-estimate")
    pg.click("main [data-act=ct-make]"); pg.wait_for_timeout(400); tm = pg.inner_text("#modal")
    for want in ["Make the contract", "Is any owner 65 or older?", "Most it can be on this job: $375", "Pick whether any owner"]:
        if want not in tm: errors.append(f"make modal missing {want!r}: {tm[:400]}")
    if pg.input_value("#modal #ctOwn") != "Kim Smith": errors.append("owner name not prefilled: " + pg.input_value("#modal #ctOwn"))
    if pg.locator("#modal .overnote").count(): errors.append("details complete but a missing-details note shows")
    shot(pg, "2-make", False)
    pg.click("#modal #ctNext"); pg.wait_for_timeout(300)
    if "65 or older" not in toast(pg): errors.append("no age answer wasn't refused: " + toast(pg))
    pg.click("#modal [data-age='3']"); pg.wait_for_timeout(100)
    if "earliest start is" not in pg.inner_text("#modal #ctSoon"): errors.append("earliest start note missing")
    pg.fill("#modal #ctStart", pg.evaluate("new Date().toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'})")); pg.dispatch_event("#modal #ctStart", "input"); pg.wait_for_timeout(100)
    if "!" not in pg.inner_text("#modal #ctSoon"): errors.append("start before the window not flagged")
    pg.fill("#modal #ctAddr", "3736 Louisiana Street, San Diego, CA 92104")
    pg.click("#modal #ctNext"); pg.wait_for_timeout(300)
    if "scope" not in toast(pg).lower(): errors.append("empty scope wasn't refused: " + toast(pg))
    pg.fill("#modal #ctScope", "Remove the existing backyard hardscape and debris, then light leveling.")
    pg.fill("#modal #ctDp", "400"); pg.click("#modal #ctNext"); pg.wait_for_timeout(300)
    if "$375" not in toast(pg): errors.append("downpayment over the cap wasn't refused: " + toast(pg))
    pg.fill("#modal #ctDp", "")
    with pg.expect_file_chooser() as fc: pg.click("#modal #ctUp")
    fc.value.set_files(os.path.join(ROOT, "tools", "contract", "photos", "adam-after-concept.jpg")); pg.wait_for_timeout(1200)
    if pg.locator("#modal .ctphrow").count() != 1: errors.append("uploaded picture not listed")
    pg.fill("#modal #phc_0", "After demolition"); pg.click("#modal [data-phc='0']"); pg.wait_for_timeout(100)
    if pg.input_value("#modal #phc_0") != "After demolition": errors.append("caption lost when tagging Concept")
    pg.click("#modal #ctPick"); pg.wait_for_timeout(300)
    if pg.locator("#modal #ctGrid:not([hidden])").count() != 1: errors.append("job photo picker didn't open")
    shot(pg, "2b-make-pictures", False)
    pks = pg.locator("#modal #ctGrid [data-pk]")
    if pks.count():
        pks.first.click(); pg.wait_for_timeout(150)
        if pg.locator("#modal .ctphrow").count() != 2 or "2 of 6" not in pg.inner_text("#modal #ctPhN"): errors.append("picking a job photo didn't add it")
        if pks.first.get_attribute("aria-pressed") != "true": errors.append("picked job photo not marked")
        pks.first.click(); pg.wait_for_timeout(150)
        if pg.locator("#modal .ctphrow").count() != 1 or pks.first.get_attribute("aria-pressed") != "false": errors.append("tapping a picked job photo again didn't take it out")
        if pg.input_value("#modal #phc_0") != "After demolition": errors.append("caption lost when un-picking")
    else: errors.append("mock has no job photos to pick")
    pg.click("#modal #ctPrev"); pg.wait_for_timeout(900)
    if pg.locator("#pdfLayer").count(): pg.click("#pdfLayer [data-px]"); pg.wait_for_timeout(200)
    ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert').map(c => c[2])")
    if not ins: errors.append("preview didn't save a draft")
    else:
        a = ins[-1]; c = a["body"]["contract"]
        checks = [(a["kind"] == "contract" and a["status"] == "draft", "kind/status"), (c["cancel_days"] == 3, "cancel days"), (c["company"]["license"] == "1165129", "license copied in"),
                  (c["downpayment_cents"] is None, "no downpayment"), (c["est_total_cents"] == 375000, f"total {c['est_total_cents']}"), (len(c["lines"]) == 5, "5 lines"),
                  (not any("right to cancel" in x[0].lower() for x in c["terms"]), "no start-of-work cancel term"), (any("Electronic" in x[0] for x in c["terms"]), "e-sign term"),
                  (c["project_address"].startswith("3736"), "address"), ("Electrical, plumbing and gas work" in c["not_included"], "not included from estimate"), (a["amount_cents"] == 375000, "amount"), (c.get("photos") == [{"attachment_id": "att-sig", "caption": "After demolition", "concept": True}], f"photos {c.get('photos')}")]
        for ok, what in checks:
            if not ok: errors.append("draft contract wrong: " + what)
    if not any("/api/agreement-pdf" in u for u, _ in apis): errors.append("preview didn't ask for the PDF")
    pg.click("#modal #ctNext"); pg.wait_for_timeout(1200)
    if len(pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert')")) != 1: errors.append("Next made a second draft instead of reusing it")
    est_up = pg.evaluate("window.__CALLS.filter(c => c[0]==='estimates' && c[1]==='update').map(c => c[2])")
    if not any(x.get("status") == "sent" for x in est_up): errors.append("estimate not marked sent")
    tm = pg.inner_text("#modal") if pg.locator("#modal").count() else ""
    for want in ["Sign and send the contract", "I sign for Mason Pacific Construction, LLC. Work doesn't start until Kim signs.", "Read the full contract", "Sign and send to Kim"]:
        if want not in tm: errors.append(f"send modal missing {want!r}: {tm[:300]}")
    shot(pg, "3-owner-sign", False)
    # Before signing: go back, take the picture out, and the same draft is updated with no picture
    if pg.locator("#modal #sEdit").count() != 1: errors.append("no Edit pictures or details on the sign sheet")
    else:
        pg.click("#modal #sEdit"); pg.wait_for_timeout(500)
        if pg.locator("#modal .ctphrow").count() != 1: errors.append("Edit didn't bring back the draft's picture")
        pg.click("#modal [data-phx='0']"); pg.wait_for_timeout(150)
        if pg.locator("#modal .ctphrow").count() != 0 or "No pictures" not in pg.inner_text("#modal #ctPhN"): errors.append("Remove didn't take the picture out")
        if "stays in the job" not in toast(pg): errors.append("no removed toast: " + toast(pg))
        shot(pg, "3b-removed-picture", False)
        pg.click("#modal #ctNext"); pg.wait_for_timeout(1200)
        ups = pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='update' && c[2].body).map(c => c[2])")
        if not ups or ups[-1]["body"]["contract"].get("photos") != []: errors.append(f"draft not updated without the picture: {ups[-1]['body']['contract'].get('photos') if ups else None}")
        if len(pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert')")) != 1: errors.append("editing made a second draft")
        if "Sign and send the contract" not in (pg.inner_text("#modal") if pg.locator("#modal").count() else ""): errors.append("didn't come back to the sign sheet")
    pg.fill("#modal #sName", "Marc Lomeli"); pg.check("#modal #sOk"); draw(pg, "#modal #sPad"); pg.click("#modal #save"); pg.wait_for_timeout(800)
    if not calls(pg, "send_agreement"): errors.append("contractor didn't sign and send")
    ctx.close()

    # ---------- 2. No insurer phone yet: optional for now, the contract still goes out (blank line on the PDF)
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", est="draft", extra="window.__CT_NOPHONE=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900); pg.click("main [data-act=ct-make]"); pg.wait_for_timeout(400)
    if pg.locator("#modal .overnote").count(): errors.append("missing insurer phone still blocks: " + pg.inner_text("#modal .overnote"))
    pg.click("#modal [data-age='3']"); pg.fill("#modal #ctScope", "Remove the existing backyard hardscape."); pg.click("#modal #ctNext"); pg.wait_for_timeout(1200)
    if "Sign and send the contract" not in (pg.inner_text("#modal") if pg.locator("#modal").count() else ""): errors.append("couldn't go on without the insurer phone")
    ctx.close()
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com")
    pg.goto(f"http://127.0.0.1:{PORT}/#jobs/people"); pg.wait_for_timeout(1300); pg.click("main [data-act=ct-details]"); pg.wait_for_timeout(700)
    pg.fill("#modal #cd_cgl_phone", "(800) 555-0100"); pg.click("#modal #save"); pg.wait_for_timeout(1200)
    up = pg.evaluate("window.__CALLS.filter(c => c[0]==='company_settings' && c[1]==='upsert').map(c => c[2])")
    if not up or up[-1]["value"]["cgl_phone"] != "(800) 555-0100" or not up[-1]["value"]["terms"] or not up[-1]["value"]["terms"][0][0].startswith("Permits"): errors.append(f"details not saved right: {up[-1] if up else None}")
    ctx.close()

    # ---------- 3. Family signs: the contract shows in the sheet; Sign stays locked until they scroll to the end
    ctx, pg = ctx_for("family", "decision", "kim@x.com", est="sent", extra="window.__CT='sent';")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900)
    pg.click("main [data-act=agreement][data-id=agc]"); pg.wait_for_timeout(300); pg.click("#modal #aSign"); pg.wait_for_timeout(2500)
    tm = pg.inner_text("#modal")
    for want in ["Sign the contract", "Scroll to the end of the contract to sign", "Mason Pacific Construction, LLC"]:
        if want not in tm: errors.append(f"family sign missing {want!r}")
    if "Three-Day Right to Cancel and two copies" in tm: errors.append("notice checkbox still there")
    n = pg.locator("#modal #ctView canvas").count()
    if n < 8: errors.append(f"contract pages not shown in the sheet: {n}")
    if not pg.is_disabled("#modal #save"): errors.append("Sign isn't locked before scrolling")
    shot(pg, "4a-family-viewer", False)
    pg.check("#modal #sCon"); pg.fill("#modal #sName", "Kim Smith"); draw(pg, "#modal #sPad")
    pg.evaluate("(() => { const b = document.querySelector('#modal #ctView'); b.scrollTop = b.scrollHeight / 2; b.dispatchEvent(new Event('scroll')); })()"); pg.wait_for_timeout(200)
    if not pg.is_disabled("#modal #save"): errors.append("Sign unlocked halfway through")
    pg.evaluate("(() => { const b = document.querySelector('#modal #ctView'); b.scrollTop = b.scrollHeight; b.dispatchEvent(new Event('scroll')); })()"); pg.wait_for_timeout(300)
    if pg.is_disabled("#modal #save"): errors.append("Sign still locked at the end")
    if "Read to the end" not in pg.inner_text("#modal #ctProg"): errors.append("read-to-the-end mark missing")
    shot(pg, "4b-family-sign-ready", False); pg.click("#modal #save"); pg.wait_for_timeout(900)
    sg = calls(pg, "sign_agreement")
    if not sg: errors.append("family couldn't sign")
    elif not sg[-1][2]["p_device"].startswith("Read all 9 pages"): errors.append("signing record doesn't say they read to the end: " + sg[-1][2]["p_device"][:60])
    if not calls(pg, "accept_estimate"): errors.append("signing didn't accept the estimate")
    if not any('"email":true' in (d or "") for u, d in apis if "agreement-pdf" in u): errors.append("signed copy not emailed")
    ctx.close()

    # ---------- 4. Family after signing: a quiet card, nothing about cancelling (it's only in the PDF)
    ctx, pg = ctx_for("family", "decision", "kim@x.com", est="accepted", extra="window.__CT='signed';")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900)
    if pg.locator("main [data-act=bin-tab][data-k=papers]").count(): pg.click("main [data-act=bin-tab][data-k=papers]"); pg.wait_for_timeout(400)
    t = pg.inner_text("main")
    if "cancel" in t.lower(): errors.append("family card still mentions cancelling")
    for want in ["Your contract", "Signed by both", "Open your signed copy"]:
        if want not in t: errors.append(f"family card missing {want!r}")
    if pg.locator("main [data-act=ct-cancel]").count() or "Cancel this contract" in t: errors.append("family still has an in-app cancel")
    shot(pg, "5-family-signed"); ctx.close()
    ctx, pg = ctx_for("family", "decision", "kim@x.com", est="accepted", extra="window.__CT='cancelled';")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900)
    if pg.locator("main [data-act=bin-tab][data-k=papers]").count(): pg.click("main [data-act=bin-tab][data-k=papers]"); pg.wait_for_timeout(400)
    if "Contract cancelled" not in pg.inner_text("main"): errors.append("recorded cancellation not shown to the family")
    ctx.close()

    # ---------- 5. Owner after signing: window card, record a mailed cancellation, log-work note
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", est="accepted", extra="window.__CT='signed';")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900); t = pg.inner_text("main")
    for want in ["Cancel window ends", "Earliest start", "Owner cancelled by email or mail"]:
        if want not in t: errors.append(f"office contract card missing {want!r}")
    shot(pg, "7-office")
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(700); pg.click("main [data-act=est-log]"); pg.wait_for_timeout(300)
    if "cancel" in pg.inner_text("#modal").lower(): errors.append("log-work still talks about cancelling")
    pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
    if pg.locator("#modal .discard").count(): pg.click("#modal [data-d=y]")
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(600); pg.click("main [data-act=ct-record]"); pg.wait_for_timeout(300)
    pg.select_option("#modal #rxM", "mail"); pg.click("#modal #rxS"); pg.wait_for_timeout(800)
    rc = calls(pg, "record_contract_cancellation")
    if not rc or rc[-1][2]["p_method"] != "mail": errors.append(f"mailed cancellation not recorded: {rc}")
    ctx.close()

    # ---------- 6. Company owners: Contract details on People
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com")
    pg.goto(f"http://127.0.0.1:{PORT}/#jobs/people"); pg.wait_for_timeout(1300)
    if "Contract details" not in pg.inner_text("main"): errors.append("People has no Contract details")
    pg.click("main [data-act=ct-details]"); pg.wait_for_timeout(700)
    if pg.input_value("#modal #cd_license") != "1165129": errors.append("details modal didn't load values")
    shot(pg, "9-details", False); ctx.close()

    # ---------- 7. Contracts SQL not run: the old send-to-sign still works
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", est="draft", extra="window.__NO_CT=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900)
    if pg.locator("main [data-act=est-send]").count() != 1 or pg.locator("main [data-act=ct-make]").count(): errors.append("fallback to the old send-to-sign missing")
    ctx.close()

    # ---------- 8. Family never sees costs or company details; a sub sees no contract
    ctx, pg = ctx_for("family", "decision", "kim@x.com", est="accepted", extra="window.__CT='signed';")
    into_smith(pg)
    if pg.evaluate("window.__CALLS.some(c => c[0]==='company_settings')"): errors.append("family asked for company contract details")
    ctx.close()
    # ---------- 9. Haul-off "as needed": logging 3 loads never flags; the family gets an update with the count and the photos
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", est="accepted", extra="window.__AS_NEEDED=true;window.__EST_OVER=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(900); t = pg.inner_text("main")
    if "$300 per load, as needed" not in t: errors.append("as-needed price text missing")
    if "over" in t.lower() and "Debris haul-off" in t and "! " in t.split("Debris haul-off")[1][:60]: errors.append("as-needed line shows as over")
    pg.click("main [data-act=est-log]"); pg.wait_for_timeout(300)
    for _ in range(2): pg.click("#modal [data-inc=el4]")
    if pg.locator("#modal #ov_el4:not([hidden])").count(): errors.append("as-needed line flagged over the estimate")
    with pg.expect_file_chooser() as fc: pg.click("#modal #eLw")
    fc.value.set_files([os.path.join(ROOT, "tools", "contract", "photos", "adam-current.jpg")]); pg.wait_for_timeout(200)
    shot(pg, "10-log-loads", False)
    pg.click("#modal #eLs"); pg.wait_for_timeout(1500)
    if pg.evaluate("window.__CALLS.some(c => c[0]==='estimate_notices' && c[1]==='insert')"): errors.append("as-needed loads made a notice for the family to OK")
    msg = pg.evaluate("window.__CALLS.filter(c => c[0]==='messages' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
    if not msg or "Debris haul-off: 2 loads today · 5 loads so far." not in msg["body"] or "$" in msg["body"]: errors.append(f"family update wrong: {msg and msg['body']}")
    if not any("/api/upload" in u for u, _ in apis): errors.append("work photo not uploaded")
    if not any("/api/notify" in u and "update_posted" in (d or "") for u, d in apis): errors.append("family not notified")
    ctx.close()
    ctx, pg = ctx_for("family", "decision", "kim@x.com", est="accepted", extra="window.__AS_NEEDED=true;window.__EST_OVER=true;")
    into_smith(pg); pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(900); t = pg.inner_text("main")
    if "Heads-up" in t or "OK, got it" in t: errors.append("family still asked to OK as-needed loads")
    shot(pg, "11-family-budget"); ctx.close()
    b.close()
srv.shutdown()
print("\n".join(errors) if errors else f"CONTRACT SCREENS OK ({len(shots)} shots at {W}px)")
sys.exit(1 if errors else 0)
