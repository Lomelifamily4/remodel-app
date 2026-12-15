#!/usr/bin/env python3
"""Mason Pacific home improvement contract builder.

One JSON file per job -> one complete, California-format proposal and home improvement contract PDF.
  python3 tools/contract/build_contract.py tools/contract/jobs/adam-backyard.json out.pdf

What it puts in (checked against CSLB's 2025 sample home improvement contract and B&P Code 7159 / Civil Code 1689.5-1689.14):
  contractor name, business address, phone, email and license number; owner and project address; contract price
  (estimated, for day-rate / per-load jobs) and how the final price is figured; finance charge; downpayment with the
  legal cap worked out; approximate start and completion and what "substantial commencement" means; subcontractors;
  description, itemized prices, exclusions; terms; the progress-payment, change-order, lien-release, mechanics lien,
  CSLB, insurance and bond statements; list of documents incorporated; the 3-day (or 5-day for an owner 65+) right to
  cancel, with the start-of-work rule; signature blocks for owner(s) AND contractor; the Notice of Cancellation in
  duplicate with the transaction date and cancel-by date.

Every blank is a fillable PDF field with a stable name (owner_name, sig_owner_accept, cancel_by_1 ...), so the app can
fill and sign the same file. Not legal advice: have an attorney review the template once.
"""
import json, sys, os, datetime
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle, Image,
                                KeepTogether, PageBreak, Flowable, CondPageBreak)

NAVY = colors.HexColor("#0B1F3A"); INK2 = colors.HexColor("#46586B"); LINE = colors.HexColor("#B9C3CD")
ORANGE = colors.HexColor("#E8611A"); SOFT = colors.HexColor("#F4F6F8")
HERE = os.path.dirname(os.path.abspath(__file__))

# ---------- business days (Civil Code 1689.5(e)): every day except Sunday and these holidays
def _nth_weekday(y, m, wd, n):
    d = datetime.date(y, m, 1); d += datetime.timedelta(days=(wd - d.weekday()) % 7); return d + datetime.timedelta(weeks=n - 1)
def _last_weekday(y, m, wd):
    d = datetime.date(y, m + 1, 1) - datetime.timedelta(days=1) if m < 12 else datetime.date(y, 12, 31)
    return d - datetime.timedelta(days=(d.weekday() - wd) % 7)
def holidays(y):
    return {datetime.date(y, 1, 1), _nth_weekday(y, 2, 0, 3), _last_weekday(y, 5, 0), datetime.date(y, 7, 4), _nth_weekday(y, 9, 0, 1),
            _nth_weekday(y, 10, 0, 2), datetime.date(y, 11, 11), _nth_weekday(y, 11, 3, 4), datetime.date(y, 12, 25)}
def cancel_by(received, days):
    """Midnight of the Nth business day after the day the owner receives the signed copy."""
    d, left = received, days
    while left:
        d += datetime.timedelta(days=1)
        if d.weekday() != 6 and d not in holidays(d.year): left -= 1
    return d
def first_work_day(received, days):
    d = cancel_by(received, days) + datetime.timedelta(days=1)
    while d.weekday() == 6 or d in holidays(d.year): d += datetime.timedelta(days=1)
    return d
fmt = lambda d: d.strftime("%A, %B %-d, %Y")
money = lambda c: "${:,.2f}".format(c / 100)

# ---------- styles (body 10pt or larger; headings bold; right-to-cancel statement 12pt bold, per the statutes)
S = {
    "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=NAVY, spaceAfter=2),
    "sub": ParagraphStyle("sub", fontName="Helvetica", fontSize=11, leading=14, textColor=INK2, spaceAfter=8),
    "h": ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=12, leading=15, textColor=NAVY, spaceBefore=10, spaceAfter=4),
    "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=10.5, leading=13.5, textColor=NAVY, spaceBefore=7, spaceAfter=2),
    "b": ParagraphStyle("b", fontName="Helvetica", fontSize=10, leading=13.4, spaceAfter=4),
    "bb": ParagraphStyle("bb", fontName="Helvetica-Bold", fontSize=10, leading=13.4, spaceAfter=4),
    "caps": ParagraphStyle("caps", fontName="Helvetica-Bold", fontSize=10, leading=13.4, spaceAfter=5),
    "cancel": ParagraphStyle("cancel", fontName="Helvetica-Bold", fontSize=12, leading=15.5, spaceAfter=6),
    "small": ParagraphStyle("small", fontName="Helvetica", fontSize=9, leading=11.5, textColor=INK2),
    "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=9.5, leading=12),
    "cellb": ParagraphStyle("cellb", fontName="Helvetica-Bold", fontSize=9.5, leading=12),
    "center": ParagraphStyle("center", fontName="Helvetica-Bold", fontSize=14, leading=18, alignment=TA_CENTER, textColor=NAVY, spaceAfter=6),
}
P = lambda t, s="b": Paragraph(t, S[s])

