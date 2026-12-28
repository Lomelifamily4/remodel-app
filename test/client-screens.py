# Client experience (2026-12-27 client review): one card per bill (phase + amount), one pay sheet with Zelle and the bill's
# items, no schedule approval for work bills, the Binder in Money / Budget / Papers with contracts to sign and keep,
# + Ask with every request on every tab (nothing taken away), quieter chat, plain words.
import sys, os, json, threading, http.server, functools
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
PORT = int(os.environ.get("PORT", "8810"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-client2"; os.makedirs(OUT, exist_ok=True)
FLAGS = "window.__FLAT_DAYS=true;window.__RCP=true;window.__RCP_SHARED=true;window.__PAYDUE=true;window.__DAYPLAN=true;"
errors = []; shots = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="UTC")
    ctx.add_init_script(f"window.__MULTI='family';window.__ROLE='decision';window.__ME='kim@x.com';window.__LANG='en';window.__EST='accepted';{FLAGS}localStorage.clear();")
    ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
    ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(f"console: {m.text}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1400)
    if pg.locator(".jobcard").count(): pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
    def go(h): pg.goto(f"http://127.0.0.1:{PORT}/#{h}"); pg.wait_for_timeout(1100); return pg.inner_text("main")
    def shot(name, full=True): f = f"{OUT}/{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)
    def close():
        if pg.locator("#modal").count(): pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
        if pg.locator("#modal [data-d=y]").count(): pg.click("#modal [data-d=y]"); pg.wait_for_timeout(200)
    # Home: one bill card
    t = go("project"); shot("1-home")
    if "Phase 1 bill · $5,100" not in t or "Review and pay" not in t: errors.append("home has no single bill card: " + t[t.find("Your turn"):t.find("Your turn") + 400])
    if "Approve the payment schedule" in t: errors.append("home still asks to approve the payment schedule for work bills")
    if "A-9 · Phase 1" in t: errors.append("final bill still shows as its own Confirm item")
    if "your project" not in pg.inner_text("header"): errors.append("header still shows the role name")
    if not pg.locator(".askfab").count(): errors.append("no + Ask button on home")
    # One pay sheet: items, Zelle, consent not ticked
    pg.locator("main [data-act=bill-pay]").first.click(); pg.wait_for_timeout(500); mt = pg.inner_text("#modal"); shot("2-pay", False)
    for w in ["Pay with Zelle", "(760) 505-7766", "Copy", "Due now", "$5,100", "I sent $5,100", "Ask a question about this bill"]:
        if w not in mt: errors.append(f"pay sheet missing {w!r}")
    if pg.locator("#modal #paC").count() and pg.locator("#modal #paC").is_checked(): errors.append("e-bill consent is ticked for them")
    if pg.input_value("#modal #paA") != "5,100": errors.append("amount not shown as money: " + pg.input_value("#modal #paA"))
    close()
    # Binder tabs
    t = go("files"); shot("3-binder-money")
    for w in ["Money", "Budget", "Papers", "Your money", "Your bills", "Waiting for you"]:
        if w not in t: errors.append(f"binder money missing {w!r}")
    if "Approve schedule" in t: errors.append("binder still asks to approve the schedule for work bills")
    if "Send Tony something" in t: errors.append("send card still in the Binder (it's in + Ask)")
    if t.count("$5,100") < 1: errors.append("bill amount missing in the Binder")
    pg.click("main [data-act=bin-tab][data-k=budget]"); pg.wait_for_timeout(500); t = pg.inner_text("main"); shot("4-binder-budget")
    if "Your budget" not in t or "Add-ons" not in t: errors.append("budget tab missing the budget or add-ons")
    pg.click("main [data-act=bin-tab][data-k=papers]"); pg.wait_for_timeout(500); t = pg.inner_text("main"); shot("5-binder-papers")
    if t.count("Phase 1 bill") != 1: errors.append("the waiting bill should show once (on top), not again in Papers")
    if "Recent activity" not in t: errors.append("papers tab missing Recent activity")
    # + Ask: every request in one place
    pg.click(".askfab"); pg.wait_for_timeout(400); mt = pg.inner_text("#modal"); shot("6-ask", False)
    for w in ["Ask a question", "Ask for something on a work day", "Ask for a work day", "Ask for a price", "Request a change", "Add a task", "Add to the punch list", "Mark time you're away", "Send a file, photo or receipt", "Add a room"]:
        if w not in mt: errors.append(f"+ Ask missing {w!r}")
    pg.click("#modal [data-act=add-task]"); pg.wait_for_timeout(400)
    if not pg.locator("#modal").count(): errors.append("+ Ask > Add a task didn't open")
    close()
    # Schedule asks are still there; chat without crew arrival notices
    t = go("schedule")
    if "Ask for a work day" not in t or "+ Ask for something this day" not in t: errors.append("schedule lost its asks")
    if "Plan in" in t: errors.append("day strip still says Plan in")
    t = go("chat"); shot("7-chat")
    if "The crew has arrived." in t: errors.append("crew arrival notices still in the family chat")
    if "slab samples" not in t: errors.append("real messages missing from chat")
    nav = pg.inner_text("nav.tabs")
    if "Rooms" in nav: errors.append("empty Rooms tab still shown")
    ctx.close()
    # A contract waiting to sign: the Binder opens on Papers, the Contracts area has Review and sign
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="UTC")
    ctx.add_init_script("window.__MULTI='family';window.__ROLE='decision';window.__ME='kim@x.com';window.__LANG='en';window.__EST='sent';window.__CT='sent';localStorage.clear();")
    ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
    ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1400)
    if pg.locator(".jobcard").count(): pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/#files"); pg.wait_for_timeout(1100); t = pg.inner_text("main"); shot("8-contract-to-sign")
    if "Contracts and change orders" not in t or "Review and sign" not in t: errors.append("waiting contract not signable in Papers: " + t[:500])
    if t.find("Review and sign") < t.find("Contracts and change orders"): errors.append("contract sign button shows above the Contracts area too")
    pg.click("main [data-act=agreement] >> text=Review and sign"); pg.wait_for_timeout(800)
    if not pg.locator("#modal").count(): errors.append("Review and sign didn't open the contract")
    ctx.close(); b.close()
srv.shutdown()
if errors: print("ERRORS:"); [print(" -", e) for e in errors]; sys.exit(1)
print(f"CLIENT SCREENS OK ({len(shots)} shots)")
