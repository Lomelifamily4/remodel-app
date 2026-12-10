# Chat reactions: 👍 👎 😊 on any message, "not an agreement" note, the team nudge to make a real agreement, and the double-send check.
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
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8795), functools.partial(H, directory=PUB))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []; shots = []
JPG = "/tmp/ra-test.jpg"
if not os.path.exists(JPG):
    from PIL import Image; Image.new("RGB", (40, 40), (200, 180, 160)).save(JPG)
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-react"; os.makedirs(OUT, exist_ok=True)
SEED = """(() => { const D = window.__DB; const th = D.threads.find((t) => t.kind === 'general').id;
  D.messages.push({ id: 'mx1', project_id: D.members[0].project_id || '11111111-1111-4111-8111-111111111111', thread_id: th, author_email: 'ramon@x.com', kind: 'text',
    body: 'El contacto extra son $120 y agrega 1 día', lang: 'es-MX-SON', translations: { en: 'The extra outlet is $120 and adds 1 day', 'es-MX-SON': 'El contacto extra son $120 y agrega 1 día' },
    created_at: new Date(Date.now() - 600e3).toISOString(), attachment_ids: [], meta: {} });
  D.message_reactions.push({ id: 'rx1', project_id: '11111111-1111-4111-8111-111111111111', message_id: 'mx1', email: 'annabel@x.com', emoji: '👍', created_at: new Date().toISOString(), removed_at: null });
  return window.RA.loadAll(); })()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for role, me, lang in [("decision","annabel@x.com","en"),("lead","ramon@x.com","es-MX-SON"),("owner","marc@masonpacificconstruction.com","en"),("sub","omar@x.com","es-MX-SON")]:
        ctx = b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        ctx.add_init_script(f"window.__ROLE='{role}';window.__ME='{me}';window.__LANG='{lang}';localStorage.clear();")
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page()
        pg.on("console", lambda m, role=role: errors.append(f"{role} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, role=role: errors.append(f"{role} pageerror: {e}"))
        pg.goto("http://127.0.0.1:8795/"); pg.wait_for_timeout(800)
        pg.evaluate(SEED); pg.wait_for_timeout(300)
        pg.click("nav.tabs [data-tab=chat]"); pg.wait_for_timeout(400)
        def shot(name):
            f = f"{OUT}/{role}-{name}.png"; pg.screenshot(path=f); shots.append(f)
        box = pg.locator(".msg[data-mid=mx1]")
        if role == "sub":
            assert pg.locator(".react-nudge").count() == 0, "sub sees nudge"
            continue
        assert box.count() == 1, "seeded message missing"
        chip = box.locator(".react[data-e='👍']").first
        assert chip.count() == 1, f"{role}: thumbs chip missing"
        if role == "decision":
            assert "You" in chip.inner_text(), "own reaction should say You"
            assert pg.locator(".react-nudge").count() == 0, "family must not see the team nudge"
            # react on another message: picker, note, toggle on and off
            other = pg.locator(".msg:has-text('drywall')").first
            pg.evaluate("window.scrollTo(0,0)"); y0 = pg.evaluate("window.scrollY")
            other.locator("[data-act=react-pick]").click(); pg.wait_for_timeout(150)
            pick = other.locator(".react-pick"); assert pick.is_visible(), "picker didn't open"
            assert "isn't an agreement" in pick.inner_text(), "not-an-agreement note missing"
            other.scroll_into_view_if_needed(); shot("1-picker")
            pick.locator(".react[data-e='😊']").click(); pg.wait_for_timeout(300)
            ins = [c for c in pg.evaluate("window.__CALLS") if c[0] == "message_reactions" and c[1] == "insert"]
            assert ins and ins[-1][2]["emoji"] == "😊", "insert not sent"
            assert other.locator(".reacts .react[data-e='😊'].mine").count() == 1, "chip not shown after reacting"
            assert pick.is_visible(), "picker should stay open while choosing"
            shot("2-reacted")
            # take it back by tapping the chip
            other.locator(".reacts .react[data-e='😊']").click(); pg.wait_for_timeout(300)
            up = [c for c in pg.evaluate("window.__CALLS") if c[0] == "message_reactions" and c[1] == "update"]
            assert up and up[-1][2].get("removed_at"), "take-back not sent"
            assert other.locator(".reacts .react[data-e='😊']").count() == 0, "chip still there after taking back"
            # thumbs-up on the price message is still only a reaction for the family
            box.locator(".reacts .react[data-e='👍']").click(); pg.wait_for_timeout(300)
            assert box.locator(".reacts .react[data-e='👍']").count() == 0, "own thumbs not removed"
            box.locator("[data-act=react-pick]").click(); box.locator(".react-pick .react[data-e='👍']").click(); pg.wait_for_timeout(300)
            assert box.locator(".reacts .react[data-e='👍'].mine").count() == 1, "re-react failed"
            # live refresh keeps the place in the chat
            pg.evaluate("window.scrollTo(0,0)"); pg.evaluate("window.RA.loadAll()"); pg.wait_for_timeout(400)
            assert pg.evaluate("window.scrollY") < 50, "chat jumped to the bottom on refresh"
        if role in ("lead", "owner"):
            nud = box.locator(".react-nudge")
            assert nud.count() == 1, f"{role}: nudge missing"
            box.scroll_into_view_if_needed(); shot("3-nudge")
            nud.locator("[data-act=to-agree]").click(); pg.wait_for_timeout(300)
            assert pg.locator("#modal").count() == 1, "save-as-agreement didn't open"
            shot("4-make-agreement"); pg.click("#modal [data-x]"); pg.wait_for_timeout(150)
            if pg.locator("#modal [data-d=y]").count(): pg.click("#modal [data-d=y]")
        if role == "owner":
            # double-send check (old messages from 30 minutes ago don't count)
            pg.fill("#msg", "Sounds good, thanks!"); pg.press("#msg", "Enter"); pg.wait_for_timeout(500)
            assert pg.locator("#modal #dNo").count() == 0, "asked about a 30-minute-old message"
            pg.fill("#msg", "See you at 8, the gate code is 1234"); pg.press("#msg", "Enter"); pg.wait_for_timeout(700)
            assert pg.locator("#modal #dNo").count() == 0, "asked on the first send"
            pg.fill("#msg", "See you at 8,  the gate code is 1234"); pg.press("#msg", "Enter"); pg.wait_for_timeout(300)
            assert pg.locator("#modal #dNo").count() == 1, "double-send check didn't ask"
            shot("5-already-sent")
            n0 = len([c for c in pg.evaluate("window.__CALLS") if c[0] == "messages" and c[1] == "insert"])
            pg.click("#modal #dNo"); pg.wait_for_timeout(300)
            assert len([c for c in pg.evaluate("window.__CALLS") if c[0] == "messages" and c[1] == "insert"]) == n0, "sent anyway"
            assert pg.input_value("#msg") == "", "box not cleared"
            pg.fill("#msg", "See you at 8, the gate code is 1234"); pg.press("#msg", "Enter"); pg.wait_for_timeout(300); pg.click("#modal #dYes"); pg.wait_for_timeout(600)
            assert len([c for c in pg.evaluate("window.__CALLS") if c[0] == "messages" and c[1] == "insert"]) == n0 + 1, "send again didn't send"
            pg.fill("#msg", "A brand new message"); pg.press("#msg", "Enter"); pg.wait_for_timeout(600)
            assert pg.locator("#modal #dNo").count() == 0, "asked about a new message"
        ctx.close()
    b.close()
srv.shutdown()
if errors: print("\n".join(errors)); sys.exit(1)
print(f"OK, {len(shots)} screenshots")
