# Family views: Your turn on the home, counts, Agreements tab without repeats, rooms that need a choice, Heads-up wording.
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
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8793), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-family"; os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me, lang in [("decision","annabel@x.com","en"),("decision","annabel@x.com","es-MX-SON"),("lead","ramon@x.com","es-MX-SON")]:
        ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';localStorage.clear();")
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "attachment": {"id": "9b2f8c1e-0000-4000-8000-000000000001"}}) if "/api/upload" in r.request.url else '{"ok":true}'))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m, role=role: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, role=role: errors.append(f"{role} pageerror: {e}"))
        pg.goto("http://127.0.0.1:8793/"); pg.wait_for_function("window.RA && window.RA.S.D && window.RA.S.D.visits && window.RA.S.D.visits.length > 0", timeout=10000); pg.wait_for_timeout(600); pg.evaluate("window.RA.render()"); pg.wait_for_timeout(200)
        en = lang == "en"; tag = f"{role}-{lang[:2]}"
        def shot(name, full=False):
            f = f"{OUT}/{tag}-{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)
        main = lambda: pg.locator("main").inner_text()
        if role == "lead":
            assert "Mis tareas" in main() or "My tasks" in main(), "team lost My tasks"
            assert "Aviso" not in main(), "team sees family wording"
            ctx.close(); continue
        body = main()
        yt = "Your turn" if en else "Te toca"
        assert yt in body, "Your turn missing"
        assert ("My tasks" if en else "Mis tareas") not in body, "My tasks still shown to family"
        for w in (["A-1 · New LVP flooring", "Review & sign", "A-2", "Review & confirm", "Review and pay", "Choose: Guest bath tile", "See options"] if en else ["Revisar y firmar", "Elige: Guest bath tile"]):
            if w not in pg.evaluate("document.querySelector('main').textContent"): errors.append(f"{tag}: missing {w}")
        cards = pg.locator("main > section h2").all_inner_texts()
        assert cards[0].startswith(yt) or cards[1].startswith(yt), f"Your turn not near the top: {cards[:3]}"
        if en:
            assert "Heads-up" in body and "To review" not in body, "Heads-up wording: " + body[:900]
            assert "Decision needed soon" not in body, "decision warning should be in Your turn"
        dot = pg.locator("nav.tabs [data-tab=files] .dot")
        assert dot.count() == 1 and int(dot.inner_text()) >= 2, "no count on Binder tab"
        assert ("Binder" if en else "Carpeta") in pg.inner_text("nav.tabs"), "tab name"
        shot("home"); shot("home-full", True)
        if en:
            if pg.locator("main details summary").count(): pg.locator("main details summary").first.click(); pg.wait_for_timeout(150)
            pg.locator("main [data-act=agreement]").first.click(); pg.wait_for_timeout(300); assert pg.locator("#modal").count() == 1, "sign didn't open"; pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
            pg.locator("main [data-act=bill-pay]").first.dispatch_event("click"); pg.wait_for_timeout(300); assert pg.locator("#modal").count() == 1, "pay didn't open"; pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
            if pg.locator("#modal [data-d=y]").count(): pg.click("#modal [data-d=y]")
            pg.locator("main [data-act=sel]").first.dispatch_event("click"); pg.wait_for_timeout(300); assert pg.locator("#modal").count() == 1, "choose didn't open"; pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
            # schedule: heads-ups live on the home only
            pg.click("nav.tabs [data-tab=schedule]"); pg.wait_for_timeout(300)
            assert "Heads-up" not in main() and "To review" not in main(), "warnings repeated on Schedule"
            # agreements tab: deposit in Waiting for you, nothing twice
            pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(300)
            t = main()
            pg.click("main [data-act=bin-tab][data-k=papers]"); pg.wait_for_timeout(300); tp = main(); pg.click("main [data-act=bin-tab][data-k=money]"); pg.wait_for_timeout(300)
            for tx in (t, tp):  # each tab shows "Waiting for you" on top; the Papers list leaves waiting ones out
                lines = [x.strip() for x in tx.split("\n")]
                assert lines.count("A-1 · New LVP flooring") == 1 and lines.count("A-2 · Crew uses the side gate") == 1, "agreement listed twice"
            first_card = pg.locator("main > section:has-text('Waiting for you')").first.inner_text()
            assert "Waiting for you" in first_card and "Deposit" in first_card, "deposit not in Waiting for you"
            assert pg.locator("main [data-act=bill-pay]").count() == 1 and pg.locator("main [data-act=pay-sent]").count() == 0, "pay button twice (one bill card)"
            for w in ["Your money", "Billed", "Paid", "Due now"]:
                assert w in t, f"agreements tab missing {w}"
            assert "Recent activity" in tp, "papers tab missing Recent activity"
            assert "REMAINING BALANCE" not in t.upper() or "Your money" in t, "old hero"
            shot("agreements"); shot("agreements-full", True)
            # brand-new project: no contract, no plan, no agreements yet
            pg.evaluate("""() => { const D = window.__DB; D.contract = []; D.payment_schedule = []; D.payments = []; D.agreements = []; D.documents = []; D.approvals = []; return window.RA.loadAll(); }""")
            pg.wait_for_timeout(400); pg.evaluate("window.RA.S.D.contract = null; window.RA.render()"); pg.wait_for_timeout(200)
            t2 = main()
            if pg.locator("main [data-act=bin-tab][data-k=papers]").count(): pg.click("main [data-act=bin-tab][data-k=papers]"); pg.wait_for_timeout(300); t2 += "\n" + main()
            for w in ["Your project record", "How agreements work", "Nothing to sign or pay right now", "hasn't set up the payment plan"]:
                assert w in t2, f"empty state missing {w}: {t2[-700:]}"
            assert "$0" not in t2, "still shows $0"
            shot("agreements-new-project"); shot("agreements-new-project-full", True)
            pg.goto("http://127.0.0.1:8793/"); pg.wait_for_function("window.RA && window.RA.S.D && window.RA.S.D.visits && window.RA.S.D.visits.length > 0", timeout=10000); pg.wait_for_timeout(500)
            pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(300); t = main()
            assert "Binder" in pg.inner_text("nav.tabs"), "tab not renamed"
            assert pg.locator(".askfab").count() == 1, "+ Ask button missing"
            pg.click(".askfab"); pg.wait_for_timeout(300); assert "Ask a question" in pg.inner_text("#modal") and "Ask for a price" in pg.inner_text("#modal"), "+ Ask menu incomplete"; shot("send-ramon"); pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
            # ask a question -> project chat, needs an answer from Ramon
            pg.click(".askfab"); pg.wait_for_timeout(250); pg.click("#modal [data-act=fam-send][data-k=ask]"); pg.wait_for_timeout(250)
            pg.fill("#modal #fsB", "Can the crew park in the driveway?"); pg.click("#modal #fsSend"); pg.wait_for_timeout(900)
            sent = [c for c in pg.evaluate("window.__CALLS") if c[0] == "messages" and c[1] == "insert"]
            assert sent and sent[-1][2]["needs_answer_from"] == "ramon@x.com" and "driveway" in sent[-1][2]["body"], f"question not sent right: {sent[-1:]}"
            # request a change, with a room
            pg.click(".askfab"); pg.wait_for_timeout(250); pg.click("#modal [data-act=fam-send][data-k=change]"); pg.wait_for_timeout(250); shot("request-change")
            pg.select_option("#modal #fsR", index=1); pg.fill("#modal #fsB", "Matte black hardware instead of chrome"); pg.click("#modal #fsSend"); pg.wait_for_timeout(900)
            sent = [c for c in pg.evaluate("window.__CALLS") if c[0] == "messages" and c[1] == "insert"]
            assert sent[-1][2]["body"].startswith("Change request · ") and sent[-1][2]["meta"].get("change_request"), f"change not sent right: {sent[-1]}"
            # file: must choose a file
            pg.click(".askfab"); pg.wait_for_timeout(250); pg.click("#modal [data-act=fam-send][data-k=file]"); pg.wait_for_timeout(250)
            pg.set_input_files("#modal #fsF", JPG); pg.fill("#modal #fsB", "HOA approval letter"); pg.click("#modal #fsSend"); pg.wait_for_timeout(1200)
            sent = [c for c in pg.evaluate("window.__CALLS") if c[0] == "messages" and c[1] == "insert"]
            assert sent[-1][2]["body"] == "HOA approval letter" and sent[-1][2]["kind"] == "photo", f"file not sent: {sent[-1]}"
            pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(300)
            pg.click(".askfab"); pg.wait_for_timeout(250); pg.click("#modal [data-act=quote-request]"); pg.wait_for_timeout(300); assert pg.locator("#modal").count() == 1, "price request didn't open"
            pg.evaluate("document.getElementById('modal') && document.getElementById('modal').remove()")
            # rooms
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(300)
            assert "1 to choose" in main(), "room doesn't flag the choice"
            shot("rooms")
            pg.locator("main [data-go^='room/']:has-text('Guest bath')").first.click(); pg.wait_for_timeout(300)
            hs = pg.locator("main > section h2").all_inner_texts()
            assert hs.index("Finish decisions") < hs.index("Updates"), f"decisions not first: {hs}"
            shot("room")
            # all caught up
            pg.evaluate("""() => { const D = window.__DB; D.agreements.forEach((a) => { a.status = 'complete'; }); D.payments.forEach((p) => { p.status = 'received'; });
              D.selections.forEach((s) => { s.chosen_option = (s.options || [{}])[0].key || 'a'; }); D.tasks.forEach((x) => { x.status = 'done'; }); D.messages.forEach((m) => { m.answered_at = new Date().toISOString(); });
              (D.visit_responses || []).length; return window.RA.loadAll(); }""")
            pg.wait_for_timeout(300); pg.click("nav.tabs [data-tab=project]"); pg.wait_for_timeout(300)
            if "all caught up" not in main(): print("note: not all cleared:", [x for x in main().split("\n") if x][:12])
        ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
