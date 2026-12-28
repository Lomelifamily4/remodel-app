# Billing page (2026-12-27 billing review): one "ready to bill" number everywhere, the ladder, the bills list with
# "I received it", By day, the final bill section; the family's Your money card and one Pay card on home.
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
PORT = int(os.environ.get("PORT", "8808"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=PUB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ra-billing"; os.makedirs(OUT, exist_ok=True)
FLAGS = "window.__FLAT_DAYS=true;window.__RCP=true;window.__PAYDUE=true;"
errors = []; shots = []
MONEY = re.compile(r"\$[\d,]+(?:\.\d\d)?")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    def ctx_for(multi, role, me, extra=""):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="UTC")
        ctx.add_init_script(f"window.__MULTI={json.dumps(multi)};window.__ROLE='{role}';window.__ME='{me}';window.__LANG='en';window.__EST='accepted';{extra}localStorage.clear();")
        PDF = open(os.path.join(ROOT, "test", "fixtures-final-bill.pdf"), "rb").read()
        ctx.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/pdf", body=PDF) if "agreement-pdf" in r.request.url else r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        pg = ctx.new_page(); tag = multi
        pg.on("console", lambda m, tag=tag: errors.append(f"{tag} console: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e, tag=tag: errors.append(f"{tag} pageerror: {e}"))
        return ctx, pg
    def into_smith(pg):
        pg.goto(f"http://127.0.0.1:{PORT}/"); pg.wait_for_timeout(1300)
        if pg.locator(".jobcard").count(): pg.click(".jobcard >> text=Smith Kitchen"); pg.wait_for_timeout(1200)
    def go(pg, h): pg.goto(f"http://127.0.0.1:{PORT}/#{h}"); pg.wait_for_timeout(1100); return pg.inner_text("main")
    def shot(pg, name, full=True): f = f"{OUT}/{name}.png"; pg.screenshot(path=f, full_page=full); shots.append(f)

    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", FLAGS); into_smith(pg)
    t = go(pg, "billing"); shot(pg, "1-billing")
    for w in ["Work done", "Billed to Kim", "Paid", "Owed now", "Ready to bill", "Bills", "By day", "Final bill A-9", "Open or download the PDF", "Earlier payment plan"]:
        if w not in t: errors.append(f"billing page missing {w!r}")
    m = re.search(r"Ready to bill\n(\$[\d,.]+)", t); ready = m.group(1) if m else None
    if not ready: errors.append("no ready-to-bill amount")
    # the same number on Estimate, Office and close-out
    e = go(pg, "estimate")
    if ready and f"Ready to bill: {ready}" not in e: errors.append(f"estimate shows another ready number than {ready}")
    o = go(pg, "files")
    if ready and f"Ready to bill: {ready}" not in o: errors.append(f"office shows another ready number than {ready}")
    if "Billing" not in o: errors.append("office has no Billing area")
    c = go(pg, "closeout")
    if ready and f"{ready} ready to bill" not in c: errors.append("close-out checklist doesn't show the same ready number")
    if "$0 not billed yet" in c: errors.append("close-out still says $0 not billed yet")
    sc = go(pg, "scorecard")
    if ready and f"{ready} ready to bill" not in sc: errors.append("scorecard doesn't link the same ready number")
    if pg.locator("main [data-act=est-bill]").count(): errors.append("scorecard still has its own Bill it button")
    # Bill it from Billing opens the bill sheet with the same total
    go(pg, "billing"); pg.click("main [data-act=est-bill]"); pg.wait_for_timeout(500)
    mt = pg.inner_text("#modal")
    if "Bill the work done" not in mt or (ready and ready not in mt): errors.append("Bill it sheet total differs: " + mt[-160:])
    pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
    if pg.locator("#modal [data-d=y]").count(): pg.click("#modal [data-d=y]")
    # a bill opens with its items; the earlier plan rows offer I received it
    if pg.locator("main [data-act=bill-open]").count():
        pg.locator("main [data-act=bill-open]").first.click(); pg.wait_for_timeout(400); shot(pg, "2-bill", False)
        if not pg.locator("#modal").count(): errors.append("bill didn't open")
        else: pg.click("#modal [data-x]"); pg.wait_for_timeout(200)
    else: errors.append("no bills to open")
    if not pg.locator("main [data-act=pay-received]").count(): errors.append("no I received it on waiting bills")
    pg.evaluate("document.querySelector('details.card') && (document.querySelector('details.card').open = true)"); shot(pg, "3-billing-earlier")
    # PDFs open inside the app (a home-screen app blocks new tabs): the sent final bill, then the preview
    pg.click("main [data-act=bill-pdf]"); pg.wait_for_timeout(2500)
    if not pg.locator("#pdfLayer #pdfBox canvas").count(): errors.append("final bill PDF didn't show in the app: " + (pg.inner_text("#pdfLayer")[:200] if pg.locator("#pdfLayer").count() else "no layer"))
    shot(pg, "6-pdf-sheet", False); pg.click("#pdfLayer [data-px]"); pg.wait_for_timeout(300)
    ctx.close()
    ctx, pg = ctx_for("owner", "owner", "marc@masonpacificconstruction.com", "window.__FLAT_DAYS=true;window.__RCP=true;"); into_smith(pg)
    t = go(pg, "billing")
    if "Make the final bill" not in t: errors.append("no Make the final bill on Billing")
    pg.click("main [data-act=final-bill]"); pg.wait_for_timeout(600)
    pg.click("#modal #fbP"); pg.wait_for_timeout(2500)
    if not pg.locator("#pdfLayer #pdfBox canvas").count(): errors.append("preview didn't show in the app: " + (pg.inner_text("#pdfLayer")[:200] if pg.locator("#pdfLayer").count() else "no layer"))
    shot(pg, "7-preview", False)
    pg.click("#pdfLayer [data-px]"); pg.wait_for_timeout(400)
    if not pg.locator("#modal #fbS").count(): errors.append("closing the preview didn't leave the final bill sheet open")
    if not pg.locator("#modal #fbS").count(): errors.append("closing the preview didn't go back to the final bill")
    ctx.close()

    # Family: Your money first, one Pay card on home
    ctx, pg = ctx_for("family", "decision", "kim@x.com", FLAGS); into_smith(pg)
    t = go(pg, "files"); shot(pg, "4-family-binder")
    for w in ["Your money", "Billed", "Paid", "Due now", "$5,100"]:
        if w not in t: errors.append(f"family binder missing {w!r}")
    if "MASON" in t: pass
    h = go(pg, "project"); shot(pg, "5-family-home")
    if "Phase 1 bill · $5,100" not in h: errors.append("family home doesn't show one bill card: " + h[h.find("Your turn"):h.find("Your turn")+300])
    if h.count("I sent it") > 1: errors.append("family home still lists each request")
    ctx.close()
    b.close()
srv.shutdown()
if errors: print("ERRORS:"); [print(" -", e) for e in errors]; sys.exit(1)
print(f"BILLING SCREENS OK ({len(shots)} shots)")