class Field(Flowable):
    """A labelled fill-in line that is also a fillable PDF field (stable name for the app)."""
    def __init__(self, label, name, width=3.2 * inch, value="", kind="text", height=18, label_w=None):
        super().__init__(); self.label, self.name, self.w, self.value, self.kind, self.h = label, name, width, value or "", kind, height
        self.label_w = label_w if label_w is not None else (len(label) * 5.1 + 6 if label else 0)
    def wrap(self, aw, ah): return (self.label_w + self.w, self.h + 4)
    def draw(self):
        c = self.canv; c.setFont("Helvetica-Bold" if self.kind == "sig" else "Helvetica", 10); c.setFillColor(colors.black)
        if self.label: c.drawString(0, 5, self.label)
        x = self.label_w
        c.setStrokeColor(NAVY if self.kind == "sig" else LINE); c.setLineWidth(1 if self.kind == "sig" else 0.6); c.line(x, 2, x + self.w, 2)
        if self.kind == "sig":   # signature spot: the app stamps the signature here; marked so it's easy to find on paper too
            c.setFillColor(ORANGE); c.setFont("Helvetica-Bold", 7); c.drawString(x + 2, self.h - 1, "SIGN HERE")
        c.acroForm.textfield(name=self.name, x=x + (40 if self.kind == "sig" else 0), y=3, width=self.w - (40 if self.kind == "sig" else 0), height=self.h - 3,
                             value=self.value, fontName="Helvetica", fontSize=10 if self.kind != "sig" else 0, borderWidth=0,
                             fillColor=colors.Color(1, 1, 1, alpha=0), textColor=colors.black, forceBorder=False, relative=True,
                             tooltip=(self.label or self.name))

class Check(Flowable):
    def __init__(self, name, label, checked=False, initials=None):
        super().__init__(); self.name, self.label, self.checked, self.initials = name, label, checked, initials
    def wrap(self, aw, ah): self.aw = aw; return (aw, 18)
    def draw(self):
        c = self.canv
        c.acroForm.checkbox(name=self.name, x=0, y=2, size=12, checked=self.checked, buttonStyle="check", borderColor=NAVY, fillColor=colors.white, relative=True, tooltip=self.label)
        c.setFont("Helvetica", 10); c.drawString(18, 4, self.label)
        if self.initials:
            c.drawString(self.aw - 150, 4, "Owner initials:"); c.setStrokeColor(LINE); c.line(self.aw - 78, 2, self.aw, 2)
            c.acroForm.textfield(name=self.initials, x=self.aw - 78, y=3, width=78, height=14, value="", fontSize=10, borderWidth=0, fillColor=colors.Color(1, 1, 1, alpha=0), relative=True, tooltip="Owner initials")

def row(*cells, widths=None):
    t = Table([list(cells)], colWidths=widths); t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "BOTTOM"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    return t

