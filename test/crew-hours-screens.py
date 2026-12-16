# Crew hours: the team looks back week by week (by person and by day), fixes a day, and downloads hours for payroll.
# Hours only (no rates). Office tile and scorecard open it; the family and subs never get it.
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
    def page_for(role, me, lang):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="America/Los_Angeles", accept_downloads=True)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';window.__HRS=true;window.open=()=>({{}});localStorage.clear();")
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(f"{role} pageerror: {e}"))
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
        return ctx, pg
    def shot(pg, name): f = f"{OUT}/{name}.png"; pg.screenshot(path=f, full_page=True); shots.append(f)
    def week_with(pg, name):  # step back until a week shows this person (dates move with today)
        for _ in range(3):
            if name in pg.inner_text("main"): return True
            pg.click("main [data-act=hrs-week] >> nth=0"); pg.wait_for_timeout(250)
        return name in pg.inner_text("main")

    # ---------- Owner: from the Office tile
    ctx, pg = page_for("owner", "marc@masonpacificconstruction.com", "en")
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(800)
    tile = pg.locator("main .otile[data-go=crewhours]")
    if tile.count() != 1: errors.append("Office has no Crew hours tile that opens the page")
    else: tile.click(); pg.wait_for_timeout(600)
    t = pg.inner_text("main")
    for want in ["Week of", "Total hours", "Payroll", "Download this week (CSV)", "Download other dates"]:
        if want not in t: errors.append(f"crew hours page missing {want!r}")
    if pg.locator("main [data-act=hrs-week] >> nth=1").is_disabled() is False: errors.append("can go forward past this week")
    if not week_with(pg, "Luis"): errors.append("Luis's hours never show")
    t = pg.inner_text("main")
    if "Over 8 hours" not in t and "9.5" in t: errors.append("9.5 h day not flagged")
    if "$" in t: errors.append("crew hours page shows money")
    if pg.locator("main [data-act=labor-day]").count() == 0: errors.append("no Fix / Add hours button")
    shot(pg, "1-owner-week")
    with pg.expect_download() as dl: pg.click("main [data-act=hrs-csv]")
    path = dl.value.path(); rows = list(csv.reader(io.StringIO(open(path).read())))
    if rows[0] != ["employee", "date", "day", "week_of", "job", "work", "hours"]: errors.append(f"csv header {rows[0]}")
    if not any(r and r[0] == "TOTALS" for r in rows): errors.append("csv has no totals")
    if not dl.value.suggested_filename.endswith(".csv") or "payroll" not in dl.value.suggested_filename: errors.append("filename " + dl.value.suggested_filename)
    # Other dates: last month + 2 weeks back covers both seeded weeks
    pg.click("main [data-act=hrs-range]"); pg.wait_for_timeout(300)
    td = pg.evaluate("new Date().toLocaleDateString('en-CA')"); frm = pg.evaluate("(()=>{const d=new Date();d.setDate(d.getDate()-20);return d.toLocaleDateString('en-CA')})()")
    pg.fill("#modal #prF", frm); pg.fill("#modal #prT", td); shot(pg, "2-range")
    with pg.expect_download() as dl2: pg.click("#modal #prGo")
    rows = list(csv.reader(io.StringIO(open(dl2.value.path()).read())))
    names = {r[0] for r in rows[1:] if r and r[0] not in ("TOTALS", "employee")}
    for n in ["Luis", "Beto", "Chuy"]:
        if n not in names: errors.append(f"range csv missing {n}: {names}")
    tot = {r[0]: r for r in rows if r and len(r) == 5 and r[0] in names}
    if tot.get("Luis", [None, None])[1] != "17.5": errors.append(f"Luis total {tot.get('Luis')}")
    if tot.get("Luis", [0,0,0,"0"])[3] != "1": errors.append("Luis day over 8 not counted")
    # Scorecard link
    pg.goto(f"http://127.0.0.1:{PORT}/#scorecard"); pg.wait_for_timeout(900)
    if pg.locator("main [data-go=crewhours]").count() < 1: errors.append("scorecard has no link to crew hours")
    ctx.close()

    # ---------- Lead in Spanish
    ctx, pg = page_for("lead", "ramon@x.com", "es-MX-SON")
    pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.wait_for_timeout(900)
    t = pg.inner_text("main")
    for want in ["Horas en total", "Nómina", "Descargar esta semana"]:
        if want not in t: errors.append(f"lead (es) missing {want!r}")
    week_with(pg, "Luis"); shot(pg, "3-lead-es")
    ctx.close()

    # ---------- Family and sub: nothing
    for role, me in [("decision", "annabel@x.com"), ("sub", "omar@x.com")]:
        ctx, pg = page_for(role, me, "en")
        pg.goto(f"http://127.0.0.1:{PORT}/#crewhours"); pg.wait_for_timeout(900)
        t = pg.inner_text("main")
        if "Total hours" in t or "Payroll" in t or "Luis" in t: errors.append(f"{role} sees crew hours")
        ctx.close()
    b.close()
errors = [e for e in errors if "accounts.google" not in e and "ERR_" not in e]
if errors: print("\n".join(errors)); sys.exit(1)
print(f"CREW HOURS SCREENS OK ({len(shots)} shots)")
