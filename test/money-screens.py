# Job money screens: team can use budgets, materials, receipts, crew hours and export; family and subs never see any of it.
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
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-money"; os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me, lang in [("owner","marc@masonpacificconstruction.com","en"),("lead","ramon@x.com","es-MX-SON"),("decision","annabel@x.com","en"),("sub","omar@x.com","es-MX-SON")]:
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
        if role in ("owner", "lead"):
            pg.goto("http://127.0.0.1:8799/#money"); pg.wait_for_timeout(500); shot("money")
            txt = pg.inner_text("main")
            for must in (["Projected profit", "Needs attention", "By piece of work", "Downstairs painting"] if role == "owner" else ["Ganancia proyectada", "Pendientes", "Equipo y tarifas"]):
                if must not in txt: errors.append(f"{role}: money page missing {must!r}")
            pg.click("main [data-act=work-money]"); pg.wait_for_timeout(250); shot("work-money")
            pg.fill("#bM", "1700"); pg.click("#modal #save"); pg.wait_for_timeout(300)
            if not pg.evaluate("window.__CALLS.some(c => c[0]==='work_budgets' && c[1]==='upsert')"): errors.append(f"{role}: budget not saved")
            pg.goto("http://127.0.0.1:8799/#compras"); pg.wait_for_timeout(400); shot("compras")
            pg.click("main [data-act=mat-next]"); pg.wait_for_timeout(250)
            if pg.locator("main a:has-text('Home Depot ↗')").count() < 1: errors.append(f"{role}: shopping list missing the store link")
            pg.click("main [data-act=add-material]"); pg.wait_for_timeout(200)
            pg.fill("#mL", "https://www.lowes.com/pd/Kichler-Lara-3-Light-Black-Vanity-Light/5013345017"); pg.dispatch_event("#mL", "change"); pg.wait_for_timeout(150)
            if "Kichler" not in pg.input_value("#mN") or pg.input_value("#mS") != "Lowe's": errors.append(f"{role}: link did not fill name/store: {pg.input_value('#mN')!r} {pg.input_value('#mS')!r}")
            shot("material"); pg.click("#modal #save"); pg.wait_for_timeout(300)
            ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='materials' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
            if not ins or ins.get("item_no") != "5013345017" or not str(ins.get("link","")).startswith("https://www.lowes.com/"): errors.append(f"{role}: link not saved: {ins}")
            pg.click("main [data-act=add-material]"); pg.wait_for_timeout(200); pg.fill("#mL", "javascript:alert(1)"); pg.dispatch_event("#mL", "change"); pg.wait_for_timeout(100)
            if "web link" not in pg.inner_text("#mLinfo") and "link" not in pg.inner_text("#mLinfo"): errors.append(f"{role}: bad link not flagged")
            pg.fill("#mL", ""); pg.dispatch_event("#mL", "change"); pg.fill("#mN", "Caulk"); pg.click("#modal #save"); pg.wait_for_timeout(300)
            ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='materials' && c[1]==='insert').map(c => c[2]).slice(-1)[0]")
            if ins.get("link"): errors.append(f"{role}: unsafe link saved")
            pg.click("main [data-act=add-cost]"); pg.wait_for_timeout(200)
            pg.select_option("#cW", index=1); pg.wait_for_timeout(100); pg.set_input_files("#cF", JPG); pg.wait_for_timeout(1200)
            if pg.locator(".cMat").count(): pg.locator(".cMat").first.check()
            nl = pg.locator("#modal .lnN").count()
            if nl < 1: errors.append(f"{role}: receipt items not listed")
            else:
                pg.select_option("#modal .lnT >> nth=0", "electrical"); pg.wait_for_timeout(150)
            shot("receipt-work"); pg.click("#modal #save"); pg.wait_for_timeout(400)
            lines = pg.evaluate("window.__CALLS.filter(c => c[0]==='cost_lines' && c[1]==='insert').map(c => c[2]).flat()")
            if not lines: errors.append(f"{role}: no receipt lines saved")
            else:
                if sum(l["share_cents"] for l in lines) != 18437: errors.append(f"{role}: lines don't add up to the total: {[l['share_cents'] for l in lines]}")
                if lines[0]["trade"] != "electrical": errors.append(f"{role}: changed trade not saved")
                if not any(l.get("is_rest") for l in lines): errors.append(f"{role}: no 'rest of receipt' line for the unread part")
                if lines[-1]["trade"] is not None: errors.append(f"{role}: untouched line should follow the receipt")
            ins = pg.evaluate("window.__CALLS.filter(c => c[0]==='costs' && c[1]==='insert').map(c => c[2])")
            if not ins or not ins[-1].get("activity_id"): errors.append(f"{role}: receipt not linked to work: {ins}")
            pg.goto("http://127.0.0.1:8799/#money"); pg.wait_for_timeout(400)
            pg.click("main [data-act=crew-rates]"); pg.wait_for_timeout(200); shot("crew")
            if pg.locator("#modal .rate").count() < 1: errors.append(f"{role}: can't see crew rates (this project gives the lead full money)")
            pg.click("#modal [data-x]"); pg.wait_for_timeout(100)
            pg.evaluate("document.querySelector('main [data-act=labor-day]') && document.querySelector('main [data-act=labor-day]').click()"); pg.wait_for_timeout(250)
            if pg.locator("#modal .hr").count():
                shot("labor-day"); pg.locator("#modal .hr").first.fill("9"); pg.wait_for_timeout(100)
                if pg.locator("#modal #lDup [data-dup=split]").count(): pg.click("#modal #lDup [data-dup=split]")  # same person already on other work that day
                pg.click("#modal #save"); pg.wait_for_timeout(300)
                if not pg.evaluate("window.__CALLS.some(c => c[0]==='rpc' && c[1]==='log_crew_day')"): errors.append(f"{role}: labor not logged")
            pg.click("main [data-act=link-costs]") if pg.locator("main [data-act=link-costs]").count() else None; pg.wait_for_timeout(200); shot("link"); pg.evaluate("document.getElementById('modal') && document.getElementById('modal').remove()")
            pg.evaluate("() => { window.__dl = 0; const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if (this.download) { window.__dl++; return; } return o.call(this); }; return 1; }")
            pg.click("main [data-act=export-csv]"); pg.wait_for_timeout(300)
            if pg.evaluate("window.__dl") != 1: errors.append(f"{role}: csv not downloaded")
        else:
            pg.goto("http://127.0.0.1:8799/#money"); pg.wait_for_timeout(500); shot("money-blocked")
            t = pg.inner_text("body")
            for bad in ["profit", "Projected", "Ganancia", "budget", "Presupuesto", "Luis", "Exterior paint", "Job money", "Dinero de la obra"]:
                if bad in t: errors.append(f"{role}: sees {bad!r}")
            for tab in ["files", "project"]:
                if pg.locator(f"nav.tabs [data-tab={tab}]").count():
                    pg.click(f"nav.tabs [data-tab={tab}]"); pg.wait_for_timeout(250)
                    t = pg.inner_text("body")
                    for bad in ["Job money", "Dinero de la obra", "Shopping list", "Lista de compras"]:
                        if bad in t: errors.append(f"{role}: {tab} shows {bad!r}")
            n = pg.evaluate("window.__CALLS.filter(c => ['work_budgets','materials','crew','crew_logs','crew_rates','change_costs','option_costs','sub_agreements'].includes(c[0])).length")
            if n: errors.append(f"{role}: asked the database for team money tables {n} times")
        ctx.close()
    b.close()
srv.shutdown()
print("\n".join(errors) if errors else f"OK, {len(shots)} screenshots")
sys.exit(1 if errors else 0)
