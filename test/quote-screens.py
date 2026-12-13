# Family price requests: the family asks with a screenshot, answers and own details; Ramon reads it in Spanish and prices it as a change order.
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
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8797), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-quote"; os.makedirs(OUT, exist_ok=True)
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
        pg.goto("http://127.0.0.1:8797/"); pg.wait_for_timeout(800)
        def shot(name):
            f = f"{OUT}/{role}-{name}.png"; pg.screenshot(path=f, full_page=True); shots.append(f)
        if role == "decision":
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(200); pg.click("main [data-go^='room/']"); pg.wait_for_timeout(400)
            pg.click("main [data-act=quote-request]"); pg.wait_for_timeout(200); shot("1-kind")
            pg.click("#modal [data-kind=flooring]"); pg.wait_for_timeout(150)
            pg.set_input_files("#modal [data-shot='0']", JPG); pg.wait_for_timeout(900)
            if "Nucore Oak" not in pg.inner_text("#modal"): errors.append("decision: screenshot not read")
            pg.fill("#modal [data-qnum=area]", "1000")
            pg.click("#modal [data-qopt='remove|carpet']"); pg.wait_for_timeout(80); pg.click("#modal [data-qopt='base|replace']"); pg.wait_for_timeout(80); pg.click("#modal [data-qopt='buyer|contractor']"); pg.wait_for_timeout(80)
            pg.fill("#modal #qXk", "Color"); pg.fill("#modal #qXv", "Driftwood, like the sample"); pg.click("#modal #qXadd"); pg.wait_for_timeout(100)
            pg.fill("#modal [data-plink='0']", "https://www.flooranddecor.com/vinyl/nucore-oak-driftwood-101138299.html"); pg.dispatch_event("#modal [data-plink='0']", "change"); pg.wait_for_timeout(100)
            shot("2-flooring")
            pg.click("#modal #qNext"); pg.wait_for_timeout(200); shot("3-review")
            t = pg.inner_text("#modal")
            for must in ["About 1,000 sq ft", "Yes, carpet", "Replace", "Driftwood, like the sample", "Floor & Decor"]:
                if must not in t: errors.append(f"decision: review missing {must!r}")
            pg.click("#modal #qSend"); pg.wait_for_timeout(500)
            ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='room_items' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
            if not ins or ins.get("kind") != "quote" or ins.get("category") != "flooring" or ins["answers"].get("area") != 1000 or ins["answers"].get("remove") != "carpet": errors.append(f"decision: request not saved right: {ins}")
            elif not (ins.get("links") or [""])[0].startswith("https://www.flooranddecor.com/") or "Color: Driftwood" not in (ins.get("notes") or ""): errors.append(f"decision: link or own detail missing: {ins}")
            elif ins["answers"]["products"][0].get("shot") is None: errors.append("decision: screenshot not attached")
        if role == "lead":
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(200); pg.click("main [data-go^='room/']:has-text('Guest bath')"); pg.wait_for_timeout(400)
            pg.click("main [data-act=room-item][data-id=rq1]"); pg.wait_for_timeout(300); shot("4-ramon-reads")
            t = pg.inner_text("#modal")
            for must in ["Unos 1,000 sq ft", "Sí, carpet", "Cambiar", "El encargado lo compra", "Esperando precio"]:
                if must not in t: errors.append(f"lead: request missing {must!r} in Spanish")
            pg.click("#modal #qPrice"); pg.wait_for_timeout(250)
            pg.fill("#modal #kP", "8900"); pg.fill("#modal #kD", "3"); pg.fill("#modal #kC", "5480")
            pg.locator("#modal #kInc input").nth(5).check(); pg.fill("#modal #kAdd", "Quarter round"); pg.click("#modal #kAddB"); shot("5-price")
            pg.click("#modal #save"); pg.wait_for_timeout(600)
            cv = pg.evaluate("window.__CALLS.filter(c => c[0]==='change_versions' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
            if not cv or cv.get("price_cents") != 890000 or cv.get("days_impact") != 3: errors.append(f"lead: change not priced: {cv}")
            elif "Moving furniture" not in cv.get("includes", []) or "Leveling the floor" not in cv.get("excludes", []) or "Quarter round" not in cv.get("includes", []) or not cv.get("valid_until"): errors.append(f"lead: included/not included wrong: {cv}")
            up = pg.evaluate("window.__CALLS.filter(c => c[0]==='room_items' && c[1]==='update').map(c => c[2]).slice(-1)[0]")
            if not up or up.get("status") != "priced" or not up.get("change_id"): errors.append(f"lead: request not marked priced: {up}")
            cc = pg.evaluate("window.__CALLS.filter(c => c[0]==='change_costs').length")
            if not cc: errors.append("lead: private cost not saved")
        if role == "sub":
            pg.goto("http://127.0.0.1:8797/#rooms"); pg.wait_for_timeout(400)
            if pg.locator("[data-act=quote-request]").count(): errors.append("sub: can ask for prices")
        ctx.close()
    b.close()
srv.shutdown()
print("\n".join(errors) if errors else f"OK, {len(shots)} screenshots")
sys.exit(1 if errors else 0)
