# Agreements: Ramon signs and sends a priced change; the family reviews and signs; subs see nothing.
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
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8796), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-agr"; os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me, lang in [("decision","annabel@x.com","en"),("lead","ramon@x.com","es-MX-SON"),("sub","omar@x.com","es-MX-SON")]:
        ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';localStorage.clear();")
        UP = []
        def api_route(r, _req=None, UP=UP):
            if "/api/upload" in r.request.url:
                body = r.request.post_data_buffer or b""
                pk = body.split(b'name="parent_kind"\r\n\r\n')[1].split(b"\r\n")[0].decode() if b'name="parent_kind"' in body else ""
                UP.append(pk)
                return r.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "attachment": {"id": "9b2f8c1e-0000-4000-8000-%012d" % len(UP)}}))
            if "/api/product" in r.request.url:
                return r.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "readable": True, "name": "Nucore Oak 6 mm LVP, Driftwood", "store": "Floor & Decor", "price": 2.79, "unit": "sq ft", "kind": "flooring"}))
            if "/api/receipt" in r.request.url:
                return r.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "vendor": "Home Depot", "date": "2026-12-07", "total": 184.37, "tax": 13.12, "trade": "paint", "items": [{"name": "Behr Ultra 5 gal", "qty": 1, "amount": 159.98}], "readable": True}))
            r.fulfill(status=200, content_type="application/json", body='{"ok":true,"id":"abcd1234ef","timestamp":"2026-12-08T06:30:00Z"}')
        ctx.route("**/api/**", api_route)
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m, role=role: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, role=role: errors.append(f"{role} pageerror: {e}"))
        pg.goto("http://127.0.0.1:8796/"); pg.wait_for_timeout(800)
        def shot(name):
            f = f"{OUT}/{role}-{name}.png"; pg.screenshot(path=f, full_page=True); shots.append(f)
        def draw(sel):
            box = pg.locator(sel + " canvas").bounding_box()
            pg.mouse.move(box["x"] + 20, box["y"] + 60); pg.mouse.down()
            for i in range(1, 20): pg.mouse.move(box["x"] + 20 + i * 12, box["y"] + 60 + (15 if i % 2 else -15))
            pg.mouse.up()
        if role == "lead":
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(200); pg.click("main [data-go^='room/']:has-text('Guest bath')"); pg.wait_for_timeout(400)
            pg.click("main [data-act=room-item][data-id=rq1]"); pg.wait_for_timeout(300); pg.click("#modal #qPrice"); pg.wait_for_timeout(250)
            pg.fill("#modal #kP", "8900"); pg.fill("#modal #kD", "3"); pg.click("#modal #save"); pg.wait_for_timeout(1500)
            if pg.locator("#modal #sPad").count() < 1: errors.append("lead: Sign and send didn't open after pricing")
            else:
                shot("1-sign-and-send")
                ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
                if not ins or ins.get("level") != 2 or ins.get("amount_cents") != 890000 or ins.get("owner_signers") != 2: errors.append(f"lead: agreement draft wrong: {ins}")
                pg.click("#modal #save"); pg.wait_for_timeout(200)
                if pg.evaluate("window.__CALLS.some(c => c[1]==='send_agreement')"): errors.append("lead: sent without the checkbox and signature")
                pg.check("#modal #sOk"); draw("#modal #sPad"); pg.click("#modal #save"); pg.wait_for_timeout(600)
                sent = pg.evaluate("window.__CALLS.filter(c => c[1]==='send_agreement').map(c => c[2]).slice(-1)[0]")
                if not sent or not sent.get("p_signature") or len(sent.get("p_name","")) < 3: errors.append(f"lead: send_agreement not called right: {sent}")
            # Save from chat: no change -> recorded agreement; a $0 scope change -> becomes a change order to sign
            pg.goto("http://127.0.0.1:8796/#chat"); pg.wait_for_timeout(500)
            pg.click("main [data-act=to-agree] >> nth=0"); pg.wait_for_timeout(250); pg.fill("#modal #gT", "Usar el portón lateral"); pg.fill("#modal #gS", "El equipo entra por el portón lateral.")
            shot("6-save-from-chat"); pg.click("#modal #save"); pg.wait_for_timeout(700)
            ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='agreements' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
            if not ins or ins.get("level") != 1 or ins.get("audience") != "all": errors.append(f"lead: recorded agreement wrong: {ins}")
            msg = pg.evaluate("window.__CALLS.filter(c => c[0]==='messages' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
            if not msg or not (msg.get("meta") or {}).get("agreement_id"): errors.append(f"lead: chat card not posted: {msg}")
            pg.click("main [data-act=to-agree] >> nth=0"); pg.wait_for_timeout(250); pg.click("#modal [data-q=scope]"); pg.wait_for_timeout(100)
            if "necesita firma" not in pg.inner_text("#modal"): errors.append("lead: $0 scope change not flagged for signatures")
            shot("7-needs-signature"); pg.click("#modal #save"); pg.wait_for_timeout(300)
            if pg.locator("#modal #cTitle").count() < 1: errors.append("lead: signed path didn't open a change order")
            pg.evaluate("document.getElementById('modal') && document.getElementById('modal').remove()")
            pg.goto("http://127.0.0.1:8796/#agreements"); pg.wait_for_timeout(500)
            pg.click("main [data-act=agr-new][data-k=final_signoff]"); pg.wait_for_timeout(250)
            if "garantía" not in pg.input_value("#modal #gS"): errors.append("lead: final sign-off template empty")
            pg.evaluate("document.getElementById('modal') && document.getElementById('modal').remove()")
            pg.goto("http://127.0.0.1:8796/#agreements"); pg.wait_for_timeout(500); shot("2-lead-agreements")
            if "A-1" not in pg.inner_text("main"): errors.append("lead: agreement not listed")
        if role == "decision":
            pg.goto("http://127.0.0.1:8796/#files"); pg.wait_for_timeout(500); shot("3-family-tab")
            t = pg.inner_text("body")
            if "Waiting for you" not in t or "Agreements" not in pg.inner_text("nav.tabs"): errors.append("decision: Agreements tab / waiting list missing")
            pg.click("main [data-act=agreement][data-id=ag1]"); pg.wait_for_timeout(300); shot("4-review")
            t = pg.inner_text("#modal")
            for must in ["Underlayment", "Moving furniture", "$33,900", "Ramon Rodriguez"]:
                if must not in t: errors.append(f"decision: review missing {must!r}")
            pg.click("#modal #aSign"); pg.wait_for_timeout(300)
            pg.fill("#modal #sName", "Annabel Jamison"); pg.click("#modal #save"); pg.wait_for_timeout(200)
            if pg.evaluate("window.__CALLS.some(c => c[1]==='sign_agreement')"): errors.append("decision: signed without consent/signature")
            pg.check("#modal #sCon"); draw("#modal #sPad"); shot("5-sign"); pg.click("#modal #save"); pg.wait_for_timeout(700)
            sg = pg.evaluate("window.__CALLS.filter(c => c[1]==='sign_agreement').map(c => c[2]).slice(-1)[0]")
            if not sg or sg.get("p_hash") != "h1" or not sg.get("p_signature"): errors.append(f"decision: sign_agreement wrong: {sg}")
            if not pg.evaluate("window.__CALLS.some(c => c[0]==='esign_consents' && c[1]==='insert')"): errors.append("decision: consent not saved")
            if not pg.evaluate("window.__CALLS.some(c => c[1]==='approve_record')"): errors.append("decision: approval record not written after signing")
        if role == "decision":
            pg.goto("http://127.0.0.1:8796/#chat"); pg.wait_for_timeout(500)
            if "AGREEMENT A-2" not in pg.inner_text("main"): errors.append("decision: chat agreement card missing")
            pg.click("main [data-act=agreement][data-id=ag2]"); pg.wait_for_timeout(300); shot("8-confirm-card")
            if pg.locator("#modal #aPdf").count() < 1: errors.append("decision: no PDF button")
            pg.click("#modal #aSign"); pg.wait_for_timeout(250)
            if pg.locator("#modal #sPad").count(): errors.append("decision: confirm asks for a signature")
            if pg.locator("#modal #sCon").count(): pg.check("#modal #sCon")
            pg.click("#modal #save"); pg.wait_for_timeout(500)
            c2 = pg.evaluate("window.__CALLS.filter(c => c[1]==='sign_agreement').map(c => c[2]).slice(-1)[0]")
            if not c2 or c2.get("p_id") != "ag2" or c2.get("p_signature") is not None: errors.append(f"decision: confirm wrong: {c2}")
        if role == "sub":
            pg.goto("http://127.0.0.1:8796/#files"); pg.wait_for_timeout(400)
            if "A-1" in pg.inner_text("body") or pg.evaluate("window.__CALLS.some(c => c[0]==='agreements')"): errors.append("sub: sees or asks for agreements")
        ctx.close()
    b.close()
srv.shutdown()
print("\n".join(errors) if errors else f"OK, {len(shots)} screenshots")
sys.exit(1 if errors else 0)
