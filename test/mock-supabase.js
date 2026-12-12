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
    projects: [{ id: P, name: "Jamison Remodel", settings: { day_start: "07:00", day_end: "18:00", lead_full_money: true }, branding: { business: "Ramon Rodriguez" } }],
  };
  window.__CALLS = [];
  function Q(table) {
    let rows = () => (DB[table] || []).slice(); const filters = []; let single = 0, op = "select", payload = null;
    const self = {
      select() { return self; }, eq(k, v) { filters.push((r) => r[k] === v); return self; }, neq(k, v) { filters.push((r) => r[k] !== v); return self; },
      is(k, v) { filters.push((r) => (r[k] == null) === (v === null)); return self; }, in(k, vs) { filters.push((r) => vs.includes(r[k])); return self; },
      order() { return self; }, limit() { return self; }, range() { return self; },
      maybeSingle() { single = 1; return self; }, single() { single = 2; return self; },
      insert(p) { op = "insert"; payload = p; return self; }, update(p) { op = "update"; payload = p; return self; }, upsert(p) { op = "upsert"; payload = p; return self; },
      then(res, rej) {
        window.__CALLS.push([table, op, payload]);
        let out;
        if (op === "insert" || op === "upsert") { const arr = (Array.isArray(payload) ? payload : [payload]).map((x) => Object.assign({ id: id(), created_at: new Date().toISOString() }, table === "message_reactions" ? { email: ME } : {}, x)); DB[table] = (DB[table] || []).concat(arr); out = single ? arr[0] : arr; }
        else if (op === "update") { const hit = rows().filter((r) => filters.every((f) => f(r))); hit.forEach((r) => Object.assign(r, payload)); out = hit; }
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
          if (fn === "my_projects") return { data: [{ project_id: P, name: "Jamison Remodel", role: ROLE, language: LANG, sees_money: true, member_name: DB.members.find((m) => m.email === ME).name }] };
          if (fn === "respond_access") return { data: args.p_version === 2 || args.p_version === 1 ? "ok" : "outdated" };
          if (fn === "mark_payment_sent") return { data: "ok" };
          if (fn === "send_agreement") return { data: { ok: true, hash: "h2" } };
          if (fn === "sign_agreement") return { data: { ok: true, complete: true } };
          if (fn === "approve_record") return { data: "ok" };
          if (fn === "log_crew_day") return TEAM_ONLY() ? { data: { ok: true, id: "cl9", hours: 8, cost_cents: 21600 } } : { data: { ok: false, code: "not_allowed" } };
          return { data: null, error: null };
        },
        from: (t) => Q(t),
        channel() { const c = { on() { return c; }, subscribe() { return c; } }; return c; }, removeChannel() {},
      };
    },
  };
})();
