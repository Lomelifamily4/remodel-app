# Office tab: the team's hub (quick buttons, Waiting on you, money snapshot, Everything else). Family keeps Agreements; subs have no 5th tab.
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
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8794), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-office"; os.makedirs(OUT, exist_ok=True)
SEED = """(() => { const D = window.__DB, P = '11111111-1111-4111-8111-111111111111';
  const th = D.threads.find((t) => t.kind === 'general').id;
  D.messages.push({ id: 'mq1', project_id: P, thread_id: th, author_email: 'josh@x.com', kind: 'text', body: 'What time does Omar finish today?', lang: 'en', translations: {}, created_at: new Date(Date.now() - 1500e3).toISOString(), attachment_ids: [], meta: {}, needs_answer_from: window.__ME });
  if (D.payments && D.payments[0]) { D.payments[0].status = 'sent'; D.payments[0].sent_by = 'josh@x.com'; D.payments[0].sent_amount_cents = 100000; D.payments[0].sent_ref = 'Zelle'; D.payments[0].sent_at = new Date().toISOString(); }
  return window.RA.loadAll(); })()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me, lang in [("owner","marc@masonpacificconstruction.com","en"),("lead","ramon@x.com","es-MX-SON"),("decision","annabel@x.com","en"),("sub","omar@x.com","es-MX-SON")]:
        ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';localStorage.clear();")
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m, role=role: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, role=role: errors.append(f"{role} pageerror: {e}"))
        pg.goto("http://127.0.0.1:8794/"); pg.wait_for_timeout(800)
        pg.evaluate(SEED); pg.wait_for_timeout(300)
        def shot(name, full=False):
            f = f"{OUT}/{role}-{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)
        tab = pg.locator("nav.tabs [data-tab=files]")
        if role == "sub":
            assert tab.count() == 0, "sub has a 5th tab"; ctx.close(); continue
        label = tab.inner_text()
        if role == "decision":
            assert "Binder" in label, label
            tab.click(); pg.wait_for_timeout(300)
            assert pg.locator(".otile[data-act=add-cost]").count() == 0, "family sees the Office"
            body = pg.locator("main").inner_text()
            for w in ["Job money", "Waiting on you", "Projected", "+ Cost", "Job costs", "Crew hours"]:
                assert w not in body, f"family sees {w}"
            if pg.locator("main [data-act=bin-tab][data-k=papers]").count(): pg.click("main [data-act=bin-tab][data-k=papers]"); pg.wait_for_timeout(400); body = pg.locator("main").inner_text()
            assert ("Agreements" in body or "Contracts" in body or "Bills" in body or "Recent activity" in body or "How agreements work" in body), "family's papers missing: " + body[:300]
            shot("agreements-tab"); ctx.close(); continue
        en = role == "owner"
        assert ("Office" if en else "Oficina") in label, label
        assert tab.locator(".dot").count() == 1, "no count on Office tab"
        tab.click(); pg.wait_for_timeout(400)
        assert pg.locator(".otiles .otile").count() == 5, "quick buttons missing (Cost, Crew hours, Receipts, Shopping list, Price or change)"
        body = pg.locator("main").inner_text()
        for w in (["Waiting on you", "Price it", "Got it", "Josh: “What time", "Everything else", "Job money", "Still to collect"] if en else ["Te toca", "Dar precio", "Recibido", "Todo lo demás", "Dinero de la obra"]):
            assert w in body, f"{role}: missing {w}"
        n = int(tab.locator(".dot").inner_text().replace("+", ""))
        assert n >= 3, f"count too low {n}"
        shot("office"); shot("office-full", True)
        # quick buttons
        pg.locator(".otile[data-act=add-cost]").click(); pg.wait_for_timeout(300)
        assert pg.locator("#modal").count() == 1, "receipt didn't open"; pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
        pg.locator(".otile[data-act=office-price]").click(); pg.wait_for_timeout(300)
        assert pg.locator("#modal #newChg").count() == 1, "price/change didn't open"; shot("price-or-change")
        if pg.locator("#modal [data-q]").count():
            pg.locator("#modal [data-q]").first.click(); pg.wait_for_timeout(300); assert pg.locator("#modal").count() == 1, "quote didn't open"
        pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
        if pg.locator("#modal [data-d=y]").count(): pg.click("#modal [data-d=y]")
        pg.locator(".otile[data-go=crewhours]").click(); pg.wait_for_timeout(400)
        assert pg.locator("header.top h1").inner_text() in ("Crew hours", "Horas del equipo"), "crew hours tile didn't open the page"; pg.go_back(); pg.wait_for_timeout(300)
        pg.locator(".otile[data-go=compras]").click(); pg.wait_for_timeout(300)
        assert pg.locator("header.top h1").inner_text() in ("Shopping list", "Lista de compras"); pg.go_back(); pg.wait_for_timeout(300)
        # everything else pages, with a back arrow
        for go, title in [("agreements", "Agreements & payments" if en else "Acuerdos y pagos"), ("subs", "Subcontractors" if en else "Subcontratistas"), ("docs", "Documents" if en else "Documentos"), ("log", "Daily log" if en else "Bitácora diaria"), ("money", "Job money" if en else "Dinero de la obra")]:
            pg.locator(f"main [data-go={go}]").first.click(); pg.wait_for_timeout(300)
            assert pg.locator("header.top h1").inner_text() == title, (go, pg.locator("header.top h1").inner_text())
            assert pg.locator("header.top [data-act=back]").count() == 1, "no back arrow"
            if go == "agreements":
                assert pg.locator("main").inner_text().count("A-") >= 1, "agreements missing"; shot("agreements-page")
            if go == "subs":
                st = pg.locator("main").inner_text()
                assert ("Sub agreements" in st or "Acuerdos con subs" in st), "Subcontractors page shows the wrong page: " + st[:200]
                shot("subs-page")
            pg.click("header.top [data-act=back]"); pg.wait_for_timeout(300)
            assert pg.locator(".otiles").count() == 1, f"back from {go} didn't return to the Office"
        # a waiting-row action opens
        pg.locator("main .item .btn[data-act=pay-received]").first.click(); pg.wait_for_timeout(300)
        assert pg.locator("#modal").count() == 1, "Got it didn't open"
        ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
