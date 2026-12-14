"""Builds the one-page "Add the app to your home screen" guides (English and Spanish) into public/guides/.

Run from the repo root:  python3 tools/home-screen-guide/build.py [app address]
Default address: remodel.masonpacificconstruction.com. Rebuild and push if the app's address ever changes.
Needs: pip install qrcode playwright (and `playwright install chromium`).
"""
import pathlib, shutil, sys, tempfile
import qrcode
from qrcode.image.svg import SvgPathImage
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ADDR = (sys.argv[1] if len(sys.argv) > 1 else "remodel.masonpacificconstruction.com").replace("https://", "").rstrip("/")
OLD_ADDR = "remodel.masonpacificconstruction.com"

# English text in template.html -> Spanish (México). Job-site and phone button names follow what the phone shows in Spanish.
ES = [
    ('<html>', '<html lang="es">'),
    ("A Mason Pacific Construction Company", "Una empresa de Mason Pacific Construction"),
    ("San Diego, California", "San Diego, California"),
    ("Add the Project App to Your Home Screen", "Agrega la app de tu obra a tu pantalla de inicio"),
    ("Your project app works right in your phone's web browser, with nothing to download from an app store. Add it to your home screen once and it opens like any other app, with alerts for new messages, photos and updates.",
     "La app de tu obra funciona en el navegador de tu teléfono; no hay que bajar nada de la tienda de apps. Agrégala una vez a tu pantalla de inicio y se abre como cualquier otra app, con avisos de mensajes, fotos y novedades."),
    (">App address<", ">Dirección de la app<"),
    ("Scan the code with your camera, or type the address into your browser.<br>You can also tap the link in your invite email.",
     "Escanea el código con la cámara o escribe la dirección en tu navegador.<br>También puedes tocar el enlace de tu correo de invitación."),
    ("iPhone &amp; iPad", "iPhone y iPad"), ("Use Safari", "Usa Safari"), ("Use Google Chrome", "Usa Google Chrome"),
    ("Open <span class=\"k\">Safari</span> and go to", "Abre <span class=\"k\">Safari</span> y entra a"),
    ("Open <span class=\"k\">Chrome</span> and go to", "Abre <span class=\"k\">Chrome</span> y entra a"),
    ("Tap the <span class=\"k\">Share</span> button (the square with an arrow pointing up). On newer iPhones, tap <span class=\"k\">•••</span> next to the address bar first, then <span class=\"k\">Share</span>.",
     "Toca el botón <span class=\"k\">Compartir</span> (el cuadro con una flecha hacia arriba). En iPhones nuevos, primero toca <span class=\"k\">•••</span> junto a la barra de dirección y luego <span class=\"k\">Compartir</span>."),
    ("Scroll down and tap <span class=\"k\">Add to Home Screen</span>", "Baja y toca <span class=\"k\">Agregar a inicio</span>"),
    ("Leave <span class=\"k\">Open as Web App</span> turned on if you see it, then tap <span class=\"k\">Add</span>",
     "Si ves <span class=\"k\">Abrir como app web</span>, déjalo activado y toca <span class=\"k\">Agregar</span>"),
    ("Open the app from the new <b>MP</b> icon on your home screen and sign in.", "Abre la app con el nuevo ícono <b>MP</b> de tu pantalla de inicio e inicia sesión."),
    ("<b>Tip:</b> If the link opened inside Gmail or another app, open it in Safari first. On iPhone, alerts only work once the app is on your home screen.",
     "<b>Consejo:</b> si el enlace se abrió dentro de Gmail u otra app, ábrelo primero en Safari. En iPhone, los avisos solo funcionan cuando la app ya está en tu pantalla de inicio."),
    ("Tap the menu <span class=\"k\">⋮</span> (three dots) in the top-right corner.", "Toca el menú <span class=\"k\">⋮</span> (tres puntos) arriba a la derecha."),
    ("Tap <span class=\"k\">Add to Home screen</span> or <span class=\"k\">Install app</span>", "Toca <span class=\"k\">Agregar a la pantalla principal</span> o <span class=\"k\">Instalar app</span>"),
    ("Tap <span class=\"k\">Install</span> or <span class=\"k\">Add</span> to confirm. If asked, tap <span class=\"k\">Add</span> again to place the icon.",
     "Toca <span class=\"k\">Instalar</span> o <span class=\"k\">Agregar</span> para confirmar. Si te pregunta, toca <span class=\"k\">Agregar</span> otra vez para poner el ícono."),
    ("<b>Samsung Internet:</b> tap the menu <span class=\"k\">≡</span> at the bottom, then <span class=\"k\">Add page to</span> → <span class=\"k\">Home screen</span>. When the app asks, tap <b>Allow</b> to get alerts.",
     "<b>Samsung Internet:</b> toca el menú <span class=\"k\">≡</span> abajo, luego <span class=\"k\">Agregar página a</span> → <span class=\"k\">Pantalla de inicio</span>. Cuando la app te pregunte, toca <b>Permitir</b> para recibir avisos."),
    ("Signing in (no password needed)", "Cómo entrar (sin contraseña)"),
    ("Tap <b>Sign in</b>, enter the email address your invite was sent to, then type the 6-digit code we email you.",
     "Toca <b>Iniciar sesión</b>, escribe el correo al que te llegó la invitación y luego el código de 6 dígitos que te mandamos."),
    ("Need help?", "¿Necesitas ayuda?"),
    ("Call or text your project lead, or call us at", "Llama o manda mensaje al encargado de tu obra, o llámanos al"),
    ("We're happy to walk you through it.", "Con gusto te ayudamos paso a paso."),
]


def build(lang):
    html = (HERE / "template.html").read_text(encoding="utf-8").replace(OLD_ADDR, ADDR)
    if lang == "es":
        for en, es in ES:
            if en not in html:
                raise SystemExit("Spanish text out of date with template: " + en[:60])
            html = html.replace(en, es)
    with tempfile.TemporaryDirectory() as td:
        td = pathlib.Path(td)
        (td / "page.html").write_text(html, encoding="utf-8")
        shutil.copy(ROOT / "public/brand/mp-logo-pdf.png", td / "logo.png")
        shutil.copy(ROOT / "public/icons/mp-icon-512.png", td / "icon.png")
        qrcode.make("https://" + ADDR, image_factory=SvgPathImage, box_size=10, border=1).save(str(td / "qr.svg"))
        out = ROOT / f"public/guides/add-to-home-screen-{lang}.pdf"
        with sync_playwright() as p:
            b = p.chromium.launch(); pg = b.new_page()
            pg.goto((td / "page.html").as_uri()); pg.wait_for_timeout(300)
            if pg.evaluate("document.documentElement.scrollHeight") > 1056:
                raise SystemExit(f"{lang}: page runs over one page")
            pg.pdf(path=str(out), format="Letter", print_background=True, prefer_css_page_size=True)
            b.close()
        print("wrote", out.relative_to(ROOT))


for lang in ("en", "es"):
    build(lang)
