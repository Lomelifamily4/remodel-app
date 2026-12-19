# Day plan: the team writes each day's plan and checks it off; the family sees it (no prices) and asks for things;
# unfinished work shows on today; checked-off estimate work fills in Log today.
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
W = int(os.environ.get("W", "390")); OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-dp"; os.makedirs(OUT, exist_ok=True)
errors = []; shots = []; MONEY = re.compile(r"\$\s?\d")
READ = json.dumps({"ok": True, "lines": [{"title": "Demolition and removal", "details": "Demo crew removes hardscape", "unit": "day", "section": "base", "unit_price": 1500, "est_qty": 2}, {"title": "Debris haul-off", "details": None, "unit": "load", "section": "base", "unit_price": 300, "est_qty": 2}, {"title": "Materials", "details": None, "unit": "at_cost", "section": "base", "unit_price": 0, "est_qty": 1}], "not_included": ["Electrical, plumbing and gas work", "Drywall"], "est_days": 2, "note": None})
def api(route):
    u = route.request.url
    if "/api/upload" in u: return route.fulfill(status=200, content_type="application/json", body='{"ok":true,"attachment":{"id":"att-prop"}}')
    if "/api/estimate-read" in u: return route.fulfill(status=200, content_type="application/json", body=READ)
    if "/api/translate" in u: return route.fulfill(status=200, content_type="application/json", body='{"ok":true,"en":{"title":"Exterior paint"},"es":{"title":"Pintura exterior"}}')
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

    def ins(pg, t): return [y for c in pg.evaluate(f"window.__CALLS.filter(c => c[0]==={json.dumps(t)} && c[1]==='insert').map(c => c[2])") for y in (c if isinstance(c, list) else [c])]
    def upd(pg, t): return pg.evaluate(f"window.__CALLS.filter(c => c[0]==={json.dumps(t)} && c[1]==='update').map(c => c[2])")
    DP = "window.__DAYPLAN=true;"
    # ---------- Owner: today's plan with carried item, need and the family's request
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=DP); into_smith(pg)
    pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(700); t = pg.inner_text("main")
    for w in ["Today ·", "0 of 2 done", "Rake and light leveling", "From ", "Haul off 2 loads", "Debris haul-off", "Side gate open by 7", "Requests from the family", "Can you also prime the closet?", "Add to the plan", "Another day", "Crew 7 AM"]:
        if w not in t: errors.append(f"owner plan missing {w!r}")
    shot(pg, "owner-today")
    pg.click("main [data-act=day-tog][data-id=di1]"); pg.wait_for_timeout(500)
    if not any(x.get("status") == "done" for x in upd(pg, "day_items")): errors.append("check-off not saved")
    if "1 of 2 done" not in pg.inner_text("main"): errors.append("count not updated after check-off")
    pg.click("main [data-act=day-req][data-to=added]"); pg.wait_for_timeout(700)
    if not any(x.get("kind") == "work" and "closet" in x.get("title", "") for x in ins(pg, "day_items")): errors.append("request not added as work")
    if not any(x.get("status") == "added" for x in upd(pg, "day_items")): errors.append("request not marked added")
    # Log today is filled from the checked-off haul (2 loads on Debris haul-off)
    pg.goto(f"http://127.0.0.1:{PORT}/#estimate"); pg.wait_for_timeout(800); pg.click("main [data-act=est-log]"); pg.wait_for_timeout(400)
    if "Filled in from today's checked-off plan" not in pg.inner_text("#modal"): errors.append("Log today not prefilled")
    if pg.input_value("#modal #q_el4") != "2": errors.append("loads prefill: " + pg.input_value("#modal #q_el4"))
    shot(pg, "owner-log-prefilled", False)
    pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
    if pg.locator("#modal .discard, #modal [data-d=y]").count(): pg.click("#modal [data-d=y]")
    # Write tomorrow's plan
    pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(500)
    tm = pg.evaluate("(()=>{const x=new Date();x.setDate(x.getDate()+1);return x.toISOString().slice(0,10)})()")
    if pg.locator(f"main [data-act=day-sel][data-d='{tm}']").count():
        pg.click(f"main [data-act=day-sel][data-d='{tm}']"); pg.wait_for_timeout(300)
        if "No plan yet" not in pg.inner_text("main"): errors.append("tomorrow should have no plan")
        pg.click("main [data-act=day-plan]"); pg.wait_for_timeout(300)
        pg.fill("#modal #dpC", "2"); pg.fill("#modal #dpW0", "Baseboard in the hallway"); pg.fill("#modal #dpW1", "Primer in bedroom 2")
        if pg.locator("#modal #dpL1").count(): pg.select_option("#modal #dpL1", "el1"); pg.fill("#modal #dpQ1", "1")
        pg.fill("#modal #dpN", "Gate code\nPrimer from Home Depot"); shot(pg, "owner-write-plan", False)
        pg.click("#modal #dpS"); pg.wait_for_timeout(800)
        it = ins(pg, "day_items"); pl = ins(pg, "day_plans")
        if not pl or pl[-1].get("crew_count") != 2: errors.append(f"plan header not saved: {pl}")
        if sum(1 for x in it if x.get("day") == tm and x.get("kind") == "work") != 2: errors.append("work items not saved")
        if sum(1 for x in it if x.get("day") == tm and x.get("kind") == "need") != 2: errors.append("needs not saved")
        if not any(x.get("line_id") == "el1" and x.get("qty") == 1 for x in it): errors.append("estimate link not saved")
    ctx.close()
    # ---------- Scheduled work titles get translated in the background and shown in the reader's language
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com"); into_smith(pg); pg.wait_for_timeout(3500)
    au = [x for x in upd(pg, "activities") if x.get("tr")]
    if not au or au[0]["tr"].get("en") != "Exterior paint" or not au[0]["tr"].get("of"): errors.append(f"work title not translated: {au[:1]}")
    pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(500); pg.click("main [data-v=timeline]") if pg.locator("main [data-v=timeline]").count() else None; pg.wait_for_timeout(400)
    if "Exterior paint" not in pg.inner_text("main"): errors.append("translated work title not shown")
    ctx.close()
    # ---------- Family: sees the plan (no prices, no checkboxes to tap), asks for things
    ctx, pg = ctx_for("family", "decision", "kim@x.com", extra=DP); into_smith(pg)
    pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(700); t = pg.inner_text("main")
    for w in ["Haul off 2 loads", "Side gate open by 7", "Your requests for this day", "Can you also prime the closet?", "Waiting for the project lead", "Ask for something this day", "Ask for a work day"]:
        if w not in t: errors.append(f"family plan missing {w!r}")
    card = pg.inner_text("main .dayplan")
    if MONEY.search(card): errors.append("family sees a price in the plan: " + card[:200])
    if "Debris haul-off" in card: errors.append("family sees the estimate line link")
    if pg.locator("main button[data-act=day-tog]").count(): errors.append("family can check off work")
    if pg.locator("main [data-act=day-plan]").count(): errors.append("family can write the plan")
    shot(pg, "family-today")
    pg.click("main [data-act=day-ask]"); pg.wait_for_timeout(300); pg.fill("#modal #daT", "We're out 9-12, back door is open"); pg.click("#modal #daS"); pg.wait_for_timeout(700)
    r = ins(pg, "day_items")
    if not r or r[-1].get("kind") != "request" or r[-1].get("status") != "asked": errors.append(f"family request wrong: {r}")
    pg.click("main [data-act=day-askday]"); pg.wait_for_timeout(300); shot(pg, "family-ask-day", False)
    pg.fill("#modal #daT", "Prime and paint the hallway"); pg.click("#modal #daS"); pg.wait_for_timeout(700)
    r = ins(pg, "day_items")
    if not r or not r[-1].get("want_day"): errors.append("ask for a work day not saved")
    ctx.close()
    # ---------- Lead (no money): runs the plan, no prices
    ctx, pg = ctx_for("owner", "lead", "tony@x.com", extra=DP); into_smith(pg)
    pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(700); t = pg.inner_text("main")
    if not pg.locator("main button[data-act=day-tog]").count() or "Add to the plan" not in t: errors.append("lead can't run the plan: " + t[:300])
    if MONEY.search(pg.inner_text("main .dayplan")): errors.append("no-money lead sees a price in the plan")
    shot(pg, "lead-today")
    ctx.close()
    # Job card: work inside a closed phase counts as done (no "Behind" for finished phases)
    cardtxt = {}
    for nm, flag in [("open", ""), ("closed", "window.__PHASE1_CLOSED=true;window.__PHASE_ALL_CLOSED=true;")]:
        ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", extra=flag); pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(2500)
        cardtxt[nm] = " | ".join(pg.locator(".jobcard").all_inner_texts()).replace("\n", " ")
        ctx.close()
    sm_open = cardtxt["open"].split(" | ")[0]; sm_closed = cardtxt["closed"].split(" | ")[0]
    if "100% done" not in sm_closed or "Behind" in sm_closed or "Watch" in sm_closed: errors.append("closed-phase work not counted as done: " + sm_closed)
    if "100% done" in sm_open: errors.append("open work counted as done: " + sm_open)
    b.close()
print("\n".join(errors) if errors else f"DAY PLAN SCREENS OK ({len(shots)} shots)")
sys.exit(1 if errors else 0)
