# Add work with hours each day + crew (2026-12-30): per-day Standard / Same as day before / Custom / No crew, crew picked
# and asked to confirm, crew answers on the schedule, remove days from the schedule; workers confirm all days or pick
# the days they can't work, and can change their answer.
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
PORT = int(os.environ.get("PORT", "8797"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-aw"; os.makedirs(OUT, exist_ok=True)
errors = []; fails = []; api_calls = []
def check(ok, msg): print(("OK   " if ok else "FAIL ") + msg); (None if ok else fails.append(msg))
def api(route):
    api_calls.append((route.request.url, route.request.post_data))
    return route.fulfill(status=200, content_type="application/json", body='{"ok":true}')
P2 = "22222222-2222-4222-8222-222222222222"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def ctx_for(me, extra, lang="en"):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="America/Los_Angeles")
        ctx.add_init_script(f"window.__ME='{me}';window.__LANG='{lang}';{extra}localStorage.clear();")
        ctx.route("**/api/**", api); ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(f"{me} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(f"{me} pageerror: {e}"))
        return ctx, pg
    def calls(pg, fn): return pg.evaluate(f"window.__CALLS.filter(c => c[0] === 'rpc' && c[1] === {json.dumps(fn)})")
    def tcalls(pg, table, op): return pg.evaluate(f"window.__CALLS.filter(c => c[0] === {json.dumps(table)} && c[1] === {json.dumps(op)})")
    def txt(pg): return pg.inner_text("#app")

    # ---- Marc on the Smith job
    ctx, pg = ctx_for("marc@masonpacificconstruction.com", "window.__MULTI='owner';window.__ROLE='owner';window.__CREW=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1400)
    pg.click(f"[data-job='{P2}'] >> nth=0"); pg.wait_for_timeout(1200)
    pg.click(".tabs [data-tab=schedule]"); pg.wait_for_timeout(1200)
    t = txt(pg)
    check("Crew 7 AM – 12 PM" in t or "Crew 7:00 AM – 12:00 PM" in t, "schedule shows the real crew hours (start – end), not the arrival window")
    check("✓ Luis" in t and "✓ Carlos" in t, "crew answers show on the schedule")
    pg.screenshot(path=f"{OUT}/01-schedule.png", full_page=True)
    # Add work
    pg.click("[data-act=add-activity]"); pg.wait_for_timeout(700)
    m = "#modal"
    pg.fill("#aTitle", "Demo back yard monolith")
    import datetime
    pt = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-8))).date()
    d0 = pt + datetime.timedelta(days=1)
    while d0.weekday() >= 5: d0 += datetime.timedelta(days=1)   # start on a weekday
    d3 = pt + datetime.timedelta(days=8)
    pg.fill("#aStart", d0.isoformat()); pg.dispatch_event("#aStart", "change")
    pg.fill("#aEnd", d3.isoformat()); pg.dispatch_event("#aEnd", "change"); pg.wait_for_timeout(300)
    rows = pg.locator("#dhRows .dhrow")
    n = rows.count()
    check(n >= 5, f"one row per day, Sundays skipped ({n})")
    first = pg.eval_on_selector("#dhRows .dhrow .dhm", "e => e.value"); second = pg.eval_on_selector_all("#dhRows .dhrow .dhm", "els => els.map(e => e.value)")[1]
    check(first == "std" and second == "prev", "first day Standard, the next Same as day before")
    # day 2 custom hours, day 3 no crew
    r2 = rows.nth(1); r2.locator(".dhf").fill("08:00"); r2.locator(".dhto").fill("12:00"); r2.locator(".dhto").dispatch_event("change"); pg.wait_for_timeout(200)
    check(pg.eval_on_selector_all("#dhRows .dhm", "els => els.map(e => e.value)")[1] == "custom", "typing a time makes that day Custom")
    third_mode = pg.eval_on_selector_all("#dhRows .dhm", "els => els.map(e => e.value)")[2]
    third_from = pg.eval_on_selector_all("#dhRows .dhrow", "els => els.map(e => (e.querySelector('.dhf')||{}).value)")[2]
    check(third_mode == "prev" and third_from == "08:00", "Same as day before follows the custom day")
    rows.nth(2).locator(".dhm").select_option("off"); pg.wait_for_timeout(200)
    # standard hours change
    pg.click("#dhStdBtn"); pg.fill("#dhSA", "07:00"); pg.fill("#dhSB", "15:30"); pg.click("#dhStdSave"); pg.wait_for_timeout(400)
    check(len(calls(pg, "set_job_hours")) == 1, "save this job's standard hours")
    t = pg.inner_text(m)
    check("Crew on this work" in t and "Can't work" in t, "crew picker shows who marked days off")
    pg.click(".cpc[value=w1]"); pg.click(".cpc[value=w3]")
    pg.screenshot(path=f"{OUT}/02-add-work.png", full_page=False)
    pg.evaluate("document.querySelector('#modal .body, #modal .sheet, #modal').scrollTop = 99999")
    pg.screenshot(path=f"{OUT}/03-add-work-crew.png", full_page=False)
    pg.click("#save"); pg.wait_for_timeout(1500)
    pubs = calls(pg, "publish_visit_version")
    check(len(pubs) == n - 1, f"one crew day per day except No crew ({len(pubs)} of {n})")
    check(pubs[0][2]["p_from"] == "07:00" and pubs[0][2]["p_until"] == "15:30" and pubs[0][2]["p_to"] is None, "day 1: standard hours as start–end")
    check(pubs[1][2]["p_from"] == "08:00" and pubs[1][2]["p_until"] == "12:00", "day 2: custom hours")
    ss = calls(pg, "save_shift")
    check(len(ss) == n - 1 and sorted(x["worker_id"] for x in ss[0][2]["p"]["people"]) == ["w1", "w3"] and all(x["status"] == "offered" for x in ss[0][2]["p"]["people"]), "each day gets a shift; picked crew asked to confirm")
    check(any("/api/crew-notify" in u for u, d in api_calls), "crew emails sent")
    # Edit existing work: hours and crew for each day
    pg.click("[data-go^='visit/'] >> nth=0"); pg.wait_for_timeout(600)
    pg.click("[data-act=activity]"); pg.wait_for_timeout(500)
    if pg.locator("#aDays").count():
        pg.click("#aDays"); pg.wait_for_timeout(600)
        check(pg.locator("#dhRows .dhrow").count() >= 1 and "Crew on this work" in pg.inner_text("#modal"), "existing work: Hours and crew for each day")
        check(pg.locator("#dhRows .dhrow.off").count() >= 1, "days without a crew day start as No crew (nothing added unless picked)")
        row = pg.locator("#dhRows .dhrow:not(.off)").first; row.locator(".dhto").fill("14:00"); row.locator(".dhto").dispatch_event("change")
        before = len(calls(pg, "publish_visit_version"))
        pg.screenshot(path=f"{OUT}/07-edit-hours.png", full_page=False)
        pg.click("#whSave"); pg.wait_for_timeout(1200)
        pubs2 = calls(pg, "publish_visit_version")[before:]
        check(len(pubs2) == 1 and pubs2[0][2]["p_until"] == "14:00" and pubs2[0][2]["p_note"] == "New hours", "changing a day's hours publishes the new hours")
    else:
        check(False, "work sheet has Hours and crew for each day")
    pg.click(".tabs [data-tab=schedule]"); pg.wait_for_timeout(600)
    # Remove days from the schedule
    pg.click("[data-act=sched-sel]"); pg.wait_for_timeout(400)
    pg.screenshot(path=f"{OUT}/04-remove-mode.png", full_page=True)
    pg.click("[data-act=sched-pick] >> nth=0"); pg.wait_for_timeout(200)
    check("1 day picked" in txt(pg), "pick days to remove")
    pg.click("[data-act=sched-remove]"); pg.wait_for_timeout(200)
    check("Tap again" in txt(pg), "remove asks for a second tap")
    pg.click("[data-act=sched-remove]"); pg.wait_for_timeout(1200)
    up = [c for c in tcalls(pg, "visits", "update") if (c[2] or {}).get("crew_status") == "canceled"]
    check(len(up) == 1, "the day is canceled (not deleted)")
    check("Show removed days" in txt(pg) or "Removed" not in txt(pg), "removed days are hidden from the schedule")
    ctx.close()

    # ---- Luis gets the offer (Spanish)
    ctx, pg = ctx_for("luis@x.com", "window.__WORKER=true;window.__CREW=true;window.__WK_OFFER=true;", lang="es-MX-SON")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
    t = txt(pg)
    check("Trabajo nuevo · confirma" in t.upper() or "TRABAJO NUEVO" in t.upper(), "confirm card on Mi día")
    check("Confirmo los 2 días" in t and "No puedo algunos días" in t, "confirm all or pick days")
    pg.screenshot(path=f"{OUT}/05-worker-confirm.png", full_page=True)
    pg.click(".confirmcard:has-text('Demo') [data-wk=anssome]"); pg.wait_for_timeout(300)
    pg.click(".seg[data-s=s6] [data-v='0']"); pg.click("#sdSave"); pg.wait_for_timeout(900)
    c = calls(pg, "worker_answer")
    check(sorted((x[2]["p_shift"], x[2]["p_yes"]) for x in c) == [("s5", True), ("s6", False)], "yes to day 1, can't work day 2")
    pg.click("[data-wktab=week]"); pg.wait_for_timeout(300)
    t = txt(pg)
    check("Cambiar: sí puedo" in t and "No puedo este día" in t, "week: change a no to yes, or a yes to no")
    pg.screenshot(path=f"{OUT}/06-worker-week.png", full_page=True)
    pg.click("[data-wk=ans][data-yes='1']"); pg.wait_for_timeout(700)
    check(calls(pg, "worker_answer")[-1][2] == {"p_shift": "s6", "p_yes": True}, "changed back to yes")
    ctx.close()
    b.close()
real = [e for e in errors if "favicon" not in e]
check(not real, "no console errors" + ("" if not real else ": " + " | ".join(real[:5])))
print(f"{len(fails)} failed"); sys.exit(1 if fails else 0)