def build(job, out):
    co, ow = job["contractor"], job.get("owner", {})
    days = 5 if job.get("owner_65_or_older") else 3
    word = "five" if days == 5 else "three"
    received = datetime.date.fromisoformat(job["transaction_date"]) if job.get("transaction_date") else None
    lines = job["lines"]
    unit_word = {"day": ("day", "days"), "load": ("load", "loads"), "each": ("", ""), "sqft": ("sq ft", "sq ft"), "hour": ("hour", "hours")}
    def line_total(l):
        if l["unit"] in ("at_cost", "included"): return 0
        if l["unit"] == "lump": return l["price_cents"]
        return round(l["price_cents"] * l.get("est_qty", 1))
    est_total = sum(line_total(l) for l in lines if l.get("section", "base") == "base")
    has_at_cost = any(l["unit"] == "at_cost" for l in lines)
    dp_cap = min(100000, est_total // 10)
    est_days = sum(l.get("est_qty", 0) for l in lines if l["unit"] == "day")

    def on_page(c, doc):
        c.saveState()
        logo = os.path.join(HERE, "mp-logo.png")
        if os.path.exists(logo): c.drawImage(logo, 0.75 * inch, letter[1] - 0.78 * inch, width=0.62 * inch, height=0.42 * inch, mask="auto")
        c.setFont("Helvetica-Bold", 10); c.setFillColor(NAVY); c.drawRightString(letter[0] - 0.75 * inch, letter[1] - 0.55 * inch, co["legal_name"].upper())
        c.setFont("Helvetica", 8); c.setFillColor(INK2); c.drawRightString(letter[0] - 0.75 * inch, letter[1] - 0.69 * inch, f"CSLB License #{co['license']}")
        c.setStrokeColor(LINE); c.setLineWidth(0.5); c.line(0.75 * inch, letter[1] - 0.86 * inch, letter[0] - 0.75 * inch, letter[1] - 0.86 * inch)
        c.setFont("Helvetica", 8); c.setFillColor(INK2)
        c.drawCentredString(letter[0] / 2, 0.55 * inch, f"{co['legal_name']} · {co['address']} · {co['phone']} · {co['email']}")
        c.drawCentredString(letter[0] / 2, 0.40 * inch, f"CSLB Lic. #{co['license']} · {job.get('doc_id', '')} · Page {doc.page}")
        c.restoreState()

    doc = BaseDocTemplate(out, pagesize=letter, leftMargin=0.75 * inch, rightMargin=0.75 * inch, topMargin=1.05 * inch, bottomMargin=0.85 * inch,
                          title=f"Proposal and Home Improvement Contract: {job['title']}", author=co["legal_name"], subject=job.get("doc_id", ""))
    W = letter[0] - 1.5 * inch
    doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(doc.leftMargin, doc.bottomMargin, W, letter[1] - doc.topMargin - doc.bottomMargin, id="f")], onPage=on_page)])
    st = []

    # ---------- page 1: parties, price, dates (the law wants these up front)
    st += [P("PROPOSAL AND HOME IMPROVEMENT CONTRACT", "title"), P(job["title"], "sub")]
    ctab = Table([[P("<b>Contractor</b>", "cell"), P(f"{co['legal_name']}<br/>{co['address']}<br/>{co['phone']} · {co['email']}<br/>CSLB License #{co['license']}", "cell")],
                  [P("<b>Notice of Cancellation</b>", "cell"), P(f"May be mailed or e-mailed to the Contractor at the address or e-mail above. For help completing it, call {co['phone']}.", "cell")]],
                 colWidths=[1.55 * inch, W - 1.55 * inch])
    ctab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOX", (0, 0), (-1, -1), 0.5, LINE), ("INNERGRID", (0, 0), (-1, -1), 0.5, LINE), ("BACKGROUND", (0, 0), (0, -1), SOFT), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
    st += [ctab, Spacer(1, 8)]
    st += [P("This agreement is between the Contractor and the Owner below, for work at the project address below.", "b")]
    st += [row(Field("Owner name(s):", "owner_name", 4.55 * inch, ow.get("name", "")), widths=[W])]
    st += [row(Field("Project address:", "project_address", 4.45 * inch, job.get("project_address", "")), widths=[W])]
    st += [row(Field("Owner phone:", "owner_phone", 1.75 * inch, ow.get("phone", "")), Field("Owner e-mail:", "owner_email", 2.2 * inch, ow.get("email", "")), widths=[2.6 * inch, W - 2.6 * inch])]
    st += [row(Field("Date of this proposal:", "proposal_date", 2.6 * inch, fmt(datetime.date.fromisoformat(job["proposal_date"])) if job.get("proposal_date") else ""), widths=[W]), Spacer(1, 6)]

    price_note = (f"Estimated: {est_total and money(est_total)}" + (" plus materials at cost" if has_at_cost else "") +
                  ". Demolition and haul-off are priced per day worked and per load hauled (see Itemized pricing); the final price is the actual days and loads at those rates. Any change in scope needs a signed change order.")
    keyt = Table([
        [P("<b>Contract price</b>", "cell"), P(f"<b>{money(est_total)}</b>" + (" plus materials at cost" if has_at_cost else "") + f"<br/>{price_note.split('. ', 1)[1]}", "cell")],
        [P("<b>Finance charge</b>", "cell"), P("None", "cell")],
        [P("<b>Downpayment</b>", "cell"), P(f"{money(job['downpayment_cents']) if job.get('downpayment_cents') is not None else '$__________'} &nbsp; (may not exceed {money(dp_cap)} for this contract: $1,000 or 10% of the contract price, whichever is less)", "cell")],
        [P("<b>Approximate start</b>", "cell"), P(f"{job.get('approx_start_note', 'To be scheduled')}. <b>Work will not start before the first business day after the Owner’s {word}-business-day cancellation period ends</b>" + (f" ({fmt(first_work_day(received, days))} if the signed copy is received {fmt(received)})." if received else "."), "cell")],
        [P("<b>What starts the work</b>", "cell"), P(job.get("substantial_commencement", "Delivery of equipment to the site and the start of demolition."), "cell")],
        [P("<b>Approximate completion</b>", "cell"), P(job.get("approx_completion_note", f"About {est_days:g} working days after the start" if est_days else "To be scheduled"), "cell")],
        [P("<b>Subcontractors</b>", "cell"), P("Yes. A list (names, contact information, license numbers and classifications) is available on request." if job.get("subcontractors") else "No subcontractors are planned. If any are used, the Owner will be told and a list provided on request.", "cell")],
    ], colWidths=[1.55 * inch, W - 1.55 * inch])
    keyt.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOX", (0, 0), (-1, -1), 0.5, LINE), ("INNERGRID", (0, 0), (-1, -1), 0.5, LINE), ("BACKGROUND", (0, 0), (0, -1), SOFT), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
    st += [keyt, Spacer(1, 6)]
    st += [P(f"<b>The Owner has the right to cancel this contract within {word} business days</b> after receiving a signed and dated copy of it. See “{word.capitalize()}-Day Right to Cancel” and the attached Notice of Cancellation.", "b")]

    # ---------- scope and prices
    st += [P("Scope of work", "h"), P(job["scope"])]
    st += [P("Itemized pricing", "h")]
    data = [[P("#", "cellb"), P("Item", "cellb"), P("Scope", "cellb"), P("Price", "cellb"), P("Estimate", "cellb")]]
    for i, l in enumerate([l for l in lines if l.get("section", "base") == "base"], 1):
        u = unit_word.get(l["unit"], ("", ""))
        price = {"at_cost": "At cost, with receipts", "included": "Included" + (f" in {l['included_in']}" if l.get("included_in") else ""), "lump": money(l["price_cents"])}.get(l["unit"], f"{money(l['price_cents'])} per {u[0]}".strip())
        est = "" if l["unit"] in ("at_cost", "included", "lump") else f"{l.get('est_qty', 1):g} {u[1] if l.get('est_qty', 1) != 1 else u[0]} = {money(line_total(l))}"
        if l["unit"] == "lump": est = money(l["price_cents"])
        data.append([P(str(i), "cell"), P(f"<b>{l['title']}</b>", "cell"), P(l.get("details", ""), "cell"), P(price, "cell"), P(est, "cell")])
    data.append(["", P("<b>Estimated total</b>", "cell"), "", "", P(f"<b>{money(est_total)}</b>" + ("<br/>+ materials at cost" if has_at_cost else ""), "cell")])
    t = Table(data, colWidths=[0.3 * inch, 1.35 * inch, 2.55 * inch, 1.2 * inch, W - 5.4 * inch], repeatRows=1)
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEBELOW", (0, 0), (-1, 0), 0.8, NAVY), ("LINEBELOW", (0, 1), (-1, -2), 0.4, LINE), ("LINEABOVE", (0, -1), (-1, -1), 0.8, NAVY), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    st += [t, Spacer(1, 4)]
    for n in job.get("pricing_notes", []): st.append(P("• " + n))
    if job.get("not_included"):
        st += [P("Not included", "h2")] + [P("• " + x) for x in job["not_included"]]
    if job.get("photos"):
        ims = []
        for ph in job["photos"]:
            path = ph["file"] if os.path.isabs(ph["file"]) else os.path.join(HERE, ph["file"])
            if os.path.exists(path): ims.append([Image(path, width=3.15 * inch, height=2.36 * inch), P(ph.get("caption", ""), "small")])
        if ims:
            st += [CondPageBreak(3.4 * inch), P("Site photos", "h")]
            pt = Table([[x[0] for x in ims], [x[1] for x in ims]], colWidths=[W / len(ims)] * len(ims))
            pt.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 2), ("RIGHTPADDING", (0, 0), (-1, -1), 6)]))
            st += [pt]

    # ---------- terms
    st += [P("Terms and conditions", "h")]
    terms = list(job.get("terms", []))
    terms.append(("Start of work and the right to cancel.", f"Contractor will not begin any work, deliver equipment or remove anything from the property until the Owner’s {word}-business-day cancellation period has ended without a cancellation. "
                  "If the Owner cancels within that period, Contractor will return any payment within 10 days, as stated in the Notice of Cancellation. A business day is any day except Sunday and the holidays listed in Civil Code section 1689.5."))
    terms.append(("Electronic signatures and copies.", "The parties agree that this contract, change orders and notices may be signed and delivered electronically, and that an electronic signature has the same effect as a handwritten one. "
                  "The Owner may ask for a paper copy at any time at no charge. Signing electronically is optional; the Owner may sign on paper instead."))
    for i, (h, body) in enumerate(terms, 1): st.append(P(f"<b>{i}. {h}</b> {body}"))

    # ---------- state-required notices
    st += [P("State-required notices", "h")]
    st += [P("Downpayment", "h2"), P(f"Downpayment amount: {money(job['downpayment_cents']) if job.get('downpayment_cents') is not None else '$__________'}"),
           P("THE DOWNPAYMENT MAY NOT EXCEED $1,000 OR 10 PERCENT OF THE CONTRACT PRICE, WHICHEVER IS LESS.", "caps")]
    st += [P("Schedule of Progress Payments", "h2"), P(job["progress_payments"]),
           P("IT IS AGAINST THE LAW FOR A CONTRACTOR TO COLLECT PAYMENT FOR WORK NOT YET COMPLETED, OR FOR MATERIALS NOT YET DELIVERED. HOWEVER, A CONTRACTOR MAY REQUIRE A DOWNPAYMENT.", "caps")]
    st += [P("Note About Extra Work and Change Orders", "h2"), P("Extra Work and Change Orders become part of the contract once the order is prepared in writing and signed by the parties prior to the commencement of work covered by the new change order. The order must describe the scope of the extra work or change, the cost to be added or subtracted from the contract, and the effect the order will have on the schedule of progress payments.")]
    st += [P("Lien Releases", "h2"), P("Upon satisfactory payment being made for any portion of the work performed, the Contractor, prior to any further payment being made, shall furnish to the person contracting for the home improvement a full and unconditional release from any potential lien claimant claim or mechanics lien for that portion of the work for which payment has been made.")]
    st += [P("Performance and Payment Bond", "h2"), P("The Owner has the right to require the Contractor to have a performance and payment bond.")]
    ins = job["insurance"]
    st += [P("Commercial General Liability Insurance (CGL)", "h2"), P(f"This contractor carries commercial general liability insurance written by {ins['cgl_carrier']}. You may call the insurance company at the number below to check the contractor’s insurance coverage."),
           row(Field("Insurance company phone:", "insurer_phone", 2.2 * inch, ins.get("cgl_phone", "")), widths=[W])]
    st += [P("Workers’ Compensation Insurance", "h2"), P(ins.get("workers_comp", "This contractor carries workers’ compensation insurance for all employees."))]
    st += [P("Mechanics Lien Warning", "h2")] + [P(x) for x in MECH_LIEN]
    st += [P("Information about the Contractors State License Board (CSLB)", "h2")] + [P(x) for x in CSLB_INFO]
    st += [P("Documents incorporated into this contract", "h2"), P(f"{word.capitalize()}-Day Right to Cancel; Notice of Cancellation (two copies); the Commercial General Liability and Workers’ Compensation insurance notices above" + (f"; {job['other_documents']}" if job.get("other_documents") else "") + ".")]

    # ---------- signatures (both parties)
    st += [PageBreak(), P("Acceptance and signatures", "h"),
           P("You are entitled to a completely filled in copy of this agreement, signed and dated by both you and the contractor, before any work may be started.", "bb"),
           P("By signing below, the Owner accepts this proposal and contract, including the scope, pricing and terms above. The Contractor signs to agree to perform it.")]
    st += [P("Right to cancel that applies (Owner initials the one that applies)", "h2"),
           Check("cancel_3day", f"Owner is under 65: Three-Day Right to Cancel given", checked=(days == 3), initials="init_3day"),
           Check("cancel_5day", f"Owner is 65 or older: Five-Day Right to Cancel given", checked=(days == 5), initials="init_5day"),
           P("The Owner’s receipt of a signed copy of this contract starts the cancellation period (Civil Code sections 1689.5 to 1689.14).", "small"), Spacer(1, 6)]
    sig = lambda who, key: [P(who, "h2"), row(Field("Signature:", f"sig_{key}", 3.0 * inch, kind="sig", height=26), Field("Date:", f"date_{key}", 1.3 * inch), widths=[W - 2.0 * inch, 2.0 * inch]),
                           row(Field("Printed name:", f"name_{key}", 3.0 * inch), widths=[W])]
    st += [KeepTogether(sig("Owner", "owner"))]
    st += [KeepTogether(sig("Second owner (if any)", "owner2"))]
    st += [KeepTogether(sig(f"Contractor: {co['legal_name']}", "contractor") + [row(Field("Title:", "title_contractor", 2.2 * inch, co.get("signer_title", "")), widths=[W])])]

    # ---------- right to cancel (12-point bold statement + acknowledgment)
    st += [PageBreak(), P(f"{word.capitalize()}-Day Right to Cancel", "center"),
           P(f"You, the buyer, have the right to cancel this contract within {word} business days. You may cancel by e-mailing, mailing, faxing, or delivering a written notice to the contractor at the contractor’s place of business by midnight of the {'fifth' if days == 5 else 'third'} business day after you received a signed and dated copy of the contract that includes this notice. Include your name, your address, and the date you received the signed copy of the contract and this notice.", "cancel"),
           P("If you cancel, the contractor must return to you anything you paid within 10 days of receiving the notice of cancellation. For your part, you must make available to the contractor at your residence, in substantially as good condition as you received them, goods delivered to you under this contract or sale. Or, you may, if you wish, comply with the contractor’s instructions on how to return the goods at the contractor’s expense and risk. If you do make the goods available to the contractor and the contractor does not pick them up within 20 days of the date of your notice of cancellation, you may keep them without any further obligation. If you fail to make the goods available to the contractor, or if you agree to return the goods to the contractor and fail to do so, then you remain liable for performance of all obligations under the contract.", "cancel"),
           Spacer(1, 4), P("Buyer’s acknowledgment: I received this notice and two copies of the Notice of Cancellation.", "bb"),
           row(Field("Owner signature:", "sig_owner_ack", 2.7 * inch, kind="sig", height=26), Field("Date:", "date_owner_ack", 1.3 * inch), widths=[W - 2.0 * inch, 2.0 * inch])]

    # ---------- notice of cancellation, in duplicate (left blank for signing: the owner signs ONLY if cancelling)
    for copy in (1, 2):
        st += [PageBreak(), P("NOTICE OF CANCELLATION", "center"), P(f"Copy {copy} of 2 · {'Keep this copy' if copy == 2 else 'Send this copy only if you decide to cancel'}", "small"), Spacer(1, 6),
               row(Field("Date of transaction:", f"transaction_date_{copy}", 2.6 * inch, fmt(received) if received else ""), widths=[W]),
               P(f"You may cancel this transaction, without any penalty or obligation, within {word} business days from the above date."),
               P("If you cancel, any property traded in, any payments made by you under the contract or sale, and any negotiable instrument executed by you will be returned within 10 days following receipt by the Contractor of your cancellation notice, and any security interest arising out of the transaction will be canceled."),
               P("If you cancel, you must make available to the Contractor at your residence, in substantially as good condition as when received, any goods delivered to you under this contract or sale, or you may, if you wish, comply with the instructions of the Contractor regarding the return shipment of the goods at the Contractor’s expense and risk."),
               P("If you do make the goods available to the Contractor and the Contractor does not pick them up within 20 days of the date of your notice of cancellation, you may retain or dispose of the goods without any further obligation. If you fail to make the goods available to the Contractor, or if you agree to return the goods to the Contractor and fail to do so, then you remain liable for performance of all obligations under the contract."),
               P(f"To cancel this transaction, mail or deliver a signed and dated copy of this cancellation notice, or any other written notice, or send a fax or e-mail, to <b>{co['legal_name']}</b>, at <b>{co['address']}</b>, e-mail <b>{co['email']}</b>, NOT LATER THAN MIDNIGHT OF"),
               row(Field("", f"cancel_by_{copy}", 3.4 * inch, fmt(cancel_by(received, days)) if received else ""), widths=[W]),
               P(f"For help completing this notice, call {co['phone']}.", "small"), Spacer(1, 10),
               P("I hereby cancel this transaction.", "bb"),
               row(Field("Date:", f"cancel_date_{copy}", 1.6 * inch), widths=[W]),
               row(Field("Buyer’s signature:", f"cancel_sig_{copy}", 3.2 * inch), widths=[W])]
    doc.build(st)

