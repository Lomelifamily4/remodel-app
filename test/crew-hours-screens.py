# Crew hours (2026-12-21): Days by phase (add, fix, move, take off), Week grid you can tap, People, Insights,
# crew pay (overtime alerts off by default, flat day rate), payroll download. Leads: hours only. Family and subs: nothing.
import sys, os, json, csv, io, threading, http.server, functools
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
PORT = int(os.environ.get("PORT", "8803"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-hrs"; os.makedirs(OUT, exist_ok=True)
errors = []; shots = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def page_for(role, me, lang, extra=""):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="America/Los_Angeles", accept_downloads=True)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';window.__HRS=true;window.__HRS_PHASES=true;{extra}window.open=()=>({{}});localStorage.clear();")
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(f"{role} pageerror: {e}"))
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
        return ctx, pg
    def shot(pg, name): f = f"{OUT}/{name}.png"; pg.screenshot(path=f, full_page=True); shots.append(f)
    def day(pg, n): return pg.evaluate(f"(()=>{{const d=new Date();d.setDate(d.getDate()+({n}));return d.toLocaleDateString('en-CA')}})()")
    def logs(pg): return pg.evaluate("window.__CALLS.filter(c=>c[1]==='log_crew_day').map(c=>c[2])")
    def view(pg, v): pg.click(f"main [data-act=hrs-view][data-v={v}]"); pg.wait_for_timeout(400)
    def open_hours(pg):
        pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(800)
        tile = pg.locator("main .otile[data-go=crewhours]")
        if tile.count() != 1: errors.append("Office has no Crew hours tile"); pg.goto(f"http://127.0.0.1:{PORT}/#crewhours")
        else: tile.click()
        pg.wait_for_timeout(700)

    # ---------- Owner, hourly, overtime alerts off (the default)
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en")
    open_hours(pg)
    t = pg.inner_text("main")
    for want in ["Days", "Week", "People", "Insights", "+ Add hours", "Phase 2: Backyard", "Phase 1: Demo", "overtime alerts off", "work days have no hours", "Deck labor"]:
        if want not in t: errors.append(f"days view missing {want!r}")
    if "over 8 h" in t: errors.append("overtime marked while alerts are off")
    if "$" not in t: errors.append("owner sees no labor cost")
    if pg.locator("main [data-act=hrs-open]").count() != 1: errors.append("closed Phase 1 isn't folded")
    shot(pg, "1-owner-days")
    # Add hours: Deck labor (scheduled, no work days), 8 h for Luis, two days at once
    pg.click("main [data-act=hrs-add]"); pg.wait_for_timeout(400)
    pg.fill("#modal #hD", day(pg, -3)); pg.dispatch_event("#modal #hD", "change")
    pg.select_option("#modal #hW", "act-deck")
    pg.click("#modal [data-q='8'][data-i='0']")
    if "Phase 2: Backyard" not in pg.inner_text("#modal #hPh"): errors.append("add sheet doesn't say which phase")
    chips = pg.locator("#modal #hX [data-xd]")
    if chips.count() < 1: errors.append(f"only {chips.count()} other-day chips")
    other = None
    for i in range(chips.count()):
        x = chips.nth(i).get_attribute("data-xd")
        if x != day(pg, -3) and x > day(pg, -5) and x < day(pg, 0): other = x; chips.nth(i).click(); break
    pg.wait_for_timeout(200)
    tot = pg.inner_text("#modal #hTot")
    if other and ("2 days" not in tot or "16 h" not in tot): errors.append(f"totals line {tot!r}")
    if "labor $" not in tot: errors.append("owner sees no labor in totals")
    shot(pg, "2-add-two-days")
    pg.click("#modal #save"); pg.wait_for_timeout(900)
    L = logs(pg)
    if len(L) != (2 if other else 1) or any(c["p_activity"] != "act-deck" or c["p_entries"][0]["hours"] != 8 for c in L): errors.append(f"add calls {L}")
    # Fix: Luis's 9.5 h day (2 days ago) becomes 8 h and moves to Deck labor 4 days ago (old day kept at 0)
    pg.evaluate("window.__CALLS.length=0")
    pg.click("main [data-act=hrs-edit][data-id=clh1]"); pg.wait_for_timeout(400)
    if "Fix hours" not in pg.inner_text("#modal"): errors.append("edit sheet title")
    pg.fill("#modal .hr[data-id=cw1]", "8"); pg.fill("#modal #hD", day(pg, -4)); pg.dispatch_event("#modal #hD", "change"); pg.select_option("#modal #hW", "act-deck")
    pg.click("#modal #save"); pg.wait_for_timeout(900)
    L = logs(pg)
    if len(L) != 2 or L[0]["p_day"] != day(pg, -4) or L[0]["p_activity"] != "act-deck" or L[1]["p_activity"] == "act-deck" or L[1]["p_entries"] != []: errors.append(f"move calls {L}")
    t = pg.inner_text("main")
    if "9.5" in t: errors.append("old 9.5 h day still listed after the move")
    # Take hours off (0 hours, row kept)
    pg.evaluate("window.__CALLS.length=0")
    ed = pg.locator("main [data-act=hrs-edit]").first; ed.click(); pg.wait_for_timeout(400)
    pg.click("#modal #hOff"); pg.wait_for_timeout(800)
    L = logs(pg)
    if len(L) != 1 or L[0]["p_entries"] != []: errors.append(f"take off calls {L}")
    # Closed phase: owner can open it and fix, with the warning
    pg.click("main [data-act=hrs-open]"); pg.wait_for_timeout(400)
    cl = pg.locator("main [data-act=hrs-edit][data-id=clh2]")
    if cl.count() != 1: errors.append("owner can't fix a closed-phase day")
    else:
        cl.click(); pg.wait_for_timeout(400)
        if "This phase is closed" not in pg.inner_text("#modal"): errors.append("no closed-phase warning")
        if pg.locator("#modal #save").is_disabled(): errors.append("owner blocked on closed phase")
        shot(pg, "3-closed-phase-fix")
    # Week: grid, tap a day, payroll without overtime columns
    pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.reload(); pg.wait_for_timeout(1300)
    view(pg, "week")
    t = pg.inner_text("main")
    for want in ["Week of", "Total hours", "Download this week (CSV)", "Tap a number"]:
        if want not in t: errors.append(f"week view missing {want!r}")
    if "!" in pg.inner_text("main .hrsgrid"): errors.append("week grid flags overtime while alerts are off")
    pg.locator("main .hrshead [data-act=hrs-day]").first.click(); pg.wait_for_timeout(400)
    if pg.locator("#modal").count() != 1: errors.append("tapping a week cell opens nothing")
    shot(pg, "4-week-tap")
    pg.reload(); pg.wait_for_timeout(1300); view(pg, "week")
    pg.click("main [data-act=hrs-range]"); pg.wait_for_timeout(300)
    pg.fill("#modal #prF", day(pg, -20)); pg.fill("#modal #prT", day(pg, 0))
    with pg.expect_download() as dl: pg.click("#modal #prGo")
    rows = list(csv.reader(io.StringIO(open(dl.value.path()).read())))
    if rows[0] != ["employee", "date", "day", "week_of", "job", "work", "hours"]: errors.append(f"csv header {rows[0]}")
    th = [r for r in rows if r and r[0] == "employee" and len(r) != 7]
    if not th or th[0] != ["employee", "total_hours", "days_worked"]: errors.append(f"totals header without overtime {th}")
    pg.wait_for_timeout(600)
    if not pg.evaluate("window.__CALLS.some(c=>c[0]==='crew_logs' && c[1]==='update' && c[2] && c[2].exported_at)"): errors.append("payroll download didn't mark days as sent")
    # People and Insights
    view(pg, "people")
    if "Luis" not in pg.inner_text("main") or "today's rate" not in pg.inner_text("main"): errors.append("people view")
    pg.locator("main [data-act=hrs-person]").first.click(); pg.wait_for_timeout(400)
    if "Download their hours" not in pg.inner_text("#modal"): errors.append("person sheet has no download")
    shot(pg, "5-person")
    pg.reload(); pg.wait_for_timeout(1300); view(pg, "insights")
    t = pg.inner_text("main")
    for want in ["This job", "Cost per crew day", "Average crew", "Needs a look"]:
        if want not in t: errors.append(f"insights missing {want!r}")
    shot(pg, "6-insights")
    # Crew & rates points to Crew hours
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(700)
    pg.evaluate("document.querySelector('[data-act=crew-rates]') && document.querySelector('[data-act=crew-rates]').click()"); pg.wait_for_timeout(400)
    if pg.locator("#modal").count():
        mt = pg.inner_text("#modal")
        if "Crew hours" not in mt or "$/h" not in mt: errors.append(f"crew & rates pointer/label missing")
        shot(pg, "7-crew-rates")
    # Crew pay: turn on overtime alerts and a flat day rate
    pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.reload(); pg.wait_for_timeout(1300)
    pg.click("main [data-act=crew-pay]"); pg.wait_for_timeout(400)
    if "Not legal advice" not in pg.inner_text("#modal"): errors.append("no overtime heads-up")
    pg.click("#modal [data-pay=day]"); pg.check("#modal #cpOt"); shot(pg, "8-crew-pay")
    pg.click("#modal #save"); pg.wait_for_timeout(900)
    if "flat day rate" not in pg.inner_text("main") or "overtime alerts on" not in pg.inner_text("main"): errors.append("crew pay not saved")
    ctx.close()

    # ---------- Owner with overtime alerts on: marks, CSV columns
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en", "window.__CREWPAY={overtime:true,pay:'hour'};")
    pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.wait_for_timeout(900)
    if "over 8 h" not in pg.inner_text("main"): errors.append("9.5 h day not marked with alerts on")
    view(pg, "week")
    for _ in range(3):
        if "9.5" in pg.inner_text("main .hrsgrid"): break
        pg.click("main [data-act=hrs-week] >> nth=0"); pg.wait_for_timeout(250)
    if "!" not in pg.inner_text("main .hrsgrid"): errors.append("week grid doesn't flag 9.5 h with alerts on")
    pg.click("main [data-act=hrs-range]"); pg.wait_for_timeout(300); pg.fill("#modal #prF", day(pg, -20)); pg.fill("#modal #prT", day(pg, 0))
    with pg.expect_download() as dl: pg.click("#modal #prGo")
    rows = list(csv.reader(io.StringIO(open(dl.value.path()).read())))
    tot = {r[0]: r for r in rows if r and len(r) == 5}
    if tot.get("Luis", [0, 0, 0, "0"])[3] != "1": errors.append(f"Luis day over 8 not counted: {tot.get('Luis')}")
    ctx.close()

    # ---------- Owner on a day-rate job: Crew & rates asks $/day
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en", "window.__CREWPAY={overtime:false,pay:'day'};")
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(800)
    pg.evaluate("document.querySelector('[data-act=crew-rates]') && document.querySelector('[data-act=crew-rates]').click()"); pg.wait_for_timeout(400)
    if pg.locator("#modal").count() and "$/day" not in pg.inner_text("#modal"): errors.append("day-rate job still asks $/h")
    ctx.close()

    # ---------- Duplicates: same person, same day, two work items
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en", "window.__HRS_DUP=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.wait_for_timeout(900)
    t = pg.inner_text("main")
    if "look like duplicates" not in t or "Possible duplicate: Luis" not in t: errors.append("existing duplicate not flagged")
    shot(pg, "10-dup-flag")
    pg.evaluate("window.__CALLS.length=0")
    pg.click("main [data-act=hrs-edit][data-id=cld]"); pg.wait_for_timeout(400)
    if "Possible duplicate" not in pg.inner_text("#modal #hDup"): errors.append("hours sheet doesn't warn about the duplicate")
    if not pg.locator("#modal #save").is_disabled(): errors.append("save allowed before picking what to do with the duplicate")
    pg.click("#modal [data-dup=move]"); pg.wait_for_timeout(200)
    if pg.locator("#modal #save").is_disabled(): errors.append("save still blocked after choosing Replace")
    shot(pg, "11-dup-sheet")
    pg.click("#modal #save"); pg.wait_for_timeout(900)
    L = logs(pg)
    if len(L) != 2 or L[1]["p_entries"] != [] or L[1]["p_activity"] == "act-deck": errors.append(f"replace calls {L}")
    if "Possible duplicate" in pg.inner_text("main"): errors.append("duplicate still flagged after Replace")
    # Split on purpose keeps both
    ctx.close()
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en", "window.__HRS_DUP=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.wait_for_timeout(900); pg.evaluate("window.__CALLS.length=0")
    pg.click("main [data-act=hrs-edit][data-id=cld]"); pg.wait_for_timeout(400)
    pg.click("#modal [data-dup=split]"); pg.click("#modal #save"); pg.wait_for_timeout(900)
    if len(logs(pg)) != 1: errors.append(f"split touched the other entry {logs(pg)}")
    ctx.close()

    # ---------- Remove work made twice: Deck labor's hours move to Downstairs painting, then it's archived
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en", "window.__HRS_DUP=true;")
    found = False
    for h in ["#schedule", "timeline"]:
        if h == "timeline": pg.click("main >> text=Timeline"); pg.wait_for_timeout(600)
        else: pg.goto(f"http://127.0.0.1:{PORT}/{h}"); pg.wait_for_timeout(800)
        el = pg.locator("[data-act=activity][data-id=act-deck]")
        if el.count(): el.first.click(); found = True; break
    if not found: errors.append("can't open Deck labor from the schedule: " + str(pg.evaluate("[...document.querySelectorAll('[data-act=activity]')].map(e=>e.dataset.id)")) + " " + pg.inner_text("main")[:300].replace("\n"," | "))
    else:
        pg.wait_for_timeout(400)
        if pg.locator("#modal #aRm").count() != 1: errors.append("no Remove this work button")
        else:
            pg.click("#modal #aRm"); pg.wait_for_timeout(400)
            mt = pg.inner_text("#modal")
            if "1 receipt" not in mt or "never removed" not in mt: errors.append(f"remove sheet doesn't protect the receipt: {mt[:300]}")
            if "Tied to this work" not in mt or "crew hours" not in mt: errors.append(f"remove sheet doesn't list ties: {mt[:200]}")
            if pg.locator("#modal #wrTo").count() != 1: errors.append("no 'move its hours to' choice")
            shot(pg, "12-remove-work")
            pg.evaluate("window.__CALLS.length=0")
            pg.click("#modal #wrY"); pg.wait_for_timeout(900)
            C = pg.evaluate("window.__CALLS")
            if not any(c[0] == "activities" and c[1] == "update" and c[2].get("archived_at") for c in C): errors.append("work not archived")
            if any(c[1] == "delete" for c in C): errors.append("something was deleted")
            tgt = pg.evaluate("document.querySelector('#modal #wrTo') ? document.querySelector('#modal #wrTo').value : ''")
            if not any(c[0] == "costs" and c[1] == "update" and "activity_id" in c[2] and c[2]["activity_id"] for c in C): errors.append(f"receipt didn't move to the kept work {[c for c in C if c[0]=='costs']}")
            L = [c[2] for c in C if c[1] == "log_crew_day"]
            if not any(x["p_activity"] == "act-deck" and x["p_entries"] == [] for x in L): errors.append(f"removed work's hours not taken off {L}")
    ctx.close()

    # ---------- Today's work with no crew day: the crew buttons start one (2026-12-22); Set crew times for the rest of its days
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en")
    pg.goto(f"http://127.0.0.1:{PORT}/#home"); pg.wait_for_timeout(900)
    t = pg.inner_text("main")
    if "For today's work" not in t: errors.append("home doesn't offer the crew buttons for today's work")
    q = pg.locator("main [data-act=quick][data-k=arrived]")
    if q.count() != 1 or not (q.get_attribute("data-id") or "").startswith("new:"): errors.append(f"Arrived isn't tied to today's work: {q.get_attribute('data-id') if q.count() else None}")
    shot(pg, "13-today-work")
    pg.evaluate("window.__CALLS.length=0")
    q.click(); pg.wait_for_timeout(1200)
    C = pg.evaluate("window.__CALLS")
    vis = [c for c in C if c[0] == "visits" and c[1] == "insert"]
    pub = [c for c in C if c[1] == "publish_visit_version"]
    upd = [c for c in C if c[0] == "visits" and c[1] == "update" and (c[2] or {}).get("crew_status") == "arrived"]
    if not vis or not pub or not upd: errors.append(f"Arrived didn't make today's crew day: insert {len(vis)} publish {len(pub)} status {len(upd)}")
    elif pub[0][2].get("p_date") != day(pg, 0) or pub[0][2].get("p_needs_access"): errors.append(f"crew day wrong {pub[0][2]}")
    # Set crew times for the rest of Deck labor
    pg.reload(); pg.wait_for_timeout(1300)
    found = False
    for h in ["#schedule", "timeline"]:
        if h == "timeline": pg.click("main >> text=Timeline"); pg.wait_for_timeout(600)
        else: pg.goto(f"http://127.0.0.1:{PORT}/{h}"); pg.wait_for_timeout(800)
        el = pg.locator("[data-act=activity][data-id=act-deck]")
        if el.count(): el.first.click(); found = True; break
    if found:
        pg.wait_for_timeout(400)
        if pg.locator("#modal #aDays").count() != 1: errors.append("no Set crew times button")
        else:
            pg.click("#modal #aDays"); pg.wait_for_timeout(300)
            # 2026-12-30: Hours and crew for each day. Days without a crew day start as No crew; pick one as Standard.
            if pg.locator("#modal #dhRows .dhrow.off").count() < 1: errors.append("hours sheet doesn't list the work's other days")
            else: pg.locator("#modal #dhRows .dhrow.off .dhm").first.select_option("std"); pg.wait_for_timeout(200)
            shot(pg, "14-set-times")
            pg.evaluate("window.__CALLS.length=0"); pg.click("#modal #whSave"); pg.wait_for_timeout(1200)
            n = len([c for c in pg.evaluate("window.__CALLS") if c[1] == "publish_visit_version"])
            if n < 1: errors.append("Set crew times made no crew days")
    ctx.close()

    # ---------- Lead in Spanish: hours only, can't touch a closed phase
    ctx, pg = page_for("lead", "ramon@x.com", "es-MX-SON")
    pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.wait_for_timeout(900)
    t = pg.inner_text("main")
    for want in ["Agregar horas", "Días", "Semana", "Personas"]:
        if want not in t: errors.append(f"lead (es) missing {want!r}")
    if pg.locator("main [data-act=crew-pay]").count(): errors.append("lead can change crew pay")
    pg.click("main [data-act=hrs-add]"); pg.wait_for_timeout(400)
    pg.fill("#modal #hD", day(pg, -7)); pg.dispatch_event("#modal #hD", "change")
    if not pg.locator("#modal #save").is_disabled(): errors.append("lead can save hours on a closed phase")
    shot(pg, "9-lead-es")
    ctx.close()

    # ---------- Family and sub: nothing
    for role, me in [("decision", "annabel@x.com"), ("sub", "omar@x.com")]:
        ctx, pg = page_for(role, me, "en")
        pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.wait_for_timeout(900)
        t = pg.inner_text("main")
        if "Add hours" in t or "Payroll" in t or "Luis" in t: errors.append(f"{role} sees crew hours")
        ctx.close()
    b.close()
errors = [e for e in errors if "accounts.google" not in e and "ERR_" not in e]
if errors: print("\n".join(errors)); sys.exit(1)
print(f"CREW HOURS SCREENS OK ({len(shots)} shots)")
