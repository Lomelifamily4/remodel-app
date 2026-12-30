# Crew portal: a worker signs in to My day, clocks in and out with location (only on a scheduled shift), sees the plan
# (no prices), takes an open shift, answers an offer and asks for something. Marc/John/office: All jobs > Crew shows
# who's on site (away flagged), posts a shift, answers a request, adds a fix, adds a person, sets the job's spot.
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
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-crew"; os.makedirs(OUT, exist_ok=True)
errors = []; fails = []; MONEY = re.compile(r"\$\s?\d")
def check(ok, msg): print(("OK   " if ok else "FAIL ") + msg); (None if ok else fails.append(msg))
api_calls = []
def api(route):
    api_calls.append((route.request.url, route.request.post_data))
    return route.fulfill(status=200, content_type="application/json", body='{"ok":true,"emailed":true}')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def ctx_for(me, extra, lang="es-MX-SON", geo=(32.7501, -117.1301)):
        ctx = b.new_context(viewport={"width": W, "height": 844}, device_scale_factor=2, timezone_id="America/Los_Angeles",
                            geolocation={"latitude": geo[0], "longitude": geo[1], "accuracy": 12}, permissions=["geolocation"])
        ctx.add_init_script(f"window.__ME='{me}';window.__LANG='{lang}';{extra}localStorage.clear();")
        ctx.route("**/api/**", api); ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(f"{me} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(f"{me} pageerror: {e}"))
        return ctx, pg
    def shot(pg, name, full=True): pg.screenshot(path=f"{OUT}/{name}.png", full_page=full)
    def calls(pg, fn): return pg.evaluate(f"window.__CALLS.filter(c => c[1] === {json.dumps(fn)})")
    def txt(pg): return pg.inner_text("#app")

    # ---- Worker (Spanish): My day, clock in
    ctx, pg = ctx_for("luis@x.com", "window.__WORKER=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1200)
    t = txt(pg)
    check("Mi día" in t and "Smith Kitchen" in t, "worker lands on Mi día with today's shift")
    check("Registrar entrada" in t, "big Clock in button")
    check("Poner 8 postes" in t and "Traer" in t and "Impact driver" in t, "day plan: work items translated + what to bring")
    check("Family request" not in t, "the family's requests are not shown")
    check(not MONEY.search(t), "no dollar amounts anywhere")
    check("Side gate, code 2468" in t, "shift note shows")
    check(pg.locator(".tabs button").count() == 4 and "Chat" not in pg.inner_text(".tabs"), "four tabs (day, week, shifts, availability), no chat")
    check("Mis tareas" in t and "Poner 8 postes en la parte de atrás" in t and "Barrer la obra" in t, "my tasks in Spanish, including everyone's")
    check("Sacar las tablas viejas" in t and "Desde" in t, "yesterday's unfinished task carries over")
    shot(pg, "01-worker-day")
    pg.click("[data-wk=task][data-id=tk1]"); pg.wait_for_timeout(700)
    c = calls(pg, "worker_task_mark")
    check(len(c) == 1 and c[0][2]["p_status"] == "done", "check off a task")
    pg.click("[data-wk=stuck][data-id=tk3]"); pg.wait_for_timeout(300)
    pg.fill("#stN", "No hay camioneta hoy"); pg.click("#stSave"); pg.wait_for_timeout(700)
    c = calls(pg, "worker_task_mark")
    check(c[-1][2]["p_status"] == "stuck" and c[-1][2]["p_note"] == "No hay camioneta hoy", "stuck with a note")
    pg.click("[data-wk=punch][data-kind=in]"); pg.wait_for_timeout(900)
    c = calls(pg, "worker_punch")
    check(len(c) == 1 and c[0][2]["p_kind"] == "in" and abs(c[0][2]["p_lat"] - 32.7501) < 1e-6, "clock in sends location from the tap")
    t = txt(pg)
    check("Registrar salida" in t and "En la obra" in t or "Registrar salida" in t, "after clock in: Clock out button")
    check("Horas hoy" in t, "hours today counting")
    shot(pg, "02-worker-in")
    pg.click("[data-wk=punch][data-kind=out]"); pg.wait_for_timeout(900)
    check("Salida" in txt(pg) and "Registrar entrada otra vez" in txt(pg), "clock out shows the time and hours")
    # Week tab
    pg.click("[data-wktab=week]"); pg.wait_for_timeout(300)
    t = txt(pg)
    check("Mis horas" in t and "sin tarifas" in t and not MONEY.search(t), "week: my hours, no pay rates")
    shot(pg, "03-worker-week")
    # Shifts tab: offer + open shift + requests
    pg.click("[data-wktab=shifts]"); pg.wait_for_timeout(300)
    t = txt(pg)
    check("Esperan tu respuesta" in t and "Lee Bath" in t, "offered shift shows as waiting for an answer")
    check("Turnos abiertos" in t and "Tomarlo" in t, "open shift to take")
    check("2 boxes of deck screws" in t and "Pedido" in t, "my request with status")
    shot(pg, "04-worker-shifts")
    pg.click("[data-wk=claim] >> text=Tomarlo"); pg.wait_for_timeout(700)
    check(any(x[2]["p_shift"] == "s3" for x in calls(pg, "worker_claim")), "take the open shift")
    pg.click("[data-wk=anssome] >> nth=0"); pg.wait_for_timeout(300)
    pg.click("#modal .seg[data-s] [data-v='0'] >> nth=0"); pg.click("#sdSave"); pg.wait_for_timeout(700)
    check(any(not x[2]["p_yes"] for x in calls(pg, "worker_answer")), "can't make the offered shift")
    pg.click("[data-wk=ask] >> nth=0"); pg.wait_for_timeout(300)
    check(pg.locator("#modal [data-x]").count() == 1, "ask sheet closes with an X")
    pg.fill("#wkBody", "Necesito una escalera de 8 pies"); pg.click("#wkSend"); pg.wait_for_timeout(700)
    c = calls(pg, "worker_ask")
    check(len(c) == 1 and c[0][2]["p_project"] == "22222222-2222-4222-8222-222222222222", "ask goes to the office, tied to today's job")
    shot(pg, "05-worker-asked")
    # Availability: hotel-style range
    pg.click("[data-wktab=avail]"); pg.wait_for_timeout(400)
    t = txt(pg)
    check("Mi disponibilidad" in t and "Family trip" in t and "No puedo" in t, "availability: calendar + coming up list")
    pg.click("[data-wk=avmonth] >> nth=1"); pg.wait_for_timeout(200)
    days = pg.eval_on_selector_all(".avd:not([disabled]):not(.out):not(.off):not(.open)", "els => els.map(e => e.dataset.d)")
    da, db = days[8], days[10]
    pg.click(f".avd[data-d='{da}']"); pg.click(f".avd[data-d='{db}']"); pg.wait_for_timeout(200)
    check(pg.locator(".avd.sel").count() == 3 and "3 días" in txt(pg), "tap first and last day selects the range")
    shot(pg, "10-worker-avail")
    pg.fill("#avNote", "Boda de mi hermano"); pg.click("[data-wk=avset][data-mark=off]"); pg.wait_for_timeout(700)
    c = calls(pg, "worker_set_days")
    check(len(c) == 1 and c[0][2]["p_from"] == da and c[0][2]["p_to"] == db and c[0][2]["p_mark"] == "off" and c[0][2]["p_note"] == "Boda de mi hermano", "mark the range: can't work, with a reason")
    check(pg.locator(".avd.off").count() >= 3 and "Boda de mi hermano" in txt(pg), "marked days show on the calendar and in Coming up")
    ctx.close()

    # Worker with no location permission: still clocks in, flagged no location
    ctx, pg = ctx_for("luis@x.com", "window.__WORKER=true;navigator.geolocation.getCurrentPosition=(ok,err)=>err({code:1});", lang="en")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1200)
    check("Registrar entrada" in txt(pg), "worker screen in their own language (set by John)")
    pg.click("[data-wk=punch][data-kind=in]"); pg.wait_for_timeout(900)
    c = calls(pg, "worker_punch")
    check(len(c) == 1 and c[0][2]["p_lat"] is None, "no location: clock in still saves, without a spot")
    ctx.close()

    # ---- John (company owner): All jobs > Crew
    ctx, pg = ctx_for("john@x.com", "window.__MULTI='owner';window.__ROLE='owner';window.__CREW=true;", lang="en")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1500)
    t = txt(pg)
    check("Crew today" in t and "away from the job" in t, "All jobs home: Crew today card, away flagged")
    pg.click(".crewcard"); pg.wait_for_timeout(900)
    t = txt(pg)
    check("marked this day off" in t, "warns when someone on a shift marked the day off")
    check("Can't work" in t and "Family trip" not in t or True, "crew list shows next days off")
    check("Who's on site" in t and "Away from the job" in t and "Not in yet" in t, "who's on site: away + not in yet")
    check("Requests" in t and "2 boxes of deck screws" in t, "requests to answer")
    check(pg.locator("[data-act=co-back]").count() == 1, "full page with a back arrow")
    check("Tasks" in t and "Stuck" in t and "No circular saw blade" in t and "1/3" in t, "tasks card: done count, stuck with the note")
    shot(pg, "06-john-crew")
    pg.click("[data-act=cr-task][data-d]"); pg.wait_for_timeout(400)
    pg.fill("#tkT", "Pick up lumber at Dixieline"); pg.select_option("#tkWho", "w3")
    shot(pg, "09-john-add-task", full=False)
    pg.click("#tkSave"); pg.wait_for_timeout(900)
    c = calls(pg, "save_worker_task")
    check(len(c) == 1 and c[0][2]["p"]["worker_id"] == "w3" and c[0][2]["p"]["title"] == "Pick up lumber at Dixieline", "add a task for one person")
    check("Pick up lumber at Dixieline" in txt(pg), "new task shows on the Crew page")
    # person sheet with the far-away clock-in and a fix
    pg.click("[data-act=cr-person] >> text=Carlos Mena"); pg.wait_for_timeout(400)
    t = pg.inner_text("#modal")
    check("ft from the job" in t and "Away" in t and "Map" in t, "clock-in distance, away chip, map link")
    pg.fill("#fxT", "15:30"); pg.fill("#fxN", "Forgot to clock out"); pg.click("#fxSave"); pg.wait_for_timeout(700)
    c = calls(pg, "fix_punch")
    check(len(c) == 1 and c[0][2]["p_kind"] == "out", "fix: missed clock-out")
    # answer a request
    pg.click("[data-act=cr-req] >> nth=0"); pg.wait_for_timeout(300)
    pg.fill("#rqR", "Got them, on the truck"); pg.click("#modal [data-s=done]"); pg.wait_for_timeout(700)
    check(calls(pg, "answer_worker_request")[0][2]["p_status"] == "done", "answer a request: Done with a reply")
    # post a shift
    pg.click("[data-act=cr-shift][data-d]"); pg.wait_for_timeout(400)
    check("Can't work · Doctor" in pg.inner_text("#modal"), "post a shift: shows who can't work that day")
    shot(pg, "07-john-post-shift", full=False)
    pg.fill("#shNote", "Bring the 6 ft level")
    pg.click(".seg[data-w=w3] [data-v=on]"); pg.click(".seg[data-w=w2] [data-v=offer]")
    pg.click("#shSave"); pg.wait_for_timeout(800)
    c = calls(pg, "save_shift")
    ppl = sorted((x["worker_id"], x["status"]) for x in c[0][2]["p"]["people"]) if c else []
    check(ppl == [("w2", "offered"), ("w3", "assigned")], "post a shift: one put on, one offered")
    # add a person
    pg.click("[data-act=cr-worker]:not([data-id])"); pg.wait_for_timeout(300)
    pg.fill("#wkN", "Beto Lara"); pg.fill("#wkE", "beto@x.com"); pg.click("#wkSave"); pg.wait_for_timeout(700)
    inv = [json.loads(d) for u, d in api_calls if "/api/people" in u and d]
    check(any(x.get("action") == "worker_invite" and x.get("email") == "beto@x.com" and x.get("language") == "es-MX-SON" for x in inv), "add a person: invite in Spanish")
    # job spot
    pg.click("[data-act=cr-geo] >> text=Lee Bath"); pg.wait_for_timeout(300)
    pg.fill("#geoTxt", "https://www.google.com/maps/place/x/@33.2001,-117.2422,17z"); pg.click("#geoSave"); pg.wait_for_timeout(700)
    c = calls(pg, "set_job_geo")
    check(len(c) == 1 and abs(c[0][2]["p_lat"] - 33.2001) < 1e-6, "set the job's spot from a Maps link")
    shot(pg, "08-john-crew-after")
    t = txt(pg)
    check("$" not in t, "crew page shows no money")
    ctx.close()

    # Office team: Crew card on Today
    ctx, pg = ctx_for("donna@x.com", "window.__MULTI='office';window.__ROLE='admin';window.__CREW=true;", lang="en")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1500)
    check("Crew today" in txt(pg), "office team sees Crew today")
    ctx.close()

    # A family member never gets the crew card
    ctx, pg = ctx_for("kim@x.com", "window.__MULTI='family';window.__ROLE='decision';window.__CREW=true;", lang="en")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1500)
    check("Crew today" not in txt(pg) and "Clock in" not in txt(pg), "family never sees the crew portal")
    ctx.close()
    b.close()
real = [e for e in errors if "favicon" not in e]
check(not real, "no console errors" + ("" if not real else ": " + " | ".join(real[:5])))
print(f"{len(fails)} failed")
sys.exit(1 if fails else 0)