MECH_LIEN = [
    "Anyone who helps improve your property, but who is not paid, may record what is called a mechanics lien on your property. A mechanics lien is a claim, like a mortgage or home equity loan, made against your property and recorded with the county recorder.",
    "Even if you pay your contractor in full, unpaid subcontractors, suppliers, and laborers who helped to improve your property may record mechanics liens and sue you in court to foreclose the lien. If a court finds the lien is valid, you could be forced to pay twice or have a court officer sell your home to pay the lien. Liens can also affect your credit.",
    "To preserve their right to record a lien, each subcontractor and material supplier must provide you with a document called a ‘Preliminary Notice.’ This notice is not a lien. The purpose of the notice is to let you know that the person who sends you the notice has the right to record a lien on your property if he or she is not paid.",
    "<b>BE CAREFUL.</b> The Preliminary Notice can be sent up to 20 days after the subcontractor starts work or the supplier provides material. This can be a big problem if you pay your contractor before you have received the Preliminary Notices.",
    "You will not get Preliminary Notices from your prime contractor or from laborers who work on your project. The law assumes that you already know they are improving your property.",
    "<b>PROTECT YOURSELF FROM LIENS.</b> You can protect yourself from liens by getting a list from your contractor of all the subcontractors and material suppliers that work on your project. Find out from your contractor when these subcontractors started work and when these suppliers delivered goods or materials. Then wait 20 days, paying attention to the Preliminary Notices you receive.",
    "<b>PAY WITH JOINT CHECKS.</b> One way to protect yourself is to pay with a joint check. When your contractor tells you it is time to pay for the work of a subcontractor or supplier who has provided you with a Preliminary Notice, write a joint check payable to both the contractor and the subcontractor or material supplier.",
    "For other ways to prevent liens, visit CSLB’s Internet Web site at www.cslb.ca.gov or call CSLB at 800-321-CSLB (2752).",
    "<b>REMEMBER, IF YOU DO NOTHING, YOU RISK HAVING A LIEN PLACED ON YOUR HOME.</b> This can mean that you may have to pay twice, or face the forced sale of your home to pay what you owe.",
]
CSLB_INFO = [
    "CSLB is the state consumer protection agency that licenses and regulates construction contractors.",
    "Contact CSLB for information about the licensed contractor you are considering, including information about disclosable complaints, disciplinary actions, and civil judgments that are reported to CSLB.",
    "Use only licensed contractors. If you file a complaint against a licensed contractor within the legal deadline (usually four years), CSLB has authority to investigate the complaint. If you use an unlicensed contractor, CSLB may not be able to help you resolve your complaint. Your only remedy may be in civil court, and you may be liable for damages arising out of any injuries to the unlicensed contractor or the unlicensed contractor’s employees.",
    "For more information: Visit CSLB’s Internet Web site at www.cslb.ca.gov · Call CSLB at 800-321-CSLB (2752) · Write CSLB at P.O. Box 26000, Sacramento, CA 95826.",
]

if __name__ == "__main__":
    job = json.load(open(sys.argv[1]))
    build(job, sys.argv[2] if len(sys.argv) > 2 else "contract.pdf")
    print("ok", sys.argv[2] if len(sys.argv) > 2 else "contract.pdf")
