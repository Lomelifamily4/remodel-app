# Let's Get to Know You (2026-12-30): the team sends it into the family chat; each household member answers 9 quick screens
# (one at a time, progress, skip, save and come back, finish, change later); the team sees Office > Client preferences
# with a quick reference (differences between people shown), a summary per person, CSV export.
import sys, os, json, threading, http.server, functools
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
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-prefs"; os.makedirs(OUT, exist_ok=True)
errors = []; fails = []; api_calls = []
def check(ok, msg): print(("OK   " if ok else "FAIL ") + msg); (None if ok else fails.append(msg))
def api(route):
    api_calls.append((route.request.url, route.request.post_data))
    return route.fulfill(status=200, content_type="application/json", body='{"ok":true}')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def ctx_for(me, extra, lang="en"):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, accept_downloads=True)
        ctx.add_init_script(f"window.__ME='{me}';window.__LANG='{lang}';{extra}localStorage.clear();")
        ctx.route("**/api/**", api); ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(f"{me} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(f"{me} pageerror: {e}"))
        return ctx, pg
    def calls(pg, fn): return pg.evaluate(f"window.__CALLS.filter(c => c[0] === 'rpc' && c[1] === {json.dumps(fn)})")
    def ins(pg, table): return pg.evaluate(f"window.__CALLS.filter(c => c[0] === {json.dumps(table)} && c[1] === 'insert')")
    def txt(pg): return pg.inner_text("#app")

    # ---- Marc sends it
    ctx, pg = ctx_for("marc@masonpacificconstruction.com", "window.__PREFS=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(1300)
    check("Client preferences" in txt(pg) and "Not sent yet" in txt(pg), "Office lists Client preferences")
    pg.click("[data-go=prefs]"); pg.wait_for_timeout(500)
    t = txt(pg)
    check("Household" in t and "Annabel" in t and "Not sent" in t, "household members with status")
    pg.click("[data-act=prefs-send]"); pg.wait_for_timeout(1000)
    c = calls(pg, "send_prefs")
    check(len(c) == 1 and "annabel@x.com" in c[0][2]["p_emails"], "send to the household")
    m = [x for x in ins(pg, "messages") if ((x[2] or {}).get("meta") or {}).get("card") == "prefs"]
    check(len(m) == 1, "card posted in the family chat")
    check("Not started" in txt(pg), "status: not started")
    pg.screenshot(path=f"{OUT}/01-team-sent.png", full_page=True)
    ctx.close()

    # ---- Annabel answers
    ctx, pg = ctx_for("annabel@x.com", "window.__ROLE='decision';window.__PREFS=true;window.__PREFS_SENT=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
    check("Let's Get to Know You" in txt(pg) and "about 2 minutes" in txt(pg), "home card for the family")
    pg.screenshot(path=f"{OUT}/02-family-home.png")
    pg.click("[data-act=prefs-open] >> nth=0"); pg.wait_for_timeout(400)
    check("9 quick questions" in pg.inner_text("#modal") and pg.locator("#modal [data-x]").count() == 1, "welcome screen, X to close")
    pg.screenshot(path=f"{OUT}/03-welcome.png")
    pg.click("#pqGo"); pg.wait_for_timeout(200)
    check("1 of 9" in pg.inner_text("#modal"), "progress: 1 of 9")
    pg.click(".pqopt[data-k=balanced]"); pg.wait_for_timeout(100)
    pg.screenshot(path=f"{OUT}/04-q1.png")
    pg.click("#pqNext"); pg.wait_for_timeout(500)
    s1 = calls(pg, "prefs_save")
    check(len(s1) == 1 and s1[0][2]["p_answers"]["comm"] == "balanced" and s1[0][2]["p_step"] == 2 and not s1[0][2]["p_submit"], "saved after the first screen")
    pg.click(".pqopt[data-k=text]"); pg.click(".pqopt[data-k=chat]"); pg.click("#pqNext"); pg.wait_for_timeout(500)
    for k in ["quality", "budget", "time", "clean"]: pg.click(f".pqopt[data-k={k}]"); pg.wait_for_timeout(80)
    sel = pg.eval_on_selector_all(".pqopt[aria-pressed=true]", "e => e.map(x => x.dataset.k)")
    check(sel == ["quality", "budget", "time"], "priorities: up to 3")
    pg.screenshot(path=f"{OUT}/05-q3.png")
    pg.click("#pqNext"); pg.wait_for_timeout(500)
    pg.click("#pqLater"); pg.wait_for_timeout(700)
    check(pg.locator("#modal").count() == 0, "save and finish later closes")
    check("4 of 9 answered" in txt(pg) or "answered" in txt(pg), "home shows where they left off")
    pg.click("[data-act=prefs-open] >> nth=0"); pg.wait_for_timeout(400)
    check("4 of 9" in pg.inner_text("#modal"), "picks up where they left off")
    pg.click("#pqSkip"); pg.wait_for_timeout(400)   # 4 -> 5
    pg.click("#pqSkip"); pg.wait_for_timeout(400)   # 5 -> 6
    pg.click(".pqopt[data-k=pets]"); pg.fill("#pqText", "Dog stays in the yard"); pg.click("#pqNext"); pg.wait_for_timeout(400)
    pg.fill("#pqH1", "08:00"); pg.fill("#pqH2", "16:00"); pg.fill("#pqH3", "No Saturdays")
    pg.screenshot(path=f"{OUT}/06-hours.png")
    pg.click("#pqNext"); pg.wait_for_timeout(400)
    pg.click(".pqopt[data-k=we_buy]"); pg.click("#pqNext"); pg.wait_for_timeout(400)
    pg.fill("#pqL1", "Both of us"); pg.fill("#pqL2", "Hardwood floors")
    pg.click("#pqNext"); pg.wait_for_timeout(1000)
    last = calls(pg, "prefs_save")[-1][2]
    check(last["p_submit"] and last["p_answers"]["hours"] == {"start": "08:00", "end": "16:00", "avoid": "No Saturdays"} and last["p_answers"]["home_notes"] == "Dog stays in the yard" and last["p_answers"]["people"]["approver"] == "Both of us", "finish saves structured answers")
    check("Thank you for helping us get to know you!" in pg.inner_text("#modal"), "thank-you message")
    pg.screenshot(path=f"{OUT}/07-thanks.png")
    done = [x for x in ins(pg, "messages") if ((x[2] or {}).get("meta") or {}).get("card") == "prefs_done"]
    check(len(done) == 1, "confirmation posted in the chat")
    check(any("/api/notify" in u and "prefs_done" in (d or "") for u, d in api_calls), "team emailed")
    pg.click("#pqClose"); pg.wait_for_timeout(300)
    check("Let's Get to Know You" not in pg.inner_text("main"), "home card goes away when done")
    pg.click(".tabs [data-tab=chat]"); pg.wait_for_timeout(600)
    pg.click("[data-act=prefs-open] >> nth=0"); pg.wait_for_timeout(400)
    t = pg.inner_text("#modal")
    check("Your answers" in t and "Balanced" in t and "Change my answers" in t, "review answers from the chat card")
    pg.click("#pqEdit"); pg.wait_for_timeout(200)
    check("1 of 9" in pg.inner_text("#modal") and pg.locator(".pqopt[data-k=balanced][aria-checked=true]").count() == 1, "editing starts with their answers filled in")
    ctx.close()

    # ---- Team reads it
    ctx, pg = ctx_for("marc@masonpacificconstruction.com", "window.__PREFS=true;window.__PREFS_DONE=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/#prefs"); pg.wait_for_timeout(1300)
    t = txt(pg)
    check("Quick reference" in t and "Different answers" in t and "Kim:" in t and "Dan:" in t, "quick reference shows when people differ")
    check("Keep in touch: detailed" in t and "Plan around: Pets, Someone works from home" in t and "Approves changes: Both of us" in t, "plain-words summary per person")
    check("In progress · 3 of 9" in t or "Completed" in t, "status per person")
    check("standard hours" in t, "offer to use their hours as the job's standard hours")
    pg.screenshot(path=f"{OUT}/08-team-summary.png", full_page=True)
    with pg.expect_download() as dl: pg.click("[data-act=prefs-csv]")
    d = dl.value; path = d.path(); body = open(path, encoding="utf-8-sig").read()
    check(body.startswith('"Name","Email","Status"') and "Kim" in body and "Hardwood floors" in body, "export CSV")
    ctx.close()

    # ---- A sub never sees it
    ctx, pg = ctx_for("sub@x.com", "window.__ROLE='sub';window.__PREFS=true;window.__PREFS_DONE=true;")
    pg.goto(f"http://127.0.0.1:{PORT}/#prefs"); pg.wait_for_timeout(1200)
    check("Quick reference" not in txt(pg) and "Client preferences" not in txt(pg), "subs never see client preferences")
    ctx.close()
    b.close()
real = [e for e in errors if "favicon" not in e]
check(not real, "no console errors" + ("" if not real else ": " + " | ".join(real[:5])))
print(f"{len(fails)} failed"); sys.exit(1 if fails else 0)
