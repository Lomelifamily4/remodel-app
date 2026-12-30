/* In-browser stand-in for Supabase, for local screen tests only. Never deployed (not under public/). */
(function () {
  const P = "11111111-1111-4111-8111-111111111111";
  const ROLE = window.__ROLE || "owner", ME = window.__ME || "marc@masonpacificconstruction.com", LANG = window.__LANG || "en";
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const id = () => crypto.randomUUID();
  const R1 = id(), R2 = id(), R3 = id(), A1 = id(), A2 = id(), A3 = id(), A4 = id(), V1 = id(), V2 = id(), TH = id(), PS1 = id(), PS2 = id(), PAY = id(), CH = id();
  const TEAM_ONLY = () => ["owner", "admin", "lead"].includes(ROLE);
  const DB = window.__DB = {
    members: [
      { project_id: P, email: "marc@masonpacificconstruction.com", name: "Marc Lomeli", role: "owner", language: "en", status: "active", sees_money: true },
      { project_id: P, email: "ramon@x.com", name: "Ramon Rodriguez", role: "lead", language: "es-MX-SON", status: "active", sees_money: true, phone: "+16195550100" },
      { project_id: P, email: "annabel@x.com", name: "Annabel Jamison", role: "decision", language: "en", status: "active", sees_money: true, phone: "+16195550101" },
      { project_id: P, email: "omar@x.com", name: "Omar Painting", role: "sub", language: "es-MX-SON", status: "active", sees_money: false },
      { project_id: P, email: "josh@x.com", name: "Josh Jamison", role: "decision", language: "en", status: "invited", sees_money: true, invite_expires_at: d(6) },
    ],
    rooms: [
      { id: R1, project_id: P, name: "Living room", type: "living", work_types: ["paint", "flooring"], daily_use: true, must_empty: true, only_bathroom: false, sleepers: false },
      { id: R2, project_id: P, name: "Guest bath", type: "bathroom", work_types: ["fixtures", "paint"], daily_use: true, only_bathroom: true, sleepers: false },
      { id: R3, project_id: P, name: "Kids' room", type: "bedroom", work_types: ["paint"], daily_use: true, sleepers: true },
    ],
    activities: [
      { id: A1, project_id: P, title: "Downstairs painting", trade: "paint", done_by: "crew", room_ids: [R1], start_date: d(0), end_date: d(4), status: "in_progress", progress: 20, cure_hours: 24, sub_emails: ["omar@x.com"] },
      { id: A2, project_id: P, title: "Toilet install", trade: "plumbing", done_by: "Pacific Plumbing", room_ids: [R2], start_date: d(1), end_date: d(1), status: "confirmed", shutoff: "water" },
      { id: A3, project_id: P, title: "Lighting", trade: "lighting", done_by: "Bright Electric", room_ids: [R1], start_date: d(2), end_date: d(3), status: "tentative", scope_items: { lights: 6, switches: 4, outlets: 2, fans: 1 } },
      { id: A4, project_id: P, title: "Flooring", trade: "flooring", done_by: "crew", room_ids: [R1], start_date: d(3), end_date: d(5), status: "tentative", material_status: "ordered" },
    ],
    visits: [{ id: V1, project_id: P, activity_id: A1, current_version: 2, crew_status: "scheduled" }, { id: V2, project_id: P, activity_id: A2, current_version: 1, crew_status: "scheduled" }, { id: "v3-past", project_id: P, activity_id: A4, current_version: 1, crew_status: "done" }],
    visit_versions: [
      { id: "vv-past", visit_id: "v3-past", project_id: P, version: 1, visit_date: d(-1), arrive_from: "08:00", arrive_to: "09:00", work_until: "16:00", room_ids: [R1], needs_access: false, created_by: "ramon@x.com", created_at: new Date().toISOString() },
      { id: id(), visit_id: V1, project_id: P, version: 1, visit_date: d(0), arrive_from: "07:00", arrive_to: "08:00", work_until: "18:00", room_ids: [R1], prep: "Clear furniture", needs_access: true, created_by: "ramon@x.com", created_at: new Date().toISOString() },
      { id: "vv2", visit_id: V1, project_id: P, version: 2, visit_date: d(1), arrive_from: "09:00", arrive_to: "10:00", work_until: "18:00", room_ids: [R1], prep: "Favor de mover los muebles de la sala", needs_access: true, change_note: "La llegada cambió a las 9", created_by: "ramon@x.com", created_at: new Date().toISOString() },
      { id: "vv3", visit_id: V2, project_id: P, version: 1, visit_date: d(1), arrive_from: "08:00", arrive_to: "09:00", work_until: "14:00", room_ids: [R2], shutoff: "water", needs_access: true, created_by: "ramon@x.com", created_at: new Date().toISOString() },
    ],
    access_responses: [{ id: id(), project_id: P, visit_id: V1, version_id: "vv2", email: "annabel@x.com", response: "confirmed", created_at: new Date().toISOString() }],
    household_blocks: [{ id: id(), project_id: P, room_id: null, starts_on: d(5), ends_on: d(5), reason: "Family party" }],
    tasks: [{ id: id(), project_id: P, title: "Clear living room furniture", owner_email: ME, created_by: "ramon@x.com", status: "open", due_on: d(0), created_at: new Date().toISOString() }],
    threads: [{ id: TH, project_id: P, kind: "general", ref_id: null }, { id: "thr2", project_id: P, kind: "room", ref_id: R2 }],
    messages: [
      { id: "agmsg", project_id: P, thread_id: TH, author_email: "ramon@x.com", kind: "text", body: "Acuerdo para confirmar: Entrar por el portón lateral", lang: "es-MX-SON", translations: {}, created_at: new Date(Date.now() - 600e3).toISOString(), attachment_ids: [], meta: { agreement_id: "ag2" } },
      { id: "up1", project_id: P, thread_id: "thr2", author_email: "ramon@x.com", kind: "text", body: "Hoy lijamos y pusimos primer en las paredes. Mañana va la primera mano de color. Favor de no tocar las paredes hasta las 4.", lang: "es-MX-SON", meta: { update: true }, translations: { en: "Today we sanded and primed the walls. Tomorrow the first coat of color goes on. Please don't touch the walls until 4." }, created_at: new Date(Date.now() - 600e3).toISOString(), attachment_ids: [] },
      { id: id(), project_id: P, thread_id: TH, author_email: "ramon@x.com", kind: "text", body: "Mañana ponemos el drywall en la yarda a las ocho", lang: "es-MX-SON", translations: { en: "Tomorrow we're putting the drywall in the yard at 8:00", flagged: ["yarda"] }, created_at: new Date(Date.now() - 3600e3).toISOString(), attachment_ids: [], meta: {} },
      { id: id(), project_id: P, thread_id: TH, author_email: ME, kind: "text", body: "Sounds good, thanks!", lang: "en", translations: {}, created_at: new Date(Date.now() - 1800e3).toISOString(), attachment_ids: [], meta: {}, edited_at: new Date().toISOString() },
      { id: id(), project_id: P, thread_id: TH, author_email: "ramon@x.com", kind: "approval", body: "Replace cracked subfloor", lang: "es-MX-SON", translations: {}, created_at: new Date().toISOString(), attachment_ids: [], meta: { change_id: CH }, needs_answer_from: "annabel@x.com" },
    ],
    message_reads: [],
    message_reactions: [],
    store_finds: [],
    attachments: [], flag_reviews: [], documents: [],
    contract: [{ project_id: P, total_cents: 2500000 }],
    payment_schedule: [{ id: PS1, project_id: P, n: 1, label: "Deposit", amount_cents: 100000, approved_at: new Date().toISOString() }, { id: PS2, project_id: P, n: 2, label: "After painting", amount_cents: 800000, approved_at: new Date().toISOString() }],
    payments: [{ id: PAY, project_id: P, schedule_id: PS1, amount_cents: 100000, status: "requested", created_at: new Date().toISOString() }],
    approvals: [], changes: [{ id: CH, project_id: P, number: 1, title: "Llave y contacto", current_version: 1, status: "sent" }],
    change_versions: [{ id: "cv1", change_id: CH, project_id: P, version: 1, scope: "Cambiar la llave del lavabo por una Moen y agregar un contacto GFCI", price_cents: 45000, days_impact: null }],
    record_translations: [
      { project_id: P, kind: "change_version", record_id: "cv1", en: { title: "Faucet and outlet", scope: "Swap the sink faucet for a Moen and add a GFCI outlet" }, es: { title: "Llave y contacto", scope: "Cambiar la llave del lavabo por una Moen y agregar un contacto GFCI" }, original: { title: "Llave y contacto", scope: "Cambiar la llave del lavabo por una Moen y agregar un contacto GFCI" } },
      { project_id: P, kind: "visit_version", record_id: "vv2", en: { prep: "Please move the living room furniture", change_note: "Arrival changed to 9" }, es: { prep: "Favor de mover los muebles de la sala", change_note: "La llegada cambió a las 9" }, original: { prep: "Favor de mover los muebles de la sala", change_note: "La llegada cambió a las 9" } }],
    selections: [{ id: "sel1", project_id: P, room_id: R2, title: "Guest bath tile", need_by: d(4), lead_days: 3, current_version: 1, chosen_option: null, buyer: "lead" }],
    selection_versions: [{ id: "sv1", selection_id: "sel1", project_id: P, version: 1, options: [{ key: "a", name: "White subway", price_delta_cents: 0 }, { key: "b", name: "Zellige green", price_delta_cents: 42000, days_delta: 2, link: "https://example.com/tile" }] }],
    agreements: ROLE === "sub" ? [] : [{ id: "ag1", project_id: P, number: 1, level: 2, kind: "change_order", audience: "money", title: "New LVP flooring", summary: "Remove carpet and install Nucore Oak LVP, about 1,050 sq ft, with new baseboards.", body: { change_id: CH, change_number: 1, includes: ["Remove and haul away the old floor", "Underlayment"], excludes: ["Moving furniture"], new_total_cents: 3390000, payment_effect: "Added to the last payment, due on completion" }, amount_cents: 890000, days_impact: 3, status: "sent", content_hash: "h1", owner_signers: 1, source_kind: "change_version", source_id: "cv-ag", source_version: 1, sent_at: new Date().toISOString(), created_at: new Date().toISOString() },
      { id: "ag2", project_id: P, number: 2, level: 1, kind: "chat", audience: "all", title: "Crew uses the side gate", summary: "The crew enters through the side gate. The front door stays locked.", body: { es: { title: "Entrar por el portón lateral", summary: "El equipo entra por el portón lateral." } }, amount_cents: 0, days_impact: 0, status: "sent", content_hash: "h2", owner_signers: 1, sent_at: new Date().toISOString(), created_at: new Date().toISOString() }],
    agreement_signatures: ROLE === "sub" ? [] : [{ id: "s1", agreement_id: "ag1", project_id: P, email: "ramon@x.com", name: "Ramon Rodriguez", party: "contractor", method: "signature", content_hash: "h1", created_at: new Date().toISOString() }],
    esign_consents: [],
    room_items: [{ id: "rq1", project_id: P, room_id: R2, kind: "quote", category: "flooring", title: "Price for: Nucore Oak 6 mm LVP, Driftwood", status: "open", created_by: "annabel@x.com", created_at: new Date().toISOString(), answers: { rooms: [R2], area: 1000, remove: "carpet", base: "replace", buyer: "contractor", timing: "now", products: [{ name: "Nucore Oak 6 mm LVP, Driftwood", store: "Floor & Decor", price: 2.79, unit: "sq ft", link: "https://www.flooranddecor.com/vinyl/nucore-oak-driftwood-101138299.html" }] } }, { id: "ri1", project_id: P, room_id: R2, title: "Replace the towel bar", notes: "The old one is loose.", translations: { en: { title: "Replace the towel bar", notes: "The old one is loose.", response: "" }, "es-MX-SON": { title: "Cambiar el toallero", notes: "El viejo está flojo.", response: "" }, of: { title: "Replace the towel bar", notes: "The old one is loose.", response: "" } }, status: "open", created_by: "annabel@x.com", created_at: new Date().toISOString() },
      { id: "ri2", project_id: P, room_id: R2, title: "Move the outlet by the sink", status: "not_doing", response: "Necesita electricista y cambio de precio. Ahorita lo mando.", translations: { en: { title: "Move the outlet by the sink", notes: "", response: "Needs an electrician and a price change. I'll send it shortly." }, "es-MX-SON": { title: "Mover el contacto junto al lavabo", notes: "", response: "Necesita electricista y cambio de precio. Ahorita lo mando." }, of: { title: "Move the outlet by the sink", notes: "", response: "Necesita electricista y cambio de precio. Ahorita lo mando." } }, responded_by: "ramon@x.com", responded_at: new Date().toISOString(), created_by: "josh@x.com", created_at: new Date().toISOString() }],
    punch_items: [{ id: "pu1", project_id: P, room_id: R1, title: "Touch up paint by the window", owner_email: "ramon@x.com", status: "open", created_at: new Date().toISOString() }],
    costs: [{ id: "c1", project_id: P, vendor: "Home Depot", total_cents: 18734, spent_on: d(0), trade: "paint", room_id: R1, activity_id: A1, category: "materials" }, { id: "c2", project_id: P, vendor: "Lowe's", total_cents: 4210, spent_on: d(-1), trade: "other", category: "materials" }],
    ...(TEAM_ONLY() ? {
      work_budgets: [{ activity_id: A1, project_id: P, materials_cents: 160000, labor_cents: 240000, subs_cents: 0 }, { activity_id: A4, project_id: P, materials_cents: 50000, labor_cents: 30000, subs_cents: 0 }],
      materials: [{ id: "m1", project_id: P, activity_id: A1, name: "Exterior paint 5 gal", qty: 4, store: "Home Depot", est_cents: 59900, status: "to_buy", link: "https://www.homedepot.com/p/BEHR-ULTRA-5-gal-Exterior-Satin-Paint-985005/202950367", item_no: "202950367" }, { id: "m2", project_id: P, activity_id: A4, name: "LVP flooring", qty: 22, store: "Floor & Decor", est_cents: null, status: "ordered", order_ref: "FD-1182", eta: d(2) }],
      sub_agreements: [], change_costs: [], option_costs: [], cost_lines: [{ id: "ln1", project_id: P, cost_id: "c2", n: 0, name: "Wire nuts", amount_cents: 1000, share_cents: 1078, trade: "electrical", activity_id: null }, { id: "ln2", project_id: P, cost_id: "c2", n: 1, name: "Tape", amount_cents: 2905, share_cents: 3132, trade: null, activity_id: A4 }],
      crew: [{ id: "cw1", project_id: P, name: "Luis", active: true }, { id: "cw2", project_id: P, name: "Beto", active: true }],
      crew_logs: [{ id: "cl1", project_id: P, activity_id: A1, work_day: d(-1), entries: [{ crew_id: "cw1", name: "Luis", hours: 8 }, { crew_id: "cw2", name: "Beto", hours: 8 }], total_hours: 16, cost_cents: 43200 }],
      crew_rates: [{ crew_id: "cw1", project_id: P, rate_cents: 2800 }],
    } : {}),
    company_people: window.__MULTI === "owner" ? [{ email: "marc@masonpacificconstruction.com", name: "Marc Lomeli", role: "owner", language: "en", status: "active" }, { email: "john@masonpacificconstruction.com", name: "John Pinedo", role: "owner", language: "en", status: "active" }, { email: "donna@x.com", name: "Donna", role: "office", language: "en", status: "active" }] : [],
    projects: [{ id: P, name: "Jamison Remodel", settings: { day_start: "07:00", day_end: "18:00", lead_full_money: true }, branding: { business: "Ramon Rodriguez" } }],
  };
  // Master layer: more than one job. window.__MULTI = "owner" | "office" | "lead2" adds Mason Pacific jobs.
  const MULTI = window.__MULTI || null;
  const P2 = "22222222-2222-4222-8222-222222222222", P3 = "33333333-3333-4333-8333-333333333333";
  if (MULTI) {
    const B1 = id(), B2 = id(), BV = id(), BV2 = id();
    DB.projects.push({ id: P2, name: "Smith Kitchen", settings: { day_start: "07:00" }, branding: { business: "Mason Pacific Remodeling" } }, { id: P3, name: "Lee Bath", settings: {}, branding: {} });
    DB.members.push({ project_id: P2, email: "marc@masonpacificconstruction.com", name: "Marc Lomeli", role: "owner", status: "active", language: "en" }, { project_id: P2, email: "tony@x.com", name: "Tony Reyes", role: "lead", status: "active", language: "en" }, { project_id: P2, email: "kim@x.com", name: "Kim Smith", role: "decision", status: "active", language: "en", sees_money: true });
    DB.activities.push({ id: B1, project_id: P2, title: "Cabinets", trade: "other", done_by: "crew", room_ids: [], start_date: d(-20), end_date: d(-2), status: "complete", progress: 100 }, { id: B2, project_id: P2, title: "Countertops", trade: "other", done_by: "Stone Co", room_ids: [], start_date: d(-1), end_date: d(12), status: "in_progress", progress: 10, sub_emails: ["stone@x.com"] },
      { id: id(), project_id: P3, title: "Demo", trade: "demo", done_by: "crew", room_ids: [], start_date: d(-10), end_date: d(8), status: "in_progress", progress: 15 });
    DB.visits.push({ id: BV, project_id: P2, activity_id: B2, current_version: 1, crew_status: "arrived" }, { id: BV2, project_id: P2, activity_id: B1, current_version: 1, crew_status: "done" });
    DB.visit_versions.push({ id: "bvv", visit_id: BV, project_id: P2, version: 1, visit_date: d(0), arrive_from: "07:00", arrive_to: "08:00", work_until: "12:00", room_ids: [], needs_access: true, created_at: new Date().toISOString() },
      { id: "bvv2", visit_id: BV2, project_id: P2, version: 1, visit_date: d(-3), arrive_from: "08:00", arrive_to: "09:00", work_until: "15:00", room_ids: [], needs_access: false, created_at: new Date().toISOString() });
    const TB = id(), TB2 = id(); const at = (dd, h, m) => { const x = new Date(); x.setDate(x.getDate() + dd); x.setHours(h, m, 0, 0); return x.toISOString(); };
    DB.threads.push({ id: TB, project_id: P2, kind: "visit", ref_id: BV }, { id: TB2, project_id: P2, kind: "visit", ref_id: BV2 }, { id: "thg2", project_id: P2, kind: "general", ref_id: null });
    DB.messages.push({ id: id(), project_id: P2, thread_id: TB, author_email: "tony@x.com", kind: "quick", body: "Arrived", meta: { key: "arrived" }, created_at: at(0, 7, 40), attachment_ids: [] },
      { id: id(), project_id: P2, thread_id: TB2, author_email: "tony@x.com", kind: "quick", body: "Arrived", meta: { key: "arrived" }, created_at: at(-3, 9, 25), attachment_ids: [] },
      { id: id(), project_id: P2, thread_id: "thg2", author_email: "kim@x.com", kind: "text", body: "Can we see the slab samples?", lang: "en", created_at: at(-2, 10, 0), attachment_ids: [], meta: {} });
    DB.contract.push({ project_id: P2, total_cents: 4800000 });
    DB.payment_schedule.push({ id: "ps-b1", project_id: P2, n: 1, label: "Deposit", amount_cents: 500000 }, { id: "ps-b2", project_id: P2, n: 2, label: "Cabinets set", amount_cents: 1500000 });
    DB.payments.push({ id: id(), project_id: P2, schedule_id: "ps-b1", amount_cents: 500000, status: "received", received_amount_cents: 500000, received_at: at(-30, 12, 0), created_at: at(-31, 12, 0) }, { id: id(), project_id: P2, schedule_id: "ps-b2", amount_cents: 1500000, status: "received", received_amount_cents: 1500000, received_at: at(-5, 12, 0), created_at: at(-6, 12, 0) });
    DB.costs.push({ id: "cb1", project_id: P2, vendor: "Cabinet Depot", total_cents: 1450000, spent_on: d(-18), activity_id: B1, category: "materials" }, { id: "cb2", project_id: P2, vendor: "Home Depot", total_cents: 8900, spent_on: d(-1), category: "materials" });
    DB.selections.push({ id: "selb", project_id: P2, room_id: null, title: "Backsplash tile", need_by: d(3), current_version: 1, chosen_option: null, created_at: at(-6, 9, 0) });
    if (DB.work_budgets) { DB.work_budgets.push({ activity_id: B1, project_id: P2, materials_cents: 1500000, labor_cents: 600000, subs_cents: 0 }, { activity_id: B2, project_id: P2, materials_cents: 900000, labor_cents: 0, subs_cents: 700000 }); DB.crew_logs.push({ id: "clb", project_id: P2, activity_id: B1, work_day: d(-3), entries: [{ name: "Luis", hours: 8 }], total_hours: 8, cost_cents: 21600 }); DB.materials.push({ id: "mb1", project_id: P2, activity_id: B2, name: "Sink clips", qty: 4, est_cents: 2400, status: "to_buy" }); }
  }
  // Estimate on the Smith job (window.__EST = "draft" | "sent" | "accepted").
  const EST = window.__EST === undefined ? (MULTI ? "accepted" : null) : window.__EST;
  // Day plan: window.__DAYPLAN seeds today's plan (one carried item from yesterday, a need, a family request).
  DB.day_plans = []; DB.day_items = [];
  if (window.__DAYPLAN) {
    const dAt = (dd, h, mi) => { const x = new Date(); x.setDate(x.getDate() + dd); x.setHours(h, mi, 0, 0); return x.toISOString(); };
    DB.day_plans.push({ id: "dp1", project_id: P2, day: d(0), start_time: "07:00", crew_count: 2 });
    DB.day_items.push({ id: "di0", project_id: P2, day: d(-1), kind: "work", title: "Rake and light leveling", status: "open", created_at: dAt(-1, 8, 0) },
      { id: "di1", project_id: P2, day: d(0), kind: "work", title: "Haul off 2 loads", status: "open", line_id: "el4", qty: 2, created_at: dAt(0, 7, 0) },
      { id: "di2", project_id: P2, day: d(0), kind: "need", title: "Side gate open by 7", status: "open", created_at: dAt(0, 7, 0) },
      { id: "di3", project_id: P2, day: d(0), kind: "request", title: "Can you also prime the closet?", status: "asked", created_by: "kim@x.com", created_at: dAt(0, 7, 5) });
  }
  DB.estimates = []; DB.estimate_lines = []; DB.estimate_line_costs = []; DB.estimate_usage = []; DB.estimate_notices = [];
  if (MULTI && EST) {
    DB.estimates.push({ project_id: P2, status: EST, notes: "Not included:\n• Electrical, plumbing and gas work\n• Landscaping and the water fountain", sent_at: EST !== "draft" ? new Date().toISOString() : null });
    const L1 = { id: "el1", project_id: P2, n: 1, section: "base", title: "Demolition and removal", details: "Demo crew removes existing hardscape and debris", unit: "day", unit_price_cents: 150000, est_qty: 2, status: "active", activity_id: window.__EST_OVER ? (DB.activities.find((x) => x.project_id === P2 && x.title === "Cabinets") || {}).id : null };
    const L2 = { id: "el2", project_id: P2, n: 2, section: "base", title: "Light leveling", details: "Grading after removal", unit: "included", unit_price_cents: 0, est_qty: 1, status: "active" };
    const L3 = { id: "el3", project_id: P2, n: 3, section: "base", title: "Portable restroom", unit: "lump", unit_price_cents: 15000, est_qty: 1, status: "active" };
    const L4 = { id: "el4", project_id: P2, n: 4, section: "base", title: "Debris haul-off", unit: "load", unit_price_cents: 30000, est_qty: window.__AS_NEEDED ? 0 : 2, status: "active" };
    const L5 = { id: "el5", project_id: P2, n: 5, section: "base", title: "Materials", unit: "at_cost", unit_price_cents: 0, est_qty: 1, status: "active" };
    const A1 = { id: "ea1", project_id: P2, n: 1, section: "addon", title: "Paver patio", details: "Pavers on compacted base", unit: "sqft", unit_price_cents: 1800, est_qty: 400, status: "active", requested_at: window.__ADDON_REQ ? new Date().toISOString() : null, requested_by: window.__ADDON_REQ ? "kim@x.com" : null };
    const A2 = { id: "ea2", project_id: P2, n: 2, section: "addon", title: "Turf area", unit: "sqft", unit_price_cents: 1200, est_qty: 300, status: "active" };
    DB.estimate_lines.push(L1, L2, L3, L4, L5, A1, A2);
    // __FLAT_DAYS: a flat $10,000 line for about 4 days of labor, 2 days logged so far (not billed).
    if (window.__FLAT_DAYS) { DB.estimate_lines.push({ id: "el6", project_id: P2, n: 6, section: "base", title: "Deck build labor", unit: "lump", unit_price_cents: 1000000, est_qty: 1, est_days: 4, status: "active" });
      DB.estimate_usage.push({ id: "ef1", project_id: P2, line_id: "el6", day: d(-2), qty: 1, billed_schedule_id: null }, { id: "ef2", project_id: P2, line_id: "el6", day: d(-1), qty: 1, billed_schedule_id: null }); }
    DB.estimate_line_costs.push({ line_id: "el1", project_id: P2, unit_cost_cents: 90000 }, { line_id: "el4", project_id: P2, unit_cost_cents: 18000 });
    const tAt = (dd, h, mi) => { const x = new Date(); x.setUTCDate(x.getUTCDate() + dd); x.setUTCHours(h, mi, 0, 0); return x.toISOString(); };
    if (EST === "accepted") DB.estimate_usage.push({ id: "eu1", project_id: P2, line_id: "el1", day: d(-1), qty: 1, billed_schedule_id: null, logged_at: tAt(-1, 15, 30) }, { id: "eu2", project_id: P2, line_id: "el4", day: d(-1), qty: 1, billed_schedule_id: null, logged_at: tAt(-1, 13, 15) });
    if (EST === "accepted" && window.__EST_OVER) {
      DB.estimate_usage.push({ id: "eu3", project_id: P2, line_id: "el4", day: d(-1), qty: 1, billed_schedule_id: null, logged_at: tAt(-1, 16, 50) }, { id: "eu4", project_id: P2, line_id: "el4", day: d(0), qty: 1, billed_schedule_id: null, logged_at: tAt(0, 14, 40) });
      DB.estimate_notices.push({ id: "en1", project_id: P2, line_id: "el4", used_qty: 3, est_qty: 2, created_at: tAt(0, 14, 41), acknowledged_at: null });
      DB.costs.push({ id: "cd1", project_id: P2, vendor: "Miramar Landfill", total_cents: 18000, spent_on: d(-1), category: "other", estimate_line_id: "el4" }, { id: "cd2", project_id: P2, vendor: "Miramar Landfill", total_cents: 18000, spent_on: d(0), category: "other", estimate_line_id: "el4" },
        { id: "cr1", project_id: P2, vendor: "JMB Sanitation", total_cents: 9500, spent_on: d(-2), category: "other", estimate_line_id: "el3" }, { id: "ch1", project_id: P2, vendor: "Home Depot", total_cents: 21200, spent_on: d(-1), category: "materials", estimate_line_id: "el5" },
        { id: "cl1", project_id: P2, vendor: "Chevron", total_cents: 4800, spent_on: d(0), category: "other" });
    }
  }
  // Contracts (window.__CT = undefined | "draft" | "sent" | "signed" | "cancelled"; window.__NO_CT = contracts SQL not run).
  if (!window.__NO_CT) DB.company_settings = [{ key: "contract", value: { legal_name: "Mason Pacific Construction, LLC", address: "1140 La Sombra Dr, San Marcos, CA 92078", phone: "(760) 505-7766", email: "bids@masonpacificconstruction.com", license: "1165129", cgl_carrier: "Farmers Insurance", cgl_phone: window.__CT_NOPHONE ? "" : "(800) 555-0100", signer_title: "Owner" } }];
  DB.contract_cancellations = [];
  // Phases (window.__NO_PHASES = phases SQL not run). window.__PHASE1_CLOSED = Phase 1 already closed on the Smith job.
  // window.__PHASE2_OPEN = Phase 1 closed and Phase 2 ("Landscaping") just started, no Phase 2 lines yet (Adam's late-night front yard).
  if (!window.__NO_PHASES) { DB.job_phases = []; if (window.__PHASE1_CLOSED && MULTI) DB.job_phases.push({ id: "ph1", project_id: P2, n: 1, name: "Demo", status: "closed", started_on: null, closed_on: window.__PHASE_ALL_CLOSED ? d(20) : d(-1), closed_at: new Date().toISOString(), closed_by: "marc@masonpacificconstruction.com", report: { profit: 120000, margin: 40, billed: 300000, received: 300000, earned: 300000, labor: 100000, hours: 16, days: 2, materials: 50000, subs: 0, exp: { exp_gas: 4800 }, expTotal: 4800, items: [{ id: "el1", title: "Demolition and removal", unit: "day", used: 2, price: 150000, earned: 300000, cost: 90000 }, { id: "el4", title: "Debris haul-off", unit: "load", used: 6.5, price: 30000, earned: 195000, cost: 0 }], range: { from: d(-3), to: d(-1) } } }); }
  if (window.__PHASE2_OPEN && MULTI && DB.job_phases) {
    DB.job_phases.push({ id: "ph2", project_id: P2, n: 2, name: "Landscaping", status: "open", started_on: d(0), closed_on: null });
    // __P2_STALE = what Marc hit: the estimate still says signed from Phase 1's contract (agc1).
    if (DB.estimates && DB.estimates[0]) { if (window.__P2_STALE) { DB.estimates[0].status = "accepted"; DB.estimates[0].agreement_id = "agc1"; } else { DB.estimates[0].status = "draft"; DB.estimates[0].agreement_id = null; } }
    if (window.__DRAFT_STACK) DB.agreements.push({ id: "dr4", project_id: P2, number: 4, level: 2, kind: "contract", audience: "money", title: "Contract: Smith Kitchen", summary: "x", body: { estimate: true, contract: { title: "Smith Kitchen" } }, amount_cents: 300000, status: "draft", rules: "california", owner_signers: 1, created_at: new Date().toISOString() },
      { id: "dr5", project_id: P2, number: 5, level: 2, kind: "contract", audience: "money", title: "Change order: Front yard", summary: "x", body: { estimate: true, phase: 2, change_order: { of_number: 3 }, contract: { title: "Front yard", scope: "Old scope", photos: [] } }, amount_cents: 300000, status: "draft", rules: "california", owner_signers: 1, created_at: new Date().toISOString() });
    DB.agreements.push({ id: "agc1", project_id: P2, number: 3, sent_at: new Date(Date.now() - 5 * 864e5).toISOString(), level: 2, kind: "contract", audience: "money", title: "Contract: Backyard demo", summary: "x", body: { estimate: true, contract: { title: "Backyard demo" } }, amount_cents: 300000, status: "complete", content_hash: "h", signed_on: d(-4), completed_at: new Date().toISOString(), rules: "california", owner_signers: 1, created_at: new Date().toISOString() });
  }
  // window.__CREWPAY = {overtime, pay} on the main job. window.__HRS_PHASES = Phase 1 closed 5 days ago, Phase 2 open (main job).
  // window.__RCP = receipts on the Smith job (MULTI + __EST): one at cost not billed (photo + 3 read items), one billed, its duplicate, gas, one not sorted.
  if (window.__RCP && MULTI && DB.costs) {
    DB.costs.push({ id: "r1", project_id: P2, vendor: "Dixieline", total_cents: 51240, spent_on: d(-1), trade: "other", category: "materials", estimate_line_id: "el5", attachment_id: "att-r1", share: window.__RCP_SHARED ? "shown" : null },
      { id: "r2", project_id: P2, vendor: "Home Depot", total_cents: 29800, spent_on: d(-2), trade: "other", category: "materials", estimate_line_id: "el5", billed_schedule_id: "ps-b1" },
      { id: "r3", project_id: P2, vendor: "Home Depot", total_cents: 29800, spent_on: d(-2), trade: "other", category: "materials" },
      { id: "r4", project_id: P2, vendor: "Chevron", total_cents: 6400, spent_on: d(-2), trade: "other", category: "exp_gas" },
      { id: "r5", project_id: P2, vendor: "Lowe's", total_cents: 16400, spent_on: d(0), trade: "other", category: "materials" });
    (DB.cost_lines = DB.cost_lines || []).push({ id: "rl1", project_id: P2, cost_id: "r1", n: 0, name: "2x6x12 pressure treated x18", amount_cents: 34200, share_cents: 34200, trade: null, activity_id: null }, { id: "rl2", project_id: P2, cost_id: "r1", n: 1, name: "Deck screws 5 lb x2", amount_cents: 8990, share_cents: 8990, trade: null, activity_id: null }, { id: "rl3", project_id: P2, cost_id: "r1", n: 2, name: "Post base x6", amount_cents: 8050, share_cents: 8050, trade: null, activity_id: null });
    DB.attachments.push({ id: "att-r1", project_id: P2, parent_kind: "cost", parent_id: "r1", kind: "photo", mime: "image/png", created_at: new Date().toISOString() });
  }
  if (window.__CREWPAY) DB.projects[0].settings = Object.assign({}, DB.projects[0].settings, { crew_pay: window.__CREWPAY });
  if (window.__HRS_PHASES && DB.job_phases) DB.job_phases.push({ id: "hp1", project_id: P, n: 1, name: "Demo", status: "closed", started_on: null, closed_on: d(-5), closed_at: new Date().toISOString(), report: {} }, { id: "hp2", project_id: P, n: 2, name: "Backyard", status: "open", started_on: d(-4), closed_on: null  }), DB.activities.push({ id: "act-deck", project_id: P, title: "Deck labor", trade: "other", done_by: "crew", room_ids: [], start_date: d(-4), end_date: d(2), status: "in_progress", progress: 0 });
  if (window.__HRS_DUP && DB.costs) DB.costs.push({ id: "c-deck", project_id: P, vendor: "Dixieline", total_cents: 51200, spent_on: d(-2), trade: "other", activity_id: "act-deck", category: "materials" });
  if (window.__HRS_DUP && DB.crew_logs) DB.crew_logs.push({ id: "cld", project_id: P, activity_id: "act-deck", work_day: d(-2), entries: [{ crew_id: "cw1", name: "Luis", hours: 9 }], total_hours: 9, cost_cents: 25200 });
  if (window.__HRS && DB.crew_logs) DB.crew_logs.push({ id: "clh1", project_id: P, activity_id: A1, work_day: d(-2), entries: [{ crew_id: "cw1", name: "Luis", hours: 9.5 }], total_hours: 9.5, cost_cents: 26600 }, { id: "clh2", project_id: P, activity_id: A1, work_day: d(-9), entries: [{ crew_id: "cw2", name: "Beto", hours: 6 }, { name: "Chuy", hours: 4 }], total_hours: 10, cost_cents: 0 });
  if (window.__CT_PHOTOS && MULTI) DB.attachments.push({ id: "ph-a", project_id: P2, kind: "photo", mime: "image/jpeg", private_to_team: false, created_at: new Date(Date.now() - 7200e3).toISOString() }, { id: "ph-b", project_id: P2, kind: "photo", mime: "image/jpeg", private_to_team: false, created_at: new Date(Date.now() - 3600e3).toISOString() });
  if (MULTI && window.__CT) {
    const dd = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); };
    const C = { title: "Backyard demo", cancel_days: 3, company: DB.company_settings[0] ? DB.company_settings[0].value : {}, owner_names: "Kim Smith", owner_email: "kim@x.com", project_address: "123 Main St, Oceanside", proposal_date: dd(0), approx_start: dd(5), approx_finish: "About 2 working days", scope: "Remove the backyard hardscape.", lines: [{ title: "Demolition and removal", unit: "day", price_cents: 150000, est_qty: 2 }, { title: "Materials", unit: "at_cost", price_cents: 0, est_qty: 1 }], est_total_cents: 300000, terms: [], not_included: [] };
    const st = window.__CT === "draft" ? "draft" : window.__CT === "sent" ? "sent" : "complete";
    const ag = { id: "agc", project_id: P2, number: 5, level: 2, kind: "contract", audience: "money", title: "Contract: Backyard demo", summary: "Home improvement contract.", body: { estimate: true, contract: C, includes: [], excludes: [] }, amount_cents: 300000, days_impact: 0, status: st, content_hash: st === "draft" ? null : "hc", owner_signers: 1, rules: "california", sent_at: st === "draft" ? null : new Date().toISOString(), created_at: new Date().toISOString() };
    if (st === "complete") Object.assign(ag, { completed_at: new Date().toISOString(), signed_on: dd(-1), cancel_by: dd(2), earliest_start: dd(3) });
    if (window.__CT === "cancelled") { ag.cancelled_at = new Date().toISOString(); DB.contract_cancellations.push({ id: "cx1", agreement_id: "agc", project_id: P2, method: "app", sent_on: dd(0), on_time: true, recorded_by: "kim@x.com", created_at: ag.cancelled_at }); }
    DB.agreements.push(ag);
    if (DB.estimates[0] && st !== "draft") { DB.estimates[0].agreement_id = "agc"; if (st === "sent") DB.estimates[0].status = "sent"; }
  }
  // A final bill waiting to be paid on the Smith job (window.__PAYDUE; __PAYDUE_VENMO adds a Venmo handle).
  if (MULTI && window.__PAYDUE) {
    DB.payment_schedule.push({ id: "ps-f1", project_id: P2, n: 3, label: "Work done: 2 days demo", amount_cents: 300000 }, { id: "ps-f2", project_id: P2, n: 4, label: "Work done: 6.5 loads", amount_cents: 210000 });
    DB.payments.push({ id: "pay-f1", project_id: P2, schedule_id: "ps-f1", amount_cents: 300000, status: "requested", created_at: new Date().toISOString() }, { id: "pay-f2", project_id: P2, schedule_id: "ps-f2", amount_cents: 210000, status: "requested", created_at: new Date().toISOString() });
    DB.agreements.push({ id: "agf", project_id: P2, number: 9, level: 1, kind: "final_signoff", audience: "money", title: "Phase 1: Demo: final bill", summary: "Final bill", amount_cents: 0, status: "sent", content_hash: "hf", owner_signers: 1, rules: "california", sent_at: new Date().toISOString(), created_at: new Date().toISOString(),
      body: { final_bill: { phase: 1, name: "Phase 1: Demo", job_title: "Smith Kitchen", pay: { zelle: "(760) 505-7766", venmo: window.__PAYDUE_VENMO ? "MasonPacific" : "", legal_name: "Mason Pacific Construction, LLC" }, items: [], total_cents: 510000, paid_cents: 0, balance_cents: 510000 } } });
  }
  const JOB = (pid, name, role, money, extra) => Object.assign({ project_id: pid, name, role, language: LANG, sees_money: money, member_name: (DB.members.find((m) => m.email === ME) || { name: "Donna Office" }).name, address: "", is_pilot: false, status: "active", logo: "", company_role: null, lead_name: null, target_finish: null, job_role: role, settings: (DB.projects.find((x) => x.id === pid) || {}).settings || {} }, extra || {});
  function myJobs() {
    const jam = JOB(P, "Jamison Remodel", ROLE, true, { is_pilot: true, logo: "/brand/logo.png", lead_name: "Ramon Rodriguez", address: "Jamison home" });
    if (MULTI === "owner") return [JOB(P2, "Smith Kitchen", "owner", true, { company_role: "owner", address: "123 Main St, Oceanside", lead_name: "Tony Reyes", target_finish: d(9) }), JOB(P3, "Lee Bath", "owner", true, { company_role: "owner", address: "48 Pine Ave, Vista", lead_name: null }), Object.assign(jam, { company_role: "owner", role: "owner" })];
    if (MULTI === "office") return [JOB(P2, "Smith Kitchen", "admin", false, { company_role: "office", job_role: null, address: "123 Main St, Oceanside", lead_name: "Tony Reyes" }), JOB(P3, "Lee Bath", "admin", false, { company_role: "office", job_role: null, address: "48 Pine Ave, Vista" })];
    if (MULTI === "family") return [JOB(P2, "Smith Kitchen", "decision", true, { address: "123 Main St, Oceanside", lead_name: "Tony Reyes" })];
    if (MULTI === "lead2") return [jam, JOB(P2, "Smith Kitchen", "lead", false, { address: "123 Main St, Oceanside", lead_name: "Ramon Rodriguez", target_finish: d(9) })];
    return [jam];
  }
  // Crew portal. window.__WORKER = a worker signing in (no jobs): Luis with a shift today on the Smith job, an offer, an open shift.
  // window.__CREW (with __MULTI "owner"/"office") = the crew tables for All jobs > Crew. __WK_IN = Luis already clocked in at 6:52.
  const tdP = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const dP = (n) => { const x = new Date(tdP + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const at = (day, hm) => new Date(day + "T" + hm + ":00").toISOString();
  if (window.__WORKER || window.__CREW) {
    DB.workers = [{ id: "w1", email: "luis@x.com", name: "Luis Perez", phone: "619-555-0101", language: "es-MX-SON", status: "active" }, { id: "w2", email: "carlos@x.com", name: "Carlos Mena", language: "es-MX-SON", status: "active" }, { id: "w3", email: "eddie@x.com", name: "Eddie Ruiz", language: "en", status: "active" }];
    DB.shifts = [{ id: "s1", project_id: P2, activity_id: null, day: dP(0), start_time: "00:00", end_time: "15:00", note: "Side gate, code 2468", spots: 2, open_to_all: false, status: "open" },
      { id: "s2", project_id: P3, activity_id: null, day: dP(0), start_time: "07:00", end_time: null, note: null, spots: 1, open_to_all: false, status: "open" },
      { id: "s3", project_id: P2, activity_id: null, day: dP(3), start_time: "07:00", end_time: "12:00", note: "Deck boards", spots: 2, open_to_all: true, status: "open" },
      { id: "s4", project_id: P3, activity_id: null, day: dP(2), start_time: "07:00", end_time: "15:00", note: null, spots: 1, open_to_all: false, status: "open" }];
    DB.shift_people = [{ id: "sp1", shift_id: "s1", worker_id: "w1", status: "assigned" }, { id: "sp2", shift_id: "s1", worker_id: "w2", status: "assigned" }, { id: "sp3", shift_id: "s2", worker_id: "w3", status: "assigned" }, { id: "sp4", shift_id: "s4", worker_id: "w1", status: "offered" }];
    DB.time_punches = [{ id: "tp1", worker_id: "w2", project_id: P2, shift_id: "s1", kind: "in", at: at(dP(0), "07:10"), lat: 32.79, lng: -117.13, distance_ft: 9200, away: true, manual: false }];
    if (window.__WK_IN) DB.time_punches.push({ id: "tp0", worker_id: "w1", project_id: P2, shift_id: "s1", kind: "in", at: at(dP(0), "06:52"), lat: 32.7501, lng: -117.1301, distance_ft: 40, away: false, manual: false });
    DB.worker_requests = [{ id: "rq1", worker_id: "w1", project_id: P2, kind: "material", body: "2 boxes of deck screws for Thursday", day: dP(3), status: "asked", created_at: new Date().toISOString() }, { id: "rq2", worker_id: "w2", project_id: null, kind: "day_off", body: "Day off Friday Jan 8", day: dP(10), status: "asked", created_at: new Date().toISOString() }];
    DB.day_items = (DB.day_items || []).concat([{ id: "di1", project_id: P2, day: dP(0), kind: "work", title: "Frame the deck", status: "done" }, { id: "di2", project_id: P2, day: dP(0), kind: "work", title: "Set 8 posts", status: "open" }, { id: "di3", project_id: P2, day: dP(0), kind: "need", title: "Impact driver", status: "open" }, { id: "di4", project_id: P2, day: dP(0), kind: "request", title: "Family request", status: "asked" }]);
    DB.worker_tasks = [{ id: "tk1", project_id: P2, day: dP(0), worker_id: "w1", title: "Set 8 posts on the back side", tr: { en: "Set 8 posts on the back side", es: "Poner 8 postes en la parte de atrás" }, note: "Use the post bases in the truck", status: "open" },
      { id: "tk2", project_id: P2, day: dP(0), worker_id: null, title: "Sweep the site before leaving", tr: { en: "Sweep the site before leaving", es: "Barrer la obra antes de irse" }, status: "done", done_by: "w2", done_at: at(dP(0), "11:20") },
      { id: "tk3", project_id: P2, day: dP(-1), worker_id: "w1", title: "Haul old boards", tr: { en: "Haul old boards", es: "Sacar las tablas viejas" }, status: "open" },
      { id: "tk4", project_id: P2, day: dP(0), worker_id: "w2", title: "Cut stair stringers", status: "stuck", worker_note: "No circular saw blade", done_by: "w2" }];
    DB.worker_days = [{ id: "wd1", worker_id: "w1", day: dP(6), mark: "off", note: "Family trip" }, { id: "wd2", worker_id: "w1", day: dP(7), mark: "off", note: "Family trip" }, { id: "wd3", worker_id: "w3", day: dP(0), mark: "off", note: "Doctor" }, { id: "wd4", worker_id: "w1", day: dP(12), mark: "open", note: null }];
    if (!DB.projects.find((x) => x.id === P2)) DB.projects.push({ id: P2, name: "Smith Kitchen", settings: {} });
    if (!DB.projects.find((x) => x.id === P3)) DB.projects.push({ id: P3, name: "Lee Bath", settings: {} });
    DB.projects.find((x) => x.id === P2).geo = { lat: 32.75, lng: -117.13, radius_ft: 300 };
    // The Smith job's crew day today is linked to Luis and Carlos's shift; a new-work offer for Luis on Lee Bath (2 days).
    const bv = DB.visits.find((v) => v.project_id === P2 && v.crew_status === "arrived"); if (bv) DB.shifts[0].visit_id = bv.id;
    if (window.__WK_OFFER) { DB.shifts.push({ id: "s5", project_id: P3, activity_id: "act-demo", day: dP(4), start_time: "07:00", end_time: "15:30", spots: 2, open_to_all: false, status: "open" }, { id: "s6", project_id: P3, activity_id: "act-demo", day: dP(5), start_time: "08:00", end_time: "12:00", spots: 2, open_to_all: false, status: "open" });
      DB.shift_people.push({ id: "sp5", shift_id: "s5", worker_id: "w1", status: "offered" }, { id: "sp6", shift_id: "s6", worker_id: "w1", status: "offered" }); }
  }
  const JOBNAME = { [P2]: ["Smith Kitchen", "123 Main St, Oceanside"], [P3]: ["Lee Bath", "48 Pine Ave, Vista"] };
  function workerHome() { // same shape as worker_home(): no money, no contact info
    const me = DB.workers.find((w) => w.email === ME) || DB.workers[0];
    const working = ["assigned", "offered", "accepted", "claimed", "declined"];
    const shifts = DB.shift_people.filter((p) => p.worker_id === me.id && working.includes(p.status)).map((p) => { const s = DB.shifts.find((x) => x.id === p.shift_id); return { id: s.id, project_id: s.project_id, activity_id: s.activity_id || null, job: JOBNAME[s.project_id][0], address: JOBNAME[s.project_id][1], day: s.day, start_time: s.start_time, end_time: s.end_time, note: s.note, status: p.status, canceled: s.status === "canceled", work: s.id === "s1" ? "Deck framing" : s.activity_id === "act-demo" ? "Demo back yard" : null, work_tr: s.id === "s1" ? { en: "Deck framing", es: "Estructura de la terraza", of: "Deck framing" } : null, geo_set: true,
      punches: DB.time_punches.filter((t) => t.shift_id === s.id && t.worker_id === me.id).map((t) => ({ kind: t.kind, at: t.at, away: t.away, manual: !!t.manual, distance_ft: t.distance_ft })), plan: DB.day_items.filter((i) => i.project_id === s.project_id && i.day === s.day && i.kind !== "request").map((i) => ({ kind: i.kind, title: i.title, tr: i.title === "Set 8 posts" ? { en: "Set 8 posts", es: "Poner 8 postes" } : null, done: i.status === "done" })) }; }).sort((a, b) => a.day.localeCompare(b.day));
    const busy = (s) => DB.shift_people.filter((z) => z.shift_id === s.id && ["assigned", "accepted", "claimed"].includes(z.status)).length;
    const open = DB.shifts.filter((s) => s.open_to_all && s.status === "open" && s.day >= tdP && !DB.shift_people.some((z) => z.shift_id === s.id && z.worker_id === me.id) && busy(s) < s.spots).map((s) => ({ id: s.id, job: JOBNAME[s.project_id][0], address: JOBNAME[s.project_id][1], day: s.day, start_time: s.start_time, end_time: s.end_time, note: s.note, work: null, left: s.spots - busy(s) }));
    return { me: { id: me.id, name: me.name, language: me.language }, today: tdP, now: new Date().toISOString(), shifts, open, tasks: DB.worker_tasks.filter((x) => !x.archived_at && (x.worker_id === me.id || (!x.worker_id && shifts.some((s) => s.project_id === x.project_id && s.day === x.day && s.status !== "offered")))).map((x) => ({ id: x.id, job: JOBNAME[x.project_id][0], project_id: x.project_id, day: x.day, title: x.title, tr: x.tr || null, note: x.note || null, status: x.status, worker_note: x.worker_note || null, everyone: !x.worker_id })),
      requests: DB.worker_requests.filter((r) => r.worker_id === me.id && !r.archived_at).map((r) => Object.assign({ job: r.project_id ? JOBNAME[r.project_id][0] : null }, r)), jobs: [{ id: P2, name: "Smith Kitchen" }, { id: P3, name: "Lee Bath" }] };
  }
  // Client preferences (2026-12-30). __PREFS = the table exists; __PREFS_DONE adds a finished answer set from Kim.
  if (window.__PREFS) {
    DB.client_preferences = window.__PREFS_DONE ? [{ id: "cp1", project_id: P, respondent_email: "kim@x.com", respondent_name: "Kim", version: 1, status: "completed", step: 9, sent_at: new Date().toISOString(), submitted_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      answers: { comm: "detailed", channels: ["text", "chat"], priorities: ["quality", "clean", "time"], decisions: "options", surprises: "solutions", home: ["pets", "wfh"], home_notes: "Dog stays in the yard", hours: { start: "08:00", end: "16:00", avoid: "No Saturdays" }, materials: "we_buy", people: { approver: "Both of us" }, careful: "Hardwood floors" } },
      { id: "cp2", project_id: P, respondent_email: "dan@x.com", respondent_name: "Dan", version: 1, status: "in_progress", step: 3, sent_at: new Date().toISOString(), answers: { comm: "minimal", channels: ["text"] } }] : [];
    if (window.__PREFS_SENT) DB.messages.push({ id: "prefsmsg", project_id: P, thread_id: TH, author_email: "marc@masonpacificconstruction.com", kind: "text", body: "Let's Get to Know You: 9 quick questions so we can work the way you like.", lang: "en", translations: {}, created_at: new Date().toISOString(), attachment_ids: [], meta: { card: "prefs" } });
    if (window.__PREFS_SENT) DB.client_preferences.push({ id: "cp3", project_id: P, respondent_email: "annabel@x.com", respondent_name: "Annabel Jamison", version: 1, status: "not_started", step: 0, answers: {}, sent_at: new Date().toISOString() });
  }
  window.__CALLS = [];
  function Q(table) {
    let rows = () => (DB[table] || []).slice(); const filters = []; let single = 0, op = "select", payload = null;
    const self = {
      select() { return self; }, eq(k, v) { filters.push((r) => r[k] === v); return self; }, neq(k, v) { filters.push((r) => r[k] !== v); return self; },
      is(k, v) { filters.push((r) => (r[k] == null) === (v === null)); return self; }, in(k, vs) { filters.push((r) => vs.includes(r[k])); return self; },
      gte(k, v) { filters.push((r) => r[k] >= v); return self; }, lte(k, v) { filters.push((r) => r[k] <= v); return self; },
      order() { return self; }, limit() { return self; }, range() { return self; },
      maybeSingle() { single = 1; return self; }, single() { single = 2; return self; },
      insert(p) { op = "insert"; payload = p; return self; }, update(p) { op = "update"; payload = p; return self; }, upsert(p) { op = "upsert"; payload = p; return self; },
      then(res, rej) {
        window.__CALLS.push([table, op, payload]);
        if (window.__NO_CT && (table === "company_settings" || table === "contract_cancellations")) return Promise.resolve({ data: null, error: { message: "relation does not exist" } }).then(res, rej);
        let out;
        if (op === "insert" || op === "upsert") { const arr = (Array.isArray(payload) ? payload : [payload]).map((x) => Object.assign({ id: id(), created_at: new Date().toISOString() }, table === "message_reactions" ? { email: ME } : {}, x)); DB[table] = (DB[table] || []).concat(arr); out = single ? arr[0] : arr; }
        else if (op === "update") { const hit = rows().filter((r) => filters.every((f) => f(r))); hit.forEach((r) => Object.assign(r, payload)); out = single ? hit[0] || null : hit; }
        else { const hit = rows().filter((r) => filters.every((f) => f(r))); out = single ? hit[0] || null : hit; }
        return Promise.resolve({ data: out, error: null }).then(res, rej);
      },
    };
    return self;
  }
  window.supabase = {
    createClient() {
      return {
        auth: {
          getSession: async () => ({ data: { session: { access_token: "tok", user: { email: ME } } } }),
          onAuthStateChange() {}, signOut: async () => ({}), signInWithOtp: async () => ({}), verifyOtp: async () => ({}),
        },
        rpc: async (fn, args) => {
          window.__CALLS.push(["rpc", fn, args]);
          if (fn === "estimate_scope") return { data: (DB.estimate_lines || []).filter((l) => l.project_id === args.p).map((l) => ({ id: l.id, n: l.n, section: l.section, title: l.title, details: l.details, unit: l.unit, est_qty: l.est_qty, activity_id: l.activity_id, status: l.status, used: (DB.estimate_usage || []).filter((u) => u.line_id === l.id).reduce((s2, u) => s2 + u.qty, 0) })) };
          if (fn === "request_addon") { const l = DB.estimate_lines.find((x) => x.id === args.p_line); if (l) { l.requested_at = new Date().toISOString(); l.requested_by = ME; } return { data: "ok" }; }
          if (fn === "accept_estimate") return { data: "ok" };
          if (["job_phase_list", "close_phase", "start_phase", "close_job", "estimate_scope_phased"].includes(fn) && window.__NO_PHASES) return { data: null, error: { message: `function ${fn} does not exist` } };
          if (fn === "estimate_scope_days" && window.__NO_SCOPE_DAYS) return { data: null, error: { message: "function estimate_scope_days does not exist" } };
          if (fn === "estimate_scope_days") return { data: (DB.estimate_lines || []).filter((l) => l.project_id === args.p).map((l) => ({ id: l.id, n: l.n, section: l.section, title: l.title, details: l.details, unit: l.unit, est_qty: l.est_qty, est_days: l.est_days || null, activity_id: l.activity_id, status: l.status, phase: l.phase || 1, used: (DB.estimate_usage || []).filter((u) => u.line_id === l.id && !(l.unit === "lump" && u.billed_schedule_id)).reduce((s2, u) => s2 + u.qty, 0) })) };
          if (fn === "estimate_scope_phased") return { data: (DB.estimate_lines || []).filter((l) => l.project_id === args.p).map((l) => ({ id: l.id, n: l.n, section: l.section, title: l.title, details: l.details, unit: l.unit, est_qty: l.est_qty, activity_id: l.activity_id, status: l.status, phase: l.phase || 1, used: (DB.estimate_usage || []).filter((u) => u.line_id === l.id).reduce((s2, u) => s2 + u.qty, 0) })) };
          if (fn === "estimate_open_phase") { const e = DB.estimates && DB.estimates[0]; if (e && e.status === "accepted" && e.agreement_id === "agc1" && DB.job_phases.some((x) => x.status === "open" && x.n > 1)) { e.status = "draft"; e.agreement_id = null; return { data: "reset" }; } return { data: "ok" }; }
          if (fn === "rename_phase") { const r = DB.job_phases.find((x) => x.project_id === args.p_project && x.n === args.p_n && x.status === "open"); if (!r) return { data: "not_open" }; r.name = args.p_name; return { data: "ok" }; }
          if (fn === "job_phase_list") return { data: DB.job_phases.filter((x) => x.project_id === args.p).map(({ n, name, status, started_on, closed_on }) => ({ n, name, status, started_on, closed_on })) };
          if (fn === "close_phase") { if (!TEAM_ONLY() || ROLE !== "owner") return { data: "not_allowed" }; let r = DB.job_phases.find((x) => x.project_id === args.p_project && x.n === args.p_n); if (r && r.status === "closed") return { data: "already" };
            if (!r) { r = { id: id(), project_id: args.p_project, n: args.p_n }; DB.job_phases.push(r); } Object.assign(r, { name: args.p_name || "Phase " + args.p_n, status: "closed", closed_on: args.p_closed_on, closed_at: new Date().toISOString(), closed_by: ME, report: args.p_report, final_bill_agreement_id: args.p_final_bill }); return { data: "ok" }; }
          if (fn === "start_phase") { const last = DB.job_phases.filter((x) => x.project_id === args.p_project).sort((a, b) => b.n - a.n)[0]; if (!last || last.status !== "closed") return { data: null, error: { message: "close the current phase first" } };
            DB.job_phases.push({ id: id(), project_id: args.p_project, n: last.n + 1, name: args.p_name, status: "open", started_on: args.p_start }); const e = DB.estimates.find((x) => x.project_id === args.p_project); if (e) Object.assign(e, { status: "draft", agreement_id: null, sent_at: null }); return { data: last.n + 1 }; }
          if (fn === "close_job") { if (!args.p_reopen && DB.job_phases.some((x) => x.project_id === args.p_project && x.status === "open")) return { data: "phase_open" }; const pr = DB.projects.find((x) => x.id === args.p_project); if (pr) { pr.closed_at = args.p_reopen ? null : new Date().toISOString(); pr.status = args.p_reopen ? "active" : "done"; } return { data: "ok" }; }
          if (fn === "ack_estimate_notice") { const n = DB.estimate_notices.find((x) => x.id === args.p_notice); if (n) { n.acknowledged_at = new Date().toISOString(); n.acknowledged_by = ME; } return { data: "ok" }; }
          if (fn === "worker_me") return { data: window.__WORKER ? (() => { const w = DB.workers.find((x) => x.email === ME) || DB.workers[0]; return { id: w.id, name: w.name, language: w.language }; })() : null };
          if (fn === "worker_home") return { data: window.__WORKER ? workerHome() : null };
          if (fn === "worker_punch") { const me = DB.workers.find((w) => w.email === ME) || DB.workers[0]; const sp = DB.shift_people.find((p) => p.shift_id === args.p_shift && p.worker_id === me.id && ["assigned", "accepted", "claimed"].includes(p.status));
            if (!sp) return { data: { ok: false, code: "not_scheduled" } }; const s = DB.shifts.find((x) => x.id === args.p_shift); const ps = DB.time_punches.filter((t) => t.shift_id === s.id && t.worker_id === me.id); const last = ps[ps.length - 1];
            if (args.p_kind === "in" && s.day !== tdP) return { data: { ok: false, code: "not_today" } }; if (args.p_kind === "in" && last && last.kind === "in") return { data: { ok: false, code: "already_in" } }; if (args.p_kind === "out" && (!last || last.kind !== "in")) return { data: { ok: false, code: "not_in" } };
            const dist = args.p_lat == null ? null : Math.round(Math.hypot((args.p_lat - 32.75) * 364000, (args.p_lng + 117.13) * 307000)); const away = dist != null && dist > 300 + Math.min((args.p_acc || 0) * 3.28, 330);
            DB.time_punches.push({ id: id(), worker_id: me.id, project_id: s.project_id, shift_id: s.id, kind: args.p_kind, at: new Date().toISOString(), lat: args.p_lat, lng: args.p_lng, distance_ft: dist, away, manual: false });
            return { data: { ok: true, away, distance_ft: dist, no_location: args.p_lat == null, hours: 8.25 } }; }
          if (fn === "worker_claim") { const me = DB.workers.find((w) => w.email === ME) || DB.workers[0]; const p = DB.shift_people.find((x) => x.shift_id === args.p_shift && x.worker_id === me.id); if (p) p.status = p.status === "offered" ? "accepted" : "claimed"; else DB.shift_people.push({ id: id(), shift_id: args.p_shift, worker_id: me.id, status: "claimed" }); return { data: "ok" }; }
          if (fn === "worker_decline") { const me = DB.workers.find((w) => w.email === ME) || DB.workers[0]; const p = DB.shift_people.find((x) => x.shift_id === args.p_shift && x.worker_id === me.id && x.status === "offered"); if (!p) return { data: "not_offered" }; p.status = "declined"; return { data: "ok" }; }
          if (fn === "worker_ask") { const me = DB.workers.find((w) => w.email === ME) || DB.workers[0]; if (!String(args.p_body || "").trim()) return { data: "bad_body" }; DB.worker_requests.unshift({ id: id(), worker_id: me.id, project_id: args.p_project, kind: args.p_kind, body: args.p_body, day: args.p_day, status: "asked", created_at: new Date().toISOString() }); return { data: "ok" }; }
          if (fn === "worker_take_back") { const r = DB.worker_requests.find((x) => x.id === args.p_req && x.status === "asked"); if (!r) return { data: "not_allowed" }; r.archived_at = new Date().toISOString(); return { data: "ok" }; }
          if (fn === "send_prefs") { if (!window.__PREFS) return { error: { message: "function send_prefs does not exist" } }; (args.p_emails || []).forEach((e) => { const m = DB.members.find((x) => x.email === e && ["decision", "viewer"].includes(x.role)); if (!m) return; let r = DB.client_preferences.find((x) => x.respondent_email === e && x.project_id === args.p); if (!r) DB.client_preferences.push({ id: id(), project_id: args.p, respondent_email: e, respondent_name: m.name, version: 1, status: "not_started", step: 0, answers: {}, sent_at: new Date().toISOString() }); else r.sent_at = new Date().toISOString(); }); return { data: (args.p_emails || []).length }; }
          if (fn === "prefs_save") { let r = DB.client_preferences.find((x) => x.respondent_email === ME && x.project_id === args.p); if (!r) { r = { id: id(), project_id: args.p, respondent_email: ME, respondent_name: "Me", version: 1, status: "not_started" }; DB.client_preferences.push(r); }
            Object.assign(r, { answers: args.p_answers, step: args.p_step, status: args.p_submit || r.status === "completed" ? "completed" : "in_progress", submitted_at: args.p_submit ? new Date().toISOString() : r.submitted_at, updated_at: new Date().toISOString() }); return { data: "ok" }; }
          if (fn === "set_job_hours") { const pr = DB.projects.find((x) => x.id === args.p); if (!pr) return { data: "not_allowed" }; pr.settings = Object.assign({}, pr.settings || {}, { day_start: args.p_start, day_end: args.p_end }); return { data: "ok" }; }
          if (fn === "worker_answer") { const me = DB.workers.find((w) => w.email === ME) || DB.workers[0]; const c = DB.shift_people.find((x) => x.shift_id === args.p_shift && x.worker_id === me.id); if (!c) return { data: "not_on_shift" }; c.status = args.p_yes ? (["assigned", "accepted", "claimed"].includes(c.status) ? c.status : "accepted") : "declined"; return { data: "ok" }; }
          if (fn === "save_shift") { const p = args.p; let s = (p.id && DB.shifts.find((x) => x.id === p.id)) || (p.visit_id && DB.shifts.find((x) => x.visit_id === p.visit_id)); if (!s) { s = { id: id(), status: "open" }; DB.shifts.push(s); } Object.assign(s, { visit_id: p.visit_id || s.visit_id || null, project_id: p.project_id, activity_id: p.activity_id, day: p.day, start_time: p.start_time, end_time: p.end_time, note: p.note || null, spots: Math.max(p.spots, (p.people || []).length), open_to_all: p.open_to_all, status: "open" });
            (p.people || []).forEach((x) => { const c = DB.shift_people.find((z) => z.shift_id === s.id && z.worker_id === x.worker_id); if (!c) DB.shift_people.push({ id: id(), shift_id: s.id, worker_id: x.worker_id, status: x.status }); else if (["declined", "removed"].includes(c.status) || (c.status === "offered" && x.status === "assigned")) c.status = x.status; });
            DB.shift_people.filter((z) => z.shift_id === s.id && !(p.people || []).some((x) => x.worker_id === z.worker_id) && ["assigned", "offered", "accepted", "claimed"].includes(z.status)).forEach((z) => (z.status = "removed")); return { data: { ok: true, id: s.id } }; }
          if (fn === "worker_task_mark") { const x = DB.worker_tasks.find((y) => y.id === args.p_task); if (!x) return { data: "not_yours" }; Object.assign(x, { status: args.p_status, worker_note: args.p_status === "open" ? null : args.p_note, done_by: args.p_status === "open" ? null : "w1", done_at: args.p_status === "open" ? null : new Date().toISOString() }); return { data: "ok" }; }
          if (fn === "save_worker_task") { const q = args.p; if (q.remove) { DB.worker_tasks.find((y) => y.id === q.id).archived_at = new Date().toISOString(); return { data: { ok: true, id: q.id } }; } let x = q.id && DB.worker_tasks.find((y) => y.id === q.id); if (!x) { x = { id: id(), status: "open" }; DB.worker_tasks.push(x); } Object.assign(x, { project_id: q.project_id, day: q.day, worker_id: q.worker_id, title: q.title, tr: q.tr || x.tr || null, note: q.note || null }); return { data: { ok: true, id: x.id } }; }
          if (fn === "worker_avail") { const me = DB.workers.find((w) => w.email === ME) || DB.workers[0]; return { data: window.__WORKER ? DB.worker_days.filter((x) => x.worker_id === me.id && x.mark !== "none" && x.day >= tdP).map((x) => ({ day: x.day, mark: x.mark, note: x.note })) : null }; }
          if (fn === "worker_set_days") { const me = DB.workers.find((w) => w.email === ME) || DB.workers[0]; let a = args.p_from < args.p_to ? args.p_from : args.p_to; const b = args.p_from < args.p_to ? args.p_to : args.p_from; if (a < tdP) a = tdP;
            for (let d = a; d <= b; d = (() => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); })()) { const c = DB.worker_days.find((x) => x.worker_id === me.id && x.day === d); if (c) Object.assign(c, { mark: args.p_mark, note: args.p_note }); else DB.worker_days.push({ id: id(), worker_id: me.id, day: d, mark: args.p_mark, note: args.p_note }); } return { data: "ok" }; }
          if (fn === "cancel_shift") { const s = DB.shifts.find((x) => x.id === args.p_shift); s.status = "canceled"; return { data: "ok" }; }
          if (fn === "fix_punch") { DB.time_punches.push({ id: id(), worker_id: args.p_worker, project_id: (DB.shifts.find((x) => x.id === args.p_shift) || {}).project_id, shift_id: args.p_shift, kind: args.p_kind, at: args.p_at, manual: true, note: args.p_note, by_email: ME }); return { data: { ok: true, hours: 8 } }; }
          if (fn === "answer_worker_request") { const r = DB.worker_requests.find((x) => x.id === args.p_req); Object.assign(r, { status: args.p_status, reply: args.p_reply }); return { data: "ok" }; }
          if (fn === "set_job_geo") { const pr = DB.projects.find((x) => x.id === args.p); if (!pr) return { data: "not_allowed" }; pr.geo = { lat: args.p_lat, lng: args.p_lng, radius_ft: args.p_radius }; return { data: "ok" }; }
          if (fn === "my_jobs" && window.__WORKER) return { data: [] };
          if (fn === "my_jobs") return window.__NO_MY_JOBS ? { data: null, error: { message: "function my_jobs() does not exist" } } : { data: myJobs() };
          if (fn === "budget_lights") return { data: { ok: true, asof: d(-((new Date().getDay() + 7) % 7 || 7)), materials: "ok", labor: "watch", subs: "none", sub_invoices: "match", pay_next: "Cabinets set", pay_late: 0, pay_waiting: 1 } };
          if (fn === "create_job") return MULTI === "owner" ? { data: "44444444-4444-4444-8444-444444444444" } : { data: null, error: { message: "owners only" } };
          if (fn === "update_job") return { data: MULTI === "owner" || ROLE === "owner" ? "ok" : "not_allowed" };
          if (fn === "my_projects") return { data: [{ project_id: P, name: "Jamison Remodel", role: ROLE, language: LANG, sees_money: true, member_name: DB.members.find((m) => m.email === ME).name }] };
          if (fn === "respond_access") return { data: args.p_version === 2 || args.p_version === 1 ? "ok" : "outdated" };
          if (fn === "mark_payment_sent") return { data: "ok" };
          if (fn === "send_agreement") { const a = DB.agreements.find((x) => x.id === args.p_id); if (a) Object.assign(a, { status: "sent", sent_at: new Date().toISOString(), content_hash: "h2" }); return { data: { ok: true, hash: "h2" } }; }
          if (fn === "cancel_contract" || fn === "record_contract_cancellation") { const a = DB.agreements.find((x) => x.id === args.p_id); if (!a || a.cancelled_at) return { data: { ok: false, code: "already_cancelled" } }; a.cancelled_at = new Date().toISOString(); DB.contract_cancellations.push({ id: id(), agreement_id: a.id, project_id: a.project_id, method: fn === "cancel_contract" ? "app" : args.p_method, sent_on: args.p_sent || a.signed_on, on_time: true, recorded_by: ME, created_at: a.cancelled_at }); return { data: { ok: true, on_time: true } }; }
          if (fn === "sign_agreement") return { data: { ok: true, complete: true } };
          if (fn === "approve_record") return { data: "ok" };
          if (fn === "log_crew_day") { // same rules as the database: replaces the day's entry for that work; empty = 0 hours (row kept)
            if (!TEAM_ONLY()) return { data: { ok: false, code: "not_allowed" } };
            const ph = (DB.job_phases || []).find((x) => x.project_id === args.p_project && x.status === "closed" && x.closed_on >= args.p_day && (!x.started_on || x.started_on <= args.p_day));
            if (ph && ROLE !== "owner") return { data: { ok: false, code: "phase_closed" } };
            const ents = (args.p_entries || []).filter((e) => Number(e.hours) > 0 && Number(e.hours) <= 24).map((e) => ({ crew_id: e.crew_id || null, name: e.name, hours: Number(e.hours) }));
            const byDay = (((DB.projects.find((x) => x.id === args.p_project) || {}).settings || {}).crew_pay || {}).pay === "day";
            const cost = Math.round(ents.reduce((s2, e) => { const r = (DB.crew_rates.find((x) => x.crew_id === e.crew_id) || {}).rate_cents; return s2 + (byDay ? (r == null ? 21600 : r) : e.hours * (r == null ? 2700 : r)); }, 0));
            const hrs = ents.reduce((s2, e) => s2 + e.hours, 0);
            let row = DB.crew_logs.find((l) => l.project_id === args.p_project && (l.activity_id || null) === (args.p_activity || null) && l.work_day === args.p_day);
            if (!row) { if (!ents.length) return { data: { ok: true, id: null, hours: 0, cost_cents: 0 } }; row = { id: id(), project_id: args.p_project, activity_id: args.p_activity || null, visit_id: args.p_visit || null, work_day: args.p_day }; DB.crew_logs.push(row); }
            Object.assign(row, { entries: ents, total_hours: hrs, cost_cents: cost, updated_at: new Date(Date.now() + (window.__HRS_LATER || 0)).toISOString() });
            return { data: { ok: true, id: row.id, hours: hrs, cost_cents: cost } };
          }
          if (fn === "set_receipt_share") { if (ROLE !== "owner") return { data: "not_allowed" }; const pr = DB.projects.find((x) => x.id === args.p); pr.settings = Object.assign({}, pr.settings, { receipts_share: args.mode }); return { data: "ok" }; }
          if (fn === "family_receipts") { // same rule as the database: decision-makers who see money, shared receipts only
            const me = DB.members.find((m) => m.project_id === args.p && m.email === ME), pr = DB.projects.find((x) => x.id === args.p) || {}, mode = (pr.settings || {}).receipts_share || "pick";
            if (!me || me.role !== "decision" || me.sees_money === false || mode === "none") return { data: [] };
            const line = (c) => DB.estimate_lines.find((l) => l.id === c.estimate_line_id);
            return { data: DB.costs.filter((c) => c.project_id === args.p && !c.archived_at && (c.share === "shown" || (mode === "at_cost" && line(c) && line(c).unit === "at_cost" && c.share !== "hidden")))
              .map((c) => ({ id: c.id, vendor: c.vendor, spent_on: c.spent_on, total_cents: c.total_cents, is_return: !!c.is_return, attachment_id: c.attachment_id || null, attachment_mime: ((DB.attachments.find((a) => a.id === c.attachment_id) || {}).mime) || null, line_title: line(c) ? line(c).title : null, line_phase: line(c) ? line(c).phase || 1 : null, phase: c.phase || null, billed: !!c.billed_schedule_id, items: (DB.cost_lines || []).filter((x) => x.cost_id === c.id).map((x) => ({ name: x.name, cents: x.share_cents })) })) };
          }
          if (fn === "set_crew_pay") { if (ROLE !== "owner") return { data: "not_allowed" }; const pr = DB.projects.find((x) => x.id === args.p); pr.settings = Object.assign({}, pr.settings, { crew_pay: { overtime: !!args.overtime, pay: args.pay } }); return { data: "ok" }; }
          return { data: null, error: null };
        },
        from: (t) => Q(t),
        channel() { const c = { on() { return c; }, subscribe() { return c; } }; return c; }, removeChannel() {},
      };
    },
  };
})();
