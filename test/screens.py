# Local screen test: serves public/ with the mock database, clicks through every tab and pop-up as each role, and fails on any console error.
import sys, os, json, threading, http.server, functools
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
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8799), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-shots"; os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me, lang in [("owner","marc@masonpacificconstruction.com","en"),("lead","ramon@x.com","es-MX-SON"),("decision","annabel@x.com","en")]:
        ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';localStorage.clear();")
        UP = []
        def api_route(r, _req=None, UP=UP):
            if "/api/upload" in r.request.url:
                body = r.request.post_data_buffer or b""
                pk = body.split(b'name="parent_kind"\r\n\r\n')[1].split(b"\r\n")[0].decode() if b'name="parent_kind"' in body else ""
                UP.append(pk)
                return r.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "attachment": {"id": "9b2f8c1e-0000-4000-8000-%012d" % len(UP)}}))
            if "/api/receipt" in r.request.url:
                return r.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "vendor": "Home Depot", "date": "2026-12-07", "total": 184.37, "tax": 13.12, "trade": "paint", "items": [{"name": "Behr Ultra 5 gal", "qty": 1, "amount": 159.98}], "readable": True}))
            r.fulfill(status=200, content_type="application/json", body='{"ok":true,"id":"abcd1234ef","timestamp":"2026-12-08T06:30:00Z"}')
        ctx.route("**/api/**", api_route)
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m, role=role: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, role=role: errors.append(f"{role} pageerror: {e}"))
        pg.goto("http://127.0.0.1:8799/"); pg.wait_for_timeout(800)
        def shot(name):
            f = f"{OUT}/{role}-{name}.png"; pg.screenshot(path=f, full_page=True); shots.append(f)
        shot("project")
        for tab in ["schedule","rooms","chat","files"]:
            pg.click(f"nav.tabs [data-tab={tab}]"); pg.wait_for_timeout(300); shot(tab)
        pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(200)
        pg.click("[data-act=sv][data-v=timeline]"); pg.wait_for_timeout(200); shot("timeline")
        pg.click("[data-act=sv][data-v=list]"); pg.wait_for_timeout(200)
        pg.click("main [data-go^='visit/']"); pg.wait_for_timeout(300); shot("visit")
        pg.click("[data-act=settings]"); pg.wait_for_timeout(200); shot("settings")
        pg.click("#modal [data-x]"); pg.wait_for_timeout(100)
        if role in ("owner","lead"):
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(200)
            pg.click("[data-act=add-room]"); pg.wait_for_timeout(200)
            pg.fill("#rName", "Hall bath"); pg.click("#modal [data-x]"); pg.wait_for_timeout(150); shot("discard-ask")
            assert pg.locator("#modal .discard").count() == 1, "discard prompt missing"
            pg.click("#modal [data-d=y]"); pg.wait_for_timeout(100)
            pg.click("nav.tabs [data-tab=schedule]"); pg.click("[data-act=add-activity]"); pg.wait_for_timeout(200); shot("add-activity")
            pg.click("#modal [data-x]")
        if role == "owner":
            pg.goto("http://127.0.0.1:8799/#people"); pg.wait_for_timeout(500); shot("people")
            pg.fill("#pName", "Ramon Rodriguez"); pg.click("#pEmail"); pg.keyboard.type("ram")
            pg.evaluate("window.RA.render()"); pg.wait_for_timeout(100)
            assert pg.input_value("#pName") == "Ramon Rodriguez" and pg.input_value("#pEmail") == "ram", "typing lost on refresh"
            pg.keyboard.type("on@x.com"); assert pg.input_value("#pEmail") == "ramon@x.com", "focus lost on refresh"
            # typo check + confirm before sending
            pg.fill("#pEmail", "rrodriguez28rdz@hotmil.com"); pg.click("[data-act=invite]"); pg.wait_for_timeout(250); shot("invite-confirm")
            assert pg.locator("#useSug").count() == 1, "typo suggestion missing"
            pg.click("#useSug"); assert "hotmail.com" in pg.inner_text("#cEmail"), "suggestion not applied"
            pg.click("#cSend"); pg.wait_for_timeout(400)
            sent = pg.evaluate("window.__API || []")
            # version line
            pg.click("[data-act=settings]"); pg.wait_for_timeout(300); shot("settings-version"); pg.click("#modal [data-x]"); pg.wait_for_timeout(100)
            # wide arrival window warning on a visit
            pg.goto("http://127.0.0.1:8799/"); pg.wait_for_timeout(500)
            pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(200); pg.click("main [data-go^='visit/']"); pg.wait_for_timeout(300)
            ed = pg.locator("[data-act=edit-visit]")
            if ed.count():
                ed.first.click(); pg.wait_for_timeout(200)
                pg.fill("#vFrom", "07:00"); pg.fill("#vTo", "18:00"); pg.fill("#vUntil", "18:00"); pg.click("#modal #save"); pg.wait_for_timeout(250); shot("wide-window")
                assert "Tap again" in pg.inner_text("body"), "wide window warning missing"
                pg.click("#modal [data-x]"); pg.wait_for_timeout(150)
                if pg.locator("#modal [data-d=y]").count(): pg.click("#modal [data-d=y]")
            else:
                errors.append("owner: edit-visit button not found")
            # photo uploads everywhere
            JPG = "/tmp/ra-test.jpg"
            def choose(selector):
                with pg.expect_file_chooser() as fc: pg.click(selector)
                fc.value.set_files(JPG); pg.wait_for_timeout(700)
            pg.goto("http://127.0.0.1:8799/"); pg.wait_for_timeout(500)
            pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(200); pg.click("main [data-go^='visit/']"); pg.wait_for_timeout(300)
            choose("[data-act=add-photo][data-pk=visit]"); shot("visit-photo")
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(200)
            pg.click("main [data-go^='room/']:has-text('Guest bath')"); pg.wait_for_timeout(300)
            choose("[data-act=room-photo]"); pg.wait_for_timeout(300)
            if pg.locator("#mkDone").count(): pg.click("#mkDone"); pg.wait_for_timeout(500)
            pg.click("[data-act=add-sel]"); pg.wait_for_timeout(200)
            pg.fill("#sTitle", "Vanity"); pg.locator(".on").first.fill("White oak"); pg.locator(".oph").first.set_input_files(JPG); shot("selection-photo")
            pg.click("#modal #save"); pg.wait_for_timeout(700)
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(200)
            pg.click("[data-act=add-punch]"); pg.wait_for_timeout(200)
            pg.fill("#pT", "Touch up paint"); pg.set_input_files("#pPh", JPG); shot("punch-photo")
            pg.click("#modal #save"); pg.wait_for_timeout(700)
            pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(300)
            pg.click("[data-act=add-cost]"); pg.wait_for_timeout(200)
            pg.set_input_files("#cF", JPG); pg.wait_for_timeout(1200); shot("receipt-read")
            if pg.input_value("#cT") != "184.37" or pg.input_value("#cV") != "Home Depot": errors.append("owner: receipt not filled in")
            pg.click("#modal #save"); pg.wait_for_timeout(500)
            n = pg.evaluate("window.__CALLS.filter(c => c[0]==='costs' && c[1]==='insert').length")
            if n != 1: errors.append(f"owner: expected 1 cost insert, got {n}")
            pg.click("nav.tabs [data-tab=project]"); pg.wait_for_timeout(300)
            pg.click("[data-act=add-task]"); pg.wait_for_timeout(200)
            pg.fill("#tTitle", "Clear living room furniture")
            boxes = pg.locator(".tWho"); 
            if boxes.count() < 2: errors.append("owner: task checkboxes missing")
            else:
                boxes.nth(0).check(); boxes.nth(1).check(); shot("task-multi")
                pg.click("#modal #save"); pg.wait_for_timeout(500)
                last = pg.evaluate("JSON.stringify(window.__CALLS.filter(c => c[0]==='tasks' && c[1]==='insert').slice(-1))")
                if '"assignees"' not in last: errors.append("owner: task saved without assignees " + last[:200])
            # photo viewer: opens in-app, X closes it
            pg.goto("http://127.0.0.1:8799/#rooms"); pg.wait_for_timeout(400)
            pg.evaluate("""() => { const d=document.createElement('div'); d.className='thumbs'; d.innerHTML='<img data-act="view-photo" data-id="9b2f8c1e-0000-4000-8000-000000000001" src="/icons/jr-icon-512.png"><img data-act="view-photo" data-id="9b2f8c1e-0000-4000-8000-000000000002" src="/icons/jr-icon-192.png">'; document.querySelector('main').prepend(d); }""")
            pg.click("[data-act=view-photo] >> nth=0"); pg.wait_for_timeout(300); shot("photo-viewer")
            if not pg.locator("#viewer .vx").is_visible(): errors.append("owner: viewer X missing")
            if pg.inner_text("#viewer .vcount") != "1 / 2": errors.append("owner: viewer count wrong")
            pg.click("#viewer .vnext"); pg.wait_for_timeout(100)
            pg.click("#viewer .vx"); pg.wait_for_timeout(150)
            if pg.locator("#viewer").count(): errors.append("owner: viewer didn't close")
            # room to-do list
            pg.goto("http://127.0.0.1:8799/#rooms"); pg.wait_for_timeout(400)
            pg.click("main [data-go^='room/']:has-text('Living room')"); pg.wait_for_timeout(300)
            if not pg.locator("[data-act=add-room-item]").count(): errors.append("owner: no add room item")
            else:
                pg.click("[data-act=add-room-item]"); pg.wait_for_timeout(200)
                pg.fill("#iT", "Patch the hole by the window"); pg.set_input_files("#iPh", JPG); shot("room-item-add")
                pg.click("#modal #save"); pg.wait_for_timeout(700)
                n = pg.evaluate("window.__CALLS.filter(c => c[0]==='room_items' && c[1]==='insert').length")
                if n != 1: errors.append(f"owner: room item insert {n}")
                if "room_item" not in UP: errors.append("owner: room item photo not uploaded")
            # job board: post a whole-job update from home
            pg.goto("http://127.0.0.1:8799/#project"); pg.wait_for_timeout(400)
            if "Job board" not in pg.inner_text("main"): errors.append("owner: no job board")
            if "Today we sanded and primed" not in pg.inner_text("main"): errors.append("owner: room update not on job board")
            pg.click("[data-act=post-update]"); pg.wait_for_timeout(200)
            pg.fill("#uT", "Painters start the exterior Wednesday at 8. Please move cars off the driveway."); shot("post-update")
            pg.click("#modal #save"); pg.wait_for_timeout(700)
            last = pg.evaluate("JSON.stringify(window.__CALLS.filter(c => c[0]==='messages' && c[1]==='insert').slice(-1))")
            if '"update":true' not in last.replace(" ", ""): errors.append("owner: update not saved as update " + last[:160])
            # trade-specific work form: electrical shows "What's included", hides dust/drying
            pg.goto("http://127.0.0.1:8799/#rooms"); pg.wait_for_timeout(400)
            pg.click("main [data-go^='room/']:has-text('Living room')"); pg.wait_for_timeout(300)
            pg.locator("[data-act=activity]", has_text="Lighting").first.click(); pg.wait_for_timeout(300); shot("work-electrical")
            if not pg.locator("#aScope").is_visible(): errors.append("owner: no What's included for lighting")
            if pg.locator("[data-imp=dust]").is_visible(): errors.append("owner: dust shown for lighting")
            if pg.input_value(".sc[data-k=lights]") != "6": errors.append("owner: light count not loaded")
            pg.select_option("#aTrade", "paint"); pg.wait_for_timeout(100)
            if pg.locator("#aScope").is_visible() or not pg.locator("[data-imp=cure]").is_visible(): errors.append("owner: paint form wrong")
            pg.select_option("#aTrade", "lighting"); pg.fill(".sc[data-k=fans]", "2"); pg.click("#modal #save"); pg.wait_for_timeout(500)
            last = pg.evaluate("JSON.stringify(window.__CALLS.filter(c => c[0]==='activities' && c[1]==='update').slice(-1))")
            if '"fans":2' not in last.replace(" ", ""): errors.append("owner: scope not saved " + last[:200])
            print("owner uploads:", UP)
            for need in ["visit", "room", "selection", "punch"]:
                if need not in UP: errors.append(f"owner: no {need} upload")
            pg.goto("http://127.0.0.1:8799/#print/schedule"); pg.wait_for_timeout(500); shot("print-schedule")
            pg.goto("http://127.0.0.1:8799/#log"); pg.wait_for_timeout(500); shot("log")
        pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(200); shot("rooms-punch")
        if role == "lead":
            pg.goto("http://127.0.0.1:8799/#people"); pg.wait_for_timeout(400)
            pb = pg.inner_text("main")
            if "Agregar subcontratista" not in pb or "Tus subcontratistas" not in pb: errors.append("lead: no subcontractor page")
            if pg.locator("#pRole").input_value() != "sub": errors.append("lead: role not fixed to sub")
            pg.click("details >> nth=0"); pg.click("details >> nth=1"); pg.wait_for_timeout(150); shot("subs-page")
            pg.fill("#pName", "Omar"); pg.fill("#pEmail", "omar.crew@gmail.com"); pg.click("[data-act=invite]"); pg.wait_for_timeout(300)
            if pg.locator("#cSend").count():
                pg.click("#cSend"); pg.wait_for_timeout(500)
            pg.goto("http://127.0.0.1:8799/#rooms"); pg.wait_for_timeout(400)
        pg.click("main [data-go^='room/']:has-text('Guest bath')"); pg.wait_for_timeout(300); shot("room-page")
        if role == "decision" and "Today we sanded and primed" not in pg.inner_text("main"): errors.append("decision: room update not shown in English")
        if role == "lead" and "Hoy lijamos" not in pg.inner_text("main"): errors.append("lead: update not in Spanish")
        if role in ("decision", "lead"):
            if role == "decision" and not pg.locator("[data-act=add-room-item]").count(): errors.append("decision: can't add room item")
            pg.click("[data-act=room-item] >> nth=0"); pg.wait_for_timeout(250); shot("room-item-view")
            if role == "lead" and not pg.locator("#iSched").count(): errors.append("lead: no Add to schedule")
            pg.click("#modal [data-x]"); pg.wait_for_timeout(150)
        pg.click("[data-act=sel]"); pg.wait_for_timeout(200); shot("selection")
        if role == "decision":
            pg.click("#modal [data-pick=b]"); pg.wait_for_timeout(400)
            n = pg.evaluate("window.__CALLS.filter(c => c[0]==='rpc' && c[1]==='choose_option').length")
            assert n == 1, "choose_option not called"
        else:
            pg.click("#modal [data-x]")
        if role == "decision":
            pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(200)
            pg.click("[data-act=pay-sent]"); pg.wait_for_timeout(200); pg.set_input_files("#pShot", "/tmp/ra-test.jpg"); shot("pay-sent")
            pg.click("#modal #save"); pg.wait_for_timeout(700)
            if "payment" not in UP: errors.append("decision: no Zelle screenshot upload")
            pg.click("nav.tabs [data-tab=chat]"); pg.wait_for_timeout(200)
            body = pg.inner_text("main")
            if "Swap the sink faucet" not in body: errors.append("decision: change order not shown in English")
            if "still pricing" not in body: errors.append("decision: no 'still pricing' note")
            if pg.locator("[data-act=approve-change]").count(): errors.append("decision: can approve with timing pending")
            shot("change-pending")
            pg.goto("http://127.0.0.1:8799/#visit/" + pg.evaluate("window.__DB.visits[0].id")); pg.wait_for_timeout(400)
            vb = pg.inner_text("main")
            if "Please move the living room furniture" not in vb or "Arrival changed to 9" not in vb: errors.append("decision: visit notes not in English")
            shot("visit-english")
            pg.click("nav.tabs [data-tab=chat]"); pg.wait_for_timeout(300)
            pg.fill("#msg", "Can you send a closer photo?"); pg.click("[data-act=send]"); pg.wait_for_timeout(600); shot("chat-sent")
            calls = pg.evaluate("window.__CALLS.filter(c => c[0]==='messages' && c[1]==='insert').length")
            assert calls == 1, f"expected 1 message insert, got {calls}"
        ctx.close()
    b.close()
srv.shutdown()
print("\n".join(errors) if errors else "NO ERRORS"); print(len(shots), "screenshots in", OUT)
sys.exit(1 if errors else 0)
