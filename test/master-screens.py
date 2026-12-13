# Master layer: All jobs (owner), Today across jobs (office team), My Jobs (lead on 2 jobs), the job switch, New job,
# Add person to a job, company People, Backups, and the two scorecards. Privacy checks: no dollars for office or a company-job lead.
import sys, os, json, re, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), "..")
PUB = os.path.join(ROOT, "public")
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.startswith("/vendor/supabase.js"):
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers()
            self.wfile.write(open(os.path.join(ROOT,"test","mock-supabase.js"),"rb").read()); return
        if self.path.startswith("/config.js"):
            self.send_response(200); self.send_header("content-type","application/javascript"); self.end_headers()
            self.wfile.write(b'window.RA_CONFIG={supabaseUrl:"https://x.supabase.co",supabaseAnonKey:"k"};'); return
        return super().do_GET()
PORT = int(os.environ.get("PORT", "8791"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(os.environ.get("W", "390"))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-master"; os.makedirs(OUT, exist_ok=True)
errors = []; shots = []
from datetime import date, timedelta
NIGHTS = [{"day": str(date.today() - timedelta(days=i)), "state": "ok" if i <= 1 else "none"} for i in range(14, 0, -1)]
HEALTH = json.dumps({"ok": True, "checked_at": "2026-12-13T07:05:00Z", "nights": NIGHTS, "last_night": "ok", "nightly": {"count": 1, "key": "backups/nightly/x.json", "at": "2026-12-13T10:02:00Z", "bytes": 540000}, "manual": {"count": 1}, "monthly": {"count": 1}, "second_bucket": True, "copies": 214, "mirror": {"last_run_at": "2026-12-13T14:07:00Z", "failures_in_a_row": 0}})
MONEY = re.compile(r"\$\s?\d")
def api(route):
    u = route.request.url
    if "/api/backup" in u and "status=1" in u: return route.fulfill(status=200, content_type="application/json", body=HEALTH)
    if "/api/people" in u:
        body = json.loads(route.request.post_data or "{}"); CALLS.append(body)
        return route.fulfill(status=200, content_type="application/json", body='{"ok":true,"emailed":true}')
    return route.fulfill(status=200, content_type="application/json", body='{"ok":true}')
CALLS = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def ctx_for(multi, role, me, lang="en"):
        ctx = b.new_context(viewport={"width": W, "height": 844}, device_scale_factor=2, timezone_id="UTC")
        ctx.add_init_script(f"window.__MULTI={json.dumps(multi)};window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';localStorage.clear();")
        ctx.route("**/api/**", api)
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        tag = f"{multi or role}"
        pg.on("console", lambda m, tag=tag: errors.append(f"{tag} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, tag=tag: errors.append(f"{tag} pageerror: {e}"))
        return ctx, pg
    def shot(pg, name, full=True):
        f = f"{OUT}/{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)
    def main_text(pg): return pg.inner_text("main")

    # ---------- Owner: All jobs
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1500)
    txt = main_text(pg)
    assert "All jobs" in pg.inner_text("header"), "owner did not land on All jobs"
    for want in ["Crew on-time rate", "Company totals", "Pilot excluded", "Smith Kitchen", "Lee Bath", "Jamison Remodel", "PILOT", "Excluded from totals", "Backups OK", "+ New job"]:
        assert want in txt, f"owner home missing: {want}"
    # Jamison left out of the totals: contracted = Smith only ($48k); Jamison's $25k contract must not be added.
    assert "$48k" in txt, "contracted total should be Smith only ($48k): " + txt[:600]
    assert "$73k" not in txt, "Jamison pilot was added to the totals"
    assert "$20k" in txt, "collected should be $20k"
    shot(pg, "owner-all-jobs")
    pg.click("[data-cotab=schedule]"); pg.wait_for_timeout(500); shot(pg, "owner-co-schedule")
    pg.click("[data-cotab=office]"); pg.wait_for_timeout(500); shot(pg, "owner-co-office")
    pg.click("[data-cotab=people]"); pg.wait_for_timeout(600)
    assert "John Pinedo" in main_text(pg) and "Office team" in main_text(pg), "company people list"
    shot(pg, "owner-co-people")
    pg.click("[data-act=job-person]"); pg.wait_for_timeout(300)
    assert pg.locator("#modal .rolecard").count() == 6, "six job roles"
    pg.click("#modal .rolecard[data-r=designer]"); pg.fill("#jpN", "Dana Design"); pg.fill("#jpE", "dana@studio.com"); shot(pg, "owner-add-person-sheet", False)
    pg.click("#jpSend"); pg.wait_for_timeout(400)
    inv = [c for c in CALLS if c.get("action") == "invite"][-1]
    assert inv["role"] == "decision" and inv["sees_money"] is False, f"designer should be decision without money: {inv}"
    pg.click("[data-act=co-person]"); pg.wait_for_timeout(300); shot(pg, "owner-add-company-person", False); pg.click("#modal [data-x]"); pg.wait_for_timeout(150)
    pg.click("[data-cotab=backups]"); pg.wait_for_timeout(700)
    assert "All backups healthy" in main_text(pg) and "214 files" in main_text(pg), main_text(pg)[:300]
    shot(pg, "owner-backups")
    pg.click("[data-cotab=home]"); pg.wait_for_timeout(400)
    pg.click("[data-act=new-job]"); pg.wait_for_timeout(300); pg.fill("#njN", "Garcia Patio"); pg.fill("#njA", "9 Ocean Dr, Carlsbad"); shot(pg, "owner-new-job", False)
    pg.click("#njSave"); pg.wait_for_timeout(700)
    assert pg.locator("#modal .rolecard[data-r=lead][aria-checked=true]").count() == 1, "after New job, Add person should open with Lead picked"
    pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
    # Into a job, then back
    pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
    assert "Smith Kitchen" in pg.inner_text("header") and pg.locator("header [data-act=all-jobs]").count() == 1, "job header with All jobs"
    shot(pg, "owner-in-smith")
    pg.goto(f"http://127.0.0.1:{PORT}/#scorecard"); pg.wait_for_timeout(900)
    t2 = main_text(pg)
    for want in ["Job financials", "Margin", "Budget by category", "Watch list", "See exactly what the lead sees", "$48,000"]:
        assert want in t2, f"owner scorecard missing {want}"
    shot(pg, "owner-scorecard")
    pg.click("text=See exactly what the lead sees"); pg.wait_for_timeout(700)
    t3 = main_text(pg)
    assert "Budget lights" in t3 and not MONEY.search(t3), "lead view must have no dollars: " + str(MONEY.findall(t3))
    shot(pg, "owner-preview-lead-scorecard")
    pg.click("header [data-act=back]"); pg.wait_for_timeout(300); pg.click("header [data-act=back]"); pg.wait_for_timeout(300)
    pg.goto(f"http://127.0.0.1:{PORT}/#project"); pg.wait_for_timeout(500)
    pg.click("header [data-act=all-jobs]"); pg.wait_for_timeout(800)
    assert "All jobs" in pg.inner_text("header"), "All jobs button didn't go back"
    ctx.close()

    # ---------- Office team: Today across jobs, no money anywhere
    ctx, pg = ctx_for("office", "admin", "donna@x.com")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1500)
    txt = main_text(pg)
    assert "Today across jobs" in pg.inner_text("header"), "office landing"
    assert "Jamison" not in txt, "office must not see the pilot"
    assert "Schedule today" in txt and "Office workload" in txt and "Owners only" in txt
    assert not MONEY.search(txt), "office Today shows dollars: " + str(MONEY.findall(txt))
    assert pg.locator("[data-cotab=backups], [data-cotab=people]").count() == 0, "office has no People/Backups tabs"
    shot(pg, "office-today")
    pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
    pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(500)
    t4 = main_text(pg)
    assert "Projected profit" not in t4 and "Projected cost" not in t4, "office sees job money"
    shot(pg, "office-in-smith-office-tab")
    pg.goto(f"http://127.0.0.1:{PORT}/#money"); pg.wait_for_timeout(700)
    assert not MONEY.search(main_text(pg)), "office reached Job money by address"
    pg.goto(f"http://127.0.0.1:{PORT}/#scorecard"); pg.wait_for_timeout(700)
    assert not MONEY.search(main_text(pg)) and "Budget lights" in main_text(pg), "office scorecard must be the no-dollar one"
    shot(pg, "office-scorecard")
    pg.click("header [data-act=back]"); pg.wait_for_timeout(300)
    pg.click("header [data-act=settings]"); pg.wait_for_timeout(300)
    assert pg.locator("#modal #bk").count() == 0 and pg.locator("#modal [data-act=job-details]").count() == 0, "office sees backup or job details"
    ctx.close()

    # ---------- Lead on 2 jobs (Spanish): My Jobs, then a company job's scorecard with no dollars
    ctx, pg = ctx_for("lead2", "lead", "ramon@x.com", "es-MX-SON")
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1500)
    assert "Mis obras" in pg.inner_text("header"), "lead landing"
    assert pg.locator(".jobcard").count() == 2 and pg.locator("nav.tabs").count() == 0
    assert not MONEY.search(main_text(pg))
    shot(pg, "lead-my-jobs-es")
    pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/#scorecard"); pg.wait_for_timeout(900)
    t5 = main_text(pg)
    assert "Semáforo del presupuesto" in t5 and not MONEY.search(t5), "lead scorecard has dollars: " + str(MONEY.findall(t5))
    shot(pg, "lead-scorecard-es")
    pg.click("header [data-act=back]"); pg.wait_for_timeout(300)
    pg.click("header [data-act=all-jobs]"); pg.wait_for_timeout(600)
    pg.click(".jobcard >> text=Jamison Remodel"); pg.wait_for_timeout(1200)
    pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(500)
    assert "Ganancia proyectada" in main_text(pg), "Ramon must keep Jamison money (lead_full_money)"
    ctx.close()

    # ---------- Single-job people: unchanged (no jobs screen, no All jobs button)
    for role, me in [("lead", "ramon@x.com"), ("decision", "annabel@x.com"), ("sub", "omar@x.com"), ("owner", "marc@masonpacificconstruction.com")]:
        ctx, pg = ctx_for(None, role, me)
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1200)
        assert pg.locator("header [data-act=all-jobs]").count() == 0 and pg.locator("[data-cotab]").count() == 0, f"{role} single-job sees company UI"
        assert "Jamison Remodel" in pg.inner_text("header")
        ctx.close()
    # Before the SQL runs (no my_jobs yet) the app still opens Jamison the old way.
    ctx = b.new_context(viewport={"width": W, "height": 844}); ctx.add_init_script("window.__NO_MY_JOBS=true;window.__ROLE='owner';window.__ME='marc@masonpacificconstruction.com';localStorage.clear();")
    ctx.route("**/api/**", api); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(f"fallback pageerror: {e}"))
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1200)
    assert "Jamison Remodel" in pg.inner_text("header"), "fallback without my_jobs failed"
    ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
