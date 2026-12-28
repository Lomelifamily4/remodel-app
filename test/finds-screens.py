# Store finds: family snaps a shelf tag -> app reads it -> wishlist / please get this -> Ramon's shopping list (add, needs a price, not this one).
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
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8791), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-finds"; os.makedirs(OUT, exist_ok=True)
n_up = [0]
def api_reply(url):
    if "/api/upload" in url:
        n_up[0] += 1; return json.dumps({"ok": True, "attachment": {"id": "9b2f8c1e-0000-4000-8000-%012d" % n_up[0]}})
    if "/api/product" in url:
        return json.dumps({"ok": True, "readable": True, "name": "Glacier Bay 30 in. Bath Vanity in White", "brand": "Glacier Bay", "store": "Home Depot", "price": 298, "unit": "each", "model": "30BVW", "sku": "1006542931", "internet_no": "318284017", "color": "White"})
    return '{"ok":true}'
def boot(pg, port=8791):
    pg.goto(f"http://127.0.0.1:{port}/"); pg.wait_for_function("window.RA && window.RA.S.D && window.RA.S.D.visits && window.RA.S.D.visits.length > 0", timeout=10000); pg.wait_for_timeout(500)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me, lang in [("decision","annabel@x.com","en"),("lead","ramon@x.com","es-MX-SON"),("sub","omar@x.com","es-MX-SON")]:
        ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';localStorage.clear();")
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body=api_reply(r.request.url)))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m, role=role: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, role=role: errors.append(f"{role} pageerror: {e}"))
        boot(pg)
        def shot(name, full=False):
            f = f"{OUT}/{role}-{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)
        main = lambda: pg.locator("main").inner_text()
        calls = lambda t, op: [c for c in pg.evaluate("window.__CALLS") if c[0] == t and c[1] == op]
        if role == "sub":
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(300)
            assert "Wishlist" not in main() and "Lista de deseos" not in main(), "sub sees the wishlist"
            assert not calls("store_finds", "select"), "sub app asked for store finds"
            ctx.close(); continue
        if role == "decision":
            pg.click("nav.tabs [data-tab=rooms]"); pg.wait_for_timeout(300)
            assert "Wishlist" in main(), "wishlist card missing on Rooms"
            shot("rooms-wishlist-card")
            pg.click("main [data-act=store-find]"); pg.wait_for_timeout(300)
            assert pg.locator("#modal #sfCam").count() == 1, "camera missing"; shot("1-snap")
            pg.set_input_files("#modal #sfCam", JPG); pg.wait_for_timeout(500)
            pg.set_input_files("#modal #sfCam", JPG); pg.wait_for_timeout(500)
            assert pg.locator("#modal img").count() == 2, "photos not shown"
            pg.click("#modal #sfRead"); pg.wait_for_timeout(1200)
            t = pg.locator("#modal").inner_text()
            for w in ["Glacier Bay 30 in. Bath Vanity in White", "Internet #318284017", "Store SKU 1006542931", "$298", "Open on Home Depot"]:
                assert w in t, f"read screen missing {w}: {t[:400]}"
            href = pg.locator("#modal a[target=_blank]").first.get_attribute("href")
            assert href == "https://www.homedepot.com/p/318284017", href
            prod = [c for c in pg.evaluate("performance.getEntriesByType('resource').map(e=>e.name)") if "/api/product" in c]
            assert prod, "reader not called"
            pg.locator("#modal [data-list^='r:']").first.click(); pg.wait_for_timeout(150)
            pg.fill("#modal #sfNote", "Love this for the guest bath"); shot("2-check")
            pg.click("#modal #sfAsk"); pg.wait_for_timeout(900)
            ins = calls("store_finds", "insert")
            assert ins and ins[-1][2]["status"] == "requested" and ins[-1][2]["link"] == "https://www.homedepot.com/p/318284017" and len(ins[-1][2]["photo_ids"]) == 2 and ins[-1][2]["room_id"], f"find not saved right: {ins[-1:]}"
            # type one in, new list, just save
            pg.click("main [data-act=store-find]"); pg.wait_for_timeout(300); pg.click("#modal #sfType"); pg.wait_for_timeout(200)
            pg.fill("#modal #sfName", "Hampton Bay 3-light vanity fixture"); pg.fill("#modal #sfStore", "Home Depot"); pg.fill("#modal #sfPrice", "129")
            pg.click("#modal [data-list=new]"); pg.wait_for_timeout(150); pg.fill("#modal #sfNewList", "Lighting ideas"); pg.click("#modal #sfSave"); pg.wait_for_timeout(900)
            ins = calls("store_finds", "insert")
            assert ins[-1][2]["status"] == "saved" and ins[-1][2]["list_name"] == "Lighting ideas" and ins[-1][2]["price_cents"] == 12900, ins[-1]
            # no name -> stays open
            pg.click("main [data-act=store-find]"); pg.wait_for_timeout(300); pg.click("#modal #sfType"); pg.wait_for_timeout(200); pg.click("#modal #sfAsk"); pg.wait_for_timeout(400)
            assert pg.locator("#modal").count() == 1 and len(calls("store_finds", "insert")) == 2, "saved without a name"
            pg.evaluate("document.getElementById('modal').remove()")
            pg.evaluate("window.RA.loadAll()"); pg.wait_for_timeout(400)
            pg.click("main [data-go=wishlist]"); pg.wait_for_timeout(300)
            t = main()
            assert "Waiting for the project lead" in t and "Lighting ideas" in t and "Ask the project lead to get it" in t and "Ramon" not in t, t[:600]
            assert pg.locator("header.top h1").inner_text() == "Wishlist" and pg.locator("header.top [data-act=back]").count() == 1
            shot("3-wishlist", True)
            pg.click("main [data-act=find-ask]"); pg.wait_for_timeout(500)
            assert calls("store_finds", "update")[-1][2]["status"] == "requested"
            pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(300)
            pg.click(".askfab"); pg.wait_for_timeout(300)
            assert pg.locator("#modal [data-act=store-find]").count() == 1, "Store find missing from + Ask"; pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
        if role == "lead":
            pg.evaluate("""() => { const D = window.__DB, P = '11111111-1111-4111-8111-111111111111', now = new Date().toISOString();
              D.store_finds.push({ id: 'f1', project_id: P, name: 'Glacier Bay 30 in. Bath Vanity in White', brand: 'Glacier Bay', store: 'Home Depot', price_cents: 29800, qty: 1, internet_no: '318284017', sku: '1006542931', model: '30BVW', note: 'Love this for the guest bath', photo_ids: [], status: 'requested', created_by: 'annabel@x.com', created_at: now, room_id: D.rooms[0].id, list_name: null, archived_at: null },
                { id: 'f2', project_id: P, name: 'Hampton Bay 3-light fixture', store: 'Home Depot', price_cents: 12900, qty: 2, photo_ids: [], status: 'requested', created_by: 'josh@x.com', created_at: now, list_name: 'Lighting ideas', archived_at: null },
                { id: 'f3', project_id: P, name: 'Daltile subway tile', store: 'Floor & Decor', price_cents: 429, unit: 'sq ft', qty: 1, photo_ids: [], status: 'requested', created_by: 'annabel@x.com', created_at: now, list_name: 'Kitchen', archived_at: null });
              return window.RA.loadAll(); }"""); pg.wait_for_timeout(400)
            pg.click("nav.tabs [data-tab=files]"); pg.wait_for_timeout(300)
            assert "3 cosas de la tienda de Annabel y Josh" in main(), "office row missing: " + main()[:500]
            pg.locator("main [data-go=compras]").first.click(); pg.wait_for_timeout(300)
            t = main()
            assert "De Annabel y Josh" in t and "3 nuevos" in t and "Ver en Home Depot" in t, t[:500]
            shot("4-shopping-list"); shot("4-shopping-list-full", True)
            pg.locator("main [data-act=find-accept][data-id=f1]").click(); pg.wait_for_timeout(700)
            mi = calls("materials", "insert")[-1][2]
            assert mi["name"].startswith("Glacier Bay") and mi["est_cents"] == 29800 and mi["link"] == "https://www.homedepot.com/p/318284017" and mi["item_no"] == "318284017" and "De Annabel" in mi["notes"], mi
            up = calls("store_finds", "update")[-1][2]; assert up["status"] == "on_list" and up["material_id"], up
            pg.locator("main [data-act=find-decline][data-id=f2]").click(); pg.wait_for_timeout(300)
            pg.click("#modal #frGo"); pg.wait_for_timeout(300); assert pg.locator("#modal").count() == 1, "declined without a reason"
            pg.fill("#modal #frR", "No cabe arriba del espejo"); pg.click("#modal #frGo"); pg.wait_for_timeout(600)
            up = calls("store_finds", "update")[-1][2]; assert up["status"] == "declined" and up["reply"], up
            pg.locator("main [data-act=find-price][data-id=f3]").click(); pg.wait_for_timeout(300); shot("5-needs-price")
            pg.fill("#modal #frR", "No estaba en el contrato, les mando precio"); pg.click("#modal #frGo"); pg.wait_for_timeout(700)
            up = calls("store_finds", "update")[-1][2]; assert up["status"] == "needs_price", up
            assert pg.locator("#modal #cTitle").count() == 1, "change order didn't open"
            assert "Daltile" in pg.input_value("#modal #cScope"), "change scope not filled"
            pg.evaluate("document.getElementById('modal').remove()")
            # bought on the list -> find shows Bought
            pg.evaluate("""() => { const D = window.__DB; const f = D.store_finds.find((x) => x.id === 'f1'); f.status = 'on_list'; f.material_id = 'mtest'; D.materials.push({ id: 'mtest', project_id: f.project_id, name: 'Glacier Bay vanity', status: 'picked_up', archived_at: null, created_at: new Date().toISOString() }); return window.RA.loadAll(); }""")
            pg.wait_for_timeout(600)
            ups = [c for c in calls("store_finds", "update") if c[2].get("status") == "bought"]
            assert ups, "bought didn't carry over to the family's find"
        ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
