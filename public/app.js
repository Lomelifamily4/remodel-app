/* Remodel app. One project, two views (project team and customers), English and Sonoran Spanish.
   Rules this file follows (see MIGRATIONS.md):
   - Nothing is deleted. Things are archived.
   - Pop-ups close with the X in the top-right corner. No swipe-to-close. Unsaved input asks first.
   - Nothing shows as "sent" until the server has it. Drafts and queued uploads live on the phone until then. */
(function () {
  "use strict";
  const CFG = window.RA_CONFIG || {};
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "ra-auth", detectSessionInUrl: false },
  });
  const $app = document.getElementById("app");
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  /* ------------------------------------------------------------------ state */
  const S = {
    session: null, email: "", projects: [], project: null, role: null, lang: LS.get("ra-lang", "en"), seesMoney: false,
    tab: "project", page: null, schedView: LS.get("ra-sched-view", "list"), weekStart: null, chatThread: "all",
    D: emptyData(), loadedAt: 0, online: navigator.onLine,
  };
  function emptyData() {
    return { members: [], rooms: [], activities: [], visits: [], versions: [], responses: [], blocks: [], tasks: [], threads: [], messages: [],
      reads: [], attachments: [], flagReviews: [], selections: [], selVersions: [], punch: [], costs: [], contract: null, schedule: [], payments: [], approvals: [], changes: [], changeVersions: [], documents: [] };
  }
  const isTeam = () => ["owner", "admin", "lead"].includes(S.role);
  const canDecide = () => ["owner", "admin", "lead", "decision"].includes(S.role);
  const isSub = () => S.role === "sub";
  const isOwner = () => S.role === "owner";
  const L = () => (S.lang === "es-MX-SON" ? "es-MX-SON" : "en");
  const t = (k) => (I18N[L()] && I18N[L()][k]) || I18N.en[k] || k;

  /* ------------------------------------------------------------------ helpers */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const today = () => ymd(new Date());
  const parseD = (s) => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
  const locale = () => (L() === "en" ? "en-US" : "es-MX");
  const fDate = (s, o) => parseD(s).toLocaleDateString(locale(), o || { weekday: "short", month: "short", day: "numeric" });
  function fTime(s) {
    if (!s) return "";
    const [h, m] = String(s).split(":").map(Number);
    const d = new Date(2000, 0, 1, h, m);
    return d.toLocaleTimeString(locale(), { hour: "numeric", minute: m ? "2-digit" : undefined });
  }
  const fWin = (a, b) => (a ? fTime(a) + (b ? "–" + fTime(b) : "") : "");
  // Whole dollars stay short ($298); anything with cents always shows two digits ($512.40, never $512.4).
  const fMoney = (c) => { if (c == null) return "—"; const v = Number(c) / 100, cents = Math.round(Math.abs(Number(c))) % 100 !== 0; return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 }); };
  const toCents = (v) => Math.round(parseFloat(String(v).replace(/[^0-9.]/g, "")) * 100) || 0;
  const fAgo = (iso) => new Date(iso).toLocaleString(locale(), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const nameOf = (email) => { const m = S.D.members.find((x) => x.email === email); return m ? (m.name || email.split("@")[0]) : (email || "").split("@")[0]; };
  const first = (email) => nameOf(email).split(" ")[0];
  const roomName = (id) => (S.D.rooms.find((r) => r.id === id) || {}).name || "";
  const roomsText = (ids) => (ids || []).map(roomName).filter(Boolean).join(", ");
  function toast(msg) { const el = document.getElementById("toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 2600); }
  const ICON = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
    tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    score: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    binder: '<path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z"/><path d="M9 3v18"/><path d="M12 8h4M12 12h4"/>',
    clip: '<path d="M20 12l-8 8a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7-7"/>',
    ask: '<path d="M4 5h16v11H9l-5 4z"/><path d="M10 9a2 2 0 1 1 2 2v1"/><path d="M12 14h.01"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    brief: '<path d="M4 8h16v11H4z"/><path d="M9 8V5h6v3"/><path d="M4 13h16"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cart: '<path d="M3 4h2l2.5 11h11L21 7H6.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    pin: '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    grid: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
    file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    back: '<path d="M15 6l-6 6 6 6"/>', fwd: '<path d="M9 6l6 6-6 6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    cam: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M9 7l1.5-3h3L15 7"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    send: '<path d="M4 12l16-8-6 16-2-7z"/>', play: '<path d="M7 4l13 8-13 8z"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 3.5 6"/>',
  };
  const ic = (n, s = 22, w = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
  const HOUSE_ART = '<svg class="art" aria-hidden="true" width="104" height="66" viewBox="0 0 132 84" fill="none"><circle cx="104" cy="22" r="11" stroke="#FF5C18" stroke-width="1.5"/><path d="M8 78 L8 46 L44 20 L80 46 L80 78 M80 52 L120 52 L120 78 M26 78 L26 58 L38 58 L38 78 M54 56 L68 56 L68 66 L54 66 Z M0 78 L132 78" stroke="#4A6478" stroke-width="1.2" stroke-linejoin="round"/></svg>';

  async function token() { const { data } = await sb.auth.getSession(); return data.session && data.session.access_token; }
  async function api(path, body, opts) {
    const r = await fetch("/api/" + path, { method: "POST", headers: Object.assign({ Authorization: "Bearer " + (await token()) }, body instanceof FormData ? {} : { "content-type": "application/json" }), body: body instanceof FormData ? body : JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) { const e = new Error(j.message || "Request failed"); e.code = j.code; e.detail = j.detail || (r.ok ? "" : "HTTP " + r.status); throw e; }
    return j;
  }
  const notify = (event, ref, extra) => api("notify", Object.assign({ project_id: S.project.id, event, ref }, extra || {})).catch(() => {});

  /* ------------------------------------------------------------------ IndexedDB outbox: messages and uploads wait here until the server has them */
  const IDB = {
    db: null,
    open() { return this.db || (this.db = new Promise((res, rej) => { const r = indexedDB.open("ra-outbox", 1); r.onupgradeneeded = () => r.result.createObjectStore("q", { keyPath: "client_id" }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
    async tx(mode, fn) { const d = await this.open(); return new Promise((res, rej) => { const x = d.transaction("q", mode); const st = x.objectStore("q"); const out = fn(st); x.oncomplete = () => res(out && out.result); x.onerror = () => rej(x.error); }); },
    put(v) { return this.tx("readwrite", (s) => s.put(v)); },
    del(k) { return this.tx("readwrite", (s) => s.delete(k)); },
    all() { return this.tx("readonly", (s) => s.getAll()); },
  };
  let OUT = [];
  async function loadOutbox() { try { OUT = (await IDB.all()) || []; } catch (e) { OUT = []; } }
  let flushing = false;
  async function flushOutbox() {
    if (flushing || !navigator.onLine || !S.project) return;
    flushing = true;
    try {
      for (const item of [...OUT].sort((a, b) => a.created - b.created)) {
        try { await Promise.race([sendQueued(item), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), (item.files || []).length ? 600000 : 45000))]); await IDB.del(item.client_id); OUT = OUT.filter((x) => x.client_id !== item.client_id); }
        catch (e) { item.error = String(e.message || e); if (!navigator.onLine) break; }
      }
    } finally { flushing = false; }
    if (S.tab === "chat") render();
  }
  async function uploadBlob(blob, meta) {
    const fd = new FormData();
    fd.append("file", blob, meta.name || "file");
    fd.append("project_id", S.project.id);
    fd.append("client_id", meta.client_id);
    fd.append("kind", meta.kind || "photo");
    if (meta.parent_kind) fd.append("parent_kind", meta.parent_kind);
    if (meta.parent_id) fd.append("parent_id", meta.parent_id);
    if (meta.caption) fd.append("caption", meta.caption);
    if (meta.markup) fd.append("markup", JSON.stringify(meta.markup));
    if (meta.private_to_team) fd.append("private_to_team", "1");
    const j = await api("upload", fd);
    return j.attachment;
  }
  async function sendQueued(item) {
    // 1) files first, each with its own stable id so a retry never makes a duplicate
    const ids = [];
    for (let i = 0; i < (item.files || []).length; i++) {
      const f = item.files[i];
      const a = await uploadBlob(f.blob, { name: f.name, kind: f.kind, client_id: item.client_id + "-f" + i, markup: f.markup, parent_kind: "message" });
      ids.push(a.id);
    }
    // 2) the message (client_id is unique in the database)
    const row = { project_id: S.project.id, thread_id: item.thread_id, author_email: S.email, kind: item.kind, body: item.body || null, lang: L(),
      attachment_ids: ids, needs_answer_from: item.needs_answer_from || null, urgent: !!item.urgent, meta: item.meta || {}, client_id: item.client_id };
    let { data, error } = await sb.from("messages").insert(row).select().single();
    if (error && /duplicate|unique/i.test(error.message)) { ({ data, error } = await sb.from("messages").select().eq("client_id", item.client_id).single()); }
    if (error) throw error;
    api("translate", { message_id: data.id }).catch(() => {});
    notify(item.needs_answer_from ? "needs_answer" : "message", data.id);
    S.D.messages.push(data);
  }
  async function queueMessage(item) {
    item.client_id = item.client_id || uid(); item.created = Date.now();
    await IDB.put(item); OUT.push(item);
    render(); flushOutbox();
  }

  /* ------------------------------------------------------------------ sign-in */
  function showLogin(stage, msg) {
    const email = LS.get("ra-login-email", "");
    if (stage === "code") {
      $app.innerHTML = `<div class="login"><div class="box"><h1>${esc(t("project") === "Proyecto" ? "Revisa tu correo" : "Check your email")}</h1>
        <p>${L() === "en" ? "We sent a sign-in code to" : "Te mandamos un código a"} <b>${esc(email)}</b>.</p>
        <label class="sr" for="code">Code</label><input id="code" inputmode="numeric" autocomplete="one-time-code" placeholder="123456" maxlength="10">
        <button class="btn primary" id="go">${L() === "en" ? "Sign in" : "Entrar"}</button>
        <button class="btn outline-light" id="back">${L() === "en" ? "Use a different email" : "Usar otro correo"}</button>
        <div class="err" id="err">${esc(msg || "")}</div></div></div>`;
      const go = async () => {
        const code = document.getElementById("code").value.trim(); if (!code) return;
        document.getElementById("go").textContent = "…";
        const { error } = await sb.auth.verifyOtp({ email, token: code, type: "email" });
        if (error) { document.getElementById("go").textContent = L() === "en" ? "Sign in" : "Entrar"; document.getElementById("err").textContent = L() === "en" ? "That code didn't work. Check it or send a new one." : "Ese código no funcionó."; }
      };
      document.getElementById("go").onclick = go;
      document.getElementById("code").onkeydown = (e) => { if (e.key === "Enter") go(); };
      document.getElementById("back").onclick = () => showLogin("email");
      setTimeout(() => document.getElementById("code").focus(), 50);
      return;
    }
    $app.innerHTML = `<div class="login"><div class="box"><div class="logo-card mp"><img src="/brand/mp-logo-pdf.png" alt="Mason Pacific Remodeling" width="600" height="405"><div class="wm">MASON PACIFIC <span>REMODELING</span></div></div><h1>${L() === "en" ? "Sign in" : "Entrar"}</h1>
      <p>${L() === "en" ? "Enter the email your invite was sent to. We'll email you a 6-digit code. No password." : "Escribe el correo donde te llegó la invitación. Te mandamos un código de 6 dígitos."}</p>
      <label class="sr" for="em">Email</label><input id="em" type="email" autocomplete="email" placeholder="you@email.com" value="${esc(email)}">
      <button class="btn primary" id="send">${L() === "en" ? "Email me a code" : "Mándame el código"}</button>
      <div class="seg" role="group" aria-label="Language" style="align-self:flex-start"><button aria-pressed="${L() === "en"}" data-l="en">English</button><button aria-pressed="${L() !== "en"}" data-l="es-MX-SON">Español</button></div>
      <div class="err" id="err">${esc(msg || "")}</div></div></div>`;
    $app.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { S.lang = b.dataset.l; LS.set("ra-lang", S.lang); showLogin("email", msg); }));
    const send = async () => {
      const em = document.getElementById("em").value.trim().toLowerCase();
      if (!/.+@.+\..+/.test(em)) { document.getElementById("err").textContent = "Enter a valid email."; return; }
      document.getElementById("send").textContent = "…";
      LS.set("ra-login-email", em);
      const { error } = await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: false } });
      if (error) {
        document.getElementById("send").textContent = L() === "en" ? "Email me a code" : "Mándame el código";
        document.getElementById("err").textContent = /rate|seconds/i.test(error.message) ? "Too many tries. Wait a minute and try again." : (/not found|signups/i.test(error.message) ? "That email doesn't have an invite yet. Ask Marc to add you." : "Couldn't send the code. Check your connection.");
        return;
      }
      showLogin("code");
    };
    document.getElementById("send").onclick = send;
    document.getElementById("em").onkeydown = (e) => { if (e.key === "Enter") send(); };
  }

  async function onSession(s) {
    S.session = s;
    if (!s) { showLogin("email"); return; }
    S.email = (s.user.email || "").toLowerCase();
    try { await sb.rpc("claim_invites"); } catch (e) {}
    // Every job this person can open. my_jobs comes with the master layer; before its SQL runs, my_projects still works.
    let rows = null;
    const r = await sb.rpc("my_jobs");
    if (!r.error && Array.isArray(r.data)) rows = r.data;
    else {
      const o = await sb.rpc("my_projects");
      if (o.error && !navigator.onLine && LS.get("ra-jobs", null)) rows = LS.get("ra-jobs", []);
      else rows = (o.data || []).map((x) => Object.assign({ is_pilot: x.name === "Jamison Remodel", logo: x.name === "Jamison Remodel" ? "/brand/logo.png" : "", company_role: null, job_role: x.role }, x));
    }
    S.jobs = rows || []; S.projects = S.jobs;
    LS.set("ra-jobs", S.jobs); LS.set("ra-projects", S.jobs);
    // Crew portal (2026-12-28): workers aren't on any job; they get their own screens.
    S.worker = null; try { const wr = await sb.rpc("worker_me"); if (!wr.error && wr.data && wr.data.id) S.worker = wr.data; } catch (e) {}
    if (!S.jobs.length && S.worker) { await loadOutbox(); openCrew(); return; }
    if (!S.jobs.length) { showLogin("email", "That email isn't on a project yet. Ask Marc to add you."); await sb.auth.signOut(); return; }
    S.co = (S.jobs.find((j) => j.company_role) || {}).company_role || null;
    const lang0 = (S.jobs.find((j) => j.job_role) || S.jobs[0]).language;
    if (!LS.get("ra-lang-set", false) && lang0) { S.lang = lang0; LS.set("ra-lang", S.lang); }
    document.documentElement.lang = L() === "en" ? "en" : "es";
    await loadOutbox();
    const h = location.hash.replace(/^#/, "");
    if (multi() && (!h || h.startsWith("jobs"))) { openCompany(h); return; }
    const want = LS.get("ra-project", null);
    await openJob((S.jobs.find((x) => x.project_id === want) || S.jobs[0]).project_id, true);
  }

  // Open one job: its role, money rights, settings and data. Same as signing in to that job alone.
  async function openJob(id, keepHash) {
    const p = jobRow(id) || S.jobs[0];
    S.view = "job";
    S.project = { id: p.project_id, name: p.name, address: p.address || "", is_pilot: !!p.is_pilot, target_finish: p.target_finish || null, logo_url: jobLogo(p), settings: p.settings || LS.get("ra-proj-" + p.project_id, {}).settings || {} };
    S.role = p.role; S.seesMoney = !!p.sees_money; S.myName = p.member_name; S.officeOnly = p.company_role === "office" && !p.job_role;
    LS.set("ra-project", S.project.id);
    S.D = emptyData(); S.page = null;
    const cached = LS.get("ra-cache-" + S.project.id, null);
    if (cached) { S.D = Object.assign(emptyData(), cached); }
    if (!keepHash || !location.hash || location.hash.startsWith("#jobs")) { S.tab = "project"; if (keepHash) history.replaceState(null, "", "#project"); else history.pushState(null, "", "#project"); }
    routeFromHash();
    render();
    // Project settings and branding (who the contractor is, lead money rules) before loading its data.
    try {
      const pr = await sb.from("projects").select("settings,branding").eq("id", S.project.id).maybeSingle();
      if (pr.data && S.project && S.project.id === p.project_id) { S.project.settings = pr.data.settings || {}; S.project.branding_business = (pr.data.branding || {}).business; LS.set("ra-proj-" + p.project_id, { settings: S.project.settings }); }
    } catch (e) {}
    await loadAll();
    flushOutbox();
    subscribe();
  }

  /* ------------------------------------------------------------------ data */
  // One job's data, read with the signed-in person's own rights (the database decides what comes back).
  async function fetchJobData(P, role, seesMoney, leadFullFlag) {
    const q = (tbl, sel, f) => { let x = sb.from(tbl).select(sel || "*").eq("project_id", P); return f ? f(x) : x; };
    const tasks = {
      members: q("members", "*", (x) => x.neq("status", "removed")),
      rooms: q("rooms", "*", (x) => x.is("archived_at", null).order("created_at")),
      activities: q("activities", "*", (x) => x.is("archived_at", null).order("start_date")),
      visits: q("visits", "*", (x) => x.is("archived_at", null)),
      versions: q("visit_versions", "*", (x) => x.order("version")),
      responses: q("access_responses", "*", (x) => x.order("created_at")),
      blocks: q("household_blocks", "*", (x) => x.is("archived_at", null)),
      tasks: q("tasks", "*", (x) => x.is("archived_at", null).order("created_at", { ascending: false })),
      threads: q("threads"),
      messages: q("messages", "*", (x) => x.is("archived_at", null).order("created_at", { ascending: false }).limit(300)),
      attachments: q("attachments", "id,parent_kind,parent_id,uploader,kind,mime,caption,label,created_at,markup,private_to_team", (x) => x.is("archived_at", null)),
      flagReviews: q("flag_reviews"),
      documents: q("documents", "*", (x) => x.is("archived_at", null)),
      selections: q("selections", "*", (x) => x.is("archived_at", null).order("created_at")),
      selVersions: q("selection_versions", "*", (x) => x.order("version")),
      punch: q("punch_items", "*", (x) => x.is("archived_at", null).order("created_at")),
      roomItems: q("room_items", "*", (x) => x.is("archived_at", null).order("created_at")),
      recTr: q("record_translations", "kind,record_id,en,es,original"),
    };
    if (["owner", "admin", "lead"].includes(role)) tasks.costs = q("costs", "*", (x) => x.is("archived_at", null).order("spent_on", { ascending: false }));
    if (seesMoney) Object.assign(tasks, {
      contract: q("contract", "*", (x) => x.maybeSingle()),
      schedule: q("payment_schedule", "*", (x) => x.is("archived_at", null).order("n")),
      payments: q("payments", "*", (x) => x.order("created_at")),
      approvals: q("approvals", "*", (x) => x.order("seq")),
      changes: q("changes", "*", (x) => x.is("archived_at", null).order("number")),
      changeVersions: q("change_versions", "*", (x) => x.order("version")),
    });
    const optional = {};
    if (role !== "sub") Object.assign(optional, { dayItems: q("day_items", "*", (x) => x.is("archived_at", null).order("created_at")), dayPlans: q("day_plans", "*", (x) => x.is("archived_at", null)) });
    if (["owner", "admin", "lead"].includes(role)) Object.assign(optional, {
      workBudgets: q("work_budgets"), materials: q("materials", "*", (x) => x.is("archived_at", null).order("created_at")),
      changeCosts: q("change_costs"), optionCosts: q("option_costs"), subAgreements: q("sub_agreements", "*", (x) => x.is("archived_at", null)),
      crew: q("crew", "*", (x) => x.order("name")), crewLogs: q("crew_logs", "*", (x) => x.order("work_day")),
      costLines: q("cost_lines", "*", (x) => x.is("archived_at", null).order("n")),
    });
    if (["owner", "admin"].includes(role) || leadFullFlag) optional.crewRates = q("crew_rates");
    // Estimate: lines with prices only where the database allows (team with full money, or the family once sent); a no-money lead gets scope only.
    if (role !== "sub") Object.assign(optional, { estimate: q("estimates", "*", (x) => x.maybeSingle()), estUsage: q("estimate_usage", "*", (x) => x.order("day")), estNotices: q("estimate_notices", "*", (x) => x.order("created_at")) });
    if (seesMoney || role === "owner" || leadFullFlag) optional.estLines = q("estimate_lines", "*", (x) => x.is("archived_at", null).order("n"));
    else if (role === "lead" || role === "admin") optional.estScope = sb.rpc("estimate_scope_days", { p: P }).then((r) => (r.error || !Array.isArray(r.data) ? sb.rpc("estimate_scope_phased", { p: P }) : r)).then((r) => (r.error || !Array.isArray(r.data) ? sb.rpc("estimate_scope", { p: P }) : r)); // office team and no-money leads: scope, no prices
    // Phases: names and dates for everyone but subs; the saved close-out reports only for full money.
    if (role !== "sub") optional.phaseList = sb.rpc("job_phase_list", { p: P });
    if (role === "decision") optional.famReceipts = sb.rpc("family_receipts", { p: P }); // only receipts the team shared (none until the 2026-12-21 sharing SQL)
    optional.projClosed = sb.from("projects").select("id,closed_at").eq("id", P).maybeSingle();
    if ((role === "owner" && seesMoney) || leadFullFlag) optional.phaseRows = q("job_phases", "*", (x) => x.order("n"));
    if ((["owner", "admin"].includes(role) && seesMoney) || leadFullFlag) optional.estCosts = q("estimate_line_costs");
    if (role !== "sub") Object.assign(optional, { agreements: q("agreements", "*", (x) => x.is("archived_at", null).order("number")), agreementSigs: q("agreement_signatures", "*", (x) => x.order("created_at")), consents: q("esign_consents", "email,created_at") });
    // Contracts: cancellations for everyone but subs; the company's contract details for whoever makes contracts.
    if (role !== "sub") optional.cancellations = q("contract_cancellations", "*", (x) => x.order("created_at"));
    if (["owner", "admin", "lead"].includes(role)) optional.contractDetails = sb.from("company_settings").select("value").eq("key", "contract").maybeSingle();
    const oKeys = Object.keys(optional); const oRes = Promise.all(oKeys.map((k) => optional[k]));
    const keys = Object.keys(tasks);
    const res = await Promise.all(keys.map((k) => tasks[k]));
    const D = {};
    (await oRes).forEach((r, i) => { D[oKeys[i]] = r.error ? undefined : r.data; });
    let failed = false;
    keys.forEach((k, i) => { if (res[i].error) { failed = true; console.warn(k, res[i].error.message); } else D[k] = res[i].data; });
    if (D.messages) D.messages = D.messages.slice().reverse();
    return { D, failed };
  }
  async function loadAll() {
    if (!navigator.onLine || !S.project || S.view === "company") return;
    try { const { data } = await sb.auth.getSession(); if (data && data.session) S.session = data.session; } catch (e) {} // fresh pass for photo links
    const P = S.project.id;
    const { D, failed } = await fetchJobData(P, S.role, S.seesMoney, leadFull());
    if (!S.project || S.project.id !== P || S.view === "company") return; // switched jobs while loading
    Object.keys(D).forEach((k) => { S.D[k] = D[k]; });
    S.dataReady = true;
    if (S.D.projClosed && S.project) S.project.closed_at = S.D.projClosed.closed_at || null;
    S.D.messages = S.D.messages || [];
    setTimeout(retryMissingTranslations, 1500);
    setTimeout(actTranslateSweep, 2500);
    loadPrefs().then(() => { if (!document.getElementById("modal") && (S.tab === "project" || S.tab === "chat" || (S.page && S.page.type === "prefs") || S.tab === "files")) render(); }).catch(() => {});
    if (jcOn()) loadJobCrew().then(() => { if (S.tab === "schedule" && !document.getElementById("modal")) render(); }).catch(() => {});
    const ids = S.D.messages.map((m) => m.id);
    if (ids.length) { const r = await sb.from("message_reads").select("message_id,email,read_at").in("message_id", ids.slice(-200)); if (!r.error) S.D.reads = r.data; }
    if (!isSub()) { const r = await sb.from("store_finds").select("*").eq("project_id", S.project.id).is("archived_at", null).order("created_at", { ascending: false }); S.findsOk = !r.error; S.D.finds = r.error ? [] : r.data; if (S.findsOk && isTeam()) syncBoughtFinds(); }
    if (ids.length) { const r = await sb.from("message_reactions").select("id,message_id,email,emoji,created_at").in("message_id", ids.slice(-300)).is("removed_at", null); S.reactOk = !r.error; S.D.reactions = r.error ? [] : r.data; }
    S.loadedAt = Date.now();
    if (!failed) LS.set("ra-cache-" + S.project.id, S.D);
    render();
  }
  let chan = null;
  function subscribe() {
    try {
      if (chan) sb.removeChannel(chan);
      chan = sb.channel("p-" + S.project.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: "project_id=eq." + S.project.id }, () => softRefresh())
        .on("postgres_changes", { event: "*", schema: "public", table: "visits", filter: "project_id=eq." + S.project.id }, () => softRefresh())
        .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions", filter: "project_id=eq." + S.project.id }, () => softRefresh())
        .on("postgres_changes", { event: "*", schema: "public", table: "store_finds", filter: "project_id=eq." + S.project.id }, () => softRefresh())
        .subscribe();
    } catch (e) {}
  }
  let softT = null;
  function softRefresh() { clearTimeout(softT); softT = setTimeout(loadAll, 400); }
  setInterval(() => { if (document.visibilityState === "visible" && S.project) loadAll(); }, 45000);
  // Any photo anywhere opens in the in-app viewer, even ones added after the page was drawn.
  document.addEventListener("click", (e) => {
    const ph = e.target.closest && e.target.closest('[data-act="view-photo"]');
    if (ph && !ph.onclick) { e.preventDefault(); act("view-photo", ph); }
  });
  // A photo that fails to load is retried once with a freshly refreshed sign-in pass.
  document.addEventListener("error", async (ev) => {
    const el = ev.target;
    if (!el || !/^(IMG|VIDEO)$/.test(el.tagName) || !/\/api\/file\?/.test(el.getAttribute("src") || "") || el.dataset.retried) return;
    el.dataset.retried = "1";
    try {
      let { data } = await sb.auth.getSession();
      if (data && data.session && data.session.expires_at && data.session.expires_at * 1000 < Date.now() + 60000) ({ data } = await sb.auth.refreshSession());
      if (data && data.session) { S.session = data.session; const u = new URL(el.src, location.href); u.searchParams.set("t", data.session.access_token); el.src = u.pathname + u.search; }
    } catch (e) {}
  }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.project) { loadAll(); flushOutbox(); } });
  window.addEventListener("online", () => { S.online = true; render(); loadAll(); flushOutbox(); });
  window.addEventListener("offline", () => { S.online = false; render(); });

  /* ------------------------------------------------------------------ derived data */
  const curVersion = (v) => S.D.versions.find((x) => x.visit_id === v.id && x.version === v.current_version);
  function visitRows() {
    // Crew days of removed (archived) work aren't loaded with their work, so they drop off with it.
    return S.D.visits.map((v) => ({ v, cur: curVersion(v), act: S.D.activities.find((a) => a.id === v.activity_id) })).filter((r) => r.cur && (r.act || !r.v.activity_id));
  }
  function accessState(row) {
    const resp = S.D.responses.filter((r) => r.version_id === row.cur.id);
    const last = resp[resp.length - 1];
    if (!row.cur.needs_access) return { state: "na" };
    if (!last) return { state: "needed" };
    if (last.response === "confirmed") return { state: "confirmed", by: last.email, at: last.created_at, history: resp };
    return { state: "suggested", by: last.email, at: last.created_at, r: last, history: resp };
  }
  function nextVisit() {
    const td = today();
    const rows = visitRows().filter((r) => r.cur.visit_date >= td && r.v.crew_status !== "canceled" && !(r.cur.visit_date === td && r.v.crew_status === "done"));
    rows.sort((a, b) => (a.cur.visit_date + (a.cur.arrive_from || "")).localeCompare(b.cur.visit_date + (b.cur.arrive_from || "")));
    return rows[0] || null;
  }
  // Scheduled work titles are shown in the reader's language once translated (tr.of = the title that was translated).
  const actLabel = (a) => { if (!a) return t("visit"); const tr = a.tr || {}; return (tr.of === a.title && (L() === "en" ? tr.en : tr.es)) || a.title; };
  const actTrTried = new Set();
  function actTranslateSweep() {
    if (!isTeam() || !S.project) return;
    (S.D.activities || []).filter((a) => !a.archived_at && a.title && !((a.tr || {}).of === a.title) && !actTrTried.has(a.id + a.title)).slice(0, 4).forEach((a) => {
      actTrTried.add(a.id + a.title);
      api("translate", { project_id: S.project.id, fields: { title: a.title } }).then((r) => {
        if (!r || !r.en || !r.es || !r.en.title) return;
        const tr = { en: r.en.title, es: r.es.title || a.title, of: a.title };
        sb.from("activities").update({ tr }).eq("id", a.id).then((u) => { if (!u.error) { a.tr = tr; render(); } });
      }).catch(() => {});
    });
  }
  const statusChip = (s) => ({ tentative: "c-mute", confirmed: "c-info", in_progress: "c-info", waiting: "c-warn", complete: "c-ok" }[s] || "c-mute");
  function overallProgress() {
    const acts = S.D.activities; if (!acts.length) return 0;
    return Math.round(acts.reduce((s, a) => s + (a.status === "complete" ? 100 : a.progress || 0), 0) / acts.length);
  }

  /* ------------------------------------------------------------------ auto flags (warn, never block) */
  function computeFlags() {
    const out = [];
    const A = S.D.activities, R = S.D.rooms;
    const overlap = (a, b) => a.start_date <= b.end_date && b.start_date <= a.end_date;
    const shared = (a, b) => (a.room_ids || []).filter((x) => (b.room_ids || []).includes(x));
    const room = (id) => R.find((r) => r.id === id) || {};
    const add = (key, sev, title, body, who) => out.push({ key, sev, title, body, who: who || "team" });
    for (const a of A) for (const b of A) {
      if (a.id >= b.id) continue;
      const rs = shared(a, b);
      if (rs.length) {
        const rn = rs.map((x) => room(x).name).join(", ");
        const pair = [[a, b], [b, a]];
        for (const [x, y] of pair) {
          if (x.trade === "flooring" && y.trade === "paint" && x.start_date < y.end_date) add(`order:${x.id}:${y.id}`, "err", L() === "en" ? "Flooring before painting is done" : "Piso antes de terminar la pintura", `${rn}: ${x.title} ${fDate(x.start_date)} · ${y.title} ${L() === "en" ? "ends" : "termina"} ${fDate(y.end_date)}`);
          if (["lighting", "fixtures"].includes(x.trade) && y.trade === "paint" && x.start_date < y.end_date) add(`order:${x.id}:${y.id}`, "warn", L() === "en" ? "Fixtures before painting is done" : "Luminarias antes de terminar la pintura", `${rn}: ${x.title} · ${y.title}`);
          if (x.dust && ["paint", "flooring"].includes(y.trade) && overlap(x, y) && x.id !== y.id) add(`dust:${x.id}:${y.id}`, "warn", L() === "en" ? "Dusty work next to finish work" : "Trabajo con polvo junto a acabados", `${rn}: ${x.title} · ${y.title}`);
          if (x.cure_hours > 0 && y.start_date > x.start_date && y.start_date <= addDays(x.end_date, Math.ceil(x.cure_hours / 24))) add(`cure:${x.id}:${y.id}`, "warn", L() === "en" ? "Next work starts before cure time ends" : "El siguiente trabajo empieza antes del secado", `${rn}: ${x.title} (${x.cure_hours} h) → ${y.title} ${fDate(y.start_date)}`);
          if (x.needs_inspection && !x.inspection_passed_at && ["paint", "drywall", "tile", "flooring"].includes(y.trade) && y.start_date > x.start_date) add(`insp:${x.id}:${y.id}`, "err", L() === "en" ? "Inspection not logged before closing up" : "Falta la inspección antes de cerrar", `${rn}: ${x.title} → ${y.title} ${fDate(y.start_date)}`);
        }
      }
      if (a.done_by && b.done_by && a.done_by === b.done_by && a.done_by !== "crew" && overlap(a, b) && !rs.length) add(`sub:${a.id}:${b.id}`, "err", L() === "en" ? "Same sub booked twice" : "El mismo subcontratista en dos lugares", `${a.done_by}: ${a.title} · ${b.title}`);
    }
    for (const a of A) {
      if (a.material_status !== "received" && a.material_status && a.start_date <= addDays(today(), 3) && a.status !== "complete") add(`mat:${a.id}`, "err", L() === "en" ? "Material not received yet" : "El material no ha llegado", `${a.title} ${fDate(a.start_date)}${a.material_note ? " · " + a.material_note : ""}`);
      for (const rid of a.room_ids || []) {
        const r = room(rid);
        if (a.fumes && r.sleepers) add(`fumes:${a.id}:${rid}`, "warn", L() === "en" ? "Strong smell where kids or pets sleep" : "Olor fuerte donde duermen niños o mascotas", `${r.name}: ${a.title}`, "all");
        if (r.only_bathroom && (a.shutoff === "water" || a.trade === "plumbing")) add(`bath:${a.id}:${rid}`, "warn", L() === "en" ? "Only working bathroom affected" : "Se afecta el único baño", `${r.name}: ${a.title} ${fDate(a.start_date)}`, "all");
      }
    }
    // Finish decisions that must be ordered soon
    for (const sel of S.D.selections) {
      if (!sel.need_by || sel.order_status) continue;
      const orderBy = addDays(sel.need_by, -(sel.lead_days || 0));
      if (orderBy <= addDays(today(), 3)) add(`sel:${sel.id}:${sel.current_version}`, sel.chosen_option ? "warn" : "err", sel.chosen_option ? (L() === "en" ? "Order soon" : "Pedir pronto") : (L() === "en" ? "Decision needed soon" : "Falta decidir pronto"), `${sel.title}${sel.room_id ? " · " + roomName(sel.room_id) : ""} · ${L() === "en" ? "order by" : "pedir antes del"} ${fDate(orderBy)}`, sel.chosen_option ? "team" : "all");
    }
    // Household blocks against visits
    for (const row of visitRows()) {
      if (row.v.crew_status === "canceled") continue;
      for (const b of S.D.blocks) {
        if (row.cur.visit_date < b.starts_on || row.cur.visit_date > b.ends_on) continue;
        const hit = !b.room_id || (row.cur.room_ids || []).includes(b.room_id);
        if (hit) add(`block:${b.id}:${row.v.id}:${row.v.current_version}`, "err", L() === "en" ? "Visit during unavailable time" : "Visita cuando no hay disponibilidad", `${actLabel(row.act)} ${fDate(row.cur.visit_date)} · ${b.room_id ? roomName(b.room_id) : t("whole_house")}${b.reason ? " · " + b.reason : ""}`, "team");
      }
      const st = (S.project.settings || {}).day_start || "07:00", en = (S.project.settings || {}).day_end || "18:00";
      if (row.cur.arrive_from && (row.cur.arrive_from < st || (row.cur.work_until && row.cur.work_until > en))) add(`hours:${row.v.id}:${row.v.current_version}`, "warn", L() === "en" ? "Outside normal work hours" : "Fuera del horario normal", `${actLabel(row.act)} ${fDate(row.cur.visit_date)} ${fWin(row.cur.arrive_from, row.cur.work_until)}`, "team");
      if (row.cur.shutoff && row.cur.visit_date >= today()) add(`shut:${row.v.id}:${row.v.current_version}`, "info", (row.cur.shutoff === "water" ? (L() === "en" ? "Water shutoff" : "Corte de agua") : (L() === "en" ? "Power shutoff" : "Corte de luz")), `${fDate(row.cur.visit_date)} · ${fWin(row.cur.arrive_from, row.cur.work_until)}`, "all");
    }
    const reviewed = new Set(S.D.flagReviews.map((f) => f.flag_key));
    const seen = new Set();
    return out.filter((f) => { if (seen.has(f.key) || reviewed.has(f.key)) return false; seen.add(f.key); return f.who === "all" || isTeam(); });
  }

  /* ------------------------------------------------------------------ routing */
  function routeFromHash() {
    const h = location.hash.replace(/^#/, "");
    const [a, b] = h.split("/");
    if (a === "visit" && b) { S.tab = "schedule"; S.page = { type: "visit", id: b }; }
    else if (a === "chat") { S.tab = "chat"; S.chatThread = b || "all"; S.page = null; }
    else if (a === "room" && b) { S.tab = "rooms"; S.page = { type: "room", id: b }; }
    else if (["project", "schedule", "rooms", "files"].includes(a)) { S.tab = a; S.page = null; }
    else if (a === "pay") { S.tab = "files"; S.page = null; S.openPay = true; }
    else if (a === "people") { S.page = { type: "people" }; }
    else if (a === "print" && b === "schedule") { S.page = { type: "print-schedule" }; }
    else if (a === "log") { S.page = { type: "log" }; }
    else if ((a === "money" || a === "compras") && isTeam()) { S.tab = "files"; S.page = { type: a }; }
    else if (["agreements", "docs", "subs"].includes(a)) { S.tab = "files"; S.page = isTeam() ? { type: a } : null; }
    else if (a === "wishlist" && !isSub()) { S.tab = "rooms"; S.page = { type: "wishlist" }; }
    else if (a === "estimate" && isTeam()) { S.tab = "files"; S.page = { type: "estimate" }; }
    else if (a === "scorecard" && isTeam()) { S.tab = "files"; S.page = { type: "scorecard", lead: b === "lead" }; }
    else if (a === "crewhours" && isTeam()) { S.tab = "files"; S.page = { type: "crewhours" }; }
    else if (a === "receipts" && isTeam()) { S.tab = "files"; S.page = { type: "receipts" }; }
    else if (a === "closeout" && isTeam()) { S.tab = "files"; S.page = { type: "closeout" }; }
    else if (a === "billing" && isTeam()) { S.tab = "files"; S.page = { type: "billing" }; }
    else if (a === "prefs" && isTeam()) { S.tab = "files"; S.page = { type: "prefs" }; }
  }
  window.addEventListener("hashchange", () => {
    if (S.view === "crew") return;
    const h = location.hash.replace(/^#/, "");
    if (h.startsWith("jobs") && multi()) { openCompany(h); return; }
    if (S.view === "company") { const id = LS.get("ra-project", null); if (id && jobRow(id)) { openJob(id, true); return; } }
    routeFromHash(); render(); window.scrollTo(0, 0);
  });
  const go = (hash) => { if (location.hash === "#" + hash) { routeFromHash(); render(); } else location.hash = hash; };

  /* ------------------------------------------------------------------ render */
  function render() {
    if (S.view === "crew") { renderCrew(); return; }
    if (S.view === "company") { renderCompany(); return; } // a late refresh never draws a job over the jobs screen
    if (!S.project) return;
    if (S.page && S.page.type === "print-schedule") { $app.innerHTML = printSchedule(); bind(); return; }
    const tabs = isSub() ? [["project", "home"], ["schedule", "cal"], ["rooms", "grid"], ["chat", "chat"]] : [["project", "home"], ["schedule", "cal"], ["rooms", "grid"], ["chat", "chat"], ["files", isTeam() ? "brief" : "binder"]];
    // The family's Rooms tab shows once there's something in it (a room, a store find, a punch item); until then + Ask adds them (2026-12-27).
    if (isFamily() && S.loadedAt && S.tab !== "rooms" && !(S.D.rooms || []).some((r) => !r.archived_at) && !(S.D.finds || []).length && !(S.D.punch || []).length) { const k = tabs.findIndex((x) => x[0] === "rooms"); if (k >= 0) tabs.splice(k, 1); }
    let officeN = 0; try { officeN = isTeam() ? officeTodo().length : 0; } catch (e) {}
    let famN = 0, famAg = 0; try { const ft = familyTodo(); famN = ft.length; famAg = ft.filter((x) => ["agreement", "pay-sent", "pay-all", "bill-pay"].includes(x.act) || x.go === "files").length; } catch (e) {}
    const unread = unreadCount();
    setBadge(unread + famN);
    let body = "";
    try {
      if (S.page && S.page.type === "visit") body = pageVisit();
      else if (S.page && S.page.type === "room") body = pageRoom();
      else if (S.page && S.page.type === "people") body = pagePeople();
      else if (S.page && S.page.type === "log") body = pageLog();
      else if (S.page && S.page.type === "money") body = isTeam() && seesProfit() ? pageMoney() : isTeam() ? pageScorecard(true) : "";
      else if (S.page && S.page.type === "compras") body = isTeam() ? pageCompras() : "";
      else if (S.page && S.page.type === "agreements") body = agreementsSection() + filesPayments();
      else if (S.page && S.page.type === "docs") body = signedPapers() + filesDocs();
      else if (S.page && S.page.type === "wishlist") body = isSub() ? "" : pageWishlist();
      else if (S.page && S.page.type === "subs") body = isTeam() ? pageSubAgreements() : "";
      else if (S.page && S.page.type === "estimate") body = isTeam() ? pageEstimate() : "";
      else if (S.page && S.page.type === "billing") body = isTeam() ? pageBilling() : "";
      else if (S.page && S.page.type === "prefs") body = isTeam() ? pagePrefs() : "";
      else if (S.page && S.page.type === "scorecard") body = isTeam() ? pageScorecard(!!S.page.lead) : "";
      else if (S.page && S.page.type === "crewhours") body = isTeam() ? pageCrewHours() : "";
      else if (S.page && S.page.type === "receipts") body = isTeam() ? pageReceipts() : "";
      else if (S.page && S.page.type === "closeout") body = isTeam() ? pageCloseout() : "";
      else body = ({ project: viewProject, schedule: viewSchedule, rooms: viewRooms, chat: viewChat, files: viewFiles }[S.tab] || viewProject)();
    } catch (e) { console.error(e); body = `<div class="card"><b>Something went wrong showing this screen.</b><span class="muted">${esc(e.message)}</span></div>`; }
    // Keep whatever the person is typing when the screen refreshes in the background.
    const pageKey = (S.page ? S.page.type + ":" + (S.page.id || "") : "tab:" + S.tab);
    const keep = {}; let focusId = null, selStart = null, selEnd = null;
    if (pageKey === S.lastPageKey) {
      $app.querySelectorAll("main input[id], main select[id], main textarea[id], .compose input[id], .compose textarea[id]").forEach((el) => { keep[el.id] = el.type === "checkbox" ? el.checked : el.value; });
      const a = document.activeElement;
      if (a && a.id && $app.contains(a)) { focusId = a.id; try { selStart = a.selectionStart; selEnd = a.selectionEnd; } catch (e) {} }
    }
    S.lastPageKey = pageKey;
    const sub = S.page ? "" : `<div class="sub">${esc(S.project.branding_business || "Mason Pacific Remodeling")} · ${esc(t("lead"))}</div>`;
    const title = S.page ? pageTitle() : S.project.name;
    const left = S.page ? `<button class="iconbtn" data-act="back" aria-label="${t("close") === "Close" ? "Back" : "Atrás"}">${ic("back", 22, 2)}</button>` : "";
    // New look: navy band with the project's own logo and a big page title (tab pages); compact navy bar with a back arrow (inner pages).
    const head = NEW_LOOK && !S.page
      ? `<header class="top band"><div class="bandrow">${multi() ? `<button class="alljobs" data-act="all-jobs" aria-label="${L() === "en" ? "All jobs" : "Todas las obras"}">‹ ${S.co === "owner" ? (L() === "en" ? "All jobs" : "Obras") : S.co === "office" ? (L() === "en" ? "Today" : "Hoy") : (L() === "en" ? "My Jobs" : "Mis obras")}</button>` : ""}${projectLogo() ? `<span class="plogo"><img src="${esc(projectLogo())}" alt="${esc(S.project.name)}" width="1100" height="281"></span>` : `<span class="jlogo ji">${esc(initials(S.project.name))}</span>`}
          <button class="iconbtn" data-act="settings" aria-label="${esc(t("settings"))}">${ic("gear")}</button></div>
          <h1 class="ptitle">${esc(tabTitle())}</h1><div class="psub">${esc(tabSub())}</div></header>`
      : `<header class="top${S.page ? "" : " brand"}"><div style="display:flex;align-items:center;gap:2px;min-width:0;flex:1">${left}${S.page ? `<div class="t"><h1>${esc(title)}</h1></div>` : `<img class="logo" src="${esc(projectLogo())}" alt="${esc(S.project.name)} app" width="1100" height="281">`}</div>
        <button class="iconbtn" data-act="settings" aria-label="${esc(t("settings"))}">${ic("gear")}</button></header>`;
    $app.innerHTML = `<div class="shell">
      ${head}
      <main>${!S.online ? `<div class="banner">${esc(t("offline"))}</div>` : ""}${body}</main>
      ${S.tab === "chat" && !S.page ? composeBar() : ""}
      ${isFamily() && S.role !== "viewer" && !S.page && S.tab !== "chat" ? `<button class="askfab" data-act="ask-menu" aria-label="${L() === "en" ? "Ask or add something" : "Pedir o agregar algo"}">+ ${L() === "en" ? "Ask" : "Pedir"}</button>` : ""}
      <nav class="tabs" aria-label="Tabs">${tabs.map(([k, i]) => `<button data-tab="${k}" ${S.tab === k && !S.page ? 'aria-current="page"' : ""}>${ic(i, 22, S.tab === k ? 2 : 1.8)}${esc(k === "files" && isTeam() ? officeName() : t(k))}${k === "chat" && unread ? `<span class="dot">${unread > 9 ? "9+" : unread}</span>` : ""}${k === "files" && famAg ? `<span class="dot" aria-label="${famAg} ${L() === "en" ? "waiting on you" : "te tocan"}">${famAg}</span>` : ""}${k === "files" && officeN ? `<span class="dot" aria-label="${officeN} ${L() === "en" ? "waiting on you" : "te tocan"}">${officeN > 9 ? "9+" : officeN}</span>` : ""}</button>`).join("")}</nav>
    </div>`;
    bind();
    // From the bill email's "I sent it" link: open the pay sheet once the payments are loaded.
    if (S.openPay && S.dataReady && !isTeam()) { S.openPay = false; if ((S.D.payments || []).some((p) => p.status === "requested")) setTimeout(modalPayAll, 60); }
    Object.keys(keep).forEach((id) => { const el = document.getElementById(id); if (!el) return; if (el.type === "checkbox") el.checked = keep[id]; else el.value = keep[id]; });
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus({ preventScroll: true }); try { if (selStart != null) el.setSelectionRange(selStart, selEnd); } catch (e) {} } }
    if (S.tab === "chat" && !S.page && !focusId) afterChatRender();
    else if (S.tab === "chat" && !S.page) afterChatRender(); // keeps the Send/microphone swap and the box size working while typing
  }
  // Each project shows its own logo in the app (Jamison today); emails, PDFs and the phone icon use Mason Pacific.
  const NEW_LOOK = document.documentElement.dataset.look === "mp";
  const projectLogo = () => (S.project && S.project.logo_url) || (S.project && S.project.name === "Jamison Remodel" ? "/brand/logo.png" : "");
  function tabTitle() {
    if (S.tab === "project") return S.project.name;
    if (S.tab === "files") return isTeam() ? officeName() : t("files");
    return t(S.tab);
  }
  function tabSub() {
    const who = S.project.branding_business || "Mason Pacific Remodeling";
    if (S.tab === "project") return isFamily() ? `${who} · ${L() === "en" ? "your project" : "tu proyecto"}` : `${who} · ${t(S.role) || ""}`.replace(/ · $/, "");
    return S.project.name;
  }
  function pageTitle() {
    if (S.page.type === "visit") { const v = S.D.visits.find((x) => x.id === S.page.id); const a = v && S.D.activities.find((x) => x.id === v.activity_id); return actLabel(a); }
    if (S.page.type === "room") return roomName(S.page.id) || t("room");
    if (S.page.type === "people") return S.role === "lead" ? (L() === "en" ? "Subcontractors" : "Subcontratistas") : t("people");
    if (S.page.type === "log") return L() === "en" ? "Daily log" : "Bitácora diaria";
    if (S.page.type === "estimate") return L() === "en" ? "Estimate" : "Presupuesto";
    if (S.page.type === "scorecard") return S.page.lead || !(isOwner() && S.seesMoney) ? (L() === "en" ? "Job scorecard" : "Reporte de la obra") : (L() === "en" ? "Job scorecard + money" : "Reporte + dinero");
    if (S.page.type === "money") return L() === "en" ? "Job money" : "Dinero de la obra";
    if (S.page.type === "billing") return L() === "en" ? "Billing" : "Cobros";
    if (S.page.type === "prefs") return L() === "en" ? "Client preferences" : "Preferencias del cliente";
    if (S.page.type === "crewhours") return L() === "en" ? "Crew hours" : "Horas del equipo";
    if (S.page.type === "receipts") return L() === "en" ? "Receipts" : "Recibos";
    if (S.page.type === "closeout") return L() === "en" ? "Phases and close-out" : "Fases y cierre";
    if (S.page.type === "compras") return L() === "en" ? "Shopping list" : "Lista de compras";
    if (S.page.type === "agreements") return L() === "en" ? "Agreements & payments" : "Acuerdos y pagos";
    if (S.page.type === "docs") return L() === "en" ? "Documents" : "Documentos";
    if (S.page.type === "wishlist") return L() === "en" ? "Wishlist" : "Lista de deseos";
    if (S.page.type === "subs") return L() === "en" ? "Subcontractors" : "Subcontratistas";
    return "";
  }

  /* --------------------------- Project */
  function heroCard() {
    const row = nextVisit();
    const tw = isTeam() && !(row && row.cur.visit_date === today()) ? todayWork() : [];
    if (tw.length) { const a = tw.find((x) => x.id === S.qWork) || tw[0], en = L() === "en";
      return `<section class="hero">${HOUSE_ART}<div class="lbl">${t("today_visit")}</div>
        <div class="big">${en ? "Today" : "Hoy"} · ${esc(fDate(today()))}</div><div>${esc(actLabel(a))}${(a.room_ids || []).length ? " · " + esc(roomsText(a.room_ids)) : ""}</div>
        <div class="muted" style="color:#DCE7EE">${en ? "No crew time set for today. Tap On the way or Arrived and the app starts today's crew day." : "Sin horario para hoy. Toca En camino o Llegamos y la app empieza el día."}</div>
        <div class="row"><button class="btn outline-light" data-act="activity" data-id="${a.id}">${en ? "Set crew times" : "Poner horario"}</button></div>
        ${row ? `<div style="font-size:13px;color:#DCE7EE;border-top:1px solid rgba(255,255,255,.2);padding-top:8px">${t("next_visit")}: ${esc(fDate(row.cur.visit_date))} · ${esc(actLabel(row.act))}</div>` : ""}</section>`; }
    if (!row) return `<section class="hero">${HOUSE_ART}<div class="lbl">${t("next_visit")}</div><div class="big">${esc(t("none_scheduled"))}</div></section>`;
    const isToday = row.cur.visit_date === today();
    const onSite = ["arrived", "working"].includes(row.v.crew_status);
    const acc = onSite && accessState(row).state !== "confirmed" ? { state: "na" } : accessState(row);
    const accChip = acc.state === "needed" ? `<span class="chip c-warn">! ${t("access_needed")}</span>` : acc.state === "confirmed" ? `<span class="chip c-ok">✓ ${t("access_confirmed")} · ${esc(first(acc.by))}</span>` : acc.state === "suggested" ? `<span class="chip c-warn">↻ ${esc(first(acc.by))}: ${esc(t("suggest_time"))}</span>` : "";
    const crew = row.v.crew_status === "late" ? `<span class="chip c-warn">${t("running_late")}${row.v.eta ? " · " + esc(row.v.eta) : ""}</span>` : row.v.crew_status === "on_the_way" ? `<span class="chip c-info">${t("on_the_way")}</span>` : row.v.crew_status === "arrived" ? `<span class="chip c-ok">✓ ${t("arrived")}</span>` : `<span class="chip c-info">✓ ${t("crew_scheduled")}</span>`;
    const day = isToday ? (L() === "en" ? "Today" : "Hoy") : row.cur.visit_date === addDays(today(), 1) ? (L() === "en" ? "Tomorrow" : "Mañana") : "";
    const btns = canDecide() && !isTeam() && acc.state !== "na" && acc.state !== "confirmed"
      ? `<div class="row"><button class="btn amber" data-act="confirm" data-id="${row.v.id}" data-ver="${row.v.current_version}">${t("confirm_access")}</button><button class="btn outline-light" data-act="suggest" data-id="${row.v.id}" data-ver="${row.v.current_version}">${t("suggest_time")}</button></div>` : "";
    return `<section class="hero">${HOUSE_ART}<div class="lbl">${isToday ? t("today_visit") : t("next_visit")}</div>
      <button data-go="visit/${row.v.id}" style="all:unset;cursor:pointer;display:flex;flex-direction:column;gap:4px">
        <div class="big">${esc(day ? day + " · " : "")}${esc(fDate(row.cur.visit_date))}</div>
        <div>${esc(actLabel(row.act))}${row.cur.room_ids.length ? " · " + esc(roomsText(row.cur.room_ids)) : ""}</div>
        <div class="muted" style="color:#DCE7EE">${t("crew_arrives")} ${esc(fWin(row.cur.arrive_from, row.cur.arrive_to))}${row.cur.work_until ? " · " + t("work_until") + " " + esc(fTime(row.cur.work_until)) : ""}</div></button>
      <div class="chips">${crew}${accChip}</div>${btns}</section>`;
  }
  // Subcontractor home: their work, with a button to chat with the team about it.
  function subWorkCard() {
    const en = L() === "en";
    return `<section class="card"><h2>${en ? "Your work on this job" : "Tu trabajo en esta obra"}</h2><div class="list">${S.D.activities.map((a) => `<div class="item" style="flex-wrap:wrap;gap:8px"><div class="grow"><span class="ttl">${esc(actLabel(a))}</span><span class="small">${esc(fDate(a.start_date))} – ${esc(fDate(a.end_date))} · ${esc(roomsText(a.room_ids))}</span>${scopeText(a) ? `<span class="small" style="color:var(--ink)">${esc(scopeText(a))}</span>` : ""}</div>
      <button class="btn small ghost" data-act="open-thread" data-kind="crew" data-ref="${a.id}">${en ? "Chat with the team" : "Chat con el equipo"}</button></div>`).join("") || `<div class="empty">${en ? "Nothing assigned to you yet." : "Todavía no tienes trabajo asignado."}</div>`}</div>
      <div class="small">${en ? "Tap On the way, Arrived and Done for today so the family knows. Questions go to the team chat." : "Toca En camino, Llegamos y Terminamos hoy para que la familia sepa. Las preguntas van al chat con el equipo."}</div></section>`;
  }
  // Work on the schedule today that has no crew day yet (put on the schedule from the estimate, or without times) (2026-12-22, Marc).
  function todayWork() {
    const td = today(), has = new Set(visitRows().filter((r) => r.cur.visit_date === td && r.v.crew_status !== "canceled").map((r) => r.v.activity_id));
    return (S.D.activities || []).filter((a) => !a.archived_at && a.start_date && a.start_date <= td && (a.end_date || a.start_date) >= td && !["tentative", "canceled", "complete"].includes(a.status) && !(a.sub_emails || []).length && !has.has(a.id))
      .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
  }
  function quickButtons() {
    let row = nextVisit(), id = row ? row.v.id : null, forTxt = "";
    // Nothing set up for today but work is on the schedule today: the buttons start today's crew day for that work.
    const tw = isTeam() && !(row && row.cur.visit_date === today()) ? todayWork() : [];
    if (tw.length) { const pick = tw.find((a) => a.id === S.qWork) || tw[0]; id = "new:" + pick.id;
      forTxt = `<div class="small" style="margin-top:-4px">${L() === "en" ? "For today's work" : "Para el trabajo de hoy"}: <b>${esc(actLabel(pick))}</b>${tw.length > 1 ? ` · <button type="button" class="linkbtn" data-act="q-work" style="font-size:inherit">${L() === "en" ? "Change" : "Cambiar"}</button>` : ""}</div>`; }
    if (!(isTeam() || isSub()) || !id) return "";
    return forTxt + `<section class="grid2">
      <button class="btn primary quick" data-act="quick" data-k="on_the_way" data-id="${id}">${t("on_the_way")}</button>
      <button class="btn amber quick" data-act="quick" data-k="late" data-id="${id}">${t("running_late")}</button>
      <button class="btn primary quick" data-act="quick" data-k="arrived" data-id="${id}">${t("arrived")}</button>
      <button class="btn green quick" data-act="quick" data-k="done" data-id="${id}">${t("done_today")}</button></section>
      <div class="small" style="margin-top:-4px">${isSub() ? (L() === "en" ? "The family and the project lead see it in the app." : "La familia y el encargado lo ven en la app.") : L() === "en" ? "The family sees it here and you get a text ready to send." : "La familia lo ve aquí y se abre un texto listo para enviar."}</div>`;
  }
  function flagsCard(limit) {
    const fl = computeFlags().filter((f) => !(isFamily() && f.key.startsWith("sel:"))); if (!fl.length) return "";
    return `<section class="card" style="gap:8px"><div class="rowh"><h2>${isFamily() ? (L() === "en" ? "Heads-up" : "Aviso") : t("flags")} · ${fl.length}</h2></div>${fl.slice(0, limit || 99).map((f) => `
      <div class="flag ${f.sev === "err" ? "" : "warn"}"><b>${f.sev === "err" ? "⚠ " : "! "}${esc(f.title)}</b><div class="muted" style="color:var(--ink)">${esc(f.body)}</div>
      ${isTeam() ? `<button class="btn small ghost" style="align-self:flex-start;min-height:36px" data-act="flag-ok" data-k="${esc(f.key)}">${t("ok_as_is")}</button>` : ""}</div>`).join("")}</section>`;
  }
  const taskWho = (x) => (x.assignees && x.assignees.length ? x.assignees : [x.owner_email]);
  const isMyTask = (x) => taskWho(x).includes(S.email);
  const whoList = (x) => taskWho(x).map(first).join(L() === "en" ? " or " : " o ");
  function myTasksCard() {
    const mine = S.D.tasks.filter((x) => isMyTask(x) && x.status !== "done");
    const asks = S.D.messages.filter((m) => m.needs_answer_from === S.email && !m.answered_at);
    return `<section class="card"><div class="rowh"><h2>${t("my_tasks")}</h2>${canDecide() ? `<button class="btn small ghost" data-act="add-task">${t("add_task")}</button>` : ""}</div>
      <div class="list">${asks.map((m) => `<button class="item" data-go="chat/${m.thread_id}"><div class="grow"><span class="ttl">${esc(L() === "en" ? "Answer " : "Contestar a ")}${esc(first(m.author_email))}</span><span class="small">${esc(msgText(m).slice(0, 80))}</span></div><span class="chip c-warn">?</span></button>`).join("")}
      ${mine.map((x) => `<button class="item" data-act="task" data-id="${x.id}"><div class="grow"><span class="ttl">${esc(x.title)}</span><span class="small">${L() === "en" ? "From" : "De"} ${esc(first(x.created_by))}${x.due_on ? " · " + t("due") + " " + esc(fDate(x.due_on)) : ""}</span></div><span class="chip ${x.status === "clarify" ? "c-warn" : "c-info"}">${x.status === "clarify" ? "?" : t("due")}</span></button>`).join("")}
      ${!mine.length && !asks.length ? `<div class="empty">${t("no_tasks")}</div>` : ""}</div></section>`;
  }
  function weekMini() {
    const start = today(); const days = [...Array(7)].map((_, i) => addDays(start, i));
    const acts = S.D.activities.filter((a) => a.end_date >= start && a.start_date <= days[6]).slice(0, 4);
    if (!acts.length) return "";
    return `<section class="card"><div class="rowh"><h2>${t("this_week")}</h2><a href="#schedule" data-sched="timeline" style="font-size:13px;font-weight:600">${t("full_timeline")}</a></div>${timelineGrid(days, acts, true)}</section>`;
  }
  function progressCard() {
    const p = overallProgress(), en = L() === "en";
    const words = isFamily() ? [hasPhases() ? phaseName(curPhaseN()).replace(/:.*$/, "") + (phaseClosed(curPhaseN()) ? (en ? " done" : " lista") : (en ? " in progress" : " en curso")) : "", (() => { const nx = nextVisit(); return nx ? `${en ? "next" : "sigue"}: ${actLabel(nx.act)} · ${fDate(nx.cur.visit_date)}` : ""; })()].filter(Boolean).join(" · ") : "";
    return `<section class="card" style="gap:8px"><div class="rowh"><h2>${isFamily() ? (en ? "How it's going" : "Cómo va") : t("progress")}</h2><b>${p}%</b></div>${words ? `<span class="small">${esc(words)}</span>` : ""}
      <div style="height:8px;border-radius:999px;background:var(--line2)" role="img" aria-label="${p}%"><div style="width:${Math.max(p, 2)}%;height:8px;border-radius:999px;background:var(--ok)"></div></div></section>`;
  }
  /* --------------------------- Your turn: everything waiting on the family (or designer), in one list on their home. */
  const isFamily = () => !isTeam() && !isSub();
  function familyTodo() {
    if (!isFamily()) return [];
    const en = L() === "en", out = [], fam = canDecide();
    const hero = nextVisit();
    if (fam && agrReady()) (S.D.agreements || []).filter(waitingOnMe).filter((a) => !(a.kind === "final_signoff" && (a.body || {}).final_bill)).sort((a, b) => a.number - b.number).forEach((a) => out.push({ rank: 1,
      chip: ["c-warn", a.level === 2 ? (en ? "Sign" : "Firmar") : (en ? "Confirm" : "Confirmar")], title: `A-${a.number} · ${a.title}`,
      sub: `${a.amount_cents ? (a.amount_cents > 0 ? "+" : "−") + fMoney(Math.abs(a.amount_cents)) + " · " : ""}${a.level === 2 ? (en ? "Needs your signature" : "Falta tu firma") : (en ? "One tap to confirm" : "Un toque para confirmar")}`,
      act: "agreement", id: a.id, btn: a.level === 2 ? (en ? "Review & sign" : "Revisar y firmar") : (en ? "Review & confirm" : "Revisar y confirmar") }));
    if (fam && estReady()) openNotices().forEach((n) => { const l = estLinesAll().find((x) => x.id === n.line_id); if (l) out.push({ rank: 1, chip: ["c-warn", en ? "Heads-up" : "Aviso"], title: `${en ? "Heads-up" : "Aviso"}: ${l.title}`, sub: en ? "More than estimated. Read it in your budget and tap OK, got it" : "Más de lo estimado. Léelo en tu presupuesto y toca Entendido", go: "files", btn: en ? "Read it" : "Leerlo" }); });
    // One card per bill (2026-12-27 client review): the phase, the amount, one button. Paying also confirms the bill.
    if (fam) { const B = familyBill(); if (B) out.push({ rank: 1, chip: ["c-warn", B.due.length ? (en ? "To pay" : "Por pagar") : (en ? "Confirm" : "Confirmar")], title: `${B.title} · ${fMoney(B.tot)}`, sub: B.what, act: "bill-pay", btn: B.due.length ? (en ? "Review and pay" : "Revisar y pagar") : (en ? "Review and confirm" : "Revisar y confirmar") }); }
    if (fam) (S.D.selections || []).filter((x) => !x.chosen_option && !x.archived_at).sort((a, b) => (a.need_by || "9").localeCompare(b.need_by || "9")).forEach((x) => { const by = x.need_by ? addDays(x.need_by, -(x.lead_days || 0)) : null;
      out.push({ rank: by && by <= addDays(today(), 3) ? 0 : 3, chip: [by && by <= addDays(today(), 3) ? "c-err" : "c-warn", en ? "Choose" : "Elegir"], title: `${en ? "Choose" : "Elige"}: ${x.title}${x.room_id ? " · " + roomName(x.room_id) : ""}`,
        sub: by ? `${en ? "Choose by" : "Elige antes del"} ${fDate(by)}${x.lead_days ? ` · ${x.lead_days} ${en ? "days to arrive" : "días en llegar"}` : ""}` : "", act: "sel", id: x.id, btn: en ? "See options" : "Ver opciones" }); });
    if (fam) visitRows().filter((r) => r.cur.visit_date >= today() && r.cur.visit_date <= addDays(today(), 7) && r.v.crew_status !== "canceled" && accessState(r).state === "needed" && !(hero && hero.v.id === r.v.id))
      .sort((a, b) => a.cur.visit_date.localeCompare(b.cur.visit_date)).forEach((r) => out.push({ rank: 2, chip: ["c-warn", en ? "Access" : "Acceso"], title: `${en ? "Confirm access" : "Confirma acceso"}: ${actLabel(r.act)}`,
        sub: `${fDate(r.cur.visit_date)}${r.cur.arrive_from ? " · " + (en ? "arrives " : "llegan ") + fTime(r.cur.arrive_from) + (r.cur.arrive_to ? "–" + fTime(r.cur.arrive_to) : "") : ""}`, act: "confirm", id: r.v.id, ver: r.v.current_version, btn: t("confirm_access"), go2: "visit/" + r.v.id }));
    S.D.messages.filter((m) => m.needs_answer_from === S.email && !m.answered_at).forEach((m) => out.push({ rank: 2, chip: ["c-warn", en ? "Answer" : "Contestar"], title: `${first(m.author_email)} ${en ? "asked you" : "te preguntó"}: “${msgText(m).slice(0, 70)}${msgText(m).length > 70 ? "…" : ""}”`, sub: fAgo(m.created_at), go: "chat/" + m.thread_id }));
    if (fam && S.seesMoney && S.D.schedule.length && S.D.schedule.some((x) => !x.approved_at && !isWorkBill(x))) out.push({ rank: 2, chip: ["c-warn", en ? "Approve" : "Aprobar"], title: en ? "Approve the payment schedule" : "Aprueba el plan de pagos", sub: en ? "How and when payments are due" : "Cómo y cuándo se paga", go: "files" });
    S.D.tasks.filter((x) => isMyTask(x) && x.status !== "done").forEach((x) => out.push({ rank: x.due_on && x.due_on <= today() ? 1 : 4, chip: [x.due_on && x.due_on < today() ? "c-err" : "c-mute", x.due_on && x.due_on < today() ? (en ? "Late" : "Atrasado") : (en ? "Task" : "Tarea")], title: x.title, sub: `${en ? "From" : "De"} ${first(x.created_by)}${x.due_on ? " · " + t("due") + " " + fDate(x.due_on) : ""}`, act: "task", id: x.id }));
    return out.sort((a, b) => a.rank - b.rank);
  }
  function todoRow(x) {
    const target = x.go ? `data-go="${esc(x.go)}"` : `data-act="${x.act}"${x.id ? ` data-id="${x.id}"` : ""}${x.ver != null ? ` data-ver="${x.ver}"` : ""}`;
    const head = `<div class="rowh" style="gap:8px;align-items:flex-start"><span class="ttl" style="flex:1">${esc(x.title)}</span><span class="chip ${x.chip[0]}">${esc(x.chip[1])}</span></div>${x.sub ? `<span class="small">${esc(x.sub)}</span>` : ""}`;
    return x.btn ? `<div class="item" style="flex-direction:column;align-items:stretch;gap:4px;cursor:default">${head}<div class="row" style="gap:8px;margin-top:4px"><button class="btn small primary" style="min-height:40px" ${target}>${esc(x.btn)}</button>${x.go2 ? `<button class="btn small ghost" style="min-height:40px" data-go="${esc(x.go2)}">${L() === "en" ? "Details" : "Detalles"}</button>` : ""}</div></div>`
      : `<button class="item" style="flex-direction:column;align-items:stretch;gap:4px" ${target}>${head}</button>`;
  }
  function yourTurnCard() {
    const en = L() === "en", todo = familyTodo(), SHOW = 4;
    const add = canDecide() ? `<button class="btn small ghost" data-act="add-task">${t("add_task")}</button>` : "";
    if (!todo.length) return `<section class="card"><div class="rowh"><h2>${en ? "Your turn" : "Te toca"}</h2>${add}</div><b>✓ ${en ? "You're all caught up. Nothing is waiting on you." : "Estás al día. No te toca nada."}</b></section>`;
    return `<section class="card" style="border:2px solid var(--primary)"><div class="rowh"><h2>${en ? "Your turn" : "Te toca"} · ${todo.length}</h2>${add}</div>
      <div class="small">${en ? "These keep the job moving. The project lead sees when they're done." : "Esto mantiene la obra avanzando. El encargado ve cuando lo completas."}</div>
      <div class="list">${todo.slice(0, SHOW).map(todoRow).join("")}</div>${todo.length > SHOW ? `<details><summary class="small">${en ? "Show all" : "Ver todos"} (${todo.length})</summary><div class="list">${todo.slice(SHOW).map(todoRow).join("")}</div></details>` : ""}</section>`;
  }
  function viewProject() {
    if (isSub()) return heroCard() + quickButtons() + subWorkCard() + weekMini();
    if (isFamily()) return heroCard() + prefsHomeCard() + yourTurnCard() + (updatesFor(null).length ? updatesCard(null) : "") + flagsCard(3) + weekMini() + progressCard();
    return heroCard() + quickButtons() + updatesCard(null) + flagsCard(3) + myTasksCard() + weekMini() + progressCard();
  }

  /* --------------------------- Schedule */
  function weekDays() {
    if (!S.weekStart) S.weekStart = today();
    return [...Array(7)].map((_, i) => addDays(S.weekStart, i));
  }
  function timelineGrid(days, acts, compact) {
    const cols = `${compact ? 84 : 96}px repeat(7,minmax(0,1fr))`;
    const td = today();
    let h = `<div class="tl" style="grid-template-columns:${cols}"><span></span>${days.map((d) => `<span class="day ${d === td ? "today" : ""}">${esc(parseD(d).toLocaleDateString(locale(), { weekday: "short" }).slice(0, 2))}<br>${parseD(d).getDate()}</span>`).join("")}`;
    for (const a of acts) {
      const s = Math.max(0, days.indexOf(a.start_date) >= 0 ? days.indexOf(a.start_date) : (a.start_date < days[0] ? 0 : 7));
      let e = days.indexOf(a.end_date); if (e < 0) e = a.end_date > days[6] ? 6 : -1;
      h += `<div class="lab">${esc(actLabel(a))}<span>${esc(roomsText(a.room_ids) || a.done_by || "")}</span></div>`;
      if (s > 6 || e < 0) { h += `<span style="grid-column:span 7"></span>`; continue; }
      for (let i = 0; i < s; i++) h += "<span></span>";
      const span = e - s + 1;
      const lab = { tentative: span > 1 ? t("tentative") : "?", waiting: "!", complete: "✓" }[a.status] || (span > 2 ? t(a.status) : "");
      h += `<button class="bar ${esc(a.status)}" style="grid-column:span ${span}" data-act="activity" data-id="${a.id}" aria-label="${esc(actLabel(a))}: ${esc(t(a.status))}">${esc(lab)}</button>`;
      for (let i = e + 1; i < 7; i++) h += "<span></span>";
    }
    if (!compact) {
      const bl = S.D.blocks.filter((b) => b.ends_on >= days[0] && b.starts_on <= days[6]);
      if (bl.length) {
        h += `<div class="lab">${L() === "en" ? "Household" : "Familia"}<span>${t("blocked")}</span></div>`;
        days.forEach((d) => { const b = bl.find((x) => x.starts_on <= d && x.ends_on >= d); h += b ? `<span class="bar block" title="${esc(b.reason || "")}">${b.room_id ? esc(roomName(b.room_id).slice(0, 6)) : (L() === "en" ? "Out" : "No")}</span>` : "<span></span>"; });
      }
    }
    return h + "</div>";
  }
  /* --------------------------- Day plan (2026-12-18): a game plan under each day on the Schedule.
     The team writes the checklist and needs and checks things off; the family asks for things on a day or for a new
     work day, and the team answers. Unfinished work from earlier days shows on today's plan. No prices here. */
  const dpOn = () => Array.isArray(S.D.dayItems);
  const dpTitle = (it) => { const tr = it.tr || {}; return (L() === "en" ? tr.en : tr.es) || it.title; };
  const dpItems = (d) => (S.D.dayItems || []).filter((x) => !x.archived_at && x.day === d);
  const dpPlan = (d) => (S.D.dayPlans || []).find((x) => x.day === d && !x.archived_at) || null;
  const dpCarried = (d) => (d === today() ? (S.D.dayItems || []).filter((x) => !x.archived_at && x.kind === "work" && x.day < d && (x.status === "open" || (x.done_at && ymd(new Date(x.done_at)) === d))) : []);
  const dpWork = (d) => dpCarried(d).concat(dpItems(d).filter((x) => x.kind === "work"));
  function dpState(d) {
    const w = dpWork(d), asked = dpItems(d).some((x) => x.kind === "request" && x.status === "asked"), en = L() === "en";
    if (w.length && w.every((x) => x.status === "done")) return "✓ " + (en ? "done" : "listo");
    if (w.length || dpPlan(d)) return d < today() ? (en ? `${w.filter((x) => x.status === "done").length}/${w.length} done` : `${w.filter((x) => x.status === "done").length}/${w.length}`) : (en ? "Plan ready" : "Con plan");
    if (asked || dpItems(d).some((x) => x.kind === "request")) return en ? "Asked" : "Pedido";
    return "—";
  }
  function dpTranslate(id, title) {
    if (!(isTeam() || canDecide())) return;
    api("translate", { project_id: S.project.id, fields: { title } }).then((tr) => {
      if (tr && tr.en && tr.es && (tr.en.title || tr.es.title)) sb.from("day_items").update({ tr: { en: tr.en.title, es: tr.es.title } }).eq("id", id).then(() => {});
    }).catch(() => {});
  }
  function dayStrip(days) {
    const sel = S.planDay || today();
    return `<div class="daystrip" role="group" aria-label="${L() === "en" ? "Days" : "Días"}">${days.map((d) => `<button class="dsd${d === sel ? " on" : ""}" data-act="day-sel" data-d="${d}" aria-pressed="${d === sel}"><span>${esc(fDate(d, { weekday: "short" }))}</span><b>${esc(fDate(d, { day: "numeric" }))}</b><span class="small">${esc(dpState(d))}</span></button>`).join("")}</div>`;
  }
  function dayPlanCard(d) {
    const en = L() === "en", team = isTeam(), p = dpPlan(d), work = dpWork(d), needs = dpItems(d).filter((x) => x.kind === "need"), reqs = dpItems(d).filter((x) => x.kind === "request");
    const done = work.filter((x) => x.status === "done").length;
    const chip = work.length ? `<span class="chip ${done === work.length ? "c-ok" : "c-warn"}">${done === work.length ? "✓ " : ""}${en ? `${done} of ${work.length} done` : `${done} de ${work.length}`}</span>` : `<span class="chip c-mute">${en ? "No plan yet" : "Sin plan"}</span>`;
    const meta = [p && p.start_time ? (en ? "Crew " : "Equipo ") + fTime(p.start_time) : "", p && p.crew_count ? (en ? `${p.crew_count} on the crew` : `${p.crew_count} personas`) : ""].filter(Boolean).join(" · ");
    const lineOf = (x) => (x.line_id && team ? (S.D.estLines || []).find((l) => l.id === x.line_id) : null);
    const row = (x) => { const isDone = x.status === "done", l = lineOf(x), from = x.day < d ? (en ? "From " : "De ") + fDate(x.day, { weekday: "short", month: "short", day: "numeric" }) : "";
      const sub = [from, l ? l.title + (x.qty ? " · " + qtyTxt(x.qty, l.unit) : "") : "", isDone && x.done_at ? "✓ " + new Date(x.done_at).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" }) : ""].filter(Boolean).join(" · ");
      return `<div class="dpi">${team ? `<button class="dpbox${isDone ? " d" : ""}" data-act="day-tog" data-id="${x.id}" aria-pressed="${isDone}" aria-label="${isDone ? (en ? "Done. Tap to undo" : "Listo") : (en ? "Mark done" : "Marcar listo")}">${isDone ? "✓" : ""}</button>` : `<span class="dpbox${isDone ? " d" : ""}" aria-label="${isDone ? (en ? "Done" : "Listo") : (en ? "Not done yet" : "Pendiente")}">${isDone ? "✓" : ""}</span>`}
        <div class="grow"><span class="${isDone ? "dpdone" : ""}">${esc(dpTitle(x))}</span>${sub ? `<span class="small">${esc(sub)}</span>` : ""}</div></div>`; };
    const RS = { asked: en ? "⏳ Waiting for the project lead" : "⏳ Esperando al encargado", seen: en ? "👁 Seen by the project lead" : "👁 Visto", added: en ? "✓ Added to the plan" : "✓ Agregado al plan", other_day: en ? "↻ Another day" : "↻ Otro día" };
    const reqRow = (x) => `<div class="dpi"><div class="grow"><span>${x.want_day ? (en ? "Asked for a work day: " : "Pidió un día: ") : ""}${esc(dpTitle(x))}</span><span class="small">${team ? esc(first(x.created_by)) + " · " : ""}${RS[x.status] || ""}${x.reply ? " · " + esc(x.reply) : ""}</span>
        ${team && ["asked", "seen"].includes(x.status) ? `<div class="dpacts"><button class="btn small primary" data-act="day-req" data-id="${x.id}" data-to="added">${en ? "Add to the plan" : "Agregar al plan"}</button>${x.status === "asked" ? `<button class="btn small ghost" data-act="day-req" data-id="${x.id}" data-to="seen">${en ? "Seen" : "Visto"}</button>` : ""}<button class="btn small ghost" data-act="day-req" data-id="${x.id}" data-to="other_day">${en ? "Another day" : "Otro día"}</button></div>` : ""}
        ${!team && x.status === "asked" && x.created_by === S.email ? `<button class="linkbtn small" data-act="day-unask" data-id="${x.id}">${en ? "Take it back" : "Retirar"}</button>` : ""}</div></div>`;
    const title = d === today() ? (en ? "Today" : "Hoy") : d === addDays(today(), 1) ? (en ? "Tomorrow" : "Mañana") : (en ? "Game plan" : "Plan");
    return `<section class="card gold dayplan"><div class="rowh"><h2>${title} · ${esc(fDate(d, { weekday: "short", month: "short", day: "numeric" }))}</h2>${chip}</div>
      ${meta ? `<span class="small">${esc(meta)}</span>` : ""}
      ${work.length ? `<div class="dplist">${work.map(row).join("")}</div>` : `<span class="muted">${team ? (en ? "Nothing planned yet. Add what the crew will do." : "Nada planeado. Agrega lo que hará el equipo.") : (en ? "Nothing planned for this day yet." : "Nada planeado todavía.")}</span>`}
      ${needs.length ? `<div class="dpneed"><b>${en ? "Needs:" : "Se necesita:"}</b> ${needs.map((x) => team ? `<button class="linkbtn" data-act="day-tog" data-id="${x.id}">${x.status === "done" ? "✓" : "⏳"} ${esc(dpTitle(x))}</button>` : `${x.status === "done" ? "✓" : "⏳"} ${esc(dpTitle(x))}`).join(" · ")}</div>` : ""}
      ${reqs.length ? `<div class="small" style="font-weight:600;color:var(--ink);margin-top:4px">${team ? (en ? "Requests from the family" : "Pedidos de la familia") : (en ? "Your requests for this day" : "Tus pedidos para este día")}</div><div class="dplist">${reqs.map(reqRow).join("")}</div>` : ""}
      ${team ? `<button class="btn ghost" data-act="day-plan" data-d="${d}">${work.length || p ? (en ? "+ Add to the plan" : "+ Agregar al plan") : (en ? "Write the plan" : "Escribir el plan")}</button>` : canDecide() ? `<button class="btn ghost" data-act="day-ask" data-d="${d}">${en ? "+ Ask for something this day" : "+ Pedir algo para este día"}</button>` : ""}</section>
      ${!team && canDecide() ? `<section class="card"><div class="rowh"><div style="display:flex;flex-direction:column;gap:2px"><b>${en ? "Need a day added?" : "¿Necesitas un día más?"}</b><span class="small">${en ? "Pick a date and say what you'd like done. The project lead says yes or suggests another day." : "Escoge una fecha y di qué quieres. El encargado contesta."}</span></div></div><button class="btn ghost" data-act="day-askday">${en ? "Ask for a work day" : "Pedir un día de trabajo"}</button></section>` : ""}`;
  }
  function modalDayPlan(d) {
    const en = L() === "en", p = dpPlan(d), lines = (S.D.estLines || []).filter((l) => !l.archived_at && (estCounts(l.unit) || flatDays(l) > 0) && (l.phase == null || Number(l.phase) === curPhaseN()));
    const lineSel = (i) => lines.length ? `<select class="in" id="dpL${i}" aria-label="${en ? "Estimate line" : "Línea"}"><option value="">${en ? "No estimate line" : "Sin línea"}</option>${lines.map((l) => `<option value="${l.id}">${esc(l.title)}</option>`).join("")}</select><input class="in" id="dpQ${i}" inputmode="decimal" placeholder="${en ? "How many" : "Cuántos"}" style="width:96px">` : "";
    const workRow = (i) => `<div class="dprow"><textarea class="in grow oneline" id="dpW${i}" rows="1" placeholder="${en ? "e.g. Baseboard in the hallway" : "p. ej. Zoclo en el pasillo"}" aria-label="${en ? "Work item" : "Trabajo"} ${i + 1}"></textarea>${team2 ? `<div class="row" style="gap:6px">${lineSel(i)}</div>` : ""}</div>`;
    const team2 = seesProfit() || isTeam();
    openModal(`${en ? "Plan" : "Plan"} · ${fDate(d, { weekday: "short", month: "short", day: "numeric" })}`, `<span class="small">${en ? "The family sees the work and the needs, never prices. Write in English or Spanish; it's translated." : "La familia ve el trabajo y lo que se necesita, nunca precios. Escribe en español o inglés; se traduce."}</span>
      <div class="grid2"><label class="f">${en ? "Crew starts" : "Empieza"}<input class="in" type="time" id="dpT" value="${esc((p && p.start_time) || "07:00")}"></label><label class="f">${en ? "On the crew" : "Personas"}<input class="in" id="dpC" inputmode="numeric" value="${esc(p && p.crew_count != null ? String(p.crew_count) : "")}"></label></div>
      <div class="lab">${en ? "What's the crew doing?" : "¿Qué van a hacer?"}</div><div id="dpWs">${[0, 1, 2].map(workRow).join("")}</div>
      <button class="linkbtn" id="dpMore">+ ${en ? "another item" : "otra cosa"}</button>
      <label class="f">${en ? "Needs (optional), one per line" : "Lo que se necesita (opcional), uno por línea"}<textarea class="in" id="dpN" rows="2" placeholder="${en ? "Side gate open by 7\nJackhammer bits" : "Puerta lateral abierta a las 7"}"></textarea></label>
      <button class="btn primary" id="dpS">${t("save")}</button>`, (m) => {
      let n = 3;
      m.querySelector("#dpMore").onclick = (e) => { e.preventDefault(); m.querySelector("#dpWs").insertAdjacentHTML("beforeend", workRow(n)); n++; };
      m.querySelectorAll("input,textarea,select").forEach((i) => (i.oninput = () => (modalDirty = true)));
      m.querySelector("#dpS").onclick = (e) => saving(e.target, async () => {
        const st = val(m, "dpT") || null, cc = val(m, "dpC") === "" ? null : Math.round(Number(val(m, "dpC")));
        if (cc != null && !(cc >= 0 && cc <= 50)) throw new Error(en ? "Crew is 0 to 50." : "De 0 a 50 personas.");
        const items = [];
        for (let i = 0; i < n; i++) { const w = (val(m, "dpW" + i) || "").trim(); if (!w) continue; const lid = (m.querySelector("#dpL" + i) || {}).value || null, q = Number(val(m, "dpQ" + i) || 0);
          items.push({ project_id: S.project.id, day: d, kind: "work", title: w.slice(0, 500), status: "open", line_id: lid, qty: lid && q > 0 ? q : null }); }
        (val(m, "dpN") || "").split(/\n+/).map((x) => x.trim()).filter(Boolean).forEach((x) => items.push({ project_id: S.project.id, day: d, kind: "need", title: x.slice(0, 500), status: "open" }));
        if (!items.length && !st && cc == null) throw new Error(en ? "Add at least one thing." : "Agrega al menos una cosa.");
        const pr = p ? await sb.from("day_plans").update({ start_time: st, crew_count: cc, updated_at: new Date().toISOString() }).eq("id", p.id)
          : await sb.from("day_plans").insert({ project_id: S.project.id, day: d, start_time: st, crew_count: cc });
        if (pr.error) throw pr.error;
        if (items.length) { const r = await sb.from("day_items").insert(items).select("id,title"); if (r.error) throw r.error; (r.data || []).forEach((x) => dpTranslate(x.id, x.title)); }
        closeModal(true); toast("✓ " + (en ? "Plan saved" : "Plan guardado")); loadAll();
      });
    });
  }
  function modalDayAsk(d, wantDay) {
    const en = L() === "en";
    openModal(wantDay ? (en ? "Ask for a work day" : "Pedir un día") : (en ? "Ask for something" : "Pedir algo"), `${wantDay ? `<label class="f">${en ? "Which day?" : "¿Qué día?"}<input class="in" type="date" id="daD" min="${today()}" value="${addDays(today(), 1)}"></label>` : `<span class="small">${esc(fDate(d, { weekday: "long", month: "short", day: "numeric" }))}</span>`}
      <label class="f">${wantDay ? (en ? "What would you like done?" : "¿Qué quieres que hagan?") : (en ? "What would you like? (or anything the crew should know)" : "¿Qué necesitas? (o algo que el equipo deba saber)")}<textarea class="in" id="daT" rows="3" placeholder="${wantDay ? (en ? "e.g. Prime and paint the hallway" : "p. ej. Pintar el pasillo") : (en ? "e.g. Can you also prime the closet? We're out 9–12." : "p. ej. ¿Pueden pintar el clóset?")}"></textarea></label>
      <span class="small">${en ? "The project lead adds it to the plan or suggests another day." : "El encargado lo agrega al plan o sugiere otro día."}</span>
      <button class="btn primary" id="daS">${en ? "Send" : "Mandar"}</button>`, (m) => {
      m.querySelector("#daT").oninput = () => (modalDirty = true);
      m.querySelector("#daS").onclick = (e) => saving(e.target, async () => {
        const txt = (val(m, "daT") || "").trim(), day = wantDay ? val(m, "daD") : d;
        if (!txt) throw new Error(en ? "Write what you'd like." : "Escribe qué quieres.");
        if (!day) throw new Error(en ? "Pick a day." : "Escoge un día.");
        const r = await sb.from("day_items").insert({ project_id: S.project.id, day, kind: "request", title: txt.slice(0, 500), status: "asked", want_day: !!wantDay, created_by: S.email }).select("id").single();
        if (r.error) throw r.error;
        if (r.data) dpTranslate(r.data.id, txt);
        closeModal(true); toast("✓ " + (en ? "Sent to the project lead" : "Enviado al encargado")); S.planDay = day; loadAll();
      });
    });
  }
  async function dayReq(id, to) {
    const en = L() === "en", x = (S.D.dayItems || []).find((y) => y.id === id); if (!x) return;
    if (to === "other_day") {
      openModal(en ? "Another day" : "Otro día", `<span class="small">${esc(dpTitle(x))}</span><label class="f">${en ? "Your answer (the family sees it)" : "Tu respuesta (la familia la ve)"}<textarea class="in grow" id="drR" rows="3" placeholder="${en ? "e.g. Tuesday works better" : "p. ej. El martes es mejor"}"></textarea></label><button class="btn primary" id="drS">${t("save")}</button>`, (m) => {
        m.querySelector("#drR").oninput = () => (modalDirty = true);
        m.querySelector("#drS").onclick = (e) => saving(e.target, async () => { const r = await sb.from("day_items").update({ status: "other_day", reply: (val(m, "drR") || "").slice(0, 300) || null, updated_at: new Date().toISOString() }).eq("id", id); if (r.error) throw r.error; closeModal(true); toast("✓ " + t("saved")); loadAll(); });
      });
      return;
    }
    if (to === "added") {
      const w = await sb.from("day_items").insert({ project_id: S.project.id, day: x.day, kind: "work", title: x.title, tr: x.tr || null, status: "open" }).select("id").single();
      if (w.error) { toast(t("not_saved"), true); return; }
      const r = await sb.from("day_items").update({ status: "added", added_item_id: w.data && w.data.id, updated_at: new Date().toISOString() }).eq("id", id);
      if (r.error) { toast(t("not_saved"), true); return; }
      if (x.want_day && !dpPlan(x.day)) await sb.from("day_plans").insert({ project_id: S.project.id, day: x.day });
    } else { const r = await sb.from("day_items").update({ status: to, updated_at: new Date().toISOString() }).eq("id", id); if (r.error) { toast(t("not_saved"), true); return; } }
    toast("✓ " + t("saved")); loadAll();
  }
  async function dayToggle(id) {
    const x = (S.D.dayItems || []).find((y) => y.id === id); if (!x || !isTeam()) return;
    const done = x.status !== "done";
    Object.assign(x, { status: done ? "done" : "open", done_at: done ? new Date().toISOString() : null, done_by: done ? S.email : null }); render();
    const r = await sb.from("day_items").update({ status: x.status, done_at: x.done_at, done_by: x.done_by, updated_at: new Date().toISOString() }).eq("id", id);
    if (r.error) { toast(t("not_saved"), true); loadAll(); }
  }
  // Log today: what was checked off today on lines tied to the estimate.
  const dayPrefill = (d) => { const out = {}; dpWork(d).filter((x) => x.status === "done" && x.line_id && x.qty).forEach((x) => (out[x.line_id] = (out[x.line_id] || 0) + Number(x.qty))); return out; };

  function viewSchedule() {
    const days = weekDays();
    const nav = `<div class="rowh" style="align-items:center"><button class="iconbtn" data-act="wk" data-d="-7" aria-label="Previous week">${ic("back", 20, 2)}</button>
      <b>${esc(fDate(days[0], { month: "short", day: "numeric" }))} – ${esc(fDate(days[6], { month: "short", day: "numeric" }))}</b>
      <button class="iconbtn" data-act="wk" data-d="7" aria-label="Next week">${ic("fwd", 20, 2)}</button></div>`;
    const toggle = `<div class="rowh"><div class="seg" role="group" aria-label="View"><button data-act="sv" data-v="list" aria-pressed="${S.schedView === "list"}">${t("list")}</button><button data-act="sv" data-v="timeline" aria-pressed="${S.schedView === "timeline"}">${t("timeline")}</button></div>
      ${isTeam() ? `<span class="row" style="gap:6px">${S.schedView !== "timeline" ? `<button class="btn small ghost" data-act="sched-sel">${S.schedSel ? (L() === "en" ? "Done" : "Listo") : (L() === "en" ? "Remove…" : "Quitar…")}</button>` : ""}<button class="btn small primary" data-act="add-activity">${t("add_activity")}</button></span>` : ""}</div>`;
    let content, removedN = 0;
    if (S.schedView === "timeline") {
      const acts = S.D.activities.filter((a) => a.end_date >= days[0] && a.start_date <= days[6]);
      content = `<section class="card" style="padding:12px">${acts.length ? timelineGrid(days, acts) : `<div class="empty">${t("none_scheduled")}</div>`}</section>
        <div class="small">${L() === "en" ? "Solid = confirmed · Dashed or ? = pending · ! = waiting on material · ✓ = complete · Blue day = today" : "Sólido = confirmado · Punteado o ? = pendiente · ! = esperando material · ✓ = terminado"}</div>`;
    } else {
      const all = visitRows().filter((r) => r.cur.visit_date >= days[0] && r.cur.visit_date <= addDays(days[0], 13));
      const removed = all.filter((r) => r.v.crew_status === "canceled"); removedN = removed.length;
      const rows = all.filter((r) => S.showRemoved || r.v.crew_status !== "canceled").sort((a, b) => (a.cur.visit_date + (a.cur.arrive_from || "")).localeCompare(b.cur.visit_date + (b.cur.arrive_from || "")));
      const byDay = {};
      rows.forEach((r) => (byDay[r.cur.visit_date] = byDay[r.cur.visit_date] || []).push(r));
      content = Object.keys(byDay).length ? Object.keys(byDay).map((d) => `<section class="card"><h2>${esc(fDate(d, { weekday: "long", month: "short", day: "numeric" }))}</h2><div class="list">${byDay[d].map((r) => {
        const acc = accessState(r);
        const sel = S.schedSel && r.v.crew_status !== "canceled", on = sel && (S.schedPick || []).includes(r.v.id);
        return `<button class="item${on ? " picked" : ""}" ${sel ? `data-act="sched-pick" data-id="${r.v.id}" aria-pressed="${on}"` : `data-go="visit/${r.v.id}"`}>${sel ? `<span class="pickbox" aria-hidden="true">${on ? "✓" : ""}</span>` : ""}<div class="grow"><span class="ttl">${esc(actLabel(r.act))}</span><span class="small">${r.cur.work_until ? (L() === "en" ? "Crew " : "Equipo ") : ""}${esc(crewHrs(r.cur))}${r.cur.room_ids.length ? " · " + esc(roomsText(r.cur.room_ids)) : ""}${r.act && r.act.done_by && r.act.done_by !== "crew" ? " · " + esc(r.act.done_by) : ""}</span>${isTeam() && r.v.crew_status !== "canceled" ? jcChips(r.v.id) : ""}</div>
          ${r.v.crew_status === "canceled" ? `<span class="chip c-err">✕ ${L() === "en" ? "Removed" : "Quitado"}</span>` : acc.state === "needed" ? `<span class="chip c-warn">! ${t("access")}</span>` : acc.state === "confirmed" ? `<span class="chip c-ok">✓</span>` : acc.state === "suggested" ? `<span class="chip c-warn">↻</span>` : ""}</button>`;
      }).join("")}</div></section>`).join("") : `<section class="card"><div class="empty">${t("none_scheduled")}</div></section>`;
    }
    const plan = dpOn() && !isSub() ? dayStrip(days) + dayPlanCard(days.includes(S.planDay) ? S.planDay : (days.includes(today()) ? today() : days[0])) : "";
    const en2 = L() === "en", nPick = (S.schedPick || []).length;
    const selBar = S.schedSel && isTeam() ? `<section class="card focal selbar"><b>${nPick ? (en2 ? `${nPick} ${nPick === 1 ? "day" : "days"} picked` : `${nPick} ${nPick === 1 ? "día" : "días"}`) : (en2 ? "Tap the days to remove" : "Toca los días que quieres quitar")}</b>
      <div class="row" style="gap:8px"><button class="btn red grow" data-act="sched-remove" ${nPick ? "" : "disabled"}>${en2 ? "Remove from the schedule" : "Quitar de la agenda"}</button><button class="btn ghost grow" data-act="sched-sel">${en2 ? "Cancel" : "Cancelar"}</button></div>
      <span class="small">${en2 ? "They come off the schedule for everyone and the crew is told. Nothing is deleted; they stay in the history. To remove a whole job item and all its days, open it and tap Remove this work." : "Salen de la agenda para todos y se avisa al equipo. No se borra nada. Para quitar un trabajo completo, ábrelo y toca Quitar este trabajo."}</span></section>` : "";
    const showRm = isTeam() && removedN && S.schedView !== "timeline" ? `<button class="btn ghost small" data-act="sched-showrm" style="align-self:center">${S.showRemoved ? (en2 ? "Hide removed days" : "Ocultar días quitados") : (en2 ? `Show removed days (${removedN})` : `Ver días quitados (${removedN})`)}</button>` : "";
    return toggle + selBar + nav + plan + (isFamily() ? "" : flagsCard(3)) + content + showRm + (canDecide() ? `<button class="btn ghost" data-act="block">${t("add_unavailable")}</button>` : "") +
      `<button class="btn ghost" data-go="print/schedule">${L() === "en" ? "Export PDF (2-week schedule)" : "Exportar PDF (2 semanas)"}</button>`;
  }

  /* --------------------------- Visit page */
  function pageVisit() {
    const v = S.D.visits.find((x) => x.id === S.page.id);
    if (!v) return `<section class="card"><div class="empty">${L() === "en" ? "This visit isn't available." : "Esta visita no está disponible."}</div></section>`;
    const row = { v, cur: curVersion(v), act: S.D.activities.find((a) => a.id === v.activity_id) };
    if (!row.cur) return "";
    const acc = accessState(row);
    const prev = S.D.versions.filter((x) => x.visit_id === v.id && x.version < v.current_version).slice(-1)[0];
    const banner = row.cur.version > 1 ? `<section class="card" style="background:var(--warnbg);border-color:var(--warnbg)"><b style="color:var(--warn)">${t("updated_by")} ${esc(first(row.cur.created_by))} · ${esc(fAgo(row.cur.created_at))}${row.cur.agreed_by_phone ? " · " + t("by_phone") : ""}</b>
      <span style="color:var(--warn);font-size:13px">${esc(recText("visit_version", row.cur.id, "change_note", row.cur.change_note))}${prev ? ` (${L() === "en" ? "was" : "antes"} ${esc(fDate(prev.visit_date))} ${esc(fWin(prev.arrive_from, prev.arrive_to))})` : ""}</span></section>` : "";
    const crewTxt = { scheduled: t("crew_scheduled"), on_the_way: t("on_the_way"), late: t("running_late") + (v.eta ? " · " + v.eta : ""), arrived: t("arrived"), done: t("done_today"), canceled: L() === "en" ? "Canceled" : "Cancelado" }[v.crew_status];
    const accTxt = acc.state === "na" ? (L() === "en" ? "Not needed" : "No se necesita") : acc.state === "needed" ? "! " + t("access_needed") : acc.state === "confirmed" ? "✓ " + first(acc.by) : "↻ " + first(acc.by) + ": " + (acc.r.suggested_date ? fDate(acc.r.suggested_date) + " " : "") + fWin(acc.r.suggested_from, acc.r.suggested_to);
    const thread = S.D.threads.find((x) => x.kind === "visit" && x.ref_id === v.id);
    const tmsgs = thread ? S.D.messages.filter((m) => m.thread_id === thread.id) : [];
    const history = acc.history && acc.history.length > 1 ? `<div class="small">${acc.history.map((r) => `${esc(first(r.email))}: ${r.response === "confirmed" ? (L() === "en" ? "confirmed" : "confirmó") : (L() === "en" ? "suggested another time" : "sugirió otra hora")} ${esc(fAgo(r.created_at))}`).join(" → ")}</div>` : "";
    return `${banner}
      <section class="card"><div class="big" style="font-family:var(--head);font-size:22px;font-weight:700">${esc(fDate(row.cur.visit_date, { weekday: "long", month: "short", day: "numeric" }))}</div>
        <div>${t("crew_arrives")} ${esc(fWin(row.cur.arrive_from, row.cur.arrive_to))}</div>
        <div class="muted">${row.cur.work_until ? t("work_until") + " " + esc(fTime(row.cur.work_until)) : ""}${row.act && row.act.done_by ? " · " + t("done_by") + ": " + esc(row.act.done_by === "crew" ? (L() === "en" ? "Project lead's crew" : "Equipo del encargado") : row.act.done_by) : ""}</div>
        ${scopeText(row.act) ? `<div class="small" style="color:var(--ink)"><b>${L() === "en" ? "Includes:" : "Incluye:"}</b> ${esc(scopeText(row.act))}</div>` : ""}
        <div class="grid2"><div class="chip ${v.crew_status === "late" ? "c-warn" : v.crew_status === "canceled" ? "c-err" : "c-ok"}" style="flex-direction:column;align-items:flex-start;border-radius:10px;padding:10px;white-space:normal"><span style="font-size:11px">${t("crew")}</span><span style="font-size:14px">${esc(crewTxt)}</span></div>
        <div class="chip ${acc.state === "confirmed" ? "c-ok" : acc.state === "na" ? "c-mute" : "c-warn"}" style="flex-direction:column;align-items:flex-start;border-radius:10px;padding:10px;white-space:normal"><span style="font-size:11px">${t("access")}</span><span style="font-size:14px">${esc(accTxt)}</span></div></div>${history}</section>
      <section class="card"><h2>${t("rooms_affected")}</h2><div class="list">${row.cur.room_ids.map((id) => `<div class="item"><div class="grow">${esc(roomName(id))}</div></div>`).join("") || `<div class="empty">—</div>`}</div>
        ${row.cur.prep ? `<div class="muted" style="color:var(--ink)"><b>${t("prep")}:</b> ${esc(recText("visit_version", row.cur.id, "prep", row.cur.prep))}</div>${seeOrig([[recText("visit_version", row.cur.id, "prep", row.cur.prep), row.cur.prep], [recText("visit_version", row.cur.id, "change_note", row.cur.change_note), row.cur.change_note]])}` : ""}
        ${row.cur.shutoff ? `<div class="chip c-warn">${row.cur.shutoff === "water" ? t("water") : t("power")} ${L() === "en" ? "off during work hours" : "cortada durante el trabajo"}</div>` : ""}</section>
      ${canDecide() && !isTeam() && acc.state !== "na" && acc.state !== "confirmed" ? `<div style="display:flex;flex-direction:column;gap:8px">
        <button class="btn primary" data-act="confirm" data-id="${v.id}" data-ver="${v.current_version}">${t("confirm_for")} ${esc(fWin(row.cur.arrive_from, row.cur.arrive_to))}</button>
        <button class="btn ghost" data-act="suggest" data-id="${v.id}" data-ver="${v.current_version}">${t("suggest_time")}</button>
        <div class="small" style="text-align:center">${t("decision_note")}</div></div>` : ""}
      ${canDecide() && !isTeam() && acc.state === "confirmed" ? `<button class="btn ghost" data-act="suggest" data-id="${v.id}" data-ver="${v.current_version}">${t("suggest_time")}</button>` : ""}
      ${isTeam() ? `<div class="row"><button class="btn primary" data-act="edit-visit" data-id="${v.id}">${L() === "en" ? "Change visit" : "Cambiar visita"}</button><button class="btn ghost" data-act="activity" data-id="${row.act ? row.act.id : ""}">${L() === "en" ? "Work item" : "Trabajo"}</button></div>` : ""}
      ${photoCard("visit", v.id, L() === "en" ? "Photos from this visit" : "Fotos de esta visita")}
      ${isSub() ? `<button class="btn ghost" data-act="open-thread" data-kind="crew" data-ref="${row.act ? row.act.id : ""}">${L() === "en" ? "Chat with the team" : "Chat con el equipo"}</button>` : `<section class="card"><div class="rowh"><h2>${L() === "en" ? "Visit thread" : "Chat de la visita"}</h2><span class="small">${tmsgs.length}</span></div>
        ${tmsgs.slice(-2).map((m) => `<div style="font-size:14px"><b>${esc(first(m.author_email))}:</b> ${esc(msgText(m).slice(0, 140))}</div>`).join("")}
        <button class="btn small ghost" data-act="open-thread" data-kind="visit" data-ref="${v.id}">${L() === "en" ? "Open thread" : "Abrir chat"}</button></section>`}`;
  }

  /* --------------------------- Rooms */
  const ROOM_TYPES = {
    kitchen: '<rect x="4" y="14" width="24" height="12" rx="1"/><path d="M4 18h24M10 14V8h12v6M9 22h2M21 22h2"/>',
    bathroom: '<path d="M4 17h24v3a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z"/><path d="M8 17V7a2 2 0 0 1 4 0M10 26l-1 3M22 26l1 3"/>',
    bedroom: '<path d="M4 24V10M4 18h24v6M28 18v-3a3 3 0 0 0-3-3H14v6"/><rect x="7" y="13" width="5" height="4" rx="1"/>',
    living: '<path d="M6 22v-6a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v6M4 18h24v5H4zM7 23v3M25 23v3"/>',
    hallway: '<path d="M10 4l-4 24M22 4l4 24M9 10h14M8 17h16M7 24h18"/>',
    stairs: '<path d="M4 27h6v-6h6v-6h6V9h6V4"/>',
    laundry: '<rect x="7" y="4" width="18" height="24" rx="2"/><circle cx="16" cy="17" r="6"/><path d="M11 8h2"/>',
    exterior: '<path d="M4 15l12-10 12 10M7 13v14h18V13M13 27v-7h6v7"/>',
    yard: '<path d="M15 28c0-6 .5-12 2-18"/><path d="M17 10c-2-3-6-4-10-2 3 0 6 1 8 3M17 10c1-3 5-5 9-4-3 1-6 2-7 5M17 10c3-1 7 0 9 4-3-2-6-2-8-1M17 10c-3 0-6 2-7 6 2-3 5-4 7-4"/><path d="M5 28h22"/>',
    other: '<path d="M16 8v16M8 16h16"/>',
  };
  const roomIcon = (k, s = 30) => `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" stroke="#214B66" stroke-width="1.6" aria-hidden="true">${ROOM_TYPES[k] || ROOM_TYPES.other}</svg>`;
  const WORK = ["paint", "flooring", "fixtures", "lighting", "tile", "drywall", "plumbing", "electrical"];
  const workLabel = (w) => ({ en: { paint: "Paint", flooring: "Flooring", fixtures: "Fixtures", lighting: "Lighting", tile: "Tile", drywall: "Drywall", plumbing: "Plumbing", electrical: "Electrical", demo: "Demo", other: "Other" }, "es-MX-SON": { paint: "Pintura", flooring: "Piso", fixtures: "Muebles de baño", lighting: "Luminarias", tile: "Azulejo", drywall: "Tablaroca", plumbing: "Plomería", electrical: "Eléctrico", demo: "Demolición", other: "Otro" } }[L()][w] || w);
  function viewRooms() {
    return wishlistCard() + viewRoomsList();
  }
  function viewRoomsList() {
    const list = S.D.rooms.map((r) => {
      const acts = S.D.activities.filter((a) => (a.room_ids || []).includes(r.id));
      const done = acts.length ? Math.round(acts.reduce((s, a) => s + (a.status === "complete" ? 100 : a.progress || 0), 0) / acts.length) : 0;
      const pick = isSub() ? 0 : S.D.selections.filter((x) => x.room_id === r.id && !x.chosen_option && !x.archived_at).length;
      return `<button class="item" data-go="room/${r.id}">${roomIcon(r.type, 28)}<div class="grow"><span class="ttl">${esc(r.name)}${pick ? ` <span class="chip c-warn">! ${pick} ${L() === "en" ? "to choose" : (pick === 1 ? "por elegir" : "por elegir")}</span>` : ""}</span><span class="small">${esc((r.work_types || []).map(workLabel).join(" · "))}</span></div><span class="chip ${done === 100 ? "c-ok" : "c-mute"}">${done}%</span></button>`;
    }).join("");
    return `<div class="rowh"><h2 style="font-size:17px">${t("rooms")}</h2>${canDecide() ? `<button class="btn small primary" data-act="add-room">+ ${t("add_room")}</button>` : ""}</div>
      <section class="card"><div class="list">${list || `<div class="empty">${L() === "en" ? "No rooms yet." : "Todavía no hay cuartos."}</div>`}</div></section>${punchCard()}`;
  }
  /* --------------------------- Finish decisions */
  const selOptions = (sel) => ((S.D.selVersions.find((v) => v.selection_id === sel.id && v.version === sel.current_version) || {}).options || []);
  function selectionsCard(roomId) {
    const list = S.D.selections.filter((x) => x.room_id === roomId);
    return `<section class="card"><div class="rowh"><h2>${L() === "en" ? "Finish decisions" : "Decisiones de acabados"}</h2>${isTeam() ? `<button class="btn small ghost" data-act="add-sel" data-id="${roomId}">+ ${t("add")}</button>` : ""}</div>
      <div class="list">${list.map((x) => { const o = selOptions(x).find((k) => k.key === x.chosen_option);
        const st = x.order_status ? `<span class="chip c-ok">${esc({ ordered: L() === "en" ? "Ordered" : "Pedido", received: L() === "en" ? "Received" : "Llegó", installed: L() === "en" ? "Installed" : "Instalado" }[x.order_status])}</span>` : o ? `<span class="chip c-info">✓ ${L() === "en" ? "Selected" : "Elegido"}</span>` : `<span class="chip c-warn">! ${L() === "en" ? "Choose" : "Elegir"}</span>`;
        return `<button class="item" data-act="sel" data-id="${x.id}"><div class="grow"><span class="ttl">${esc(x.title)}</span><span class="small">${o ? esc(o.name) + " · " : ""}${x.need_by ? (L() === "en" ? "Needed by " : "Se necesita el ") + esc(fDate(x.need_by)) : ""}</span></div>${st}</button>`; }).join("") || `<div class="empty">—</div>`}</div></section>`;
  }
  function modalSelection(sel) {
    const opts = selOptions(sel); const en = L() === "en";
    const picked = sel.chosen_option;
    const html = `<div class="small">${sel.need_by ? (en ? "Needed by " : "Se necesita el ") + esc(fDate(sel.need_by)) : ""}${sel.lead_days ? " · " + sel.lead_days + (en ? " days to arrive" : " días de entrega") : ""}${sel.buyer ? " · " + (en ? "Bought by " : "Compra: ") + esc(sel.buyer === "family" ? (en ? "the family" : "la familia") : (en ? "the project lead" : "el encargado")) : ""} · v${sel.current_version}</div>
      ${opts.map((o) => `<div class="card" style="gap:6px;${picked === o.key ? "border:2px solid var(--primary)" : ""}">${o.attachment_id ? `<img src="${fileUrl(o.attachment_id)}" alt="${esc(o.name)}" loading="lazy" data-act="view-photo" data-id="${esc(o.attachment_id)}" style="width:100%;max-height:220px;object-fit:cover;border-radius:10px;cursor:pointer">` : ""}<b>${picked === o.key ? "✓ " : ""}${esc(o.name)}</b>
        <span class="small">${o.price_delta_cents ? "+" + fMoney(o.price_delta_cents) : (en ? "No extra cost" : "Sin costo extra")}${o.days_delta ? " · +" + o.days_delta + (en ? " days" : " días") : ""}${o.link ? ` · <a href="${esc(/^https?:\/\//.test(o.link) ? o.link : "#")}" target="_blank" rel="noopener noreferrer">${en ? "Product link" : "Ver producto"}</a>` : ""}</span>
        ${canDecide() && !isTeam() && picked !== o.key ? `<button class="btn small primary" data-pick="${esc(o.key)}" style="align-self:flex-start">${en ? "Choose this" : "Elegir"}</button>` : ""}</div>`).join("") || `<div class="empty">${en ? "Options coming soon." : "Pronto habrá opciones."}</div>`}
      ${canDecide() && !isTeam() ? `<div class="small">${t("decision_note")} ${en ? "A price difference becomes part of the job once you choose." : ""}</div>` : ""}
      ${(() => { const o = picked && opts.find((k) => k.key === picked); if (!o || !o.price_delta_cents || !agrReady()) return ""; const ag = choiceAgreement(sel);
        if (ag) return `<div class="row" style="align-items:center">${agrChip(ag)}<button class="btn small ${waitingOnMe(ag) ? "primary" : "ghost"}" data-act="${ag.status === "draft" && isTeam() ? "agreement-send" : "agreement"}" data-id="${ag.id}">A-${ag.number}</button></div>`;
        return isTeam() ? `<button class="btn primary" id="makeAg">${en ? "Make the agreement to sign (price changes)" : "Hacer el acuerdo para firmar (cambia el precio)"}</button>` : `<div class="small">${en ? "This changes the price, so the project lead will send it for your signature." : "Cambia el precio; el encargado lo mandará para firmar."}</div>`; })()}
      ${isTeam() ? `<label class="f">${en ? "Order status" : "Estado del pedido"}<select class="in" id="oSt"><option value="">${t("none")}</option>${["ordered", "received", "installed"].map((k) => `<option value="${k}" ${sel.order_status === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>
        <div class="row"><button class="btn primary" id="saveSt">${t("save")}</button><button class="btn ghost" id="newVer">${en ? "Change options" : "Cambiar opciones"}</button></div>` : ""}
      <button class="btn ghost" data-thread="1">${en ? "Ask about this" : "Preguntar"}</button>`;
    openModal(sel.title, html, (m) => {
      const mk = m.querySelector("#makeAg"); if (mk) mk.onclick = (e) => { e.target.disabled = true; closeModal(true); makeChoiceAgreement(sel).catch((err) => { console.warn(err); toast(t("not_saved")); }); };
      m.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => saving(b, async () => {
        const o = opts.find((k) => k.key === b.dataset.pick);
        const summary = `${sel.title} v${sel.current_version}: ${o.name}${o.price_delta_cents ? " +" + fMoney(o.price_delta_cents) : ""}${o.days_delta ? " +" + o.days_delta + " days" : ""}`;
        const r = await sb.rpc("choose_option", { p_selection: sel.id, p_version: sel.current_version, p_option: o.key, p_summary: summary, p_device: navigator.userAgent.slice(0, 180) });
        if (r.error) throw r.error; notify("selection_chosen", sel.id);
      })));
      const ss = m.querySelector("#saveSt"); if (ss) ss.onclick = (e) => saving(e.target, async () => { const r = await sb.from("selections").update({ order_status: val(m, "oSt") || null }).eq("id", sel.id); if (r.error) throw r.error; });
      const nv = m.querySelector("#newVer"); if (nv) nv.onclick = () => { closeModal(true); modalAddSelection(sel.room_id, sel); };
      m.querySelector("[data-thread]").onclick = async () => { closeModal(true); const th = await threadFor("room", sel.room_id); if (th) go("chat/" + th.id); };
    });
  }
  function modalAddSelection(roomId, sel) {
    const en = L() === "en"; const prev = sel ? selOptions(sel) : [];
    const optRow = (o, i) => `<div class="card orow" style="padding:10px;gap:6px"><b>${en ? "Option" : "Opción"} ${i + 1}</b><input class="in on" placeholder="${en ? "Name (e.g. White subway tile)" : "Nombre"}" value="${esc(o.name || "")}">
      <div class="grid2"><input class="in op" inputmode="decimal" placeholder="${en ? "+ $ (blank = no extra)" : "+ $"}" value="${o.price_delta_cents ? (o.price_delta_cents / 100).toFixed(2) : ""}"><input class="in od" type="number" placeholder="${en ? "+ days" : "+ días"}" value="${o.days_delta || ""}"></div>
      <input class="in ol" placeholder="${en ? "Product link (optional)" : "Enlace (opcional)"}" value="${esc(o.link || "")}">
      <label class="f" style="font-size:13px">${o.attachment_id ? (en ? "Photo saved. Pick a new one to replace it." : "Foto guardada. Elige otra para cambiarla.") : (en ? "Photo (optional)" : "Foto (opcional)")}<input class="in oph" type="file" accept="image/*" data-att="${esc(o.attachment_id || "")}"></label></div>`;
    const html = (sel ? "" : `<label class="f">${t("title")}<textarea class="in grow oneline" id="sTitle" rows="1" placeholder="${en ? "Guest bath tile" : "Azulejo del baño"}"></textarea></label>
      <div class="grid2"><label class="f">${en ? "Needed by" : "Se necesita el"}<input class="in" type="date" id="sNeed"></label><label class="f">${en ? "Days to arrive" : "Días de entrega"}<input class="in" type="number" id="sLead" min="0"></label></div>
      <label class="f">${en ? "Who buys it" : "Quién compra"}<select class="in" id="sBuyer"><option value="lead">${en ? "The project lead" : "El encargado"}</option><option value="family">${en ? "The family" : "La familia"}</option></select></label>`) +
      `<div id="oRows" style="display:flex;flex-direction:column;gap:8px">${(prev.length ? prev : [{}, {}]).map(optRow).join("")}</div>
      <button class="btn small ghost" id="addOpt">+ ${en ? "Add option" : "Agregar opción"}</button>
      ${sel ? `<label class="f">${t("change_note")}<textarea class="in grow" id="sNote" rows="3"></textarea></label><div class="small">${en ? "Publishing new options clears the earlier choice. It stays in the approval record." : "Las nuevas opciones borran la elección anterior (queda en el registro)."}</div>` : ""}
      <button class="btn primary" id="save">${t("publish")}</button>`;
    openModal(sel ? sel.title : (en ? "New finish decision" : "Nueva decisión"), html, (m) => {
      m.querySelector("#addOpt").onclick = () => { const n = m.querySelectorAll(".orow").length; if (n >= 6) return; const d = document.createElement("div"); d.innerHTML = optRow({}, n); m.querySelector("#oRows").appendChild(d.firstElementChild); };
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const rows = [...m.querySelectorAll(".orow")];
        const options = rows.map((el, i) => ({ key: String.fromCharCode(97 + i), name: el.querySelector(".on").value.trim(), price_delta_cents: el.querySelector(".op").value ? toCents(el.querySelector(".op").value) : 0, days_delta: Number(el.querySelector(".od").value) || 0, link: el.querySelector(".ol").value.trim() || null, attachment_id: el.querySelector(".oph").dataset.att || null, _f: (el.querySelector(".oph").files || [])[0] || null })).filter((o) => o.name);
        if (!options.length) throw new Error(en ? "Add at least one option." : "Agrega al menos una opción.");
        let id = sel && sel.id;
        if (!id) { const r = await sb.from("selections").insert({ project_id: S.project.id, room_id: roomId, title: val(m, "sTitle") || "Decision", need_by: val(m, "sNeed") || null, lead_days: Number(val(m, "sLead")) || null, buyer: val(m, "sBuyer") }).select().single(); if (r.error) throw r.error; id = r.data.id; }
        for (const o of options) { if (o._f) { const ids = await uploadPhotos([o._f], "selection", id); if (ids[0]) o.attachment_id = ids[0]; } delete o._f; }
        const p = await sb.rpc("publish_selection_version", { p_selection: id, p_options: options, p_note: sel ? val(m, "sNote") || null : null }); if (p.error) throw p.error;
        notify("selection_ready", id);
      });
    });
  }
  /* --------------------------- Punch list */
  function punchCard() {
    const en = L() === "en"; const items = S.D.punch;
    if (!items.length && !canDecide()) return "";
    return `<section class="card"><div class="rowh"><h2>${en ? "Punch list" : "Lista de pendientes"}</h2>${canDecide() ? `<button class="btn small ghost" data-act="add-punch">+ ${t("add")}</button>` : ""}</div>
      <div class="list">${items.map((x) => `<button class="item" data-act="punch" data-id="${x.id}"><div class="grow"><span class="ttl">${esc(x.title)}</span><span class="small">${x.room_id ? esc(roomName(x.room_id)) + " · " : ""}${x.owner_email ? esc(first(x.owner_email)) : ""}${x.due_on ? " · " + esc(fDate(x.due_on)) : ""}</span></div><span class="chip ${x.status === "resolved" ? "c-ok" : x.status === "reopened" ? "c-err" : "c-warn"}">${x.status === "resolved" ? "✓ " + (en ? "Resolved" : "Resuelto") : x.status === "reopened" ? (en ? "Reopened" : "Reabierto") : (en ? "Open" : "Abierto")}</span></button>`).join("") || `<div class="empty">${en ? "Nothing on the punch list." : "Nada pendiente."}</div>`}</div></section>`;
  }
  function modalPunch(x) {
    const en = L() === "en";
    if (x) {
      const proof = x.proof_attachment ? `<img src="${fileUrl(x.proof_attachment)}" alt="" style="max-width:100%;border-radius:12px">` : "";
      openModal(x.title, `<div class="small">${x.room_id ? esc(roomName(x.room_id)) + " · " : ""}${x.owner_email ? esc(nameOf(x.owner_email)) : ""}${x.resolved_by ? " · " + (en ? "Resolved by " : "Resuelto por ") + esc(first(x.resolved_by)) : ""}</div>${thumbs(photosOf("punch", x.id).filter((p) => p.id !== x.proof_attachment))}${proof}
        ${S.role !== "viewer" ? `<button class="btn small ghost" data-act="add-photo" data-pk="punch" data-id="${x.id}" style="align-self:flex-start">+ ${t("photo")}</button>` : ""}
        ${x.status !== "resolved" ? `<button class="btn primary" id="res">${en ? "Mark resolved (add a photo)" : "Marcar resuelto (con foto)"}</button>` : `<button class="btn ghost" id="reopen">${en ? "Reopen" : "Reabrir"}</button>`}`, (m) => {
        const r = m.querySelector("#res"); if (r) r.onclick = () => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.onchange = () => saving(r, async () => { const f = i.files[0]; let att = null; if (f) att = await uploadBlob(await shrink(f), { name: "proof.jpg", kind: "photo", client_id: uid(), parent_kind: "punch", parent_id: x.id }); const u = await sb.from("punch_items").update({ status: "resolved", resolved_by: S.email, resolved_at: new Date().toISOString(), proof_attachment: att ? att.id : null }).eq("id", x.id); if (u.error) throw u.error; }); i.click(); };
        const ro = m.querySelector("#reopen"); if (ro) ro.onclick = (e) => saving(e.target, async () => { const u = await sb.from("punch_items").update({ status: "reopened" }).eq("id", x.id); if (u.error) throw u.error; notify("punch_reopened", x.id); });
      });
      return;
    }
    const people = S.D.members.filter((p) => p.role !== "viewer");
    openModal(en ? "Add punch item" : "Agregar pendiente", `<label class="f">${t("title")}<textarea class="in grow oneline" id="pT" rows="1" placeholder="${en ? "Touch up paint by the window" : "Retocar pintura junto a la ventana"}"></textarea></label>
      <label class="f">${t("room")}<select class="in" id="pR"><option value="">—</option>${S.D.rooms.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select></label>
      <div class="grid2"><label class="f">${t("assign_to")}<select class="in" id="pO">${people.map((p) => `<option value="${esc(p.email)}" ${p.role === "lead" ? "selected" : ""}>${esc(p.name || p.email)}</option>`).join("")}</select></label><label class="f">${t("due")}<input class="in" type="date" id="pD"></label></div>
      <label class="f">${en ? "Photo (optional)" : "Foto (opcional)"}<input class="in" type="file" id="pPh" accept="image/*" multiple></label>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => { const r = await sb.from("punch_items").insert({ project_id: S.project.id, title: val(m, "pT"), room_id: val(m, "pR") || null, owner_email: val(m, "pO"), due_on: val(m, "pD") || null }).select().single(); if (r.error) throw r.error;
        const ph = [...(m.querySelector("#pPh").files || [])]; if (ph.length) await uploadPhotos(ph, "punch", r.data.id); });
    });
  }
  // Ramon's visit notes and change orders in the reader's language (original kept and one tap away).
  function recText(kind, id, f, orig) {
    orig = orig || "";
    const r = (S.D.recTr || []).find((x) => x.kind === kind && x.record_id === id);
    const mine = r && r[L() === "en" ? "en" : "es"] && r[L() === "en" ? "en" : "es"][f];
    if (!orig || !mine || !r.original || r.original[f] !== orig || mine.trim().toLowerCase() === orig.trim().toLowerCase()) return orig;
    return mine;
  }
  const seeOrig = (pairs) => { const diff = pairs.filter(([shown, orig]) => orig && shown !== orig); return diff.length ? `<details class="small"><summary>${L() === "en" ? "Translated · see original" : "Traducido · ver original"}</summary><div style="white-space:pre-wrap;margin-top:6px">${esc(diff.map((p) => p[1]).join("\n\n"))}</div></details>` : ""; };
  async function translateNow(body) { try { await Promise.race([api("translate", body), new Promise((r) => setTimeout(r, 12000))]); } catch (e) {} }
  function itemText(x, f) {
    const orig = x[f] || "", tr = x.translations, mine = tr && tr[L()] && tr[L()][f];
    if (!orig || !mine || !tr.of || tr.of[f] !== orig || mine.trim().toLowerCase() === orig.trim().toLowerCase()) return orig;
    return mine;
  }
  const isTr = (x, f) => itemText(x, f) !== (x[f] || "");
  const trItem = (id) => api("translate", { room_item_id: id }).then(() => loadAll()).catch(() => {});
  const ITEM_ST = { open: ["c-warn", "Waiting for the project lead", "Esperando al encargado"], scheduled: ["c-info", "On the schedule", "En la agenda"], done: ["c-ok", "✓ Done", "✓ Hecho"], not_doing: ["c-mute", "Not doing", "No se hará"] };
  // Updates: Ramon explains in plain words what the crew is doing. Saved in the room's chat (one record), translated, shown up top.
  // Self-repair: any message still missing its translation after a minute gets translated again (once per message per session).
  const trRetried = new Set();
  function retryMissingTranslations() {
    const now = Date.now();
    (S.D.messages || []).filter((m) => m.body && m.kind !== "quick" && m.kind !== "approval" && (!m.translations || !m.translations.en || !m.translations["es-MX-SON"]) && now - new Date(m.created_at).getTime() > 60000 && now - new Date(m.created_at).getTime() < 14 * 864e5 && !trRetried.has(m.id))
      .slice(0, 5).forEach((m) => { trRetried.add(m.id); api("translate", { message_id: m.id }).then((r) => { if (r && r.ok && !r.skipped) loadAll(); }).catch(() => {}); });
  }
  function updatesFor(roomId) {
    const ths = S.D.threads.filter((x) => roomId ? x.kind === "room" && x.ref_id === roomId : x.kind === "room" || x.kind === "general");
    const ids = new Set(ths.map((x) => x.id));
    return S.D.messages.filter((m) => ids.has(m.thread_id) && m.meta && m.meta.update).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  function updatesCard(r) {
    const en = L() === "en", list = updatesFor(r ? r.id : null).slice(0, r ? 5 : 4);
    const roomOf = (m) => { const th = S.D.threads.find((x) => x.id === m.thread_id); const rm = th && S.D.rooms.find((x) => x.id === th.ref_id); return rm ? rm.name : ""; };
    return `<section class="card"><div class="rowh"><h2>${en ? (r ? "Updates" : isFamily() ? "Latest from the job" : "Job board") : (r ? "Actualizaciones" : isFamily() ? "Lo último de la obra" : "Pizarrón")}</h2>${isTeam() ? `<button class="btn small primary" data-act="post-update" data-id="${r ? r.id : ""}">+ ${en ? "Update" : "Actualización"}</button>` : ""}</div>
      ${!r ? `<div class="small">${en ? "What the crew did, what's next, and anything you need to know, in plain words." : "Lo que hizo el equipo, lo que sigue y lo que deben saber, en palabras sencillas."}</div>` : ""}
      ${list.map((m) => { const ph = S.D.attachments.filter((a) => a.parent_kind === "message" && a.parent_id === m.id && (a.kind === "photo" || a.kind === "video")); const shown = msgText(m), orig = m.body || "";
        return `<div style="display:flex;flex-direction:column;gap:6px;padding:10px 0;border-top:1px solid var(--line)">
          <span class="small"><b style="color:var(--ink)">${esc(first(m.author_email))}</b>${!r && roomOf(m) ? " · " + esc(roomOf(m)) : ""} · ${esc(fWhen(m.created_at))}</span>
          <div style="white-space:pre-wrap;font-size:16px;line-height:1.45">${esc(shown)}</div>
          ${ph.length ? thumbs(ph) : ""}
          ${shown !== orig && orig ? `<details class="small"><summary>${en ? "Translated · see original" : "Traducido · ver original"}</summary><div style="white-space:pre-wrap;margin-top:6px">${esc(orig)}</div></details>` : ""}
          ${!r && roomOf(m) ? `<button class="btn ghost small" data-go="room/${esc((S.D.threads.find((x) => x.id === m.thread_id) || {}).ref_id || "")}" style="align-self:flex-start">${en ? "Open room" : "Abrir cuarto"}</button>` : ""}
        </div>`; }).join("") || `<div class="empty">${en ? "No updates yet." : "Sin actualizaciones todavía."}</div>`}
      ${r && list.length ? `<div class="small">${en ? "Questions? Reply in the room thread below." : "¿Preguntas? Contesta en el chat del cuarto abajo."}</div>` : ""}</section>`;
  }
  function modalUpdate(roomId, prefill) {
    const en = L() === "en";
    openModal(en ? "Post an update" : "Publicar actualización", `<label class="f">${en ? "What did the crew do, and what's next?" : "¿Qué hizo el equipo y qué sigue?"}<textarea class="in" id="uT" rows="6" placeholder="${en ? "Today we sanded and primed the front wall. Tomorrow the first coat of color. Please keep the dog inside until 2 PM." : "Hoy lijamos y pusimos primer en la pared de enfrente. Mañana la primera mano de color. Favor de tener al perro adentro hasta las 2."}"></textarea></label>
      <div class="small">${en ? "Write it like you'd explain it in person. Tap the microphone on your keyboard to talk instead of typing. The family sees it in English." : "Escríbelo como se lo explicarías en persona. Puedes tocar el micrófono del teclado para hablar en vez de escribir. La familia lo ve en inglés."}</div>
      <label class="f">${en ? "Photos (optional)" : "Fotos (opcional)"}<input class="in" type="file" id="uPh" accept="image/*,video/*" multiple></label>
      <button class="btn primary" id="save">${en ? "Post update" : "Publicar"}</button>`, (m) => {
      if (prefill) m.querySelector("#uT").value = prefill;
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const text = val(m, "uT").trim();
        if (!text) throw new Error(en ? "Write the update first." : "Escribe la actualización primero.");
        const th = roomId ? await threadFor("room", roomId) : await threadFor("general"); if (!th) throw new Error(t("not_saved"));
        const r = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, author_email: S.email, kind: "text", body: text, lang: L(), meta: { update: true }, client_id: uid() }).select().single();
        if (r.error) throw r.error;
        const ph = [...(m.querySelector("#uPh").files || [])]; if (ph.length) await uploadPhotos(ph, "message", r.data.id);
        await translateNow({ message_id: r.data.id });
        notify("update_posted", r.data.id);
      });
    });
  }
  function roomItemsCard(r) {
    const en = L() === "en", items = (S.D.roomItems || []).filter((x) => x.room_id === r.id);
    const order = { open: 0, measure: 0, priced: 1, scheduled: 1, done: 2, not_doing: 3 };
    items.sort((a, b) => order[a.status] - order[b.status] || a.created_at.localeCompare(b.created_at));
    return `<section class="card"><div class="rowh"><h2>${en ? "What needs to be done" : "Qué hay que hacer"}</h2>${canDecide() ? `<button class="btn small primary" data-act="add-room-item" data-id="${r.id}">+ ${t("add")}</button>` : ""}</div>
      ${canDecide() ? `<button class="btn ghost small" data-act="quote-request" data-id="${r.id}" style="align-self:flex-start">${en ? "Ask for a price" : "Pedir precio"}</button>` : ""}
      <div class="list">${items.map((x) => { const st = (x.kind === "quote" ? QST : ITEM_ST)[x.status] || ITEM_ST.open; const ph = photosOf("room_item", x.id).length;
        return `<button class="item" data-act="room-item" data-id="${x.id}"><div class="grow"><span class="ttl">${esc(itemText(x, "title"))}</span><span class="small">${en ? "Added by" : "Agregado por"} ${esc(first(x.created_by))}${ph ? " · " + ph + " " + (en ? "photo" + (ph > 1 ? "s" : "") : "foto" + (ph > 1 ? "s" : "")) : ""}${x.status === "not_doing" && x.response ? " · " + esc(itemText(x, "response")) : ""}</span></div><span class="chip ${st[0]}">${esc(en ? st[1] : st[2])}</span></button>`; }).join("") || `<div class="empty">${en ? "Nothing listed yet." : "Nada todavía."}</div>`}</div></section>`;
  }
  function modalRoomItem(roomId, x) {
    if (x && x.kind === "quote") return modalQuoteView(x);
    const en = L() === "en";
    if (!x) {
      openModal(en ? "What needs to be done" : "Qué hay que hacer", `<label class="f">${en ? "What" : "Qué"}<textarea class="in grow oneline" id="iT" rows="1" placeholder="${en ? "Patch the hole by the window" : "Resanar el hoyo junto a la ventana"}"></textarea></label>
        <label class="f">${en ? "Details (optional)" : "Detalles (opcional)"}<textarea class="in" id="iN" rows="3"></textarea></label>
        <label class="f">${en ? "Photos (optional)" : "Fotos (opcional)"}<input class="in" type="file" id="iPh" accept="image/*" multiple></label>
        <div class="small">${en ? "The project lead gets an alert and will add it to the schedule, or explain if it needs a price change." : "El encargado recibe un aviso y lo agrega a la agenda, o explica si cambia el precio."}</div>
        <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
        m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
          if (!val(m, "iT")) throw new Error(en ? "Say what needs to be done." : "Escribe qué hay que hacer.");
          const r = await sb.from("room_items").insert({ project_id: S.project.id, room_id: roomId, title: val(m, "iT"), notes: val(m, "iN") || null, created_by: S.email }).select().single();
          if (r.error) throw /room_items/.test(r.error.message || "") ? new Error(en ? "This needs a quick database update first (ask Marc)." : "Falta una actualización (pregúntale a Marc).") : r.error;
          const ph = [...(m.querySelector("#iPh").files || [])]; if (ph.length) await uploadPhotos(ph, "room_item", r.data.id);
          notify("room_item_added", r.data.id); trItem(r.data.id);
        });
      });
      return;
    }
    const st = ITEM_ST[x.status] || ITEM_ST.open, mine = x.created_by === S.email && x.status === "open";
    const act = x.activity_id ? S.D.activities.find((a) => a.id === x.activity_id) : null;
    const trNote = isTr(x, "title") || isTr(x, "notes") || isTr(x, "response");
    openModal(itemText(x, "title"), `<div class="small">${en ? "Added by" : "Agregado por"} ${esc(nameOf(x.created_by))} · ${esc(fWhen(x.created_at))}</div>
      <span class="chip ${st[0]}" style="align-self:flex-start">${esc(en ? st[1] : st[2])}${x.responded_by ? " · " + esc(first(x.responded_by)) + " " + esc(fWhen(x.responded_at)) : ""}</span>
      ${x.notes ? `<div class="card" style="white-space:pre-wrap">${esc(itemText(x, "notes"))}</div>` : ""}
      ${x.response ? `<div class="small"><b>${en ? "Answer:" : "Respuesta:"}</b> ${esc(itemText(x, "response"))}</div>` : ""}
      ${trNote ? `<details class="small"><summary>${en ? "Translated · see original" : "Traducido · ver original"}</summary><div style="white-space:pre-wrap;margin-top:6px">${esc([x.title, x.notes, x.response].filter(Boolean).join("\n\n"))}</div></details>` : ""}
      ${act ? `<button class="btn ghost small" data-act="activity" data-id="${act.id}" style="align-self:flex-start">${en ? "Scheduled as" : "Agendado como"}: ${esc(actLabel(act))}</button>` : ""}
      ${thumbs(photosOf("room_item", x.id))}
      ${S.role !== "viewer" ? `<button class="btn small ghost" data-act="add-photo" data-pk="room_item" data-id="${x.id}" style="align-self:flex-start">+ ${t("photo")}</button>` : ""}
      ${isTeam() && x.status !== "done" ? `<div class="f" style="font-size:13px;font-weight:600">${en ? "Answer" : "Responder"}</div>
        <div class="row" style="flex-wrap:wrap">${x.status !== "scheduled" ? `<button class="btn primary small" id="iSched">${en ? "Add to schedule" : "Agregar a la agenda"}</button>` : ""}<button class="btn ghost small" id="iDone">${en ? "Mark done" : "Marcar hecho"}</button>${x.status !== "not_doing" ? `<button class="btn ghost small" id="iNo">${en ? "Not doing" : "No se hará"}</button>` : ""}</div>
        <label class="f">${en ? "Note to the family (needed for Not doing)" : "Nota para la familia (necesaria para No se hará)"}<textarea class="in grow" id="iResp" rows="3" placeholder="${en ? "Needs a price change. I'll send one." : "Cambia el precio. Te mando el cambio."}">${esc(x.response || "")}</textarea></label>` : ""}
      ${mine ? `<button class="btn ghost small" id="iEdit" style="align-self:flex-start">${en ? "Edit" : "Editar"}</button>` : ""}`, (m) => {
      const answer = (status, btn, extra) => saving(btn, async () => {
        const resp = (m.querySelector("#iResp") || {}).value || "";
        if (status === "not_doing" && !resp.trim()) throw new Error(en ? "Add a short reason for the family." : "Escribe una razón corta.");
        const r = await sb.from("room_items").update(Object.assign({ status, response: resp.trim() || null }, extra || {})).eq("id", x.id); if (r.error) throw r.error;
        notify("room_item_answered", x.id); if (resp.trim()) trItem(x.id);
      });
      const sc = m.querySelector("#iSched");
      if (sc) sc.onclick = () => { closeModal(true); modalActivity({ title: itemText(x, "title"), room_ids: [x.room_id], notes: x.notes || null }, async (actId) => { await sb.from("room_items").update({ status: "scheduled", activity_id: actId }).eq("id", x.id); notify("room_item_answered", x.id); }); };
      const dn = m.querySelector("#iDone"); if (dn) dn.onclick = (e) => answer("done", e.target);
      const no = m.querySelector("#iNo"); if (no) no.onclick = (e) => answer("not_doing", e.target);
      const ed = m.querySelector("#iEdit");
      if (ed) ed.onclick = () => openModal(en ? "Edit" : "Editar", `<label class="f">${en ? "What" : "Qué"}<textarea class="in grow oneline" id="eT" rows="1">${esc(x.title)}</textarea></label><label class="f">${en ? "Details" : "Detalles"}<textarea class="in" id="eN" rows="3">${esc(x.notes || "")}</textarea></label><button class="btn primary" id="save">${t("save")}</button>`, (m2) => {
        m2.querySelector("#save").onclick = (e) => saving(e.target, async () => { const r = await sb.from("room_items").update({ title: val(m2, "eT"), notes: val(m2, "eN") || null }).eq("id", x.id); if (r.error) throw r.error; trItem(x.id); });
      });
    });
  }
  function pageRoom() {
    const r = S.D.rooms.find((x) => x.id === S.page.id); if (!r) return "";
    const needPick = !isSub() && S.D.selections.some((x) => x.room_id === r.id && !x.chosen_option && !x.archived_at);
    const acts = S.D.activities.filter((a) => (a.room_ids || []).includes(r.id));
    const photos = S.D.attachments.filter((a) => (a.parent_kind === "room" && a.parent_id === r.id) && (a.kind === "photo" || a.kind === "video"));
    const flags = [r.daily_use && t("used_daily"), r.must_empty && t("must_empty"), r.only_bathroom && t("only_bath"), r.sleepers && t("sleepers")].filter(Boolean);
    return `<section class="card"><div class="rowh" style="align-items:center">${roomIcon(r.type, 34)}<div class="grow" style="flex:1;margin-left:10px"><h2 style="font-size:18px">${esc(r.name)}</h2><span class="small">${esc((r.work_types || []).map(workLabel).join(" · "))}</span></div>${canDecide() ? `<button class="btn small ghost" data-act="edit-room" data-id="${r.id}">${L() === "en" ? "Edit" : "Editar"}</button>` : ""}</div>
      ${flags.length ? `<div class="chips">${flags.map((f) => `<span class="chip c-mute">${esc(f)}</span>`).join("")}</div>` : ""}</section>
      ${needPick ? selectionsCard(r.id) : ""}
      ${isSub() ? "" : updatesCard(r)}
      ${isSub() ? "" : roomItemsCard(r)}
      <section class="card"><h2>${L() === "en" ? "Scheduled work" : "Trabajo agendado"}</h2><div class="list">${acts.map((a) => `<button class="item" data-act="activity" data-id="${a.id}"><div class="grow"><span class="ttl">${esc(actLabel(a))}</span><span class="small">${esc(fDate(a.start_date))} – ${esc(fDate(a.end_date))}</span>${scopeText(a) ? `<span class="small" style="color:var(--ink)">${esc(scopeText(a))}</span>` : ""}</div><span class="chip ${statusChip(a.status)}">${esc(t(a.status))}</span></button>`).join("") || `<div class="empty">—</div>`}</div></section>
      ${needPick ? "" : selectionsCard(r.id)}
      <section class="card"><div class="rowh"><h2>${L() === "en" ? "Photos" : "Fotos"}</h2><button class="btn small ghost" data-act="room-photo" data-id="${r.id}">+ ${t("photo")}</button></div>
        ${thumbs(photos, r.name)}
        <div class="small">${L() === "en" ? "Adding a photo never marks work complete." : "Subir una foto no marca el trabajo como terminado."}</div></section>
      ${isSub() ? "" : `<button class="btn ghost" data-act="open-thread" data-kind="room" data-ref="${r.id}">${L() === "en" ? "Room thread" : "Chat del cuarto"}</button>`}`;
  }

  /* --------------------------- Chat */
  const fileUrl = (id) => `/api/file?id=${encodeURIComponent(id)}&t=${encodeURIComponent((S.session && S.session.access_token) || "")}`;
  const QUICK = {
    on_the_way: { en: (m) => `${m.who} is on the way.${m.eta ? " Arriving around " + m.eta + "." : ""}`, es: (m) => `${m.who} va en camino.${m.eta ? " Llega como a las " + m.eta + "." : ""}` },
    late: { en: (m) => `${m.who} is running late. New arrival around ${m.eta || "soon"}.`, es: (m) => `${m.who} va tarde. Nueva hora de llegada: ${m.eta || "pronto"}.` },
    arrived: { en: () => "The crew has arrived.", es: () => "Ya llegó el equipo." },
    done: { en: (m) => `Done for today.${m.summary ? " " + m.summary : ""} See today's photos in the app.`, es: (m) => `Terminamos por hoy.${m.summary ? " " + m.summary : ""} Las fotos de hoy están en la app.` },
  };
  function msgText(m, forceOriginal) {
    if (m.kind === "quick" && m.meta && QUICK[m.meta.key]) return QUICK[m.meta.key][L() === "en" ? "en" : "es"](m.meta);
    if (forceOriginal) return m.body || m.transcript || "";
    const tr = m.translations || {};
    const mine = (m.lang || "en") === L();
    if (!mine && tr[L()]) return tr[L()];
    return m.body || m.transcript || "";
  }
  // Red number on the Home Screen icon = unread messages and updates. Needs alerts turned on (iPhone: iOS 16.4+, app added to Home Screen).
  let lastBadge = -1;
  function setBadge(n) {
    if (n === lastBadge) return; lastBadge = n;
    try { if ("setAppBadge" in navigator) (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (e) {}
    try { if (window.caches) caches.open("ra-badge").then((c) => c.put("/__badge", new Response(String(n)))).catch(() => {}); } catch (e) {}
  }
  function unreadCount() {
    const readSet = new Set(S.D.reads.filter((r) => r.email === S.email).map((r) => r.message_id));
    return S.D.messages.filter((m) => m.author_email !== S.email && !readSet.has(m.id) && m.kind !== "system").length;
  }
  function threadTitle(th) {
    if (!th) return "";
    if (th.kind === "general") return L() === "en" ? "Project chat" : "Chat del proyecto";
    if (th.kind === "visit") { const v = S.D.visits.find((x) => x.id === th.ref_id); const c = v && curVersion(v); const a = v && S.D.activities.find((x) => x.id === v.activity_id); return `${actLabel(a)}${c ? " · " + fDate(c.visit_date) : ""}`; }
    if (th.kind === "room") return roomName(th.ref_id);
    if (th.kind === "crew") { const a = S.D.activities.find((x) => x.id === th.ref_id); return (L() === "en" ? "Crew · " : "Equipo · ") + (a ? a.title : ""); }
    return th.title || th.kind;
  }
  function viewChat() {
    const threads = S.D.threads;
    const sel = S.chatThread;
    const quietKinds = isFamily() && sel === "all" ? new Set(["arrived", "on_the_way"]) : null; // shown on their home card instead (2026-12-27)
    const shown = S.D.messages.filter((m) => (sel === "all" || m.thread_id === sel) && !(quietKinds && m.kind === "quick" && m.meta && quietKinds.has(m.meta.key)));
    const pend = OUT.filter((o) => sel === "all" || o.thread_id === sel);
    const readsBy = {}; S.D.reads.forEach((r) => (readsBy[r.message_id] = readsBy[r.message_id] || []).push(r.email));
    const chips = `<div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px"><button class="pill" data-act="thread" data-id="all" aria-pressed="${sel === "all"}">${L() === "en" ? "All" : "Todo"}</button>${threads.map((th) => `<button class="pill" data-act="thread" data-id="${th.id}" aria-pressed="${sel === th.id}" style="white-space:nowrap">${esc(threadTitle(th))}</button>`).join("")}</div>`;
    const items = shown.map((m) => {
      const me = m.author_email === S.email;
      if (m.kind === "system") return `<div class="msg sys">${esc(msgText(m))}</div>`;
      const atts = (m.attachment_ids || []).map((id) => S.D.attachments.find((a) => a.id === id) || { id, kind: "photo" });
      const media = atts.map((a) => a.kind === "pdf" ? `<a class="btn small ghost" href="${fileUrl(a.id)}" target="_blank" rel="noopener" style="align-self:flex-start">${ic("file", 18, 2)} ${esc(a.caption || a.name || "PDF")}</a>` : a.kind === "voice" ? `<audio controls preload="none" src="${fileUrl(a.id)}" style="width:220px"></audio>` : a.kind === "video" ? `<video controls preload="metadata" playsinline src="${fileUrl(a.id)}" style="max-width:100%;border-radius:10px"></video>` : `<img src="${fileUrl(a.id)}" alt="${esc(a.caption || t("photo"))}" loading="lazy" data-act="view-photo" data-id="${a.id}">`).join("");
      const translated = !me && (m.lang || "en") !== L() && (m.translations || {})[L()];
      const flagged = ((m.translations || {}).flagged || []);
      let txt = esc(msgText(m));
      flagged.forEach((w) => { const re = new RegExp("(" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"); txt = txt.replace(re, '<span class="flagged" title="?">$1?</span>'); });
      const seen = (readsBy[m.id] || []).filter((e) => e !== m.author_email).map(first);
      const ctx = sel === "all" && m.thread_id !== (threads.find((x) => x.kind === "general") || {}).id ? `<span class="small">↳ ${esc(threadTitle(threads.find((x) => x.id === m.thread_id)))}</span>` : "";
      const card = m.kind === "approval" ? approvalCard(m) : (m.meta || {}).agreement_id ? agreementCard(m) : (m.meta || {}).card === "prefs" ? prefsCard(m) : "";
      return `<div class="msg ${me ? "me" : ""}" data-mid="${m.id}">${me ? "" : `<div class="who">${esc(nameOf(m.author_email))}</div>`}${ctx}
        ${m.needs_answer_from && !m.answered_at ? `<span class="need">${t("needs_answer")}: ${esc(first(m.needs_answer_from))}</span>` : ""}
        ${media}${txt ? `<div>${txt}</div>` : ""}${card}
        ${reactRow(m)}
        ${translated ? `<div class="meta">${t("translated_from")} ${(m.lang || "").startsWith("es") ? (L() === "en" ? "Spanish" : "español") : (L() === "en" ? "English" : "inglés")} · <a href="#" data-act="orig" data-id="${m.id}">${t("see_original")}</a></div>` : ""}
        <div class="meta">${esc(fAgo(m.created_at))}${m.edited_at ? " · " + t("edited") : ""}${me && seen.length ? " · " + t("seen_by") + " " + esc(seen.join(", ")) : ""}
        ${m.needs_answer_from === S.email && !m.answered_at ? ` · <a href="#" data-act="answered" data-id="${m.id}">${t("mark_answered")}</a>` : ""}${me && m.kind === "text" ? ` · <a href="#" data-act="edit-msg" data-id="${m.id}">${L() === "en" ? "Edit" : "Editar"}</a>` : ""}${isTeam() && m.kind !== "approval" && !(m.meta || {}).agreement_id ? (agrReady() ? ` · <a href="#" data-act="to-agree" data-id="${m.id}">${L() === "en" ? "Save as agreement" : "Guardar acuerdo"}</a>` : ` · <a href="#" data-act="to-change" data-id="${m.id}">${L() === "en" ? "Make a change" : "Hacer cambio"}</a>`) : ""}</div></div>`;
    }).join("");
    const pending = pend.map((o) => `<div class="msg me pending"><div>${esc(o.body || (o.files && o.files.length ? "📷" : ""))}</div><div class="meta">${navigator.onLine ? (o.error ? `<a href="#" data-act="retry">${t("not_sent")}</a>` : t("sending")) : (o.files && o.files.length ? `${o.files.length} ${t("photo").toLowerCase()} · ${t("waiting_signal")}` : t("waiting_signal"))}</div></div>`).join("");
    return chips + `<div class="msgs" id="msgs" style="padding-bottom:80px">${items || pending ? items + pending : `<div class="empty">${chatEmpty()}</div>`}</div>`;
  }
  function changeImpact(cv) {
    const price = cv.price_cents == null ? (L() === "en" ? "Price pending" : "Precio pendiente") : "+" + fMoney(cv.price_cents);
    const days = cv.days_impact == null ? (L() === "en" ? "Timing pending" : "Tiempo pendiente")
      : cv.days_impact === 0 ? (L() === "en" ? "No change to dates" : "Sin cambio de fechas")
      : "+" + cv.days_impact + (L() === "en" ? " days" : " días");
    return price + " · " + days;
  }
  function approvalCard(m) {
    const ch = S.D.changes.find((c) => c.id === (m.meta || {}).change_id);
    if (!ch) return `<div class="small">${L() === "en" ? "Change (visible to people who see money)" : "Cambio"}</div>`;
    const cv = S.D.changeVersions.filter((x) => x.change_id === ch.id && x.version === ch.current_version)[0];
    const ap = S.D.approvals.filter((a) => a.record_kind === "change" && a.record_id === ch.id && a.version === ch.current_version).slice(-1)[0];
    return `<div class="card" style="border:2px solid var(--primary);padding:12px;gap:6px;box-shadow:none"><span style="font-size:12px;font-weight:700;color:var(--primary)">${L() === "en" ? "CHANGE" : "CAMBIO"} #${ch.number} · ${ap ? (ap.decision === "approved" ? "✓ " + (L() === "en" ? "APPROVED" : "APROBADO") : "✕") : (L() === "en" ? "NEEDS APPROVAL" : "FALTA APROBAR")}</span>
      <b>${esc(cv ? recText("change_version", cv.id, "title", ch.title) : ch.title)}</b><span class="small">${cv ? changeImpact(cv) : ""}</span>
      ${cv && (cv.includes || []).length ? `<span class="small" style="color:var(--ink)"><b>${L() === "en" ? "Included:" : "Incluye:"}</b> ${esc(cv.includes.join(" · "))}</span>` : ""}
      ${cv && (cv.excludes || []).length ? `<span class="small" style="color:var(--ink)"><b>${L() === "en" ? "Not included:" : "No incluye:"}</b> ${esc(cv.excludes.join(" · "))}</span>` : ""}
      ${cv && cv.valid_until ? `<span class="small">${L() === "en" ? "Price good until" : "Precio válido hasta"} ${esc(fDate(cv.valid_until))}${cv.valid_until < today() ? (L() === "en" ? " · expired" : " · vencido") : ""}</span>` : ""}
      ${cv ? `<span class="small" style="color:var(--ink)">${esc(recText("change_version", cv.id, "scope", cv.scope))}</span>${seeOrig([[recText("change_version", cv.id, "title", ch.title), ch.title], [recText("change_version", cv.id, "scope", cv.scope), cv.scope]])}` : ""}
      ${!ap && cv && (cv.price_cents == null || cv.days_impact == null) ? `<span class="small" style="color:var(--warn);font-weight:600">${L() === "en" ? "The project lead is still pricing this. You can approve once the price and timing are filled in." : "Falta poner precio y tiempo antes de que lo puedan aprobar."}</span>` : ""}
      ${cv && agrForVersion(cv.id) ? (() => { const ag = agrForVersion(cv.id); return `<div class="row" style="align-items:center;flex-wrap:wrap">${agrChip(ag)}<button class="btn small ${waitingOnMe(ag) ? "primary" : "ghost"}" data-act="${ag.status === "draft" && isTeam() ? "agreement-send" : "agreement"}" data-id="${ag.id}">${waitingOnMe(ag) ? (L() === "en" ? "Review and sign" : "Revisar y firmar") : ag.status === "draft" ? (L() === "en" ? "Sign and send" : "Firmar y mandar") : (L() === "en" ? "Open agreement" : "Ver acuerdo")} A-${ag.number}</button></div>`; })()
      : !ap && isTeam() && agrReady() && cv && cv.price_cents != null && cv.days_impact != null ? `<button class="btn small primary" data-act="agree-make" data-id="${ch.id}">${L() === "en" ? "Make the agreement to sign" : "Hacer el acuerdo para firmar"}</button>`
      : ap ? `<span class="small">${esc(nameOf(ap.email))} · ${esc(fAgo(ap.created_at))}</span>` : agrReady() && !isTeam() && cv && cv.price_cents != null ? `<span class="small">${L() === "en" ? "The project lead will send this for your signature." : "El encargado lo mandará para firmar."}</span>` : canDecide() && !isTeam() && cv && cv.price_cents != null && cv.days_impact != null ? `<div class="row"><button class="btn small primary" data-act="approve-change" data-id="${ch.id}" data-ver="${ch.current_version}">${t("approve")}</button><button class="btn small ghost" data-act="reply-to" data-id="${m.id}">${t("ask_question")}</button></div>` : ""}</div>`;
  }
  /* --------------------------- reactions (👍 👎 😊). A reaction is never an agreement. */
  const REACTS = ["👍", "👎", "😊"];
  const MONEY_WORDS = /\$\s?\d|\d+\s?(dollars|dólares|dolares|bucks)|\b(price|cost|extra|charge|credit|change order|add(ed|ing)?|days?|weeks?|deadline|precio|costo|cobr|crédito|credito|cambio|agreg|días?|dias?|semanas?)\b/i;
  function reactWho(list) { const n = list.map((r) => r.email === S.email ? (L() === "en" ? "You" : "Tú") : first(r.email)); return n.length <= 2 ? n.join(", ") : String(n.length); }
  function reactRow(m) {
    if (!S.reactOk || !m.id) return "";
    const rs = (S.D.reactions || []).filter((r) => r.message_id === m.id), en = L() === "en";
    const chips = REACTS.map((e) => { const l = rs.filter((r) => r.emoji === e); if (!l.length) return ""; const mine = l.some((r) => r.email === S.email);
      return `<button class="react${mine ? " mine" : ""}" data-act="react" data-id="${m.id}" data-e="${e}" aria-pressed="${mine}" aria-label="${e} ${esc(l.map((r) => nameOf(r.email)).join(", "))}">${e} <span>${esc(reactWho(l))}</span></button>`; }).join("");
    // Nudge for the team: someone gave a thumbs-up to something about price, dates or the work. Make it a real agreement.
    const thumbs = rs.filter((r) => r.emoji === "👍" && r.email !== m.author_email);
    const nudge = isTeam() && agrReady() && thumbs.length && m.kind !== "approval" && !(m.meta || {}).agreement_id && MONEY_WORDS.test(msgText(m) + " " + (m.body || ""))
      && !(S.D.agreements || []).some((a) => a.source_id === m.id)
      ? `<div class="react-nudge">👍 ${en ? "from" : "de"} ${esc(thumbs.map((r) => first(r.email)).join(", "))} ${en ? "is only a reaction, not an agreement." : "es solo una reacción, no un acuerdo."} <a href="#" data-act="to-agree" data-id="${m.id}">${en ? "Make it an agreement" : "Hacerlo acuerdo"}</a></div>` : "";
    return `<div class="reacts">${chips}<button class="react add" data-act="react-pick" data-id="${m.id}" aria-label="${en ? "React" : "Reaccionar"}" aria-expanded="false">${ic("smile", 16, 2)}<span>+</span></button></div>
      <div class="react-pick" id="rp-${m.id}" hidden><div class="row">${REACTS.map((e) => `<button class="react big${rs.some((r) => r.emoji === e && r.email === S.email) ? " mine" : ""}" data-act="react" data-id="${m.id}" data-e="${e}">${e}</button>`).join("")}</div>
        <div class="small">${en ? `A reaction isn't an agreement. Agreements live in ${isTeam() ? "Office" : "the Binder"}.` : `Una reacción no es un acuerdo. Los acuerdos están en la ${isTeam() ? "Oficina" : "Carpeta"}.`}</div></div>${nudge}`;
  }
  let reacting = false;
  async function toggleReaction(mid, emoji) {
    if (reacting) return;
    if (!navigator.onLine) { toast(L() === "en" ? "No signal. Try the reaction again when you're back online." : "Sin señal. Intenta otra vez cuando tengas señal."); return; }
    reacting = true;
    const mine = (S.D.reactions || []).find((r) => r.message_id === mid && r.emoji === emoji && r.email === S.email);
    const before = (S.D.reactions || []).slice();
    try {
      if (mine) {
        S.D.reactions = before.filter((r) => r !== mine); redrawReacts(mid);
        const r = await sb.from("message_reactions").update({ removed_at: new Date().toISOString() }).eq("id", mine.id); if (r.error) throw r.error;
      } else {
        const tmp = { id: "tmp-" + uid(), message_id: mid, email: S.email, emoji }; S.D.reactions = before.concat([tmp]); redrawReacts(mid);
        const r = await sb.from("message_reactions").insert({ message_id: mid, emoji, project_id: S.project.id }).select("id,message_id,email,emoji,created_at").single();
        if (r.error && !/duplicate|unique/i.test(r.error.message)) throw r.error;
        if (r.data) S.D.reactions = S.D.reactions.map((x) => x === tmp ? r.data : x);
      }
    } catch (e) { S.D.reactions = before; redrawReacts(mid); toast(t("not_saved")); }
    finally { reacting = false; }
  }
  function redrawReacts(mid) {
    const box = document.querySelector(`.msg[data-mid="${mid}"]`); const m = S.D.messages.find((x) => x.id === mid); if (!box || !m) return;
    const wasOpen = !!(box.querySelector(".react-pick") && !box.querySelector(".react-pick").hidden);
    box.querySelectorAll(".reacts,.react-pick,.react-nudge").forEach((el) => el.remove());
    const tmp = document.createElement("div"); tmp.innerHTML = reactRow(m);
    const meta = box.querySelector(":scope > .meta"); [...tmp.children].forEach((el) => box.insertBefore(el, meta));
    if (wasOpen) { const p = box.querySelector(".react-pick"); if (p) p.hidden = false; }
    box.querySelectorAll("[data-act]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); act(b.dataset.act, b); }));
  }

  // An empty chat says who will read it, so it's clear where a message goes.
  function chatEmpty() {
    const en = L() === "en", people = (S.D.members || []).filter((m) => m.email !== S.email && m.status !== "removed" && m.role !== "sub");
    const names = people.map((m) => `${esc(m.name || first(m.email))}${m.status === "invited" ? (en ? " (invited, not signed in yet)" : " (invitado)") : ""}`);
    return `<b>${en ? "No messages yet." : "Todavía no hay mensajes."}</b><br>${names.length ? (en ? "Messages here go to: " : "Los mensajes aquí llegan a: ") + names.join(", ") + "." : (en ? "Nobody else is on this job yet. Add people in the gear > People." : "Nadie más está en esta obra todavía.")}<br>${en ? "Type below and tap the arrow to send, or tap the microphone to talk. Tap ? to ask someone for an answer." : "Escribe abajo y toca la flecha para mandar, o toca el micrófono para hablar. Toca ? para pedirle respuesta a alguien."}`;
  }
  function composeBar() {
    const draft = LS.get("ra-draft-" + S.chatThread, "");
    return `<div class="compose"><button class="iconbtn" data-act="attach" aria-label="${esc(t("photo"))}" style="color:var(--primary)">${ic("cam", 22, 2)}</button>
      <label class="sr" for="msg">${esc(t("message_team"))}</label><textarea id="msg" rows="1" placeholder="${esc(t("message_team"))}" autocomplete="off" enterkeyhint="send">${esc(draft)}</textarea>
      <button class="iconbtn askbtn${S.askFrom ? " on" : ""}" data-act="ask" aria-label="${esc(t("needs_answer"))}" aria-pressed="${!!S.askFrom}">?</button>
      <button class="iconbtn sendmain" data-act="mic" id="cMic" aria-label="${esc(t("voice"))}" ${draft.trim() ? "hidden" : ""}>${ic("mic", 20, 2)}</button>
      <button class="iconbtn sendmain" data-act="send" id="cSend" aria-label="${esc(t("send"))}" ${draft.trim() ? "" : "hidden"}>${ic("send", 20, 2)}</button>
      <input type="file" id="pick" accept="image/*,video/*" multiple hidden></div>`;
  }
  function afterChatRender() {
    const key = S.chatThread + "|" + S.D.messages.length + "|" + OUT.length;
    if (key !== S.chatKey) window.scrollTo(0, document.body.scrollHeight);
    S.chatKey = key;
    const inp = document.getElementById("msg");
    // The round button is Send when there's text, the microphone when there isn't. The box grows to 5 lines.
    const fit = () => { if (!inp) return; inp.style.height = "auto"; inp.style.height = Math.min(inp.scrollHeight, 132) + "px"; const has = !!inp.value.trim(); const mic = document.getElementById("cMic"), snd = document.getElementById("cSend"); if (mic) mic.hidden = has; if (snd) snd.hidden = !has; };
    if (inp) { inp.oninput = () => { LS.set("ra-draft-" + S.chatThread, inp.value); fit(); }; fit(); }
    const readSet = new Set(S.D.reads.filter((r) => r.email === S.email).map((r) => r.message_id));
    const ids = S.D.messages.filter((m) => m.author_email !== S.email && !readSet.has(m.id) && (S.chatThread === "all" || m.thread_id === S.chatThread)).map((m) => m.id);
    if (ids.length && navigator.onLine) sb.rpc("mark_read", { p_ids: ids }).then(() => { ids.forEach((id) => S.D.reads.push({ message_id: id, email: S.email })); });
  }
  async function threadFor(kind, ref) {
    let th = S.D.threads.find((x) => x.kind === kind && (kind === "general" ? true : x.ref_id === ref));
    if (th) return th;
    const { data, error } = await sb.from("threads").insert({ project_id: S.project.id, kind, ref_id: ref || null }).select().single();
    if (error) { const r = await sb.from("threads").select().eq("project_id", S.project.id).eq("kind", kind).eq("ref_id", ref).single(); th = r.data; }
    else th = data;
    if (th) S.D.threads.push(th);
    return th;
  }
  // Same words, same chat, same person, in the last 15 minutes: ask before sending again (stops accidental double sends).
  function recentSame(thId, body) {
    if (!body) return null; const norm = (x) => String(x || "").trim().replace(/\s+/g, " ").toLowerCase(), b = norm(body), cut = Date.now() - 15 * 60e3;
    return OUT.find((o) => o.thread_id === thId && norm(o.body) === b) || S.D.messages.find((m) => m.author_email === S.email && m.thread_id === thId && norm(m.body) === b && new Date(m.created_at).getTime() > cut);
  }
  async function sendText(extra, again) {
    const inp = document.getElementById("msg"); const body = (inp && inp.value.trim()) || "";
    if (!body && !(extra && extra.files && extra.files.length)) return;
    const th = S.chatThread === "all" ? (isSub() ? (S.D.threads.find((x) => x.kind === "crew") || (S.D.activities[0] ? await threadFor("crew", S.D.activities[0].id) : null)) : await threadFor("general")) : S.D.threads.find((x) => x.id === S.chatThread);
    if (!th) { toast(t("not_saved")); return; }
    const dup = !again && !(extra && extra.files && extra.files.length) && recentSame(th.id, body);
    if (dup) {
      const en = L() === "en", mins = dup.created_at ? Math.max(1, Math.round((Date.now() - new Date(dup.created_at).getTime()) / 60e3)) : 0;
      openModal(en ? "Already sent" : "Ya lo mandaste", `<p style="margin:0">${dup.created_at ? (en ? `You sent this same message ${mins} min ago.` : `Mandaste este mismo mensaje hace ${mins} min.`) : (en ? "This same message is still sending." : "Este mismo mensaje todavía se está mandando.")}</p>
        <section class="card" style="gap:4px"><span>“${esc(body)}”</span></section>
        <button class="btn primary" id="dNo">${en ? "Don't send it again" : "No mandarlo otra vez"}</button><button class="btn ghost" id="dYes">${en ? "Send it again" : "Mandarlo otra vez"}</button>`, (m) => {
        m.querySelector("#dNo").onclick = () => { LS.set("ra-draft-" + S.chatThread, ""); const i = document.getElementById("msg"); if (i) i.value = ""; closeModal(true); };
        m.querySelector("#dYes").onclick = () => { closeModal(true); sendText(extra, true); };
      });
      return;
    }
    LS.set("ra-draft-" + S.chatThread, "");
    if (inp) { inp.value = ""; inp.style.height = ""; } // clear the box before the redraw (the redraw keeps what's in it)
    await queueMessage(Object.assign({ thread_id: th.id, kind: "text", body }, extra || {}, { needs_answer_from: S.askFrom || (extra && extra.needs_answer_from) || null }));
    S.askFrom = null;
  }

  /* --------------------------- Job money (team only: owner, admin, project lead) */
  // The family, designer and subs never load any of this: the database refuses it, and the screens are never shown to them.
  const MX = () => ({ budgets: S.D.workBudgets || [], mats: S.D.materials || [], logs: S.D.crewLogs || [], agrees: S.D.subAgreements || [], chgCosts: S.D.changeCosts || [], optCosts: S.D.optionCosts || [], costs: S.D.costs || [] });
  const moneyReady = () => Array.isArray(S.D.workBudgets);
  const fM = (c) => (c < 0 ? "−" : "") + "$" + Math.round(Math.abs(Number(c || 0)) / 100).toLocaleString("en-US");
  const nOf = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const leadFull = () => S.role === "lead" && !!((S.project && S.project.settings) || {}).lead_full_money;
  // The office team works as job admin on Mason Pacific jobs but never sees money (the database blocks it too).
  const canRates = () => !S.officeOnly && (["owner", "admin"].includes(S.role) || leadFull());
  const seesProfit = () => !S.officeOnly && (["owner", "admin"].includes(S.role) || leadFull()); // on a company job the lead runs costs but doesn't see profit
  const leadSubs = () => S.role === "lead" && !!((S.project && S.project.settings) || {}).lead_manages_subs;
  const MAT_ST = { to_buy: ["To buy", "Por comprar", "c-warn"], ordered: ["Ordered", "Pedido", "c-mute"], backordered: ["Backordered", "Atrasado", "c-err"], picked_up: ["Bought", "Comprado", "c-ok"] };
  const matSt = (s) => { const x = MAT_ST[s] || MAT_ST.to_buy; return `<span class="chip ${x[2]}">${L() === "en" ? x[0] : x[1]}</span>`; };
  const CAT = { materials: ["Materials", "Materiales"], labor: ["Labor", "Mano de obra"], subs: ["Subcontractors", "Subcontratistas"], other: ["Other", "Otro"], expenses: ["Job expenses", "Gastos de la obra"] };
  // Job expenses: receipts that aren't on the estimate and are never billed to the family (gas, food and water, tools …).
  const EXP = { exp_gas: ["Gas", "Gasolina"], exp_food: ["Food and water", "Comida y agua"], exp_tools: ["Tools", "Herramienta"], exp_dump: ["Dump fees", "Tiradero"], exp_rental: ["Equipment rental", "Renta de equipo"], exp_other: ["Other job expense", "Otro gasto"] };
  const catName = (k) => (CAT[k] || EXP[k] || CAT.other)[L() === "en" ? 0 : 1];
  const costAmt = (c) => (c.is_return ? -1 : 1) * Number(c.total_cents || 0);
  const isExp = (c) => !!EXP[c.category];
  const jobPct = (c) => (isExp(c) && c.job_pct != null ? Math.max(0, Math.min(100, Number(c.job_pct))) : 100);
  const jobAmt = (c) => Math.round((costAmt(c) * jobPct(c)) / 100); // what counts against this job (part of a tool you'll reuse)
  function expSuggest(vendor) { const v = String(vendor || "").toLowerCase();
    if (/shell|chevron|arco|mobil|exxon|76\b|valero|circle k|gas|fuel|costco gas|speedway|sinclair|texaco/.test(v)) return "exp_gas";
    if (/taco|burger|subway|mcdonald|starbucks|pizza|7-eleven|7 eleven|restaurant|cafe|deli|in-n-out|jack in the box|chipotle|water|food|market|panda|wendy|del taco|carl/.test(v)) return "exp_food";
    if (/harbor freight|tool|milwaukee|dewalt|makita/.test(v)) return "exp_tools";
    if (/landfill|transfer station|dump|recycl/.test(v)) return "exp_dump";
    return ""; }
  const expOptions = (sel) => Object.keys(EXP).map((k) => `<option value="${k}" ${sel === k ? "selected" : ""}>${esc(catName(k))}</option>`).join("");
  const linesReady = () => Array.isArray(S.D.costLines);
  // Every cost split into its parts: one per receipt line when the receipt is itemized, otherwise the whole receipt.
  // A line with no trade or work of its own follows the receipt.
  function costParts() {
    const lines = S.D.costLines || []; const out = [];
    // Receipts on work that was removed (archived, not loaded) count as "not linked to work" so they never drop out of the totals.
    const live = new Set((S.D.activities || []).map((a) => a.id)), aid = (x) => (x && live.has(x) ? x : null);
    (S.D.costs || []).forEach((c) => {
      const ls = lines.filter((l) => l.cost_id === c.id); const sign = c.is_return ? -1 : 1;
      if (isExp(c)) out.push({ cost: c, activity_id: null, trade: c.trade || "other", category: "expenses", cents: jobAmt(c) });
      else if (!ls.length) out.push({ cost: c, activity_id: aid(c.activity_id), trade: c.trade || "other", category: c.category === "subs" ? "subs" : "materials", cents: costAmt(c) });
      else ls.forEach((l) => out.push({ cost: c, line: l, activity_id: aid(l.activity_id) || aid(c.activity_id), trade: l.trade || c.trade || "other", category: c.category === "subs" ? "subs" : "materials", cents: sign * Number(l.share_cents || 0) }));
    });
    return out;
  }
  function revenueParts() {
    const total = (S.D.contract && S.D.contract.total_cents) || 0;
    const approved = (S.D.changes || []).filter((c) => c.status === "approved");
    const changes = approved.reduce((s, c) => { const v = (S.D.changeVersions || []).find((x) => x.change_id === c.id && x.version === c.current_version); return s + ((v && v.price_cents) || 0); }, 0);
    const extras = (S.D.selections || []).reduce((a, x) => { const o = selOptions(x).find((k) => k.key === x.chosen_option); return a + ((o && o.price_delta_cents) || 0); }, 0);
    const received = (S.D.payments || []).filter((p) => p.status === "received").reduce((s, p) => s + Number(p.received_amount_cents || 0), 0);
    return { total, changes, extras, revenue: total + changes + extras, received, approved };
  }
  function changeCostOf(ch) {
    const vers = (S.D.changeVersions || []).filter((v) => v.change_id === ch.id).sort((a, b) => b.version - a.version);
    for (const v of vers) { const c = MX().chgCosts.find((x) => x.change_version_id === v.id); if (c) return c; }
    return null;
  }
  const chgCostCents = (c) => (c ? Number(c.materials_cents || 0) + Number(c.labor_cents || 0) + Number(c.subs_cents || 0) : 0);
  function workMoney(a) {
    const x = MX(); const b = x.budgets.find((r) => r.activity_id === a.id) || {};
    const budget = { materials: Number(b.materials_cents || 0), labor: Number(b.labor_cents || 0), subs: Number(b.subs_cents || 0) };
    const actual = { materials: 0, labor: 0, subs: 0 };
    costParts().filter((p) => p.activity_id === a.id).forEach((p) => (actual[p.category] += p.cents));
    x.logs.filter((l) => l.activity_id === a.id).forEach((l) => (actual.labor += Number(l.cost_cents || 0)));
    const mats = x.mats.filter((m) => m.activity_id === a.id && !m.archived_at);
    const agrees = x.agrees.filter((g) => g.activity_id === a.id && !g.archived_at);
    const committed = { materials: mats.filter((m) => m.status !== "picked_up" && !m.cost_id).reduce((s, m) => s + Number(m.est_cents || 0), 0), labor: 0,
      subs: agrees.reduce((s, g) => s + Math.max(0, Number(g.agreed_cents || 0) - x.costs.filter((c) => c.agreement_id === g.id).reduce((t2, c) => t2 + costAmt(c), 0)), 0) };
    const sum = (o) => o.materials + o.labor + o.subs;
    const B = sum(budget), A = sum(actual), C = sum(committed);
    return { budget, actual, committed, mats, agrees, B, A, C, projected: Math.max(B, A + C), over: B > 0 && A + C > B, noBudget: B === 0 };
  }
  function jobTotals() {
    const x = MX(); const rev = revenueParts();
    const works = S.D.activities.map((a) => ({ a, w: workMoney(a) }));
    const parts = costParts(); const loose = parts.filter((p) => !p.activity_id && p.category !== "expenses");
    const expCents = parts.filter((p) => p.category === "expenses").reduce((s, p) => s + p.cents, 0);
    const unlinked = [...new Set(loose.map((p) => p.cost))];
    const unlinkedCents = loose.reduce((s, p) => s + p.cents, 0);
    const byTrade = {}; parts.forEach((p) => (byTrade[p.trade] = (byTrade[p.trade] || 0) + p.cents));
    const chg = rev.approved.reduce((s, c) => s + chgCostCents(changeCostOf(c)), 0);
    const opt = (S.D.selections || []).reduce((s, sel) => { const o = x.optCosts.find((r) => r.selection_id === sel.id && r.option_key === sel.chosen_option); return s + (o ? Number(o.cost_cents || 0) : 0); }, 0);
    // Crew hours not on a scheduled work item (General, or work that was removed) still count.
    const liveIds = new Set(S.D.activities.map((a) => a.id)), looseLabor = x.logs.filter((l) => !l.activity_id || !liveIds.has(l.activity_id)).reduce((s, l) => s + Number(l.cost_cents || 0), 0);
    const projected = works.reduce((s, r) => s + r.w.projected, 0) + unlinkedCents + looseLabor + expCents + chg + opt;
    const budget = works.reduce((s, r) => s + r.w.B, 0) + chg + opt;
    const spent = x.costs.reduce((s, c) => s + costAmt(c), 0) + x.logs.reduce((s, l) => s + Number(l.cost_cents || 0), 0);
    const byCat = { materials: 0, labor: 0, subs: 0, expenses: 0 };
    parts.forEach((p) => (byCat[p.category] += p.cents));
    x.logs.forEach((l) => (byCat.labor += Number(l.cost_cents || 0)));
    return { rev, works, unlinked, unlinkedCents, byTrade, chg, opt, projected, budget, spent, byCat, profit: rev.revenue - projected, cash: rev.received - spent };
  }
  function missingLaborDays() {
    const x = MX(); const td = today(); const from = addDays(td, -14); const out = [];
    visitRows().forEach((r) => {
      if (!r.act || r.cur.visit_date < from || r.cur.visit_date > td) return;
      if (r.cur.visit_date === td ? r.v.crew_status !== "done" : r.v.crew_status === "canceled") return;
      if ((r.act.sub_emails || []).length) return; // a sub did this work: no crew hours
      if (!x.logs.some((l) => l.activity_id === r.act.id && l.work_day === r.cur.visit_date)) out.push(r);
    });
    return out;
  }
  function pageMoney() {
    const en = L() === "en";
    if (!moneyReady()) return `<section class="card"><b>${en ? "Job money isn't turned on yet." : "Dinero de la obra aún no está activo."}</b><span class="muted">${en ? "Marc needs to run the job money SQL in Supabase first." : "Marc tiene que correr el SQL primero."}</span></section>`;
    const J = jobTotals(); const pct = J.rev.revenue ? Math.round((J.profit / J.rev.revenue) * 100) : 0;
    const att = [];
    J.works.filter((r) => r.w.over).forEach((r) => att.push(`<button class="item" data-act="work-money" data-id="${r.a.id}"><span class="chip c-err">${en ? "Over" : "Pasado"}</span><div class="grow"><span class="ttl">${esc(r.a.title)}</span><span class="small">${en ? "Spent + still to pay" : "Gastado + por pagar"} ${fM(r.w.A + r.w.C)} · ${en ? "budget" : "presupuesto"} ${fM(r.w.B)}</span></div></button>`));
    const noPrice = MX().mats.filter((m) => !m.archived_at && ["ordered", "backordered"].includes(m.status) && !m.est_cents);
    if (noPrice.length) att.push(`<button class="item" data-go="compras"><span class="chip c-warn">${en ? "Price" : "Precio"}</span><div class="grow"><span class="ttl">${en ? nOf(noPrice.length, "ordered item has no price", "ordered items have no price") : nOf(noPrice.length, "pedido sin precio", "pedidos sin precio")}</span></div></button>`);
    if (J.unlinked.length) att.push(`<button class="item" data-act="link-costs"><span class="chip c-warn">${en ? "Link" : "Ligar"}</span><div class="grow"><span class="ttl">${en ? nOf(J.unlinked.length, "receipt isn't linked to a piece of work", "receipts aren't linked to a piece of work") : nOf(J.unlinked.length, "recibo sin trabajo", "recibos sin trabajo")}</span><span class="small">${fM(J.unlinkedCents)}</span></div></button>`);
    const miss = missingLaborDays();
    if (miss.length) att.push(`<button class="item" data-act="labor-day" data-id="${miss[0].v.id}"><span class="chip c-warn">${en ? "Hours" : "Horas"}</span><div class="grow"><span class="ttl">${en ? nOf(miss.length, "work day has no crew hours", "work days have no crew hours") : nOf(miss.length, "día sin horas", "días sin horas")}</span><span class="small">${esc(miss[0].act.title)} · ${esc(fDate(miss[0].cur.visit_date))}</span></div></button>`);
    const noB = J.works.filter((r) => r.w.noBudget && r.a.status !== "complete");
    if (noB.length) att.push(`<button class="item" data-act="work-money" data-id="${noB[0].a.id}"><span class="chip c-mute">${en ? "Budget" : "Presupuesto"}</span><div class="grow"><span class="ttl">${en ? nOf(noB.length, "piece of work has no budget", "pieces of work have no budget") : nOf(noB.length, "trabajo sin presupuesto", "trabajos sin presupuesto")}</span><span class="small">${esc(noB.map((r) => r.a.title).slice(0, 3).join(", "))}</span></div></button>`);
    const wk = weekDays(); const wLogs = MX().logs.filter((l) => l.work_day >= wk[0] && l.work_day <= wk[6]);
    const ws = MX().logs.filter((l) => l.work_day >= addDays(today(), -6));
    const bar = (v, max) => `<div style="height:8px;border-radius:4px;background:var(--line);overflow:hidden"><div style="height:100%;width:${Math.min(100, max ? Math.round((v / max) * 100) : 0)}%;background:${v > max && max ? "var(--err)" : "var(--primary)"}"></div></div>`;
    const workRows = J.works.filter((r) => r.w.B || r.w.A || r.w.C).map((r) => `<button class="item" data-act="work-money" data-id="${r.a.id}"><div class="grow" style="gap:4px"><span class="ttl">${esc(r.a.title)} ${r.w.over ? `<span class="chip c-err">${en ? "Over" : "Pasado"}</span>` : ""}</span>${bar(r.w.A + r.w.C, r.w.B)}<span class="small">${en ? "Spent" : "Gastado"} ${fM(r.w.A)}${r.w.C ? ` · ${en ? "still to pay" : "por pagar"} ${fM(r.w.C)}` : ""} · ${en ? "budget" : "presupuesto"} ${r.w.B ? fM(r.w.B) : "—"}</span></div></button>`).join("");
    const others = J.works.filter((r) => !(r.w.B || r.w.A || r.w.C));
    const chgList = J.rev.approved.map((c) => { const v = (S.D.changeVersions || []).find((x) => x.change_id === c.id && x.version === c.current_version) || {}; const cc = changeCostOf(c);
      return `<button class="item" data-act="chg-cost" data-id="${c.id}"><div class="grow"><span class="ttl">#${c.number} ${esc(c.title)}</span><span class="small">${en ? "Price" : "Precio"} ${fM(v.price_cents)} · ${en ? "your cost" : "tu costo"} ${cc ? fM(chgCostCents(cc)) : `<b style="color:var(--warn)">${en ? "not set" : "falta"}</b>`}</span></div></button>`; }).join("");
    const optList = (S.D.selections || []).filter((s) => s.chosen_option).map((s) => { const o = selOptions(s).find((k) => k.key === s.chosen_option) || {}; const oc = MX().optCosts.find((r) => r.selection_id === s.id && r.option_key === s.chosen_option);
      return `<button class="item" data-act="opt-cost" data-id="${s.id}"><div class="grow"><span class="ttl">${esc(s.title || s.name || "")} · ${esc(o.label || o.name || s.chosen_option)}</span><span class="small">${en ? "Upgrade price" : "Precio extra"} ${fM(o.price_delta_cents || 0)} · ${en ? "your cost" : "tu costo"} ${oc ? fM(oc.cost_cents) : `<b style="color:var(--warn)">${en ? "not set" : "falta"}</b>`}</span></div></button>`; }).join("");
    return `<section class="hero">${seesProfit() ? `<div class="lbl">${en ? "Projected profit" : "Ganancia proyectada"}</div><div class="big" style="font-size:30px">${fM(J.profit)} <span style="font-size:15px;font-weight:600">${pct}%</span></div>` : `<div class="lbl">${en ? "Projected cost" : "Costo proyectado"}</div><div class="big" style="font-size:30px">${fM(J.projected)}</div>`}
        <div class="grid2" style="grid-template-columns:repeat(2,minmax(0,1fr));font-size:12px;color:#DCE7EE">
          <div>${en ? "Contract + changes" : "Contrato + cambios"}<br><b style="color:#fff;font-size:14px">${fM(J.rev.revenue)}</b></div>
          <div>${en ? "Projected cost" : "Costo proyectado"}<br><b style="color:#fff;font-size:14px">${fM(J.projected)}</b></div>
          <div>${en ? "Spent so far" : "Gastado"}<br><b style="color:#fff;font-size:14px">${fM(J.spent)}</b></div>
          <div>${en ? "Cash (received − spent)" : "Efectivo (cobrado − gastado)"}<br><b style="color:#fff;font-size:14px">${fM(J.cash)}</b></div></div></section>
      ${noB.length ? `<div class="small" style="color:var(--warn);font-weight:600">! ${en ? `Profit is only as good as the budgets: ${noB.length} of ${J.works.filter((r) => r.a.status !== "complete").length} open pieces of work have no budget yet.` : `La ganancia depende de los presupuestos: faltan ${noB.length}.`}</div>` : ""}
      <div class="small">🔒 ${en ? "Team only. The family, designer and subcontractors never see this page." : "Solo el equipo. La familia, la diseñadora y los subcontratistas nunca ven esta página."}</div>
      ${att.length ? `<section class="card"><h2>${en ? "Needs attention" : "Pendientes"}</h2><div class="list">${att.join("")}</div></section>` : `<section class="card"><b>✓ ${en ? "Nothing needs attention." : "Todo en orden."}</b></section>`}
      <div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn ghost" data-go="compras">${en ? "Shopping list" : "Lista de compras"}</button><button class="btn ghost" data-act="add-cost">+ ${en ? "Receipt" : "Recibo"}</button><button class="btn ghost" data-go="receipts">${en ? "All receipts" : "Todos los recibos"}</button>${canRates() ? `<button class="btn ghost" data-act="crew-rates">${en ? "Crew & rates" : "Equipo y tarifas"}</button>` : `<button class="btn ghost" data-act="crew-rates">${en ? "Crew" : "Equipo"}</button>`}</div>
      <section class="card"><h2>${en ? "By category" : "Por categoría"}</h2>${["materials", "labor", "subs", "expenses"].map((k) => `<div class="rowh"><span>${catName(k)}</span><b>${fM(J.byCat[k])}</b></div>`).join("")}
        <details><summary class="small">${en ? "By trade" : "Por oficio"}</summary>${Object.entries(J.byTrade).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="rowh small"><span>${esc(workLabel(k))}</span><b>${fM(v)}</b></div>`).join("")}</details>
        <details><summary class="small">${en ? "Budget: original and with changes" : "Presupuesto: original y con cambios"}</summary><div class="rowh"><span>${en ? "Work budgets" : "Presupuestos de trabajo"}</span><b>${fM(J.budget - J.chg - J.opt)}</b></div><div class="rowh"><span>+ ${en ? "Change orders (your cost)" : "Cambios (tu costo)"}</span><b>${fM(J.chg)}</b></div><div class="rowh"><span>+ ${en ? "Finish upgrades (your cost)" : "Acabados extra (tu costo)"}</span><b>${fM(J.opt)}</b></div><div class="rowh"><span>${en ? "Revised budget" : "Presupuesto revisado"}</span><b>${fM(J.budget)}</b></div></details></section>
      <section class="card"><h2>${en ? "By piece of work" : "Por trabajo"}</h2><div class="list">${workRows || `<span class="muted">${en ? "No budgets or costs yet. Tap a piece of work below to set its budget." : "Aún no hay presupuestos."}</span>`}</div>
        ${others.length ? `<details><summary class="small">${en ? "Work without money yet" : "Trabajos sin dinero aún"} (${others.length})</summary><div class="list">${others.map((r) => `<button class="item" data-act="work-money" data-id="${r.a.id}"><div class="grow"><span class="ttl">${esc(r.a.title)}</span></div></button>`).join("")}</div></details>` : ""}</section>
      <section class="card"><h2>${en ? "Crew labor" : "Mano de obra"}</h2><div class="rowh"><span>${en ? "Last 7 days" : "Últimos 7 días"}</span><b>${ws.reduce((s, l) => s + Number(l.total_hours || 0), 0)} h · ${fM(ws.reduce((s, l) => s + Number(l.cost_cents || 0), 0))}</b></div>
        <div class="list">${MX().logs.slice().sort((a, b) => b.work_day.localeCompare(a.work_day)).slice(0, 6).map((l) => `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(fDate(l.work_day))} · ${esc(actLabel(S.D.activities.find((a) => a.id === l.activity_id)))}</span><span class="small">${esc((l.entries || []).map((e) => `${e.name} ${e.hours}h`).join(", "))} · ${fM(l.cost_cents)}</span></div></div>`).join("") || `<span class="muted">${en ? "Logged from “Done for today”." : "Se registra al tocar “Terminamos hoy”."}</span>`}</div>${wLogs.length ? "" : ""}</section>
      ${chgList ? `<section class="card"><h2>${en ? "Change orders: your cost" : "Cambios: tu costo"}</h2><div class="list">${chgList}</div></section>` : ""}
      ${optList ? `<section class="card"><h2>${en ? "Finish choices: your cost" : "Acabados: tu costo"}</h2><div class="list">${optList}</div></section>` : ""}
      <section class="card"><h2>${en ? "For the bookkeeper" : "Para contabilidad"}</h2><button class="btn ghost" data-act="export-csv">${en ? "Download spreadsheet (CSV)" : "Descargar hoja (CSV)"}</button><div class="small">${en ? "All receipts, sub payments and crew days. Opens in Excel or Google Sheets. Rows you already sent are marked." : "Todos los recibos, pagos y días de equipo."}</div></section>`;
  }
  /* --------------------------- Store finds: snap a shelf tag in the store -> wishlist -> "Ramon, please get this" -> his shopping list */
  const FIND_ST = { saved: ["Saved", "Guardado", "c-mute"], requested: ["⏳ Waiting for the project lead", "⏳ Esperando al encargado", "c-warn"], on_list: ["✓ On the shopping list", "✓ En la lista de compras", "c-ok"],
    needs_price: ["Needs a price first", "Necesita precio primero", "c-info"], declined: ["Not this one", "Este no", "c-mute"], bought: ["✓ Bought", "✓ Comprado", "c-ok"] };
  const findSt = (st) => { const x = FIND_ST[st] || FIND_ST.saved; return `<span class="chip ${x[2]}">${esc(L() === "en" ? x[0] : x[1])}</span>`; };
  const findList = (f) => f.list_name || (f.room_id ? roomName(f.room_id) : (L() === "en" ? "Other" : "Otros"));
  const findLink = (f) => f.link || (window.storeLinkFor ? window.storeLinkFor(f) : null);
  const findThumb = (f, size) => f.photo_ids && f.photo_ids[0] ? `<img src="${fileUrl(f.photo_ids[0])}" alt="" loading="lazy" style="width:${size}px;height:${size}px;object-fit:cover;border-radius:10px;flex-shrink:0" data-act="view-photo" data-id="${f.photo_ids[0]}">` : `<div style="width:${size}px;height:${size}px;border-radius:10px;background:var(--line2);display:flex;align-items:center;justify-content:center;flex-shrink:0">${ic("tag", 24, 2)}</div>`;
  const findLists = () => [...new Set((S.D.finds || []).map((f) => f.list_name).filter(Boolean))];
  function findSub(f, withWho) {
    const en = L() === "en";
    return [f.price_cents != null ? fMoney(f.price_cents) + (f.unit && f.unit !== "each" ? " / " + f.unit : "") : "", f.store, withWho ? [f.created_by ? first(f.created_by) : "", fAgo(f.created_at)].filter(Boolean).join(", ") : ""].filter(Boolean).join(" · ");
  }
  function wishlistCard() {
    if (isSub() || !S.findsOk) return "";
    const en = L() === "en", fs = S.D.finds || [], waiting = fs.filter((f) => f.status === "requested").length;
    return `<section class="card"><div class="rowh"><h2>${en ? "Wishlist" : "Lista de deseos"}${fs.length ? " · " + fs.length : ""}</h2>${fs.length ? `<button class="btn small ghost" data-go="wishlist">${en ? "Open" : "Abrir"}</button>` : ""}</div>
      ${canDecide() ? `<button class="btn primary" data-act="store-find">${ic("cam", 20, 2)} + ${en ? "Store find" : "Algo de la tienda"}</button>` : ""}
      <div class="small">${fs.length ? (waiting ? `${waiting} ${en ? "waiting for the project lead" : "esperando al encargado"}` : (en ? "Products you've saved from the store." : "Productos que guardaste de la tienda.")) : (en ? "At the store? Snap the shelf tag and the app reads it: name, price, SKU and a link for the project lead." : "¿En la tienda? Toma foto de la etiqueta y la app la lee: nombre, precio, SKU y un link para el encargado.")}</div></section>`;
  }
  function pageWishlist() {
    const en = L() === "en", fs = (S.D.finds || []), sel = S.wishFilter || "";
    const lists = [...new Set(fs.map(findList))];
    const shown = fs.filter((f) => !sel || findList(f) === sel);
    const item = (f) => { const mine = f.created_by === S.email || isTeam(), link = findLink(f);
      return `<div class="item" style="cursor:default;align-items:flex-start">${findThumb(f, 64)}<div class="grow" style="gap:3px"><span class="ttl">${esc(f.name)}${f.qty && Number(f.qty) !== 1 ? " ×" + esc(String(f.qty)) : ""}</span><span class="small">${esc(findSub(f, true))}</span>
        <span>${findSt(f.status)}</span>${f.reply ? `<span class="small">${esc(first(f.replied_by || ""))}: “${esc(f.reply)}”</span>` : ""}
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:2px">${link ? `<a class="btn small ghost" href="${esc(link)}" target="_blank" rel="noopener">${en ? "Open on" : "Ver en"} ${esc(f.store || (en ? "store site" : "la tienda"))}</a>` : ""}
          ${f.status === "saved" && canDecide() ? `<button class="btn small primary" data-act="find-ask" data-id="${f.id}">${en ? "Ask the project lead to get it" : "Pedir al encargado"}</button>` : ""}
          ${["saved", "requested"].includes(f.status) && mine ? `<button class="btn small ghost" data-act="find-edit" data-id="${f.id}">${en ? "Edit" : "Editar"}</button>` : ""}</div></div></div>`; };
    const groups = [...new Set(shown.map(findList))];
    return `${canDecide() ? `<button class="btn primary" style="min-height:56px;font-size:17px" data-act="store-find">${ic("cam", 22, 2)} + ${en ? "Store find" : "Algo de la tienda"}</button>` : ""}
      ${lists.length > 1 ? `<div class="chips">${[["", (en ? "All" : "Todo") + " · " + fs.length]].concat(lists.map((l) => [l, `${l} · ${fs.filter((f) => findList(f) === l).length}`])).map(([k, lb]) => `<button class="chip ${sel === k ? "" : "c-mute"}" ${sel === k ? 'style="background:var(--primary);color:#fff"' : ""} data-act="wish-filter" data-k="${esc(k)}">${esc(lb)}</button>`).join("")}</div>` : ""}
      ${groups.map((g) => `<section class="card"><h2>${esc(g)}</h2><div class="list">${shown.filter((f) => findList(f) === g).map(item).join("")}</div></section>`).join("")
        || `<section class="card"><b>${en ? "Nothing saved yet." : "Todavía no hay nada."}</b><div class="small">${en ? "At Home Depot, Lowe's or Floor & Decor, tap + Store find and take a photo of the shelf tag. Add a photo of the product too. The app reads the name, price and item numbers and makes a link the project lead can open." : "En la tienda, toca + Algo de la tienda y toma foto de la etiqueta. La app lee el nombre, el precio y los números y hace un link para el encargado."}</div></section>`}
      <div class="small">${en ? "The project lead sees “please get this” items on the shopping list. No email goes out for each item; they get one summary in the evening." : "El encargado ve lo que le pides en su lista de compras. No se manda un correo por cada cosa; le llega un resumen en la tarde."}</div>`;
  }
  // The family's in-store flow: photos (or a link) -> read -> check -> wishlist or "please get this".
  function modalStoreFind(existing) {
    const en = L() === "en";
    const st = { photos: [], ids: existing ? (existing.photo_ids || []).slice() : [], f: existing ? Object.assign({}, existing) : { qty: 1 }, step: existing ? "check" : "snap" };
    const m = openModal(existing ? (en ? "Edit store find" : "Editar") : (en ? "Store find" : "Algo de la tienda"), "<div></div>");
    const body = m.querySelector(".body");
    const thumbs = (rm) => st.photos.map((p, i) => `<div style="position:relative"><img src="${p.url}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:10px">${rm ? `<button class="iconbtn" data-rm="${i}" aria-label="${en ? "Remove photo" : "Quitar foto"}" style="position:absolute;top:-8px;right:-8px;background:#fff;border:1px solid var(--line);border-radius:50%;width:28px;height:28px">✕</button>` : ""}</div>`).join("")
      + st.ids.filter((id) => !st.photos.some((p) => p.id === id)).map((id) => `<img src="${fileUrl(id)}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:10px">`).join("");
    const draw = () => {
      if (st.step === "snap") {
        body.innerHTML = `<label class="otile primary" style="min-height:170px;align-items:center;text-align:center;position:relative">${ic("cam", 30, 2)}<b style="font-size:19px">${st.photos.length ? (en ? "Add another photo" : "Agregar otra foto") : (en ? "Take a photo of the shelf tag" : "Toma foto de la etiqueta")}</b><span>${en ? "The yellow or orange price tag works best. Add a photo of the product too (up to 3)." : "La etiqueta de precio funciona mejor. Agrega una foto del producto también (hasta 3)."}</span><input type="file" id="sfCam" accept="image/*" capture="environment" style="position:absolute;inset:0;opacity:0"></label>
          ${st.photos.length ? `<div class="row" style="gap:8px;flex-wrap:wrap">${thumbs(true)}</div>` : ""}
          <label class="f">${en ? "Or paste a store link" : "O pega un link de la tienda"}<input class="in" id="sfLink" inputmode="url" placeholder="https://www.homedepot.com/p/…" value="${esc(st.f.link || "")}"></label>
          <button class="btn primary" id="sfRead" ${st.photos.length || st.f.link ? "" : "disabled"}>${en ? "Read it" : "Leerlo"}</button>
          <button class="btn ghost" id="sfType">${en ? "Type it in instead" : "Mejor escribirlo"}</button>`;
        const cam = body.querySelector("#sfCam");
        cam.onchange = async () => { const f = cam.files && cam.files[0]; if (!f || st.photos.length >= 3) return; modalDirty = true; const small = await shrink(f); st.photos.push({ blob: small, url: URL.createObjectURL(small) }); draw(); };
        body.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); st.photos.splice(Number(b.dataset.rm), 1); draw(); }));
        const lk = body.querySelector("#sfLink"); lk.oninput = () => { st.f.link = lk.value.trim(); body.querySelector("#sfRead").disabled = !(st.photos.length || st.f.link); };
        body.querySelector("#sfType").onclick = () => { st.step = "check"; draw(); };
        body.querySelector("#sfRead").onclick = (e) => readIt(e.target);
      } else {
        const f = st.f, link = findLink(f), lists = findLists();
        const listKey = f.list_name ? "l:" + f.list_name : f.room_id ? "r:" + f.room_id : "";
        const chips = S.D.rooms.map((r) => ["r:" + r.id, r.name]).concat(lists.map((l) => ["l:" + l, l]));
        body.innerHTML = `${st.photos.length || st.ids.length ? `<div class="row" style="gap:8px;flex-wrap:wrap">${thumbs()}</div>` : ""}
          ${st.read ? `<section class="card" style="gap:6px;border:2px solid var(--primary)"><span class="chip ${st.read === "ok" ? "c-ok" : "c-warn"}">${st.read === "ok" ? "✓ " + (en ? "Read it" : "Leído") : (en ? "Couldn't read everything. Fill in what's missing." : "No se leyó todo. Llena lo que falta.")}</span>
            ${f.name ? `<b style="font-size:17px">${esc(f.name)}</b>` : ""}<span class="small">${esc([f.brand, f.model && (en ? "Model " : "Modelo ") + f.model, f.internet_no && (/lowe/i.test(f.store || "") ? "Item #" : "Internet #") + f.internet_no, f.sku && "Store SKU " + f.sku].filter(Boolean).join(" · "))}</span>
            ${f.price_cents != null ? `<b>${fMoney(f.price_cents)}${f.unit ? ` <span class="small" style="font-weight:500">${esc(f.unit)}</span>` : ""}</b>` : ""}
            ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener" style="color:var(--primary);font-weight:700">${en ? "Open on" : "Ver en"} ${esc(f.store || (en ? "the store site" : "la tienda"))}</a>` : ""}</section>` : ""}
          <details ${st.read === "ok" ? "" : "open"}><summary class="small">${st.read === "ok" ? (en ? "Fix anything it read wrong" : "Corregir algo") : (en ? "Details" : "Detalles")}</summary>
            <label class="f">${en ? "Product name" : "Nombre del producto"}<input class="in" id="sfName" value="${esc(f.name || "")}"></label>
            <div class="grid2"><label class="f">${en ? "Brand" : "Marca"}<input class="in" id="sfBrand" value="${esc(f.brand || "")}"></label><label class="f">${en ? "Store" : "Tienda"}<input class="in" id="sfStore" value="${esc(f.store || "")}" list="sfStores"><datalist id="sfStores"><option>Home Depot</option><option>Lowe's</option><option>Floor & Decor</option></datalist></label></div>
            <div class="grid2"><label class="f">${en ? "Price on the tag ($)" : "Precio en la etiqueta ($)"}<input class="in" id="sfPrice" inputmode="decimal" value="${f.price_cents != null ? (f.price_cents / 100).toFixed(2) : ""}"></label><label class="f">${en ? "Per" : "Por"}<input class="in" id="sfUnit" value="${esc(f.unit || "")}" placeholder="${en ? "each, sq ft, box" : "pieza, pie², caja"}"></label></div>
            <div class="grid2"><label class="f">${en ? "Model #" : "Modelo #"}<input class="in" id="sfModel" value="${esc(f.model || "")}"></label><label class="f">${en ? "Internet # / Item #" : "Internet # / Item #"}<input class="in" id="sfNet" inputmode="numeric" value="${esc(f.internet_no || "")}"></label></div>
            <div class="grid2"><label class="f">Store SKU<input class="in" id="sfSku" inputmode="numeric" value="${esc(f.sku || "")}"></label><label class="f">${en ? "Color / finish" : "Color / acabado"}<input class="in" id="sfColor" value="${esc(f.color || "")}"></label></div></details>
          <div class="f">${en ? "Which list?" : "¿En qué lista?"}<div class="chips" style="flex-wrap:wrap;margin-top:6px">${chips.map(([k, lb]) => `<button class="chip ${k === listKey ? "" : "c-mute"}" ${k === listKey ? 'style="background:var(--primary);color:#fff"' : ""} data-list="${esc(k)}" aria-pressed="${k === listKey}">${esc(lb)}</button>`).join("")}<button class="chip c-mute" data-list="new">+ ${en ? "New list" : "Nueva lista"}</button></div></div>
          ${st.newList ? `<label class="f">${en ? "New list name" : "Nombre de la lista"}<input class="in" id="sfNewList" placeholder="${en ? "e.g. Lighting ideas" : "ej. Ideas de luces"}" value="${esc(st.newListName || "")}"></label>` : ""}
          <div class="grid2" style="grid-template-columns:110px 1fr"><label class="f">${en ? "How many" : "Cuántos"}<input class="in" id="sfQty" inputmode="decimal" value="${esc(String(f.qty || 1))}"></label><label class="f">${en ? "Note for the project lead" : "Nota para el encargado"}<textarea class="in grow" id="sfNote" rows="3">${esc(f.note || "")}</textarea></label></div>
          <button class="btn primary" id="sfAsk">${en ? "Project lead, please get this" : "Encargado, consíguelo por favor"}</button>
          ${!existing || existing.status === "saved" ? `<button class="btn ghost" id="sfSave">${en ? "Just save it to my wishlist" : "Solo guardarlo en mi lista"}</button>` : ""}
          ${existing ? `<button class="btn ghost" id="sfRemove" style="color:var(--err)">${en ? "Remove from wishlist" : "Quitar de la lista"}</button>` : ""}
          <div class="small">${en ? "The project lead sees it on the shopping list and will add it, or let you know if it needs a price first. No emails go out for each item." : "El encargado lo ve en su lista de compras. Lo agrega o te avisa si necesita precio primero. No se manda un correo por cada cosa."}</div>`;
        const keep = () => { const v = (id) => { const el = body.querySelector("#" + id); return el ? el.value.trim() : ""; }; const pr = v("sfPrice").replace(/[$,]/g, "");
          Object.assign(f, { name: v("sfName"), brand: v("sfBrand") || null, store: v("sfStore") || null, unit: v("sfUnit") || null, model: v("sfModel") || null, internet_no: v("sfNet").replace(/\D/g, "") || null, sku: v("sfSku").replace(/\D/g, "") || null, color: v("sfColor") || null,
            price_cents: pr && isFinite(Number(pr)) ? Math.round(Number(pr) * 100) : null, qty: Number(v("sfQty")) > 0 ? Number(v("sfQty")) : 1, note: v("sfNote") || null });
          if (st.newList) st.newListName = v("sfNewList"); };
        body.querySelectorAll("input").forEach((i) => i.addEventListener("input", () => (modalDirty = true)));
        body.querySelectorAll("[data-list]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); keep(); const k = b.dataset.list;
          if (k === "new") { st.newList = true; f.list_name = null; f.room_id = null; } else { st.newList = false; f.list_name = k.startsWith("l:") ? k.slice(2) : null; f.room_id = k.startsWith("r:") ? k.slice(2) : null; } draw(); }));
        const go = (status) => (e) => saving(e.target, async () => { keep(); if (!f.name) throw new Error(en ? "Add the product name." : "Escribe el nombre del producto.");
          if (st.newList) { if (!st.newListName) throw new Error(en ? "Name the new list." : "Ponle nombre a la lista."); f.list_name = st.newListName.slice(0, 60); f.room_id = null; }
          if (f.link && !/^https:\/\//.test(f.link)) f.link = null;
          if (!f.link) { const l = window.storeLinkFor ? window.storeLinkFor(f) : null; if (l) f.link = l; }
          await uploadPending();
          const row = { name: f.name.slice(0, 200), brand: f.brand, model: f.model, sku: f.sku, internet_no: f.internet_no, store: f.store, color: f.color, unit: f.unit, price_cents: f.price_cents, qty: f.qty, link: f.link || null, note: f.note, list_name: f.list_name || null, room_id: f.room_id || null, photo_ids: st.ids, status };
          const r = existing ? await sb.from("store_finds").update(row).eq("id", existing.id) : await sb.from("store_finds").insert(Object.assign({ project_id: S.project.id }, row));
          if (r.error) throw r.error; });
        body.querySelector("#sfAsk").onclick = go("requested");
        const sv = body.querySelector("#sfSave"); if (sv) sv.onclick = go("saved");
        const rmv = body.querySelector("#sfRemove"); if (rmv) rmv.onclick = (e) => saving(e.target, async () => { const r = await sb.from("store_finds").update({ archived_at: new Date().toISOString() }).eq("id", existing.id); if (r.error) throw r.error; });
      }
    };
    async function uploadPending() {
      for (const p of st.photos) if (!p.id) { const a = await uploadBlob(p.blob, { name: "photo.jpg", kind: "photo", client_id: uid() }); p.id = a.id; st.ids.push(a.id); }
    }
    async function readIt(btn) {
      const old = btn.textContent; btn.disabled = true; btn.textContent = en ? "Reading…" : "Leyendo…";
      try {
        if (st.f.link && window.parseStoreLink) { const p = window.parseStoreLink(st.f.link); if (p) { st.f.link = p.url || st.f.link; st.f.store = p.store || st.f.store; st.f.name = st.f.name || p.name || ""; if (p.item_no) st.f.internet_no = p.item_no; } }
        if (st.photos.length) {
          if (!navigator.onLine) throw new Error(en ? "No signal. Your photos are still here. Try again near the entrance or the windows." : "Sin señal. Tus fotos siguen aquí. Intenta otra vez cerca de la entrada.");
          await uploadPending();
          const r = await api("product", { project_id: S.project.id, attachment_ids: st.ids.slice(0, 3) });
          const f = st.f;
          f.name = f.name || r.name || ""; f.brand = f.brand || r.brand; f.store = f.store || r.store; f.model = f.model || r.model; f.sku = f.sku || r.sku; f.internet_no = f.internet_no || r.internet_no; f.color = f.color || r.color; f.unit = f.unit || r.unit;
          if (f.price_cents == null && r.price != null) f.price_cents = Math.round(r.price * 100);
          st.read = r.readable ? "ok" : "partial";
        } else st.read = st.f.name ? "ok" : "partial";
        st.step = "check"; draw();
      } catch (e) {
        btn.disabled = false; btn.textContent = old;
        toast(e.message && e.message.length < 140 ? e.message : (en ? "Couldn't read it. Type it in instead." : "No se pudo leer. Escríbelo."));
        if (st.ids.length && !navigator.onLine) return;
        if (st.ids.length) { st.read = "partial"; st.step = "check"; draw(); }
      }
    }
    if (existing && existing.room_id === undefined) existing.room_id = null;
    draw();
  }
  // Team: "From Josh & Annabel" on the shopping list.
  function findsForTeamCard() {
    if (!S.findsOk) return "";
    const en = L() === "en", fs = (S.D.finds || []).filter((f) => f.status === "requested");
    if (!fs.length) return "";
    const who = [...new Set(fs.map((f) => first(f.created_by)))].join(en ? " & " : " y ");
    return `<section class="card" style="border:2px solid var(--primary)"><div class="rowh"><h2>${en ? "From" : "De"} ${esc(who)}</h2><span class="chip c-warn">${fs.length} ${en ? "new" : (fs.length === 1 ? "nuevo" : "nuevos")}</span></div><div class="list">
      ${fs.map((f) => { const link = findLink(f);
        return `<div class="item" style="flex-direction:column;align-items:stretch;gap:8px;cursor:default"><div class="row" style="gap:10px;align-items:flex-start">${findThumb(f, 72)}<div class="grow" style="gap:2px"><span class="ttl">${esc(f.name)}${f.qty && Number(f.qty) !== 1 ? " ×" + esc(String(f.qty)) : ""}</span>
          <span class="small">${esc([findList(f), f.price_cents != null ? fMoney(f.price_cents) + " " + (en ? "on the tag" : "en la etiqueta") : "", f.store, f.sku && "SKU " + f.sku, f.model && (en ? "Model " : "Modelo ") + f.model].filter(Boolean).join(" · "))}</span>
          ${link ? `<a class="small" href="${esc(link)}" target="_blank" rel="noopener" style="color:var(--primary);font-weight:700">${en ? "Open on" : "Ver en"} ${esc(f.store || "web")}</a>` : ""}</div></div>
          ${f.note ? `<div class="small" style="background:var(--line2);padding:6px 8px;border-radius:8px">${esc(first(f.created_by))}: “${esc(f.note)}”</div>` : ""}
          <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small primary" style="min-height:40px" data-act="find-accept" data-id="${f.id}">${en ? "Add to list" : "Agregar a la lista"}</button><button class="btn small ghost" style="min-height:40px" data-act="find-price" data-id="${f.id}">${en ? "Needs a price" : "Necesita precio"}</button><button class="btn small ghost" style="min-height:40px" data-act="find-decline" data-id="${f.id}">${en ? "Not this one" : "Este no"}</button></div></div>`; }).join("")}</div>
      <div class="small">${en ? "Add to list puts it on your shopping list with the tag price. Needs a price tells them you'll send a price or change order first." : "Agregar lo pone en tu lista con el precio de la etiqueta. Necesita precio les avisa que les mandas precio o cambio primero."}</div></section>`;
  }
  async function findAccept(f) {
    const en = L() === "en";
    const mat = { project_id: S.project.id, name: [f.brand && !String(f.name).toLowerCase().includes(String(f.brand).toLowerCase()) ? f.brand : "", f.name].filter(Boolean).join(" ").slice(0, 200), qty: f.qty || 1, store: f.store || null,
      est_cents: f.price_cents != null ? Math.round(f.price_cents * (Number(f.qty) || 1)) : null, status: "to_buy",
      notes: `${en ? "From" : "De"} ${first(f.created_by)}${f.note ? ": " + f.note : ""}${f.sku ? " · SKU " + f.sku : ""}${f.model ? " · " + (en ? "Model " : "Modelo ") + f.model : ""}`.slice(0, 500),
      link: f.link || findLink(f) || null, item_no: f.internet_no || f.model || null };
    const r = await sb.from("materials").insert(mat).select("id").single(); if (r.error) throw r.error;
    const u = await sb.from("store_finds").update({ status: "on_list", material_id: r.data.id }).eq("id", f.id); if (u.error) throw u.error;
  }
  function modalFindReply(f, status) {
    const en = L() === "en", price = status === "needs_price";
    openModal(price ? (en ? "Needs a price first" : "Necesita precio primero") : (en ? "Not this one" : "Este no"), `<section class="card" style="flex-direction:row;gap:10px;align-items:center">${findThumb(f, 56)}<div class="grow"><b>${esc(f.name)}</b><span class="small">${esc(findSub(f, true))}</span></div></section>
      <label class="f">${price ? (en ? "Message for them (optional)" : "Mensaje para ellos (opcional)") : (en ? "Tell them why" : "Diles por qué")}<textarea class="in" id="frR" rows="3" placeholder="${price ? (en ? "e.g. Backsplash wasn't in the contract. I'll send you a price." : "ej. No estaba en el contrato. Te mando precio.") : (en ? "e.g. Won't fit the 30 in. vanity. Try the 24 in." : "ej. No cabe. Busca el de 24.")}"></textarea></label>
      <button class="btn primary" id="frGo">${price ? (en ? "Save and make a change order" : "Guardar y hacer cambio") : (en ? "Send" : "Mandar")}</button>`, (m) => {
      m.querySelector("#frGo").onclick = async (e) => { const reply = val(m, "frR"); if (!price && !reply) { toast(en ? "Write a short reason." : "Escribe una razón corta."); return; }
        const ok = await saving(e.target, async () => { const r = await sb.from("store_finds").update({ status, reply: reply || null }).eq("id", f.id); if (r.error) throw r.error; });
        if (ok && price) modalChange({ body: `${f.name}${f.qty && Number(f.qty) !== 1 ? " ×" + f.qty : ""}${f.store ? " (" + f.store + ")" : ""}${f.note ? ". " + f.note : ""}`, translations: {}, lang: L() }); };
    });
  }
  // A find on Ramon's list turns to "Bought" once its shopping-list line is bought.
  let syncingFinds = false;
  async function syncBoughtFinds() {
    if (syncingFinds || !moneyReady()) return; syncingFinds = true;
    try { const done = (S.D.finds || []).filter((f) => f.status === "on_list" && f.material_id && MX().mats.some((m) => m.id === f.material_id && m.status === "picked_up"));
      if (done.length) { await sb.from("store_finds").update({ status: "bought" }).in("id", done.map((f) => f.id)); done.forEach((f) => (f.status = "bought")); } }
    catch (e) {} finally { syncingFinds = false; }
  }
  function pageCompras() {
    const en = L() === "en";
    if (!moneyReady()) return pageMoney();
    const open = MX().mats.filter((m) => !m.archived_at && m.status !== "picked_up");
    const byStore = {}; open.forEach((m) => (byStore[m.store || (en ? "Any store" : "Cualquier tienda")] = byStore[m.store || (en ? "Any store" : "Cualquier tienda")] || []).push(m));
    const done = MX().mats.filter((m) => !m.archived_at && m.status === "picked_up").slice(-8).reverse();
    const row = (m) => { const a = S.D.activities.find((x) => x.id === m.activity_id);
      return `<div class="item" style="flex-wrap:wrap"><button class="iconbtn" data-act="mat-next" data-id="${m.id}" aria-label="${en ? "Mark next step" : "Siguiente paso"}" style="border:1px solid var(--line);border-radius:8px;width:34px;height:34px">${m.status === "to_buy" ? "" : "✓"}</button><button class="grow" data-act="material" data-id="${m.id}" style="all:unset;cursor:pointer;display:flex;flex-direction:column;flex:1"><span class="ttl">${m.qty ? esc(String(m.qty)) + " × " : ""}${esc(m.name)}</span><span class="small">${matSt(m.status)} ${a ? esc(a.title) : ""}${m.est_cents ? " · " + fMoney(m.est_cents) : ""}${m.order_ref ? " · #" + esc(m.order_ref) : ""}${m.eta ? " · " + (en ? "arrives " : "llega ") + esc(fDate(m.eta)) : ""}</span></button>${linkLine(m) ? `<div style="flex-basis:100%;padding-left:44px">${linkLine(m)}</div>` : ""}</div>`; };
    return `${findsForTeamCard()}<div class="row"><button class="btn primary" data-act="add-material">+ ${en ? "Add item" : "Agregar"}</button><button class="btn ghost" data-act="add-cost">${en ? "Bought it: add receipt" : "Ya compré: recibo"}</button></div>
      <div class="small">${en ? "Tap the box to move an item along: to buy → ordered → bought." : "Toca el cuadro: por comprar → pedido → comprado."}</div>
      ${Object.keys(byStore).sort().map((s) => `<section class="card"><h2>${esc(s)}</h2><div class="list">${byStore[s].map(row).join("")}</div></section>`).join("") || `<section class="card"><b>✓ ${en ? "Nothing to buy." : "Nada por comprar."}</b></section>`}
      ${done.length ? `<details class="card"><summary><b>${en ? "Recently bought" : "Comprado recientemente"}</b></summary><div class="list">${done.map(row).join("")}</div></details>` : ""}`;
  }
  const workOptions = (sel) => `<option value="">—</option>${S.D.activities.map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(actLabel(a))}</option>`).join("")}`;
  async function upsert(table, row, conflict) { const r = await sb.from(table).upsert(row, { onConflict: conflict }); if (r.error) throw r.error; return r; }
  function modalWorkMoney(a) {
    const en = L() === "en"; const w = workMoney(a); const cents = (v) => (v ? (v / 100).toFixed(0) : "");
    openModal(actLabel(a), `<div class="small">🔒 ${en ? "Team only. The family never sees this." : "Solo el equipo."}</div>
      <section class="card"><h2>${en ? "Budget" : "Presupuesto"}</h2>
        <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr))"><label class="f">${catName("materials")} $<input class="in" id="bM" inputmode="decimal" value="${cents(w.budget.materials)}"></label><label class="f">${catName("labor")} $<input class="in" id="bL" inputmode="decimal" value="${cents(w.budget.labor)}"></label><label class="f">${en ? "Subs" : "Subs"} $<input class="in" id="bS" inputmode="decimal" value="${cents(w.budget.subs)}"></label></div>
        ${["materials", "labor", "subs"].map((k) => `<div class="rowh small"><span>${catName(k)}</span><span>${en ? "spent" : "gastado"} <b>${fMoney(w.actual[k])}</b>${w.committed[k] ? ` · ${en ? "to pay" : "por pagar"} ${fMoney(w.committed[k])}` : ""}</span></div>`).join("")}
        <div class="rowh"><b>${en ? "Total" : "Total"}</b><b style="${w.over ? "color:var(--err)" : ""}">${fMoney(w.A + w.C)} / ${fMoney(w.B)}${w.over ? " · " + (en ? "over" : "pasado") : ""}</b></div></section>
      <section class="card"><div class="rowh"><h2>${en ? "Materials" : "Materiales"}</h2><button class="btn small ghost" data-x2="mat">+ ${en ? "Add" : "Agregar"}</button></div>
        <div class="list">${w.mats.map((m) => `<button class="item" data-x2="mat" data-id="${m.id}"><div class="grow"><span class="ttl">${m.qty ? esc(String(m.qty)) + " × " : ""}${esc(m.name)}</span><span class="small">${matSt(m.status)} ${m.store ? esc(m.store) : ""}${m.est_cents ? " · " + fMoney(m.est_cents) : ""}</span></div></button>`).join("") || `<span class="muted">${en ? "No materials listed yet." : "Sin materiales."}</span>`}</div></section>
      <section class="card"><div class="rowh"><h2>${en ? "Subcontractor" : "Subcontratista"}</h2><button class="btn small ghost" data-x2="agree">+ ${en ? "Agreement" : "Acuerdo"}</button></div>
        <div class="list">${w.agrees.map((g) => { const paid = MX().costs.filter((c) => c.agreement_id === g.id).reduce((s, c) => s + costAmt(c), 0);
          return `<button class="item" data-x2="agree" data-id="${g.id}"><div class="grow"><span class="ttl">${esc(g.sub_name)}</span><span class="small">${en ? "Agreed" : "Acordado"} ${fMoney(g.agreed_cents)} · ${en ? "paid" : "pagado"} ${fMoney(paid)} · ${en ? "left" : "falta"} ${fMoney(Number(g.agreed_cents || 0) - paid)}</span></div></button>`; }).join("") || `<span class="muted">${en ? "None." : "Ninguno."}</span>`}</div></section>
      <button class="btn primary" id="save">${en ? "Save budget" : "Guardar presupuesto"}</button>
      <button class="btn ghost" id="tell">${en ? "Tell the family about this work" : "Avisar a la familia"}</button>
      <div class="small">${en ? "“Tell the family” posts a normal update. Money is never included." : "“Avisar” publica una actualización. Nunca incluye dinero."}</div>`, (m) => {
      m.querySelectorAll("[data-x2=mat]").forEach((b) => (b.onclick = () => modalMaterial(MX().mats.find((x) => x.id === b.dataset.id), a.id)));
      m.querySelectorAll("[data-x2=agree]").forEach((b) => (b.onclick = () => modalAgreement(MX().agrees.find((x) => x.id === b.dataset.id), a)));
      m.querySelector("#tell").onclick = () => { closeModal(true); modalUpdate((a.room_ids || [])[0] || null, (en ? "Update on " : "Avance de ") + a.title + ": "); };
      m.querySelector("#save").onclick = (e) => saving(e.target, () => upsert("work_budgets", { activity_id: a.id, project_id: S.project.id, materials_cents: toCents(val(m, "bM")), labor_cents: toCents(val(m, "bL")), subs_cents: toCents(val(m, "bS")), updated_at: new Date().toISOString() }, "activity_id"));
    });
  }
  // "Open in Home Depot ↗" plus the item number for the Pro Desk. Only https links ever become clickable.
  const safeLink = (u) => (/^https:\/\//i.test(u || "") ? u : null);
  function linkLine(x) {
    const u = safeLink(x.link); if (!u && !x.item_no) return "";
    const en = L() === "en", st = x.store || (u ? (parseStoreLink(u) || {}).store : "") || (en ? "the store" : "la tienda");
    return `<span class="small">${x.item_no ? "#" + esc(x.item_no) + (u ? " · " : "") : ""}${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${en ? "Open in" : "Abrir en"} ${esc(st)} ↗</a>` : ""}</span>`;
  }
  function linkCard(x, read) {
    const en = L() === "en";
    return `<section class="card" style="gap:4px;padding:10px 12px">${read ? `<span class="small">✓ ${en ? "Read from the link" : "Leído del link"}</span>` : `<span class="small">${en ? "Link saved" : "Link guardado"}</span>`}${x.name ? `<b>${esc(x.name)}</b>` : ""}<span class="small">${esc(x.store || "")}${x.item_no ? ` · ${en ? "Item" : "Artículo"} #${esc(x.item_no)}` : ""}</span>${linkLine(Object.assign({}, x, { item_no: null }))}</section>`;
  }
  function modalMaterial(x, actId) {
    const en = L() === "en"; x = x || {};
    openModal(x.id ? x.name : (en ? "Add material" : "Agregar material"), `<button type="button" class="btn ghost" id="mPaste">${ic("link", 20, 2)} ${en ? "Paste store link" : "Pegar link de la tienda"}</button>
      <label class="f">${en ? "Store link (optional)" : "Link de la tienda (opcional)"}<input class="in" id="mL" inputmode="url" autocomplete="off" placeholder="https://www.homedepot.com/p/…" value="${esc(x.link || "")}"></label>
      <div id="mLinfo">${x.link ? linkCard(x) : ""}</div>
      <label class="f">${en ? "What" : "Qué"}<input class="in" id="mN" value="${esc(x.name || "")}" placeholder="${en ? "Exterior paint, 5 gal" : "Pintura exterior, 5 gal"}"></label>
      <div class="grid2"><label class="f">${en ? "How many" : "Cuántos"}<input class="in" id="mQ" inputmode="decimal" value="${esc(x.qty == null ? "" : String(x.qty))}"></label><label class="f">${en ? "Price for all ($)" : "Precio total ($)"}<input class="in" id="mP" inputmode="decimal" value="${x.est_cents ? (x.est_cents / 100).toFixed(2) : ""}"></label></div>
      <div class="grid2"><label class="f">${en ? "Store" : "Tienda"}<input class="in" id="mS" list="mStores" value="${esc(x.store || "")}"><datalist id="mStores">${[...new Set(MX().mats.map((r) => r.store).filter(Boolean))].map((s) => `<option value="${esc(s)}">`).join("")}</datalist></label>
        <label class="f">${en ? "Status" : "Estado"}<select class="in" id="mSt">${Object.keys(MAT_ST).map((k) => `<option value="${k}" ${k === (x.status || "to_buy") ? "selected" : ""}>${MAT_ST[k][en ? 0 : 1]}</option>`).join("")}</select></label></div>
      <div class="grid2"><label class="f">${en ? "Order / quote #" : "Pedido / cotización #"}<input class="in" id="mR" value="${esc(x.order_ref || "")}"></label><label class="f">${en ? "Arrives" : "Llega"}<input class="in" type="date" id="mE" value="${esc(x.eta || "")}"></label></div>
      <label class="f">${en ? "For which work" : "Para qué trabajo"}<select class="in" id="mW">${workOptions(x.activity_id || actId)}</select></label>
      <label class="f">${en ? "Notes" : "Notas"}<textarea class="in grow" id="mNo" rows="3">${esc(x.notes || "")}</textarea></label>
      <button class="btn primary" id="save">${t("save")}</button>${x.id ? `<button class="btn ghost" id="arch">${en ? "Remove from list" : "Quitar de la lista"}</button>` : ""}`, (m) => {
      let parsed = x.link ? { url: x.link, item_no: x.item_no || null } : null;
      const readLink = () => {
        const v = val(m, "mL"); parsed = v ? parseStoreLink(v) : null; const box = m.querySelector("#mLinfo");
        if (v && !parsed) { box.innerHTML = `<div class="small" style="color:var(--warn);font-weight:600">! ${en ? "That doesn't look like a web link. Copy it again from the store's app." : "Eso no parece un link. Cópialo otra vez de la app de la tienda."}</div>`; return; }
        if (!parsed) { box.innerHTML = ""; return; }
        const fill = (id, v2) => { const el = m.querySelector("#" + id); if (el && v2 && !el.value.trim()) el.value = v2; };
        fill("mN", parsed.name); fill("mS", parsed.store);
        box.innerHTML = linkCard({ link: parsed.url, item_no: parsed.item_no, store: parsed.store, name: parsed.name }, parsed.known && (parsed.name || parsed.item_no));
        modalDirty = true;
      };
      m.querySelector("#mL").addEventListener("change", readLink); m.querySelector("#mL").addEventListener("paste", () => setTimeout(readLink, 0));
      m.querySelector("#mPaste").onclick = async () => {
        try { const t2 = await navigator.clipboard.readText(); if (t2) { m.querySelector("#mL").value = t2.trim(); readLink(); return; } } catch (e) {}
        const inp = m.querySelector("#mL"); inp.focus(); toast(en ? "Long-press the box and tap Paste." : "Deja presionado el cuadro y toca Pegar.");
      };
      const row = () => ({ ...(parsed ? { link: parsed.url, item_no: parsed.item_no || null } : { link: null, item_no: null }), project_id: S.project.id, name: val(m, "mN"), qty: val(m, "mQ") === "" ? null : Number(val(m, "mQ").replace(/[^0-9.]/g, "")), est_cents: val(m, "mP") === "" ? null : toCents(val(m, "mP")), store: val(m, "mS") || null, status: val(m, "mSt"), order_ref: val(m, "mR") || null, eta: val(m, "mE") || null, activity_id: val(m, "mW") || null, notes: val(m, "mNo") || null, updated_at: new Date().toISOString() });
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (!val(m, "mN")) throw new Error(en ? "Write what it is." : "Escribe qué es.");
        const send = (rw) => (x.id ? sb.from("materials").update(rw).eq("id", x.id) : sb.from("materials").insert(rw));
        let r = await send(row());
        if (r.error && /link|item_no/.test(r.error.message || "")) { const rw = row(); delete rw.link; delete rw.item_no; r = await send(rw); if (!r.error) toast(en ? "Saved without the link (database update needed, ask Marc)." : "Guardado sin el link (falta actualización, pregúntale a Marc)."); }
        if (r.error) throw r.error;
      });
      const ar = m.querySelector("#arch"); if (ar) ar.onclick = (e) => saving(e.target, async () => { const r = await sb.from("materials").update({ archived_at: new Date().toISOString() }).eq("id", x.id); if (r.error) throw r.error; });
    });
  }
  function modalAgreement(g, a) {
    const en = L() === "en"; g = g || {};
    const pays = g.id ? MX().costs.filter((c) => c.agreement_id === g.id) : [];
    const subs = S.D.members.filter((p) => p.role === "sub");
    openModal(g.id ? g.sub_name : (en ? "Subcontractor agreement" : "Acuerdo con subcontratista"), `<div class="small">🔒 ${en ? "Team only." : "Solo el equipo."} ${esc(a ? a.title : "")}</div>
      <div class="grid2"><label class="f">${en ? "Sub's name" : "Nombre"}<input class="in" id="gN" list="gSubs" value="${esc(g.sub_name || "")}"><datalist id="gSubs">${subs.map((p) => `<option value="${esc(p.name || p.email)}">`).join("")}</datalist></label><label class="f">${en ? "Agreed price ($)" : "Precio acordado ($)"}<input class="in" id="gA" inputmode="decimal" value="${g.agreed_cents ? (g.agreed_cents / 100).toFixed(2) : ""}"></label></div>
      <label class="f">${en ? "What's included" : "Qué incluye"}<textarea class="in" id="gS" rows="3">${esc(g.scope || "")}</textarea></label>
      <button class="btn primary" id="save">${t("save")}</button>
      ${g.id ? `<section class="card"><div class="rowh"><h2>${en ? "Payments" : "Pagos"}</h2><button class="btn small ghost" id="pay">+ ${en ? "Record payment" : "Registrar pago"}</button></div><div class="list">${pays.map((c) => `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${fMoney(c.total_cents)} · ${esc(c.spent_on ? fDate(c.spent_on) : "")}</span><span class="small">${c.ref ? esc(c.ref) + " · " : ""}${c.lien_attachment_id ? `<a href="${fileUrl(c.lien_attachment_id)}" target="_blank" rel="noopener">${en ? "Lien release" : "Liberación"} ✓</a>` : `<b style="color:var(--warn)">${en ? "No lien release yet" : "Falta liberación"}</b>`}</span></div></div>`).join("") || `<span class="muted">${en ? "No payments yet." : "Sin pagos."}</span>`}</div></section>` : ""}`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (!val(m, "gN")) throw new Error(en ? "Write the sub's name." : "Escribe el nombre.");
        const sub = subs.find((p) => (p.name || p.email) === val(m, "gN"));
        const row = { project_id: S.project.id, activity_id: a ? a.id : g.activity_id, sub_name: val(m, "gN"), sub_email: sub ? sub.email : g.sub_email || null, agreed_cents: toCents(val(m, "gA")), scope: val(m, "gS") || null, updated_at: new Date().toISOString() };
        const r = g.id ? await sb.from("sub_agreements").update(row).eq("id", g.id) : await sb.from("sub_agreements").insert(row); if (r.error) throw r.error;
      });
      const p = m.querySelector("#pay"); if (p) p.onclick = () => modalSubPay(g);
    });
  }
  function modalSubPay(g) {
    const en = L() === "en";
    openModal(en ? "Payment to " + g.sub_name : "Pago a " + g.sub_name, `<div class="grid2"><label class="f">${en ? "Amount ($)" : "Monto ($)"}<input class="in" id="pA" inputmode="decimal"></label><label class="f">${t("date")}<input class="in" type="date" id="pD" value="${today()}"></label></div>
      <label class="f">${en ? "Zelle / check #" : "Zelle / cheque #"}<input class="in" id="pR"></label>
      <label class="btn ghost" style="position:relative">${ic("cam", 20, 2)} ${en ? "Signed lien release (photo)" : "Liberación firmada (foto)"}<input type="file" id="pL" accept="image/*,application/pdf" style="position:absolute;inset:0;opacity:0"></label><div class="small" id="pLm">${en ? "Get a signed lien release with every payment. It protects the family's house." : "Pide liberación firmada en cada pago."}</div>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      let lien = null;
      m.querySelector("#pL").onchange = async () => { const f = m.querySelector("#pL").files[0]; if (!f) return; m.querySelector("#pLm").textContent = "…";
        try { const blob = /pdf/.test(f.type) ? f : await shrink(f); lien = await uploadBlob(blob, { name: f.name || "lien.jpg", kind: /pdf/.test(f.type) ? "pdf" : "photo", client_id: uid(), parent_kind: "cost", private_to_team: true }); m.querySelector("#pLm").textContent = "✓ " + (en ? "Lien release saved" : "Guardada"); }
        catch (e) { m.querySelector("#pLm").textContent = "! " + t("not_saved"); } };
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (!(toCents(val(m, "pA")) > 0)) throw new Error(en ? "Enter the amount." : "Escribe el monto.");
        const r = await sb.from("costs").insert({ project_id: S.project.id, vendor: g.sub_name, total_cents: toCents(val(m, "pA")), spent_on: val(m, "pD") || null, category: "subs", activity_id: g.activity_id, agreement_id: g.id, ref: val(m, "pR") || null, lien_attachment_id: lien ? lien.id : null, trade: (S.D.activities.find((a) => a.id === g.activity_id) || {}).trade || null });
        if (r.error) throw r.error;
      });
    });
  }
  function modalCostFor(kind, id) {
    const en = L() === "en";
    if (kind === "chg") {
      const c = S.D.changes.find((x) => x.id === id); const v = (S.D.changeVersions || []).find((x) => x.change_id === id && x.version === c.current_version); const cc = changeCostOf(c) || {};
      const d = (k) => (cc[k] ? (cc[k] / 100).toFixed(0) : "");
      openModal(`#${c.number} ${c.title}`, `<div class="small">${en ? "The family sees only the price" : "La familia solo ve el precio"} (${fMoney(v && v.price_cents)}). 🔒</div>
        <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr))"><label class="f">${catName("materials")} $<input class="in" id="kM" inputmode="decimal" value="${d("materials_cents")}"></label><label class="f">${catName("labor")} $<input class="in" id="kL" inputmode="decimal" value="${d("labor_cents")}"></label><label class="f">Subs $<input class="in" id="kS" inputmode="decimal" value="${d("subs_cents")}"></label></div>
        <button class="btn primary" id="save">${t("save")}</button>`, (m) => (m.querySelector("#save").onclick = (e) => saving(e.target, () => upsert("change_costs", { change_version_id: v.id, project_id: S.project.id, materials_cents: toCents(val(m, "kM")), labor_cents: toCents(val(m, "kL")), subs_cents: toCents(val(m, "kS")) }, "change_version_id"))));
    } else {
      const s = S.D.selections.find((x) => x.id === id); const oc = MX().optCosts.find((r) => r.selection_id === id && r.option_key === s.chosen_option);
      openModal(en ? "Your cost" : "Tu costo", `<div class="small">${en ? "What the chosen option costs you, over the standard one. The family never sees this." : "Lo que te cuesta la opción elegida. La familia no lo ve."}</div>
        <label class="f">$<input class="in" id="kC" inputmode="decimal" value="${oc ? (oc.cost_cents / 100).toFixed(2) : ""}"></label><button class="btn primary" id="save">${t("save")}</button>`,
        (m) => (m.querySelector("#save").onclick = (e) => saving(e.target, () => upsert("option_costs", { project_id: S.project.id, selection_id: id, option_key: s.chosen_option, cost_cents: toCents(val(m, "kC")), updated_at: new Date().toISOString() }, "selection_id,option_key"))));
    }
  }
  function modalCrew() {
    const en = L() === "en"; const crew = (S.D.crew || []).filter((c) => c.active !== false); const rates = S.D.crewRates || [];
    const byDay = crewPay().day, unit = byDay ? "$/day" : "$/h", ph = curPhaseN(), hrsBy = {};
    MX().logs.forEach((l) => logEntries(l).forEach((e) => { if (e.crew_id) hrsBy[e.crew_id] = (hrsBy[e.crew_id] || 0) + Number(e.hours); }));
    const canRe = canRates() && !phaseClosed(ph) && liveLogs().some((l) => phaseOfDay(l.work_day) === ph);
    openModal(canRates() ? (en ? "Crew & rates" : "Equipo y tarifas") : (en ? "Crew" : "Equipo"), `<section class="card" style="gap:6px;padding:10px 12px"><span class="small" style="color:var(--ink)">${en ? "Hours are entered in <b>Crew hours → + Add hours</b>, or with Done for today." : "Las horas se agregan en <b>Horas del equipo → + Agregar horas</b>, o con Terminamos hoy."}</span><button type="button" class="btn small ghost" id="cwGo" style="align-self:flex-start">${en ? "Open Crew hours" : "Abrir Horas del equipo"}</button></section>
      <div class="small">${canRates() ? (byDay ? (en ? "Flat day rate for this job: real cost per day (pay plus taxes and insurance). A long day still costs one day rate." : "Pago por día en esta obra: costo real por día.") : (en ? "Real cost per hour (pay plus taxes and insurance)." : "Costo real por hora.")) + " " + (en ? "Only owners and the job admin see rates. The project lead sees daily totals." : "Solo los dueños y el admin. de la obra ven las tarifas.") : (en ? "Names for the daily hours sheet." : "Nombres para la hoja de horas.")}</div>
      <div class="list">${crew.map((c) => { const r = rates.find((x) => x.crew_id === c.id); return `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(c.name)}</span>${hrsBy[c.id] ? `<span class="small">${hrsN(hrsBy[c.id])} h ${en ? "logged" : "registradas"}</span>` : ""}</div>${canRates() ? `<label class="f" style="width:110px">${unit}<input class="in rate" data-id="${c.id}" inputmode="decimal" value="${r ? (r.rate_cents / 100).toFixed(2) : ""}" placeholder="${byDay ? "216.00" : "27.00"}"></label>` : ""}</div>`; }).join("") || `<span class="muted">${en ? "No crew yet." : "Sin equipo."}</span>`}</div>
      <div class="grid2"><label class="f">${en ? "Add a person" : "Agregar persona"}<input class="in" id="cwN" placeholder="${en ? "Name" : "Nombre"}"></label>${canRates() ? `<label class="f">${unit}<input class="in" id="cwR" inputmode="decimal"></label>` : ""}</div>
      ${canRe ? `<section class="card" style="padding:4px 14px;gap:0"><label class="check">${en ? `New rates also re-price ${phaseTtl(ph)}'s saved hours` : `Las tarifas nuevas también recalculan ${phaseTtl(ph)}`}<input type="checkbox" id="cwRe"></label></section><span class="small">${en ? "Off: new rates count from today. Closed phases never change." : "Apagado: cuentan desde hoy. Las fases cerradas no cambian."}</span>` : ""}
      ${isOwner() ? `<button type="button" class="btn small ghost" id="cwPay" style="align-self:flex-start">${en ? "Crew pay: hourly or day rate, overtime alerts" : "Pago: por hora o por día, avisos de tiempo extra"}</button>` : ""}
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      m.querySelector("#cwGo").onclick = () => { closeModal(true); go("crewhours"); };
      const cpb = m.querySelector("#cwPay"); if (cpb) cpb.onclick = () => modalCrewPay();
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (val(m, "cwN")) { const r = await sb.from("crew").insert({ project_id: S.project.id, name: val(m, "cwN") }).select().single(); if (r.error) throw r.error;
          if (canRates() && val(m, "cwR")) await upsert("crew_rates", { crew_id: r.data.id, project_id: S.project.id, rate_cents: toCents(val(m, "cwR")) }, "crew_id"); }
        if (canRates()) for (const el of m.querySelectorAll(".rate")) { if (el.value.trim() === "") continue; const old = rates.find((x) => x.crew_id === el.dataset.id); if (old && old.rate_cents === toCents(el.value)) continue;
          await upsert("crew_rates", { crew_id: el.dataset.id, project_id: S.project.id, rate_cents: toCents(el.value), updated_at: new Date().toISOString() }, "crew_id"); }
        const re = m.querySelector("#cwRe"); if (re && re.checked) { await loadAll(); await repriceHours(ph); }
      });
    });
  }
  // "Done for today": who worked and how long. Cost is worked out in the database.
  function modalLaborDay(visitId, after) {
    const en = L() === "en"; const v = S.D.visits.find((x) => x.id === visitId); if (!v || !moneyReady()) { if (after) after(); return; }
    const cur = curVersion(v); const a = S.D.activities.find((x) => x.id === v.activity_id); const day = (cur && cur.visit_date) || today();
    const crew = (S.D.crew || []).filter((c) => c.active !== false);
    const logs = MX().logs; const mine = logs.find((l) => l.activity_id === v.activity_id && l.work_day === day);
    const prev = logs.filter((l) => l.work_day < day).sort((x, y) => y.work_day.localeCompare(x.work_day) || (y.activity_id === v.activity_id) - (x.activity_id === v.activity_id))[0];
    const hrsOf = (l, id) => { const e = l && (l.entries || []).find((x) => x.crew_id === id); return e ? e.hours : ""; };
    openModal(en ? "Done for today" : "Terminamos hoy", `<div><b>${esc(actLabel(a))}</b> · ${esc(fDate(day))}</div><div class="small">${en ? "Who worked, and how many hours? Team only." : "¿Quién trabajó y cuántas horas? Solo el equipo."}</div>
      ${prev && !mine ? `<button class="btn ghost small" id="same">${en ? "Same as last time" : "Igual que la vez pasada"} (${esc((prev.entries || []).map((e) => e.name + " " + e.hours + "h").join(", "))})</button>` : ""}
      <div class="list">${crew.map((c) => `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(c.name)}</span></div><input class="in hr" data-id="${c.id}" data-n="${esc(c.name)}" inputmode="decimal" style="width:80px" placeholder="0" value="${hrsOf(mine, c.id)}"> h</div>`).join("") || `<span class="muted">${en ? "Add your crew below once. Next time it's one tap." : "Agrega tu equipo abajo una vez."}</span>`}</div>
      <div class="grid2"><label class="f">${en ? "Someone else" : "Otra persona"}<input class="in" id="lN" placeholder="${en ? "Name" : "Nombre"}"></label><label class="f">${en ? "Hours" : "Horas"}<input class="in" id="lH" inputmode="decimal"></label></div>
      <label class="f">${en ? "Note for the family (optional)" : "Nota para la familia (opcional)"}<textarea class="in" id="lF" rows="2" placeholder="${en ? "Today we finished the primer. Tomorrow: first coat." : "Hoy terminamos el primer. Mañana: primera mano."}"></textarea></label><div class="small">${en ? "The note posts on the Job board. Hours and money never do." : "La nota sale en el Pizarrón. Horas y dinero nunca."}</div>
      <div id="lDup"></div><button class="btn primary" id="save">${t("save")}</button>${after ? `<button class="btn ghost" id="skip">${en ? "Skip for now" : "Ahora no"}</button>` : ""}`, (m) => {
      const s = m.querySelector("#same"); if (s) s.onclick = () => { m.querySelectorAll(".hr").forEach((el) => (el.value = hrsOf(prev, el.dataset.id))); modalDirty = true; };
      const k = m.querySelector("#skip"); if (k) k.onclick = () => { closeModal(true); after(); };
      const formEnts = () => [...m.querySelectorAll(".hr")].filter((el) => Number(el.value) > 0).map((el) => ({ crew_id: el.dataset.id, name: el.dataset.n, hours: Number(el.value) }))
        .concat(val(m, "lN") && Number(val(m, "lH")) > 0 ? [{ crew_id: null, name: val(m, "lN"), hours: Number(val(m, "lH")) }] : []);
      const guard = dupGuard(m, "#lDup", () => ({ days: [day], aid: v.activity_id, ents: formEnts(), exceptId: mine ? mine.id : null }), () => check());
      const check = () => { m.querySelector("#save").disabled = !guard.render(); };
      m.addEventListener("input", (e) => { if (e.target.matches(".hr,#lN,#lH")) check(); });
      if (s) s.addEventListener("click", () => setTimeout(check, 0));
      check();
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (!guard.render()) throw new Error(en ? "Pick what to do with the possible duplicate first." : "Primero escoge qué hacer con el posible duplicado.");
        const entries = [...m.querySelectorAll(".hr")].filter((el) => Number(el.value) > 0).map((el) => ({ crew_id: el.dataset.id, name: el.dataset.n, hours: Number(el.value) }));
        if (val(m, "lN") && Number(val(m, "lH")) > 0) { const r = await sb.from("crew").insert({ project_id: S.project.id, name: val(m, "lN") }).select().single(); if (r.error) throw r.error; entries.push({ crew_id: r.data.id, name: val(m, "lN"), hours: Number(val(m, "lH")) }); }
        if (!entries.length) throw new Error(en ? "Enter hours for at least one person." : "Escribe horas para al menos una persona.");
        const r = await sb.rpc("log_crew_day", { p_project: S.project.id, p_activity: v.activity_id, p_visit: v.id, p_day: day, p_entries: entries });
        if (r.error || !r.data || !r.data.ok) throw new Error(t("not_saved"));
        await guard.apply();
        if (val(m, "lF")) await postUpdateText(val(m, "lF"), (cur && (cur.room_ids || [])[0]) || null);
      }).then((ok) => { if (ok && after) after(); });
    });
  }
  async function postUpdateText(text, roomId) {
    const th = roomId ? await threadFor("room", roomId) : await threadFor("general"); if (!th) return;
    const r = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, author_email: S.email, kind: "text", body: text, lang: L(), meta: { update: true }, client_id: uid() }).select().single();
    if (r.error) throw r.error;
    await translateNow({ message_id: r.data.id }); notify("update_posted", r.data.id);
  }
  function modalLinkCosts() {
    const en = L() === "en"; const list = [...new Set(costParts().filter((p) => !p.activity_id).map((p) => p.cost))];
    openModal(en ? "Link receipts to work" : "Ligar recibos", `<div class="list">${list.map((c) => `<div class="item" style="cursor:default;flex-wrap:wrap"><div class="grow"><span class="ttl">${esc(c.vendor || "—")} · ${fMoney(c.total_cents)}</span><span class="small">${esc(c.spent_on ? fDate(c.spent_on) : "")} ${esc((c.note || "").slice(0, 60))}</span></div><select class="in lk" data-id="${c.id}" style="max-width:180px">${workOptions("")}</select></div>`).join("")}</div>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => (m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
      for (const el of m.querySelectorAll(".lk")) if (el.value) { const r = await sb.from("costs").update({ activity_id: el.value }).eq("id", el.dataset.id); if (r.error) throw r.error; }
    })));
  }
  async function exportCsv() {
    const en = L() === "en"; const x = MX();
    const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const work = (id) => (S.D.activities.find((a) => a.id === id) || {}).title || "";
    const rows = [["date", "type", "work", "vendor_or_crew", "category", "amount", "reference", "note", "receipt_photo", "sent_before"]];
    rows[0].splice(5, 0, "trade", "item");
    costParts().forEach((p) => { const c = p.cost; rows.push([c.spent_on, c.is_return ? "return" : c.category === "subs" ? "sub payment" : isExp(c) ? "job expense" : "receipt", work(p.activity_id), c.vendor, isExp(c) ? `job expense: ${EXP[c.category][0].toLowerCase()}${jobPct(c) < 100 ? ` (${jobPct(c)}% to this job)` : ""}` : c.category || "materials", workLabel(p.trade), p.line ? p.line.name : "", ((isExp(c) ? costAmt(c) : p.cents) / 100).toFixed(2), c.ref || "", c.note || "", c.attachment_id ? "in app" : "", c.exported_at ? "yes" : ""]); });
    x.logs.forEach((l) => rows.push([l.work_day, "crew day", work(l.activity_id), (l.entries || []).map((e) => `${e.name} ${e.hours}h`).join("; "), "labor", "", "", (Number(l.cost_cents || 0) / 100).toFixed(2), "", `${l.total_hours} hours`, "", l.exported_at ? "yes" : ""]));
    const csv = rows.map((r) => r.map(q).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `jamison-job-costs-${today()}.csv`; document.body.appendChild(a); a.click(); a.remove();
    const now = new Date().toISOString();
    const ci = x.costs.filter((c) => !c.exported_at).map((c) => c.id), li = x.logs.filter((l) => !l.exported_at).map((l) => l.id);
    if (ci.length) await sb.from("costs").update({ exported_at: now }).in("id", ci);
    if (li.length) await sb.from("crew_logs").update({ exported_at: now }).in("id", li);
    toast("✓ " + (en ? "Downloaded" : "Descargado")); loadAll();
  }

  /* --------------------------- Family price requests ("Ask Ramon for a price") */
  // Each kind asks only what changes the price. Values are stored as codes so Ramon reads them in Spanish.
  const QK = {
    flooring: ["Flooring", "Piso"], paint: ["Paint", "Pintura"], tile: ["Tile", "Azulejo"], lighting: ["Lighting", "Luz"], faucet: ["Faucet or fixture", "Llave o accesorio"],
    cabinets: ["Cabinets or counters", "Gabinetes o cubiertas"], doors: ["Doors or hardware", "Puertas o herrajes"], appliance: ["Appliance", "Aparato"], other: ["Something else", "Otra cosa"],
  };
  const QICON = {
    flooring: '<path d="M3 3h18v18H3z"/><path d="M3 9h18M3 15h18M9 3v6M15 9v6M9 15v6"/>', paint: '<rect x="3" y="3" width="14" height="6" rx="1"/><path d="M17 6h3v5h-8v3"/><rect x="10" y="14" width="4" height="7" rx="1"/>',
    tile: '<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/>', lighting: '<path d="M8 3h8l3 7H5z"/><path d="M12 10v8M8 21h8"/>',
    faucet: '<path d="M4 10h9a3 3 0 0 1 3 3v2"/><path d="M8 10V6h4"/><path d="M16 18v1"/><path d="M3 21h18"/>', cabinets: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16M9 11v2M15 11v2"/>',
    doors: '<rect x="6" y="3" width="12" height="18" rx="1"/><circle cx="15" cy="12" r="1"/>', appliance: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M5 9h14M8 6h1"/>', other: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  };
  const YNS = [["yes", "Yes", "Sí"], ["no", "No", "No"], ["unsure", "Not sure", "No sé"]];
  const BUYER = { k: "buyer", en: "Who buys it?", es: "¿Quién lo compra?", opts: [["contractor", "The project lead buys it", "El encargado lo compra"], ["owner", "We buy it, the project lead installs", "Nosotros lo compramos, el encargado lo instala"]] };
  const REPL = { k: "spot", en: "Replace or new spot?", es: "¿Cambiar o lugar nuevo?", opts: [["replace", "Replace the one there", "Cambiar el que está"], ["new", "New spot", "Lugar nuevo"]], noteEn: "A new spot may need new wiring or plumbing, so it can cost more and take longer." };
  const QQ = {
    flooring: [{ k: "area", en: "About how many sq ft?", es: "¿Cuántos sq ft más o menos?", type: "area" }, { k: "remove", en: "Take out the old floor?", es: "¿Quitar el piso viejo?", opts: [["carpet", "Yes, carpet", "Sí, carpet"], ["tile", "Yes, tile", "Sí, azulejo"], ["wood", "Yes, wood or vinyl", "Sí, madera o vinil"], ["no", "No", "No"], ["unsure", "Not sure", "No sé"]] }, { k: "base", en: "Baseboards", es: "Baseboards", opts: [["keep", "Keep", "Dejar"], ["replace", "Replace", "Cambiar"], ["unsure", "Not sure", "No sé"]] }, BUYER],
    paint: [{ k: "surfaces", en: "What gets painted?", es: "¿Qué se pinta?", multi: true, opts: [["walls", "Walls", "Paredes"], ["ceilings", "Ceilings", "Techos"], ["trim", "Trim", "Trim"], ["doors", "Doors", "Puertas"], ["cabinets", "Cabinets", "Gabinetes"]] }, { k: "color", en: "Color name or code (optional)", es: "Color (nombre o código)", type: "text", ph: "SW 7006 Extra White" }, { k: "sheen", en: "Finish", es: "Acabado", opts: [["flat", "Flat", "Mate"], ["eggshell", "Eggshell", "Eggshell"], ["satin", "Satin", "Satinado"], ["semi", "Semi-gloss", "Semibrillo"], ["unsure", "Not sure", "No sé"]] }, BUYER],
    tile: [{ k: "where", en: "Where does the tile go?", es: "¿Dónde va el azulejo?", multi: true, opts: [["floor", "Floor", "Piso"], ["shower", "Shower walls", "Paredes de regadera"], ["backsplash", "Backsplash", "Backsplash"], ["other", "Other", "Otro"]] }, { k: "area", en: "About how many sq ft?", es: "¿Cuántos sq ft más o menos?", type: "area" }, { k: "pattern", en: "Pattern", es: "Patrón", opts: [["straight", "Straight", "Recto"], ["brick", "Brick", "Ladrillo"], ["herringbone", "Herringbone", "Espiga"], ["unsure", "Not sure", "No sé"]] }, BUYER],
    lighting: [REPL, { k: "qty", en: "How many?", es: "¿Cuántos?", type: "number" }, { k: "dimmer", en: "Dimmer switch?", es: "¿Con dimmer?", opts: YNS }, BUYER],
    faucet: [REPL, { k: "qty", en: "How many?", es: "¿Cuántos?", type: "number" }, BUYER],
    cabinets: [{ k: "what", en: "What?", es: "¿Qué?", opts: [["cabinets", "Cabinets", "Gabinetes"], ["counters", "Counters", "Cubiertas"], ["both", "Both", "Los dos"]] }, { k: "size", en: "About how big? (optional)", es: "¿Qué tamaño?", type: "text", ph: "10 ft of upper cabinets" }, { k: "remove", en: "Take out the old ones?", es: "¿Quitar los viejos?", opts: YNS }, BUYER],
    doors: [{ k: "what", en: "What?", es: "¿Qué?", opts: [["interior", "Interior doors", "Puertas interiores"], ["exterior", "Exterior door", "Puerta exterior"], ["hardware", "Handles or hinges only", "Solo manijas o bisagras"]] }, { k: "qty", en: "How many?", es: "¿Cuántos?", type: "number" }, BUYER],
    appliance: [REPL, { k: "buyer", en: "Who buys it?", es: "¿Quién lo compra?", opts: [["contractor", "The project lead buys it", "El encargado lo compra"], ["owner", "We already have it or will buy it", "Nosotros lo tenemos o lo compramos"]] }],
    other: [],
  };
  // What Ramon's quote includes by default, per kind (he checks or unchecks; unchecked shows as Not included).
  const QINC = {
    flooring: [["Remove and haul away the old floor", "Quitar y tirar el piso viejo"], ["Underlayment", "Underlayment"], ["Flooring and installation (5% extra for cuts)", "Piso e instalación (5% extra para cortes)"], ["New baseboards", "Baseboards nuevos"], ["Transitions at doorways", "Transiciones en puertas"], ["Moving furniture", "Mover muebles"], ["Leveling the floor", "Nivelar el piso"]],
    paint: [["Wall prep and patching", "Preparar y resanar paredes"], ["Primer where needed", "Primer donde haga falta"], ["Two coats", "Dos manos"], ["Paint", "Pintura"], ["Moving furniture", "Mover muebles"], ["Wallpaper removal", "Quitar papel tapiz"]],
    tile: [["Demo and haul away", "Demolición y tirar escombro"], ["Backer board and waterproofing", "Backer board e impermeabilizante"], ["Tile and installation", "Azulejo e instalación"], ["Grout and sealing", "Grout y sellador"], ["Trim pieces and edges", "Orillas y remates"], ["Plumbing changes", "Cambios de plomería"]],
    lighting: [["Remove the old fixture", "Quitar la lámpara vieja"], ["Install the new fixture", "Instalar la lámpara nueva"], ["Dimmer switch", "Dimmer"], ["New wiring or box", "Cableado o caja nueva"], ["Drywall patch and paint", "Resanar y pintar"]],
    faucet: [["Remove the old one", "Quitar el viejo"], ["Install the new one", "Instalar el nuevo"], ["New supply lines", "Mangueras nuevas"], ["Drain", "Desagüe"], ["Plumbing changes in the wall", "Cambios de plomería en la pared"]],
    cabinets: [["Remove the old ones", "Quitar los viejos"], ["Install cabinets", "Instalar gabinetes"], ["Counters and template", "Cubiertas y plantilla"], ["Plumbing reconnect", "Reconectar plomería"], ["Backsplash", "Backsplash"]],
    doors: [["Remove the old door", "Quitar la puerta vieja"], ["Install the new door", "Instalar la puerta nueva"], ["Hardware", "Herrajes"], ["Trim and casing", "Trim y marcos"], ["Paint or stain", "Pintar o teñir"]],
    appliance: [["Remove and haul away the old one", "Quitar y tirar el viejo"], ["Install and hook up", "Instalar y conectar"], ["New outlet, gas or water line", "Contacto, gas o agua nuevos"]],
    other: [["Materials", "Materiales"], ["Labor", "Mano de obra"], ["Clean up and haul away", "Limpieza y tirar escombro"]],
  };
  const QST = { open: ["c-warn", "Waiting for price", "Esperando precio"], measure: ["c-info", "The project lead will measure", "El encargado va a medir"], priced: ["c-info", "Priced", "Con precio"], scheduled: ["c-info", "On the schedule", "En la agenda"], done: ["c-ok", "✓ Done", "✓ Hecho"], not_doing: ["c-mute", "Not doing", "No se hará"] };
  const qLabel = (k) => (QK[k] || QK.other)[L() === "en" ? 0 : 1];
  function qOpt(q, v) { const o = (q.opts || []).find((x) => x[0] === v); return o ? (L() === "en" ? o[1] : o[2]) : String(v); }
  function qRows(x) { // the family's answers as label / value rows, in the reader's language
    const en = L() === "en", a = x.answers || {}, rows = [];
    const roomNames = (a.rooms || []).map((id) => roomName(id)).filter(Boolean);
    if (roomNames.length) rows.push([en ? "Where" : "Dónde", roomNames.join(", ")]);
    (QQ[x.category] || []).forEach((q) => {
      const v = a[q.k]; if (v == null || v === "" || (Array.isArray(v) && !v.length)) return;
      let out = Array.isArray(v) ? v.map((y) => qOpt(q, y)).join(", ") : q.opts ? qOpt(q, v) : String(v);
      if (q.type === "area") out = v === "measure" ? (en ? "Please measure" : "Hay que medir") : `${en ? "About" : "Unos"} ${Number(v).toLocaleString("en-US")} sq ft`;
      rows.push([en ? q.en.replace(/\?$/, "").replace(/ \(optional\)/, "") : q.es.replace(/[¿?]/g, ""), out]);
    });
    if (a.timing) rows.push([en ? "When" : "Cuándo", a.timing === "now" ? (en ? "With the current work" : "Con el trabajo de ahora") : (en ? "Later, just a price for now" : "Después, solo el precio")]);
    if (a.budget_cents) rows.push([en ? "Hoping to stay under" : "Quieren gastar menos de", fMoney(a.budget_cents)]);
    return rows;
  }
  const qTable = (rows) => rows.map(([k, v]) => `<div class="rowh small"><span>${esc(k)}</span><b style="color:var(--ink);text-align:right">${esc(v)}</b></div>`).join("");
  function qProduct(p, opt) {
    if (!p || !(p.name || p.link || p.shot)) return "";
    const en = L() === "en", u = safeLink(p.link);
    return `<section class="card" style="padding:10px 12px"><div style="display:flex;gap:10px;align-items:flex-start">${p.shot ? `<img src="${fileUrl(p.shot)}" alt="${esc(en ? "Screenshot" : "Captura")}" style="width:56px;height:56px;object-fit:cover;border-radius:10px;flex:none">` : ""}<div style="display:flex;flex-direction:column;gap:2px;min-width:0">${opt ? `<span class="small">${esc(opt)}</span>` : ""}<b>${esc(p.name || (en ? "Product" : "Producto"))}</b><span class="small">${esc([p.store, p.price != null ? "$" + Number(p.price).toFixed(2) + (p.unit && p.unit !== "each" ? "/" + p.unit : "") : ""].filter(Boolean).join(" · "))}</span>${u ? `<a class="small" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${en ? "Open in" : "Abrir en"} ${esc(p.store || (en ? "the store" : "la tienda"))} ↗</a>` : ""}</div></div></section>`;
  }

  function modalQuoteRequest(roomId) {
    const en = L() === "en";
    const st = { step: "kind", kind: null, rooms: roomId ? [roomId] : [], answers: {}, products: [{}], extras: [], note: "", timing: "now", budget: "", space: [] };
    const m = openModal(en ? "Ask the project lead for a price" : "Pedir precio", "<div></div>");
    const body = m.querySelector(".body"), h2 = m.querySelector("header h2");
    const pill = (attr, v, label, on) => `<button type="button" class="pill" ${attr}="${esc(v)}" aria-pressed="${on ? "true" : "false"}">${esc(label)}</button>`;
    const lab = (t2) => `<div class="f" style="font-size:13px;font-weight:600">${t2}</div>`;
    async function readShot(i, file) {
      const msg = body.querySelector(`#qMsg${i}`); if (msg) msg.textContent = en ? "Reading the screenshot…" : "Leyendo la captura…";
      try {
        const blob = await shrink(file);
        const att = await uploadBlob(blob, { name: file.name || "screenshot.jpg", kind: "photo", client_id: uid(), parent_kind: "room_item" });
        const p = st.products[i]; p.shot = att.id;
        try { const r = await api("product", { project_id: S.project.id, attachment_id: att.id }); if (r.readable) Object.assign(p, { name: p.name || r.name, store: p.store || r.store, price: r.price, unit: r.unit, model: r.model, color: r.color }); if (st.kind == null && r.kind) st.kind = r.kind; }
        catch (e) { p.readNote = e.message; }
      } catch (e) { toast(en ? "The screenshot didn't save. Try again." : "La captura no se guardó."); }
      modalDirty = true; draw();
    }
    function productBlock(i) {
      const p = st.products[i], label = st.products.length > 1 ? (i === 0 ? (en ? "Option A" : "Opción A") : (en ? "Option B" : "Opción B")) : "";
      return `${label ? lab(label) : ""}<div class="grid2"><label class="btn ghost" style="position:relative">${ic("cam", 20, 2)} ${en ? "Screenshot" : "Captura"}<input type="file" accept="image/*" data-shot="${i}" style="position:absolute;inset:0;opacity:0"></label><button type="button" class="btn ghost" data-pastelink="${i}">${ic("link", 20, 2)} ${en ? "Paste link" : "Pegar link"}</button></div>
        <span class="small" id="qMsg${i}">${p.readNote ? esc(p.readNote) : ""}</span>${qProduct(p, p.shot && p.name ? (en ? "✓ Read from your screenshot" : "✓ Leído de la captura") : "")}
        <label class="f">${en ? "Product name (optional)" : "Producto (opcional)"}<input class="in" data-pname="${i}" value="${esc(p.name || "")}" placeholder="${en ? "Or describe what you want" : "O describe lo que quieres"}"></label>
        <label class="f">${en ? "Link (optional)" : "Link (opcional)"}<input class="in" data-plink="${i}" inputmode="url" value="${esc(p.link || "")}" placeholder="https://"></label>`;
    }
    function draw() {
      const k = st.kind;
      if (st.step === "kind") {
        h2.textContent = en ? "Ask the project lead for a price" : "Pedir precio";
        body.innerHTML = `<span class="muted">${en ? "What would you like priced? You'll get the questions that matter for it." : "¿Qué quieres cotizar?"}</span>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${Object.keys(QK).map((key) => `<button type="button" class="card" data-kind="${key}" style="padding:12px 6px;align-items:center;gap:6px;cursor:pointer;box-shadow:none"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#214B66" stroke-width="1.7" aria-hidden="true">${QICON[key]}</svg><span style="font-weight:600;font-size:13px;text-align:center">${esc(qLabel(key))}</span></button>`).join("")}</div>
          <div class="small">${en ? "Not sure? Pick Something else and describe it. Screenshots help most." : "¿No sabes? Escoge Otra cosa y descríbelo."}</div>`;
        body.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => { st.kind = b.dataset.kind; st.step = "form"; modalDirty = true; draw(); }));
        return;
      }
      if (st.step === "form") {
        h2.textContent = qLabel(k) + (en ? " price" : "");
        const qs = QQ[k] || [];
        body.innerHTML = `${st.products.map((_, i) => productBlock(i)).join("")}
          ${st.products.length < 2 ? `<button type="button" class="btn small ghost" id="qOptB" style="align-self:flex-start">+ ${en ? "Compare with a second option" : "Comparar con otra opción"}</button>` : ""}
          ${lab(en ? "Where" : "Dónde")}<div class="chips">${S.D.rooms.map((r) => pill("data-qroom", r.id, r.name, st.rooms.includes(r.id))).join("")}</div>
          ${qs.map((q) => {
            const v = st.answers[q.k], label = en ? q.en : q.es;
            if (q.type === "area") return `<div class="grid2" style="align-items:end"><label class="f">${label}<input class="in" data-qnum="${q.k}" inputmode="numeric" value="${v && v !== "measure" ? esc(String(v)) : ""}" ${v === "measure" ? "disabled" : ""}></label><button type="button" class="pill" data-qmeasure="${q.k}" aria-pressed="${v === "measure" ? "true" : "false"}" style="min-height:48px">${en ? "Measure it for me" : "Que lo midan"}</button></div>`;
            if (q.type === "number") return `<label class="f">${label}<input class="in" data-qnum="${q.k}" inputmode="numeric" value="${v ? esc(String(v)) : ""}"></label>`;
            if (q.type === "text") return `<label class="f">${label}<input class="in" data-qtext="${q.k}" value="${esc(v || "")}" placeholder="${esc(q.ph || "")}"></label>`;
            const on = (o) => (q.multi ? (v || []).includes(o) : v === o);
            return `${lab(label)}<div class="chips">${q.opts.map((o) => pill("data-qopt", q.k + "|" + o[0], en ? o[1] : o[2], on(o[0]))).join("")}</div>${q.noteEn && v === "new" ? `<div class="small">${en ? q.noteEn : "Un lugar nuevo puede necesitar cableado o plomería nuevos."}</div>` : ""}`;
          }).join("")}
          ${lab(k === "other" ? (en ? "Describe what you want" : "Describe lo que quieres") : (en ? "Your own details" : "Tus detalles"))}
          ${st.extras.length ? `<div class="list">${st.extras.map((e, i) => `<div class="item" style="cursor:default"><div class="grow"><span class="small">${esc(e[0])}</span><span class="ttl">${esc(e[1])}</span></div><button type="button" class="iconbtn" data-qrm="${i}" aria-label="${en ? "Remove detail" : "Quitar"}">${ic("x", 18, 2)}</button></div>`).join("")}</div>` : ""}
          ${k === "other" ? `<textarea class="in" id="qNote" rows="3">${esc(st.note)}</textarea>` : `<div class="grid2"><input class="in" id="qXk" placeholder="${en ? "Detail (e.g. Finish)" : "Detalle"}"><input class="in" id="qXv" placeholder="${en ? "What you want" : "Lo que quieres"}"></div><button type="button" class="btn ghost small" id="qXadd">+ ${en ? "Add this detail" : "Agregar detalle"}</button>`}
          <button class="btn primary" id="qNext">${en ? "Next: review" : "Siguiente: revisar"}</button>`;
        bindForm(); return;
      }
      // review
      h2.textContent = en ? "Review your request" : "Revisar";
      const fake = { category: k, answers: Object.assign({ rooms: st.rooms }, st.answers) };
      body.innerHTML = `<section class="card" style="gap:6px"><div class="rowh"><b>${esc(qLabel(k))}</b><button type="button" class="btn small ghost" id="qEdit">${en ? "Edit" : "Editar"}</button></div>
          ${st.products.map((p, i) => qProduct(p, st.products.length > 1 ? (i ? "Option B" : "Option A") : "")).join("")}${qTable(qRows(fake))}${st.extras.map((e) => qTable([[e[0], e[1]]])).join("")}${st.note ? `<span class="small" style="color:var(--ink)">${esc(st.note)}</span>` : ""}</section>
        <label class="btn ghost small" style="position:relative">${ic("cam", 20, 2)} ${st.space.length ? (en ? `${st.space.length} photo(s) of the space added` : `${st.space.length} foto(s) agregadas`) : (en ? "Add a photo of the space (optional)" : "Foto del lugar (opcional)")}<input type="file" id="qSpace" accept="image/*" multiple style="position:absolute;inset:0;opacity:0"></label>
        ${lab(en ? "When" : "Cuándo")}<div class="chips">${pill("data-qtime", "now", en ? "With the current work" : "Con el trabajo de ahora", st.timing === "now")}${pill("data-qtime", "later", en ? "Later, just a price for now" : "Después, solo precio", st.timing === "later")}</div>
        <label class="f">${en ? "We'd like to stay under (optional)" : "Presupuesto (opcional)"}<input class="in" id="qBudget" inputmode="decimal" placeholder="$" value="${esc(st.budget)}"></label>
        <button class="btn primary" id="qSend">${en ? "Send to the project lead" : "Mandar al encargado"}</button>
        <div class="small">${en ? "The project lead answers with a price installed, what's included and any extra days, usually within 2 days. He may ask to measure first. Nothing changes until you approve." : "El encargado contesta con precio instalado, qué incluye y días extra. Nada cambia hasta que lo aprueben."}</div>`;
      body.querySelector("#qEdit").onclick = () => { st.step = "form"; draw(); };
      body.querySelector("#qSpace").onchange = (e) => { st.space = [...e.target.files].slice(0, 6); draw(); };
      body.querySelectorAll("[data-qtime]").forEach((b) => (b.onclick = () => { st.timing = b.dataset.qtime; draw(); }));
      body.querySelector("#qBudget").oninput = (e) => (st.budget = e.target.value);
      body.querySelector("#qSend").onclick = (e) => saving(e.target, send);
    }
    function takeLink(i, txt) {
      if (!String(txt || "").trim()) { st.products[i].link = null; return; }
      const p = parseStoreLink(txt); if (!p) { toast(en ? "That doesn't look like a web link." : "Eso no parece un link."); return; }
      Object.assign(st.products[i], { link: p.url, store: st.products[i].store || p.store, name: st.products[i].name || p.name, item_no: p.item_no }); modalDirty = true; draw();
    }
    function bindForm() {
      body.querySelectorAll("[data-shot]").forEach((inp) => (inp.onchange = () => { const f = inp.files[0]; if (f) readShot(Number(inp.dataset.shot), f); }));
      body.querySelectorAll("[data-pastelink]").forEach((b) => (b.onclick = async () => {
        const i = Number(b.dataset.pastelink); let txt = "";
        try { txt = await navigator.clipboard.readText(); } catch (e) {}
        if (!txt) { const f = body.querySelector(`[data-plink="${i}"]`); if (f) f.focus(); toast(en ? "Long-press the Link box and tap Paste." : "Deja presionado el cuadro de Link y toca Pegar."); return; }
        takeLink(i, txt);
      }));
      body.querySelectorAll("[data-plink]").forEach((inp) => (inp.onchange = () => takeLink(Number(inp.dataset.plink), inp.value)));
      body.querySelectorAll("[data-pname]").forEach((inp) => (inp.oninput = () => (st.products[Number(inp.dataset.pname)].name = inp.value)));
      const ob = body.querySelector("#qOptB"); if (ob) ob.onclick = () => { st.products.push({}); draw(); };
      body.querySelectorAll("[data-qroom]").forEach((b) => (b.onclick = () => { const id = b.dataset.qroom; st.rooms = st.rooms.includes(id) ? st.rooms.filter((x) => x !== id) : st.rooms.concat(id); draw(); }));
      body.querySelectorAll("[data-qopt]").forEach((b) => (b.onclick = () => {
        const [qk, v] = b.dataset.qopt.split("|"); const q = (QQ[st.kind] || []).find((x) => x.k === qk);
        if (q.multi) { const cur = st.answers[qk] || []; st.answers[qk] = cur.includes(v) ? cur.filter((x) => x !== v) : cur.concat(v); } else st.answers[qk] = st.answers[qk] === v ? undefined : v;
        modalDirty = true; draw();
      }));
      body.querySelectorAll("[data-qnum]").forEach((inp) => (inp.oninput = () => { const n = parseFloat(inp.value.replace(/[^0-9.]/g, "")); st.answers[inp.dataset.qnum] = isFinite(n) && n > 0 ? n : undefined; }));
      body.querySelectorAll("[data-qtext]").forEach((inp) => (inp.oninput = () => (st.answers[inp.dataset.qtext] = inp.value.trim() || undefined)));
      body.querySelectorAll("[data-qmeasure]").forEach((b) => (b.onclick = () => { const kk = b.dataset.qmeasure; st.answers[kk] = st.answers[kk] === "measure" ? undefined : "measure"; draw(); }));
      body.querySelectorAll("[data-qrm]").forEach((b) => (b.onclick = () => { st.extras.splice(Number(b.dataset.qrm), 1); draw(); }));
      const xa = body.querySelector("#qXadd"); if (xa) xa.onclick = () => { const a = val(m, "qXk"), b2 = val(m, "qXv"); if (!b2) { toast(en ? "Write what you want for this detail." : "Escribe el detalle."); return; } st.extras.push([a || (en ? "Detail" : "Detalle"), b2]); draw(); };
      const nt = body.querySelector("#qNote"); if (nt) nt.oninput = () => (st.note = nt.value);
      body.querySelector("#qNext").onclick = () => {
        const desc = st.products.some((p) => p.name || p.link || p.shot) || st.extras.length || st.note.trim();
        if (!desc) { toast(en ? "Add a screenshot, a link, a name or a detail so the project lead knows what to price." : "Agrega una captura, link o detalle."); return; }
        if (!st.rooms.length) { toast(en ? "Pick where it goes." : "Escoge dónde."); return; }
        st.step = "review"; draw();
      };
    }
    async function send() {
      const p0 = st.products[0] || {};
      const title = `${en ? "Price for" : "Precio para"}: ${(p0.name || qLabel(st.kind)).slice(0, 80)}`;
      const notes = [st.extras.map((e) => `${e[0]}: ${e[1]}`).join("\n"), st.note.trim()].filter(Boolean).join("\n") || null;
      const answers = Object.assign({}, st.answers, { rooms: st.rooms, timing: st.timing, budget_cents: st.budget ? toCents(st.budget) : null, extras: st.extras,
        products: st.products.filter((p) => p.name || p.link || p.shot).map((p) => ({ name: p.name || null, store: p.store || null, price: p.price != null ? p.price : null, unit: p.unit || null, model: p.model || null, color: p.color || null, item_no: p.item_no || null, link: safeLink(p.link), shot: p.shot || null })) });
      const links = answers.products.map((p) => p.link).filter(Boolean);
      const row = { project_id: S.project.id, room_id: st.rooms[0], title, notes, created_by: S.email, kind: "quote", category: st.kind, answers, links };
      const r = await sb.from("room_items").insert(row).select().single();
      if (r.error) throw /kind|category|answers|links/.test(r.error.message || "") ? new Error(en ? "This needs a quick database update first (ask Marc)." : "Falta una actualización (pregúntale a Marc).") : r.error;
      if (st.space.length) await uploadPhotos(st.space, "room_item", r.data.id);
      notify("room_item_added", r.data.id); trItem(r.data.id);
    }
    draw();
  }

  function modalQuoteView(x) {
    const en = L() === "en", st = QST[x.status] || QST.open, a = x.answers || {};
    const ch = x.change_id ? (S.D.changes || []).find((c) => c.id === x.change_id) : null;
    openModal(itemText(x, "title"), `<div class="small">${esc(qLabel(x.category))} · ${en ? "asked by" : "pidió"} ${esc(nameOf(x.created_by))} · ${esc(fWhen(x.created_at))}</div>
      <span class="chip ${st[0]}" style="align-self:flex-start">${esc(en ? st[1] : st[2])}</span>
      ${(a.products || []).map((p, i) => qProduct(p, (a.products || []).length > 1 ? (i ? (en ? "Option B" : "Opción B") : (en ? "Option A" : "Opción A")) : "")).join("")}
      <section class="card" style="gap:6px">${qTable(qRows(x)) || `<span class="small">—</span>`}${x.notes ? `<span class="small" style="color:var(--ink);white-space:pre-wrap">${esc(itemText(x, "notes"))}</span>` : ""}</section>
      ${isTr(x, "notes") ? `<details class="small"><summary>${en ? "Translated · see original" : "Traducido · ver original"}</summary><div style="white-space:pre-wrap;margin-top:6px">${esc(x.notes || "")}</div></details>` : ""}
      ${photosOf("room_item", x.id).length ? thumbs(photosOf("room_item", x.id)) : ""}
      ${x.response ? `<div class="small"><b>${en ? "Project lead:" : "Respuesta:"}</b> ${esc(itemText(x, "response"))}</div>` : ""}
      ${ch ? `<button class="btn ghost" id="qCh">${en ? "Open change" : "Ver cambio"} #${ch.number}</button>` : ""}
      ${isTeam() && !x.change_id && x.status !== "not_doing" ? `<div class="grid2"><button class="btn ghost" id="qMeasure">${en ? "I need to measure" : "Necesito medir"}</button><button class="btn primary" id="qPrice">${en ? "Give a price" : "Dar precio"}</button></div>
        <button class="btn ghost small" id="qAsk">${en ? "Ask a question in the room chat" : "Preguntar en el chat del cuarto"}</button>
        <button class="btn ghost small" id="qNo">${en ? "We won't do this (explain)" : "No se recomienda (explicar)"}</button>` : ""}
      ${isTeam() && ch && ch.status === "approved" && (a.products || []).length && moneyReady() ? `<button class="btn ghost small" id="qList">+ ${en ? "Add to the shopping list" : "Agregar a la lista de compras"}</button>` : ""}`, (m) => {
      const on = (id, fn) => { const b = m.querySelector("#" + id); if (b) b.onclick = fn; };
      on("qCh", async () => { closeModal(true); const th = await threadFor("room", x.room_id); if (th) go("chat/" + th.id); });
      on("qPrice", () => { closeModal(true); modalQuotePrice(x); });
      on("qAsk", async () => { closeModal(true); const th = await threadFor("room", x.room_id); if (th) go("chat/" + th.id); });
      on("qMeasure", (e) => saving(e.target, async () => { const r = await sb.from("room_items").update({ status: "measure", response: en ? "I'll come measure before giving a price." : "Voy a medir antes de dar el precio." }).eq("id", x.id); if (r.error) throw r.error; notify("room_item_answered", x.id); trItem(x.id); }));
      on("qNo", () => openModal(en ? "Why not?" : "¿Por qué no?", `<label class="f">${en ? "Short reason for the family" : "Razón corta para la familia"}<textarea class="in" id="nR" rows="3"></textarea></label><button class="btn primary" id="save">${t("save")}</button>`, (m2) => (m2.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (!val(m2, "nR")) throw new Error(en ? "Write a short reason." : "Escribe una razón corta.");
        const r = await sb.from("room_items").update({ status: "not_doing", response: val(m2, "nR") }).eq("id", x.id); if (r.error) throw r.error; notify("room_item_answered", x.id); trItem(x.id);
      }))));
      on("qList", (e) => saving(e.target, async () => {
        for (const p of a.products || []) { const r = await sb.from("materials").insert({ project_id: S.project.id, name: p.name || itemText(x, "title"), store: p.store, link: p.link || null, item_no: p.item_no || null, status: "to_buy" }); if (r.error) throw r.error; }
      }));
    });
  }

  // Ramon prices a request: a normal change order that also says what's included, what's not and how long the price is good.
  function modalQuotePrice(x) {
    const en = L() === "en", a = x.answers || {}, p0 = (a.products || [])[0] || {};
    const inc = QINC[x.category] || QINC.other;
    const defOn = (i) => !/Moving furniture|Leveling|Wallpaper|Plumbing changes|New wiring|Dimmer|Mover muebles|Nivelar|papel|plomería|Cableado/i.test(inc[i][0]);
    const scope = [p0.name ? `${p0.name}${p0.store ? " (" + p0.store + ")" : ""}` : itemText(x, "title"), qRows(Object.assign({}, x)).map(([k, v]) => `${k}: ${v}`).join(". ")].filter(Boolean).join(". ");
    const good = addDays(today(), 14);
    openModal(en ? "Give a price" : "Dar precio", `<label class="f">${en ? "Title the family sees" : "Título (la familia lo ve)"}<textarea class="in grow oneline" id="kT" rows="1">${esc((p0.name || qLabel(x.category)) + (en ? "" : ""))}</textarea></label>
      <label class="f">${en ? "What you'll do" : "Qué se va a hacer"}<textarea class="in" id="kS" rows="3">${esc(scope)}</textarea></label>
      <div class="grid2"><label class="f">${en ? "Price installed ($)" : "Precio instalado ($)"}<input class="in" id="kP" inputmode="decimal"></label><label class="f">${en ? "Extra days" : "Días extra"}<input class="in" id="kD" type="number" value="0"></label></div>
      <div class="f" style="font-size:13px;font-weight:600">${en ? "What's included? Anything unchecked shows as Not included." : "¿Qué incluye? Lo que no marques sale como No incluye."}</div>
      <div class="list" id="kInc">${inc.map((r, i) => `<label class="check">${esc(en ? r[0] : r[1])}<input type="checkbox" data-i="${i}" ${defOn(i) ? "checked" : ""}></label>`).join("")}</div>
      <div class="grid2"><input class="in" id="kAdd" placeholder="${en ? "Add a line" : "Agregar punto"}"><button type="button" class="btn ghost small" id="kAddB" style="min-height:48px">+ ${en ? "Add" : "Agregar"}</button></div>
      <label class="f">${en ? "Price good until" : "Precio válido hasta"}<input class="in" type="date" id="kV" value="${good}"></label>
      ${moneyReady() ? `<label class="f">🔒 ${en ? "Your cost ($, team only)" : "Tu costo ($, solo el equipo)"}<input class="in" id="kC" inputmode="decimal"></label>` : ""}
      <button class="btn primary" id="save">${en ? "Send for approval" : "Mandar para aprobar"}</button>
      <div class="small">${en ? "The family sees it in English and approves it like any change. Work starts only after they approve." : "La familia lo ve en inglés y lo aprueba como cualquier cambio. No se empieza hasta que lo aprueben."}</div>`, (m) => {
      const extra = []; let made = null;
      m.querySelector("#kAddB").onclick = () => { const v = val(m, "kAdd"); if (!v) return; extra.push(v); const l = document.createElement("label"); l.className = "check"; l.innerHTML = `${esc(v)}<input type="checkbox" data-x="${extra.length - 1}" checked>`; m.querySelector("#kInc").appendChild(l); m.querySelector("#kAdd").value = ""; };
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const pr = val(m, "kP"), dy = val(m, "kD");
        if (pr === "" || !(toCents(pr) > 0)) throw new Error(en ? "Enter the price installed." : "Escribe el precio instalado.");
        const includes = [], excludes = [];
        m.querySelectorAll("#kInc input[type=checkbox]").forEach((c) => { const txt = c.dataset.x != null ? extra[Number(c.dataset.x)] : inc[Number(c.dataset.i)][0]; (c.checked ? includes : excludes).push(txt); });
        const n = ((S.D.changes || []).reduce((mx, c) => Math.max(mx, c.number), 0) || 0) + 1;
        const c = await sb.from("changes").insert({ project_id: S.project.id, number: n, title: val(m, "kT") || itemText(x, "title"), current_version: 1, status: "sent" }).select().single(); if (c.error) throw c.error;
        const ver = { change_id: c.data.id, project_id: S.project.id, version: 1, scope: val(m, "kS") || val(m, "kT"), price_cents: toCents(pr), days_impact: Number(dy) || 0, room_ids: (a.rooms || [x.room_id]).filter(Boolean), includes, excludes, valid_until: val(m, "kV") || null };
        let cv = await sb.from("change_versions").insert(ver).select().single();
        if (cv.error && /includes|excludes|valid_until/.test(cv.error.message || "")) { delete ver.includes; delete ver.excludes; delete ver.valid_until; cv = await sb.from("change_versions").insert(ver).select().single(); }
        if (cv.error) throw cv.error;
        if (val(m, "kC")) await upsert("change_costs", { change_version_id: cv.data.id, project_id: S.project.id, materials_cents: toCents(val(m, "kC")) }, "change_version_id");
        await translateNow({ change_version_id: cv.data.id });
        const th = await threadFor("room", x.room_id) || await threadFor("general");
        const mr = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, kind: "approval", body: val(m, "kT"), lang: L(), meta: { change_id: c.data.id }, client_id: uid() }).select().single(); if (mr.error) throw mr.error;
        const u = await sb.from("room_items").update({ status: "priced", change_id: c.data.id }).eq("id", x.id); if (u.error) throw u.error;
        notify("change_needs_approval", c.data.id);
        made = { id: c.data.id, cv: cv.data, extra: { number: n, title: val(m, "kT"), links: x.links || [] } };
      }).then((ok) => { if (ok && made) afterChangeCreated(made.id, made.cv, made.extra); });
    });
  }

  /* --------------------------- Agreements: Signed (both sides sign), Confirmed (one tap, locked), Saved (files) */
  const agrReady = () => Array.isArray(S.D.agreements);
  const AGR_ST = { sent: ["c-warn", "Waiting for signature", "Esperando firma"], partly_signed: ["c-warn", "Partly signed", "Firmado en parte"], complete: ["c-ok", "✓ Signed", "✓ Firmado"], declined: ["c-mute", "Not agreed", "No aceptado"], void: ["c-mute", "Replaced", "Reemplazado"], expired: ["c-mute", "Expired", "Vencido"], draft: ["c-mute", "Draft", "Borrador"] };
  function agrChip(a) {
    const en = L() === "en";
    if (a.status === "complete") return a.level === 2 ? `<span class="chip c-ok">✓ ${en ? "Signed" : "Firmado"}</span>` : `<span class="chip c-info">✓ ${en ? "Confirmed" : "Confirmado"}</span>`;
    if (a.status === "sent" || a.status === "partly_signed") return `<span class="chip c-warn">${a.level === 2 ? (en ? "Needs signature" : "Falta firma") : (en ? "Needs confirming" : "Falta confirmar")}</span>`;
    const s = AGR_ST[a.status] || AGR_ST.draft; return `<span class="chip ${s[0]}">${esc(en ? s[1] : s[2])}</span>`;
  }
  const agrSigs = (a) => (S.D.agreementSigs || []).filter((s) => s.agreement_id === a.id);
  const mySig = (a) => agrSigs(a).find((s) => s.email === S.email);
  const waitingOnMe = (a) => S.role === "decision" && (a.status === "sent" || a.status === "partly_signed") && !mySig(a) && !(a.valid_until && a.valid_until < today());
  const agrForVersion = (cvId) => (S.D.agreements || []).find((a) => a.source_kind === "change_version" && a.source_id === cvId && a.status !== "void");
  const SIGN_LIMIT = 500000; // both Josh and Annabel sign at $5,000 and up

  // Signature pad: finger or mouse. Returns a PNG on save.
  function sigPad(m, holderId) {
    const box = m.querySelector("#" + holderId); const c = document.createElement("canvas");
    const w = box.clientWidth || 320, h = 120, r = window.devicePixelRatio || 1; c.width = w * r; c.height = h * r; c.style.cssText = `width:${w}px;height:${h}px;touch-action:none;display:block`;
    box.appendChild(c); const g = c.getContext("2d"); g.scale(r, r); g.lineWidth = 2.5; g.lineCap = "round"; g.strokeStyle = "#192B38";
    let down = false, marks = 0, last = null;
    const pt = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    c.onpointerdown = (e) => { down = true; last = pt(e); c.setPointerCapture(e.pointerId); };
    c.onpointermove = (e) => { if (!down) return; const p = pt(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; marks++; modalDirty = true; };
    c.onpointerup = () => (down = false);
    return { clear: () => { g.clearRect(0, 0, w, h); marks = 0; }, empty: () => marks < 8, blob: () => new Promise((res) => c.toBlob(res, "image/png")) };
  }
  async function uploadSig(pad) { const b = await pad.blob(); const att = await uploadBlob(b, { name: "signature.png", kind: "photo", client_id: uid() }); return att.id; }
  const padHtml = (id) => `<div class="f" style="font-size:13px;font-weight:600">${L() === "en" ? "Sign with your finger" : "Firma con el dedo"}</div><div style="position:relative;border:1.5px dashed var(--field);border-radius:12px;background:#fff"><div id="${id}"></div><button type="button" class="btn small ghost" data-clear="${id}" style="position:absolute;right:8px;top:8px;min-height:32px">${L() === "en" ? "Clear" : "Borrar"}</button></div>`;

  function agrRows(a) {
    const en = L() === "en", b = a.body || {}, rows = [];
    if (b.estimate) {
      rows.push([en ? "Estimated total" : "Total estimado", fMoney(a.amount_cents)]);
      if (b.est_days) rows.push([en ? "Working days (about)" : "Días de trabajo (aprox.)", String(b.est_days)]);
    } else {
    if (a.amount_cents) rows.push([en ? "This change" : "Este cambio", (a.amount_cents > 0 ? "+" : "−") + fMoney(Math.abs(a.amount_cents))]);
    if (b.new_total_cents) rows.push([en ? "New project total" : "Nuevo total", fMoney(b.new_total_cents)]);
    }
    if (a.days_impact) rows.push([en ? "Schedule" : "Días", (a.days_impact > 0 ? "+" : "") + a.days_impact + (en ? " days" : " días")]);
    if (b.payment_effect) rows.push([b.estimate ? (en ? "Billing" : "Cobro") : (en ? "Payments" : "Pagos"), b.payment_effect]);
    if (a.valid_until) rows.push([en ? "Price good until" : "Válido hasta", fDate(a.valid_until)]);
    return rows;
  }
  function agrBody(a) {
    const en = L() === "en", b = a.body || {};
    return `<section class="card" style="gap:6px"><span class="small">${isFamily() ? (a.kind === "contract" ? ((a.body || {}).change_order ? (en ? "Change order" : "Orden de cambio") : (en ? "Contract" : "Contrato")) : (en ? "Agreement" : "Acuerdo")) : a.level === 2 ? (en ? "Signed agreement" : "Acuerdo firmado") : (en ? "Recorded agreement" : "Acuerdo registrado")} A-${a.number}${b.change_number ? ` · ${en ? "Change" : "Cambio"} #${b.change_number}` : ""}</span><h2 style="font-size:18px">${esc(a.title)}</h2><span style="white-space:pre-wrap">${esc(a.summary)}</span>
      ${(b.links || []).map((u) => safeLink(u) ? `<a class="small" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${en ? "Product link" : "Link del producto"} ↗</a>` : "").join("")}</section>
      ${(b.includes || []).length || (b.excludes || []).length ? `<section class="card" style="gap:4px">${(b.includes || []).length ? `<b>${en ? "Included" : "Incluye"}</b>${b.includes.map((x) => `<span class="small" style="color:var(--ink)">✓ ${esc(x)}</span>`).join("")}` : ""}${(b.excludes || []).length ? `<b style="margin-top:6px">${en ? "Not included" : "No incluye"}</b>${b.excludes.map((x) => `<span class="small" style="color:var(--ink)">— ${esc(x)}</span>`).join("")}` : ""}</section>` : ""}
      ${agrRows(a).length ? `<section class="card" style="gap:6px">${qTable(agrRows(a).map(([k, v]) => [k, String(v)]))}</section>` : ""}`;
  }
  function modalAgreementView(a) {
    const en = L() === "en", sigs = agrSigs(a);
    openModal(`A-${a.number} · ${a.title}`, `${agrChip(a)}${agrBody(a)}
      ${sigs.length || !isFamily() ? `<section class="card" style="gap:4px"><b>${en ? "Signatures" : "Firmas"}</b>${sigs.map((s) => `<div class="rowh small"><span>${esc(s.name)} · ${s.party === "contractor" ? (en ? "contractor" : "contratista") : (en ? "owner" : "dueño")}</span><span>${s.method === "paper" ? (en ? "signed on paper" : "firmado en papel") : s.method === "signature" ? (en ? "signed" : "firmó") : (en ? "confirmed" : "confirmó")} · ${esc(fWhen(s.created_at))}</span></div>`).join("") || `<span class="small">—</span>`}
        ${a.status === "partly_signed" ? `<span class="small">${en ? "Waiting for the second signature." : "Falta la segunda firma."}</span>` : ""}</section>` : ""}
      ${a.status === "complete" ? `<span class="small">${a.level === 2 ? (en ? "Locked. It can't be edited. A change is always a new agreement." : "Bloqueado. Un cambio siempre es un acuerdo nuevo.") : (en ? "Recorded agreement, not a contract change. Locked." : "Acuerdo registrado, no cambia el contrato. Bloqueado.")}</span>` : ""}
      ${a.status !== "draft" ? `<button class="btn ghost" id="aPdf">${ic("file", 20, 2)} ${en ? "Open PDF" : "Abrir PDF"}</button>` : ""}
      ${waitingOnMe(a) ? `<button class="btn primary" id="aSign">${a.level === 2 ? (en ? "Sign" : "Firmar") : (en ? "Confirm" : "Confirmar")}</button>` : a.valid_until && a.valid_until < today() && a.status !== "complete" ? `<div class="small" style="color:var(--warn);font-weight:600">${en ? "This price expired. Ask the project lead for an updated price." : "Este precio venció."}</div>` : ""}`, (m) => {
      const s = m.querySelector("#aSign"); if (s) s.onclick = () => { closeModal(true); modalSign(a); };
      const pd = m.querySelector("#aPdf"); if (pd) pd.onclick = () => openAgreementPdf(a);
    });
  }
  function modalSign(a) {
    const en = L() === "en", consent = (S.D.consents || []).some((c) => c.email === S.email), isCt = a.kind === "contract" && !!(a.body || {}).contract, C = isCt ? a.body.contract : null;
    const days = isCt && C.cancel_days === 5 ? (en ? "Five" : "Cinco") : (en ? "Three" : "Tres");
    openModal(isCt ? (en ? "Sign the contract" : "Firmar el contrato") : a.level === 2 ? (en ? "Sign" : "Firmar") + ` A-${a.number}` : (en ? "Confirm" : "Confirmar") + ` A-${a.number}`, `<div class="small">${isCt ? `${esc((C.company || {}).legal_name || "")} · ${esc(C.title)} · ${fMoney(a.amount_cents)}${C.lines.some((l) => l.unit === "at_cost") ? (en ? " + materials" : " + materiales") : ""}` : `${esc(a.title)}${a.amount_cents ? " · " + (a.amount_cents > 0 ? "+" : "−") + fMoney(Math.abs(a.amount_cents)) : ""}${(a.body || {}).new_total_cents ? ` · ${en ? "new total" : "nuevo total"} ${fMoney(a.body.new_total_cents)}` : ""}`}</div>
      ${isCt ? `<div class="ctview" id="ctView" tabindex="0" role="document" aria-label="${en ? "The contract. Scroll to the end to sign." : "El contrato. Baja hasta el final para firmar."}"><div class="small" style="padding:14px">${en ? "Loading the contract…" : "Cargando el contrato…"}</div></div>
        <div class="rowh" style="margin-top:-6px"><span class="small" id="ctProg">${en ? "Scroll to the end of the contract to sign." : "Baja hasta el final del contrato para firmar."}</span><button class="btn small ghost" type="button" id="ctFull" style="white-space:nowrap">${en ? "Full size" : "Tamaño completo"}</button></div>` : ""}
      ${consent ? "" : `<label class="check" style="align-items:flex-start;gap:12px"><span>${isCt ? (en ? "I agree to sign and receive this contract electronically. I can download a copy any time or ask for paper." : "Acepto firmar y recibir este contrato de forma electrónica.") : en ? "I agree to sign and receive agreements electronically. I can download a copy any time." : "Acepto firmar y recibir acuerdos de forma electrónica."}</span><input type="checkbox" id="sCon"></label>`}
      ${a.level === 2 ? `<label class="f">${en ? "Type your full name" : "Escribe tu nombre completo"}<input class="in" id="sName" value="${esc(S.myName || "")}"></label>${padHtml("sPad")}` : `<span class="muted">${en ? "Confirming saves this so nobody has to remember it. It doesn't change the contract." : "Confirmar lo guarda para que nadie tenga que recordarlo."}</span>`}
      <button class="btn primary" id="save" ${isCt ? "disabled" : ""}>${isCt ? (en ? "Sign the contract" : "Firmar el contrato") : a.level === 2 ? (en ? "Sign" : "Firmar") : (en ? "Confirm" : "Confirmar")}</button>
      <div class="small">${isCt ? (en ? "The contractor signed when sending it. Your signed copy is saved in your Binder and emailed to you right away." : "La empresa firmó al mandarlo. Tu copia firmada se guarda y te llega por correo.") : a.level === 2 ? (en ? "The project lead signed when sending it. Work starts only after it's signed." : "El encargado firmó al mandarlo.") : ""}</div>`, (m) => {
      const pad = a.level === 2 ? sigPad(m, "sPad") : null;
      let readPages = 0;
      const fu = m.querySelector("#ctFull"); if (fu) fu.onclick = () => openAgreementPdf(a); // zoom in on a phone; reading still means scrolling to the end here
      if (isCt) contractViewer(a, m.querySelector("#ctView"), (n) => { readPages = n; const p2 = m.querySelector("#ctProg"); if (p2) p2.innerHTML = `✓ ${en ? `Read to the end (${n} pages).` : `Leído hasta el final (${n} páginas).`}`; const sv = m.querySelector("#save"); if (sv) sv.disabled = false; });
      const cl = m.querySelector("[data-clear]"); if (cl) cl.onclick = () => pad.clear();
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (isCt && !readPages) throw new Error(en ? "Scroll to the end of the contract first." : "Primero baja hasta el final del contrato.");
        if (!consent) { if (!m.querySelector("#sCon").checked) throw new Error(en ? "Check the box to sign electronically." : "Marca la casilla para firmar."); const c = await sb.from("esign_consents").insert({ project_id: S.project.id, statement: "I agree to sign and receive agreements electronically. I can download a copy any time.", device: navigator.userAgent.slice(0, 180) }); if (c.error && !/duplicate/.test(c.error.message || "")) throw c.error; }
        let sig = null;
        if (a.level === 2) { if (val(m, "sName").length < 3) throw new Error(en ? "Type your full name." : "Escribe tu nombre completo."); if (pad.empty()) throw new Error(en ? "Sign in the box." : "Firma en el cuadro."); sig = await uploadSig(pad); }
        const r = await sb.rpc("sign_agreement", { p_id: a.id, p_name: a.level === 2 ? val(m, "sName") : S.myName || S.email, p_signature: sig, p_hash: a.content_hash, p_device: ((isCt ? `Read all ${readPages} pages before signing · ` : "") + navigator.userAgent).slice(0, 180) });
        if (r.error) throw r.error;
        const res = r.data || {};
        if (!res.ok) throw new Error({ changed: en ? "This changed since it was sent. Reopen it." : "Cambió. Ábrelo otra vez.", expired: en ? "This price expired. Ask the project lead for an updated price." : "Este precio venció.", already_signed: en ? "You already signed this." : "Ya firmaste.", not_allowed: en ? "Only the homeowner can sign." : "Solo la familia firma." }[res.code] || t("not_saved"));
        if (res.complete && a.kind === "change_order" && (a.body || {}).change_id) {
          const summary = `Change #${a.body.change_number} signed as agreement A-${a.number}: ${a.title} · ${(a.amount_cents >= 0 ? "+" : "−") + fMoney(Math.abs(a.amount_cents))} · ${a.days_impact || 0} days · ${a.summary}`;
          const ap = await sb.rpc("approve_record", { p_kind: "change", p_record: a.body.change_id, p_version: a.source_version || 1, p_decision: "approved", p_summary: summary, p_device: navigator.userAgent.slice(0, 180) });
          if (ap.error) console.warn(ap.error); notify("change_approved", a.body.change_id);
        } else notify("agreement_signed", a.id);
        if (res.complete && a.kind === "contract" && (a.body || {}).estimate) { const ae = await sb.rpc("accept_estimate", { p_agreement: a.id }); if (ae.error) console.warn(ae.error); }
        if (res.complete) api("agreement-pdf", { agreement_id: a.id, email: true }).catch(() => {}); // the signed PDF goes to everyone's email
      });
    });
  }
  // Ramon (or the owner) makes the agreement for a change order and signs it when sending.
  async function makeChangeAgreement(changeId, cv, extra) {
    const en = L() === "en";
    const tr = await sb.from("record_translations").select("en").eq("kind", "change_version").eq("record_id", cv.id).maybeSingle();
    const ch = (S.D.changes || []).find((c) => c.id === changeId) || {};
    const enT = (tr.data && tr.data.en) || {};
    const rp = moneyReady() || S.seesMoney ? revenueParts() : { revenue: 0 };
    const nextN = ((S.D.agreements || []).reduce((mx, a) => Math.max(mx, a.number), 0) || 0) + 1;
    const amount = Number(cv.price_cents || 0);
    const row = { project_id: S.project.id, number: nextN, level: 2, kind: "change_order", audience: "money", title: enT.title || (extra && extra.title) || ch.title || "Change", summary: enT.scope || cv.scope || "",
      body: { change_id: changeId, change_number: (extra && extra.number) || ch.number, includes: cv.includes || [], excludes: cv.excludes || [], links: (extra && extra.links) || [], new_total_cents: rp.revenue + amount, payment_effect: en ? "Added to the last payment, due on completion" : "Added to the last payment, due on completion" },
      amount_cents: amount, days_impact: Number(cv.days_impact || 0), valid_until: cv.valid_until || null, source_kind: "change_version", source_id: cv.id, source_version: cv.version || 1,
      owner_signers: Math.abs(amount) >= SIGN_LIMIT ? 2 : 1, rules: ((S.project.settings || {}).agreement_rules) || "california" };
    const r = await sb.from("agreements").insert(row).select().single(); if (r.error) throw r.error;
    return r.data;
  }
  function modalSendAgreement(a) {
    const en = L() === "en", isCt = a.kind === "contract" && !!(a.body || {}).contract, ctCo = isCt ? a.body.contract.company || {} : {};
    openModal(isCt ? (en ? "Sign and send the contract" : "Firmar y mandar el contrato") : en ? `Sign and send A-${a.number}` : `Firmar y mandar A-${a.number}`, `${isCt ? `<section class="card" style="gap:4px"><div class="rowh small"><span>${esc(a.body.contract.title)}</span><b style="color:var(--ink)">${fMoney(a.amount_cents)}${a.body.contract.lines.some((l) => l.unit === "at_cost") ? (en ? " + materials" : " + materiales") : ""}</b></div><div class="rowh small"><span>${en ? "Owner" : "Dueño"}</span><b style="color:var(--ink)">${esc(a.body.contract.owner_names)}</b></div></section>` : agrBody(a)}
      <div class="small">${en ? "The family sees it in English." : "La familia lo ve en inglés."} ${a.owner_signers === 2 ? (en ? `${famName()} both sign (over $5,000).` : `Firman ${famName()} (más de $5,000).`) : ""}</div>
      <label class="f">${en ? "Your full name" : "Tu nombre completo"}<input class="in" id="sName" value="${esc(S.myName || "")}"></label>${padHtml("sPad")}
      ${isCt ? `<div class="grid2"><button class="btn ghost" id="sPrev">${ic("file", 18, 2)} ${en ? "Read the full contract" : "Leer el contrato completo"}</button>${a.status === "draft" ? `<button class="btn ghost" id="sEdit">${en ? "Edit pictures or details" : "Editar fotos o datos"}</button>` : ""}</div>` : ""}
      <label class="check" style="align-items:flex-start;gap:12px"><span>${isCt ? (en ? `I sign for ${esc(ctCo.legal_name || "the contractor")}. Work doesn't start until ${famName()} signs.` : `Firmo por ${esc(ctCo.legal_name || "la empresa")}. No empezamos hasta que ${famName()} firme.`) : en ? "I sign for the contractor. We don't start this work until the family signs." : "Firmo como contratista. No empezamos este trabajo hasta que la familia firme."}</span><input type="checkbox" id="sOk"></label>
      <button class="btn primary" id="save">${isCt ? (en ? `Sign and send to ${famName()}` : `Firmar y mandar a ${famName()}`) : en ? "Sign and send" : "Firmar y mandar"}</button>${isCt ? `<span class="small">${en ? `${famName()} gets an email and sees it in their Binder.` : `${famName()} recibe un correo y lo ve en su Carpeta.`}</span>` : ""}`, (m) => {
      const pad = sigPad(m, "sPad"); m.querySelector("[data-clear]").onclick = () => pad.clear();
      const pv = m.querySelector("#sPrev"); if (pv) pv.onclick = () => openAgreementPdf(a);
      const ed = m.querySelector("#sEdit"); if (ed) ed.onclick = () => { closeModal(true); modalMakeContract(); };
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        if (!m.querySelector("#sOk").checked) throw new Error(en ? "Check the box first." : "Marca la casilla.");
        if (val(m, "sName").length < 3 || pad.empty()) throw new Error(en ? "Type your name and sign." : "Escribe tu nombre y firma.");
        const sig = await uploadSig(pad);
        const r = await sb.rpc("send_agreement", { p_id: a.id, p_name: val(m, "sName"), p_signature: sig, p_device: navigator.userAgent.slice(0, 180) });
        if (r.error) throw r.error; if (!(r.data || {}).ok) throw new Error(t("not_saved"));
        notify("agreement_sent", a.id);
      });
    });
  }
  // After a change order is created: make its agreement and open Sign and send. Falls back to the old approve if agreements aren't set up yet.
  async function afterChangeCreated(changeId, cv, extra) {
    if (!agrReady() || !isTeam()) return;
    try { const a = await makeChangeAgreement(changeId, cv, extra); await loadAll(); modalSendAgreement(a); }
    catch (e) { console.warn(e); toast(L() === "en" ? "Saved. The agreement couldn't be made; open the change to try again." : "Guardado. No se pudo hacer el acuerdo."); }
  }
  // part "wait": only the Waiting for you card (the family Binder puts it first); "rest": everything else.
  function agreementsSection(part) {
    if (!agrReady()) return "";
    const en = L() === "en", list = (S.D.agreements || []).filter((a) => a.status !== "draft" || isTeam()).slice().sort((x, y) => y.number - x.number);
    const wait = list.filter(waitingOnMe), f = S.agrFilter || "all";
    const payDue = canDecide() && !isTeam() ? (S.D.payments || []).filter((p) => p.status === "requested") : [];
    const shown = list.filter((a) => a.status !== "draft" && !wait.includes(a) && (f === "all" || (f === "signed" && a.level === 2) || (f === "confirmed" && a.level === 1)));
    const drafts = isTeam() ? list.filter((a) => a.status === "draft") : [];
    const item = (a) => `<button class="item" data-act="agreement" data-id="${a.id}"><div class="grow"><span class="ttl">A-${a.number} · ${esc(a.title)}</span><span class="small">${a.amount_cents ? (a.amount_cents > 0 ? "+" : "−") + fMoney(Math.abs(a.amount_cents)) + " · " : ""}${esc(fDate((a.completed_at || a.sent_at || a.created_at).slice(0, 10)))}</span></div>${agrChip(a)}</button>`;
    const FB = canDecide() && !isTeam() ? familyBill() : null, fbPay = FB ? FB.fb : null, wait2 = (fbPay ? wait.filter((a) => a.id !== fbPay.id) : wait).filter((a) => !(isFamily() && a.kind === "contract"));
    const waitHtml = wait2.length || FB ? `<section class="card" style="border:2px solid var(--primary)"><div class="rowh"><h2>${en ? "Waiting for you" : "Pendiente"}</h2><span class="chip c-warn">${wait2.length + (FB ? 1 : 0)}</span></div>${FB ? payCard() : ""}${wait2.length ? `<div class="list">${wait2.map(item).join("")}</div>` : ""}</section>` : "";
    if (part === "wait") return waitHtml;
    return `${part === "rest" ? "" : waitHtml}
      ${isTeam() ? `<div class="chips">${["final_signoff", "plan_approval", "other"].map((k) => `<button class="pill" data-act="agr-new" data-k="${k}">+ ${esc(AGR_TEMPLATES[k][en ? 0 : 1])}</button>`).join("")}</div>` : ""}
      ${drafts.length ? `<section class="card"><h2>${en ? "Not sent yet" : "Sin mandar"}</h2><div class="list">${drafts.map((a) => item(a).replace('data-act="agreement"', 'data-act="agreement-send"')).join("")}</div></section>` : ""}
      ${list.length ? `<section class="card"><div class="rowh"><h2>${en ? "Agreements" : "Acuerdos"}</h2></div><div class="chips">${[["all", "All", "Todos"], ["signed", "Signed", "Firmados"], ["confirmed", "Confirmed", "Confirmados"]].map(([k, e2, s2]) => `<button class="pill" data-act="agr-filter" data-k="${k}" aria-pressed="${f === k}">${en ? e2 : s2}</button>`).join("")}</div><div class="list">${shown.map(item).join("") || `<span class="muted">${wait.length ? (en ? "Nothing else yet. The ones waiting for you are above." : "Nada más por ahora. Los que te tocan están arriba.") : (en ? "None yet." : "Ninguno.")}</span>`}</div>
        <details class="small"><summary>${en ? "What do Signed and Confirmed mean?" : "¿Qué significa Firmado y Confirmado?"}</summary><div style="margin-top:6px;color:var(--ink)">${en ? "<b>Signed</b>: changes the price, the schedule or the work in the contract. Both sides sign, as California requires.<br><b>Confirmed</b>: something agreed that doesn't change the contract, saved so nobody has to remember it.<br>Plans, permits and receipts are saved in Documents below." : "<b>Firmado</b>: cambia precio, días o trabajo. Firman los dos.<br><b>Confirmado</b>: algo acordado que no cambia el contrato."}</div></details></section>` : ""}`;
  }

  // Recorded agreements (and the door to signed ones): from a chat message, or from a template (final sign-off, plan approval).
  const AGR_TEMPLATES = {
    chat: ["Save as agreement", "Guardar como acuerdo"],
    final_signoff: ["Final walkthrough sign-off", "Entrega final"],
    plan_approval: ["Plan approval", "Aprobar plano"],
    other: ["Other agreement", "Otro acuerdo"],
  };
  function modalSaveAgreement(opts) {
    opts = opts || {}; const en = L() === "en", kind = opts.kind || "chat", m0 = opts.msg;
    const done = (S.D.punch || []).filter((p) => p.status === "done").length, open = (S.D.punch || []).filter((p) => p.status !== "done").length;
    const pre = {
      chat: m0 ? [msgText(m0).slice(0, 60), msgText(m0)] : ["", ""],
      final_signoff: [en ? "Final walkthrough: work complete" : "Entrega final: trabajo terminado", (en ? `We walked the job together. The punch list is complete (${done} items done${open ? `, ${open} still open` : ""}). The warranty starts ${fDate(today())}.` : `Revisamos el trabajo juntos. La lista de pendientes está completa (${done} hechos${open ? `, ${open} abiertos` : ""}). La garantía empieza el ${fDate(today())}.`)],
      plan_approval: [(en ? "Plan approved: " : "Plano aprobado: ") + (opts.doc ? opts.doc.title || opts.doc.name || "" : ""), en ? "This version of the plan is the one we build from." : "Esta versión del plano es la que se construye."],
      other: ["", ""],
    }[kind] || ["", ""];
    const qs = [["price", "The price", "El precio"], ["days", "The number of days", "Los días"], ["scope", "The work in the contract (even at $0)", "El trabajo del contrato (aunque sea $0)"]];
    openModal((AGR_TEMPLATES[kind] || AGR_TEMPLATES.other)[en ? 0 : 1], `${m0 ? `<section class="card" style="gap:4px"><span class="small">${esc(nameOf(m0.author_email))} · ${esc(fAgo(m0.created_at))}</span><span>“${esc(msgText(m0))}”</span></section>` : ""}
      ${kind === "plan_approval" ? `<label class="f">${en ? "Which plan" : "Qué plano"}<select class="in" id="gDoc">${(S.D.documents || []).map((d) => `<option value="${d.id}">${esc(d.title || d.name || "")}</option>`).join("")}</select></label>` : ""}
      <label class="f">${en ? "Short title" : "Título corto"}<textarea class="in grow oneline" id="gT" rows="1">${esc(pre[0])}</textarea></label>
      <label class="f">${en ? "What was agreed" : "Lo que acordaron"} <span class="small">(${en ? "the family sees it in English" : "la familia lo ve en inglés"})</span><textarea class="in" id="gS" rows="3">${esc(pre[1])}</textarea></label>
      ${kind === "final_signoff" || kind === "plan_approval" ? "" : `<div class="f" style="font-size:13px;font-weight:600">${en ? "Does it change any of these?" : "¿Cambia algo de esto?"}</div>
      <div class="chips">${qs.map(([k, e2, s2]) => `<button type="button" class="pill" data-q="${k}" aria-pressed="false">${en ? e2 : s2}</button>`).join("")}</div>`}
      <div id="gLvl"></div>
      <button class="btn primary" id="save">${en ? "Send to confirm" : "Mandar para confirmar"}</button>`, (m) => {
      const on = new Set();
      const lvl = () => agreementLevel({ kind, changes_scope: on.has("scope"), amount_cents: on.has("price") ? 1 : 0, days_impact: on.has("days") ? 1 : 0 }, (S.project.settings || {}).agreement_rules || "california");
      const show = () => {
        const two = lvl() === 2;
        m.querySelector("#gLvl").innerHTML = two ? `<div class="card" style="background:var(--warnbg);border-color:var(--warnbg);gap:4px"><b style="color:var(--warn)">${en ? "This needs signatures" : "Esto necesita firma"}</b><span class="small" style="color:var(--ink)">${en ? "It changes the price, the schedule or the work in the contract, so both sides sign before the work starts." : "Cambia precio, días o trabajo del contrato. Firman los dos antes de empezar, aunque sea gratis."}</span></div>`
          : `<span class="small">${en ? "Recorded agreement: the family confirms it and it's locked in Agreements. It doesn't change the contract." : "Acuerdo registrado: la familia lo confirma y queda guardado. No cambia el contrato."}</span>`;
        m.querySelector("#save").textContent = two ? (en ? "Make a change order to sign" : "Hacer cambio para firmar") : (en ? "Send to confirm" : "Mandar para confirmar");
      };
      m.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { const k = b.dataset.q; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute("aria-pressed", on.has(k)); show(); }));
      show();
      m.querySelector("#save").onclick = (e) => {
        if (lvl() === 2) { closeModal(true); modalChange(m0 || { body: val(m, "gS"), thread_id: (S.D.threads.find((x) => x.kind === "general") || {}).id }); return; }
        const dsel = m.querySelector("#gDoc"); if (dsel) opts.doc = (S.D.documents || []).find((d) => d.id === dsel.value) || null;
        saving(e.target, async () => {
          if (!val(m, "gT") || !val(m, "gS")) throw new Error(en ? "Write a title and what was agreed." : "Escribe título y lo acordado.");
          let enF = { title: val(m, "gT"), summary: val(m, "gS") };
          if (L() !== "en") { try { const tr = await api("translate", { project_id: S.project.id, fields: enF }); if (tr && tr.en) enF = { title: tr.en.title || enF.title, summary: tr.en.summary || enF.summary }; } catch (err) {} }
          const n = ((S.D.agreements || []).reduce((mx, a) => Math.max(mx, a.number), 0) || 0) + 1;
          const row = { project_id: S.project.id, number: n, level: 1, kind, audience: "all", title: enF.title.slice(0, 120), summary: enF.summary, body: { es: { title: val(m, "gT"), summary: val(m, "gS") }, doc_id: opts.doc ? opts.doc.id : null }, source_kind: m0 ? "message" : opts.doc ? "document" : null, source_id: m0 ? m0.id : opts.doc ? opts.doc.id : null, rules: (S.project.settings || {}).agreement_rules || "california" };
          const r = await sb.from("agreements").insert(row).select().single(); if (r.error) throw r.error;
          const s2 = await sb.rpc("send_agreement", { p_id: r.data.id, p_name: S.myName || S.email, p_signature: null, p_device: navigator.userAgent.slice(0, 180) });
          if (s2.error || !(s2.data || {}).ok) throw s2.error || new Error(t("not_saved"));
          const th = m0 ? S.D.threads.find((x) => x.id === m0.thread_id) : await threadFor("general");
          if (th) { const nm = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, kind: "text", body: (en ? "Agreement to confirm: " : "Acuerdo para confirmar: ") + val(m, "gT"), lang: L(), meta: { agreement_id: r.data.id }, client_id: uid() }).select("id").single();
            if (nm.data) await translateNow({ message_id: nm.data.id }); }
          notify("agreement_sent", r.data.id);
        });
      };
    });
  }
  // The card shown in chat for an agreement message.
  function agreementCard(m) {
    const a = (S.D.agreements || []).find((x) => x.id === (m.meta || {}).agreement_id); if (!a) return "";
    const en = L() === "en", es = (a.body || {}).es;
    return `<div class="card" style="border:2px solid var(--primary);padding:12px;gap:6px;box-shadow:none"><span style="font-size:12px;font-weight:700;color:var(--primary)">${en ? "AGREEMENT" : "ACUERDO"} A-${a.number}</span>
      <b>${esc(!en && es ? es.title : a.title)}</b><span class="small" style="color:var(--ink)">${esc(!en && es ? es.summary : a.summary)}</span>
      <div class="row" style="align-items:center;flex-wrap:wrap">${agrChip(a)}${waitingOnMe(a) ? `<button class="btn small primary" data-act="agreement" data-id="${a.id}">${a.level === 2 ? (en ? "Review and sign" : "Firmar") : (en ? "Confirm" : "Confirmar")}</button>` : `<button class="btn small ghost" data-act="agreement" data-id="${a.id}">${en ? "Open" : "Ver"}</button>`}</div></div>`;
  }
  // A finish choice that changes the price: Ramon makes it a signed agreement (the family already chose it).
  async function makeChoiceAgreement(sel) {
    const en = L() === "en", o = selOptions(sel).find((k) => k.key === sel.chosen_option) || {};
    const amount = Number(o.price_delta_cents || 0); const rp = revenueParts();
    const n = ((S.D.agreements || []).reduce((mx, a) => Math.max(mx, a.number), 0) || 0) + 1;
    const title = `${sel.title || sel.name || (en ? "Finish choice" : "Acabado")}: ${o.label || o.name || sel.chosen_option}`;
    const row = { project_id: S.project.id, number: n, level: 2, kind: "finish_choice", audience: "money", title, summary: `Owner's finish choice: ${o.label || o.name || sel.chosen_option}${o.note ? " (" + o.note + ")" : ""}. ${amount >= 0 ? "Upgrade over the included option" : "Credit compared with the included option"}: ${fMoney(Math.abs(amount))}.`,
      body: { selection_id: sel.id, option_key: sel.chosen_option, new_total_cents: rp.revenue, payment_effect: "Added to the last payment, due on completion" }, amount_cents: amount, source_kind: "selection", source_id: sel.id, owner_signers: Math.abs(amount) >= SIGN_LIMIT ? 2 : 1, rules: (S.project.settings || {}).agreement_rules || "california" };
    const r = await sb.from("agreements").insert(row).select().single(); if (r.error) throw r.error;
    await loadAll(); modalSendAgreement(r.data);
  }
  const choiceAgreement = (sel) => (S.D.agreements || []).find((a) => a.source_kind === "selection" && a.source_id === sel.id && (a.body || {}).option_key === sel.chosen_option && a.status !== "void");
  async function agreementPdfBytes(a) {
    const { data } = await sb.auth.getSession(); const tok = data && data.session && data.session.access_token;
    const r = await fetch("/api/agreement-pdf", { method: "POST", headers: { authorization: "Bearer " + tok, "content-type": "application/json" }, body: JSON.stringify({ agreement_id: a.id }) });
    if (!r.ok) throw new Error("pdf " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }
  // The contract's own PDF, page by page, inside the sign sheet. onEnd(pages) fires once they reach the bottom.
  // If the viewer can't load, an Open button stands in (opening the PDF counts as reading it).
  async function contractViewer(a, box, onEnd) {
    const en = L() === "en"; let done = false;
    const end = (n) => { if (!done) { done = true; onEnd(n); } };
    try {
      const bytes = await agreementPdfBytes(a);
      const lib = await import("/vendor/pdfjs/pdf.min.mjs");
      lib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
      const pdf = await lib.getDocument({ data: bytes, isEvalSupported: false, standardFontDataUrl: "/vendor/pdfjs/standard_fonts/" }).promise, n = pdf.numPages;
      box.innerHTML = "";
      const w = Math.max(240, box.clientWidth - 16), dpr = Math.min(2, window.devicePixelRatio || 1);
      for (let i = 1; i <= n; i++) {
        const pgx = await pdf.getPage(i), v1 = pgx.getViewport({ scale: 1 }), v = pgx.getViewport({ scale: (w / v1.width) * dpr });
        const c = document.createElement("canvas"); c.width = v.width; c.height = v.height; c.style.width = w + "px"; c.setAttribute("aria-label", (en ? "Page " : "Página ") + i);
        box.appendChild(c); await pgx.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
      }
      const tail = document.createElement("div"); tail.className = "small"; tail.style.cssText = "text-align:center;padding:6px 0 10px"; tail.textContent = en ? `End of the contract · ${n} pages` : `Fin del contrato · ${n} páginas`; box.appendChild(tail);
      const check = () => { if (box.scrollTop + box.clientHeight >= box.scrollHeight - 24) end(n); };
      box.addEventListener("scroll", check, { passive: true }); check();
    } catch (e) {
      console.warn(e);
      box.innerHTML = `<div style="padding:14px;display:flex;flex-direction:column;gap:8px"><span class="small">${en ? "The contract couldn't show here. Open it, read it, then come back to sign." : "No se pudo mostrar aquí. Ábrelo, léelo y regresa a firmar."}</span><button class="btn ghost" type="button">${ic("file", 18, 2)} ${en ? "Open the contract" : "Abrir el contrato"}</button></div>`;
      box.querySelector("button").onclick = () => { openAgreementPdf(a); end(0); };
    }
  }
  // PDFs open inside the app (2026-12-27, Marc: "I click but nothing happens"): a phone home-screen app blocks new tabs, so
  // a sheet shows "Building…", then the pages, with Download / Share. getBytes() returns the PDF's bytes.
  function pdfSheet(title, getBytes, fileName) {
    // Its own layer on top of whatever sheet is open (a sign sheet, the final bill, a contract draft), so closing it goes back
    // to that sheet with nothing lost. Closes with the X at the top right.
    const en = L() === "en", old = document.getElementById("pdfLayer"); if (old) old.remove();
    const m = document.createElement("div"); m.className = "modal"; m.id = "pdfLayer"; m.style.zIndex = "1000";
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="iconbtn" data-px aria-label="${esc(t("close"))}">${ic("x", 22, 2)}</button></header><div class="body" style="display:flex;flex-direction:column;gap:12px">
      <div id="pdfBox" style="max-height:62vh;overflow:auto;background:#EEF1F4;border-radius:12px;padding:8px"><div class="small" style="padding:18px;text-align:center">${en ? "Building the PDF… With receipt photos this can take up to 30 seconds." : "Haciendo el PDF… Con fotos puede tardar hasta 30 segundos."}</div></div>
      <div class="grid2"><button class="btn ghost" id="pdfDl" disabled>${en ? "Download" : "Descargar"}</button><button class="btn ghost" id="pdfSh" disabled>${en ? "Share or save" : "Compartir o guardar"}</button></div></div></div>`;
    document.body.appendChild(m); const prevOv = document.body.style.overflow; document.body.style.overflow = "hidden";
    let url = null; const close = () => { m.remove(); if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); document.body.style.overflow = document.getElementById("modal") ? "hidden" : prevOv === "hidden" ? "" : prevOv; };
    m.querySelector("[data-px]").onclick = close;
    const box = m.querySelector("#pdfBox");
    (async () => {
      try {
        const bytes = await Promise.race([getBytes(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 90000))]);
        const blob = new Blob([bytes], { type: "application/pdf" }); url = URL.createObjectURL(blob); const file = (() => { try { return new File([blob], fileName, { type: "application/pdf" }); } catch (e) { return null; } })();
        const dl = m.querySelector("#pdfDl"), sh = m.querySelector("#pdfSh"); dl.disabled = false; sh.disabled = false;
        dl.onclick = () => { const l = document.createElement("a"); l.href = url; l.download = fileName; document.body.appendChild(l); l.click(); l.remove(); };
        sh.onclick = async () => { try { if (file && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: fileName }); else window.open(url, "_blank") || dl.onclick(); } catch (e) {} };
        try {
          const lib = await import("/vendor/pdfjs/pdf.min.mjs"); lib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
          const pdf = await lib.getDocument({ data: bytes.slice(0), isEvalSupported: false, standardFontDataUrl: "/vendor/pdfjs/standard_fonts/" }).promise;
          box.innerHTML = ""; const w = Math.max(240, box.clientWidth - 16), dpr = Math.min(2, window.devicePixelRatio || 1);
          for (let i = 1; i <= pdf.numPages; i++) { if (!box.isConnected) break; const pg = await pdf.getPage(i), v1 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: (w / v1.width) * dpr });
            const c = document.createElement("canvas"); c.width = v.width; c.height = v.height; c.style.cssText = `width:${w}px;display:block;margin:0 auto 8px;background:#fff`; box.appendChild(c); await pg.render({ canvasContext: c.getContext("2d"), viewport: v }).promise; }
        } catch (e) { console.warn(e); box.innerHTML = `<div class="small" style="padding:18px;text-align:center">${en ? "The PDF is ready. Tap Download or Share to open it." : "El PDF está listo. Toca Descargar o Compartir."}</div>`; }
      } catch (e) { console.warn(e); const msg = String((e && e.message) || ""), code = (msg.match(/^pdf (\d+)/) || [])[1];
        box.innerHTML = `<div class="small" style="padding:18px 18px 8px;text-align:center;color:var(--err)">${en ? (msg === "timeout" ? "It's taking too long. Close this and try again in a minute." : code ? `The PDF couldn't be built (error ${esc(code)}). Close this and try again.` : "No internet connection reached the app. Check your Wi-Fi or signal, then try again.") : code ? `No se pudo hacer el PDF (error ${esc(code)}).` : "Sin conexión. Revisa tu Wi-Fi o señal."}</div><div style="text-align:center;padding-bottom:12px"><button class="btn small ghost" id="pdfRetry">${en ? "Try again" : "Intentar otra vez"}</button></div>`;
        const rt = box.querySelector("#pdfRetry"); if (rt) rt.onclick = () => pdfSheet(title, getBytes, fileName); }
    })();
  }
  async function openAgreementPdf(a) {
    const en = L() === "en"; S.openedPdf = S.openedPdf || {}; S.openedPdf[a.id] = true;
    const fb = a.kind === "final_signoff" && (a.body || {}).final_bill;
    pdfSheet(fb ? (en ? `Final bill A-${a.number}` : `Factura final A-${a.number}`) : `A-${a.number} · ${a.title || ""}`, () => agreementPdfBytes(a), `${fb ? "Final-bill" : "Agreement"}-A-${a.number}.pdf`);
  }


  /* --------------------------- Files and money */
  /* --------------------------- Office: the team's hub (owner, admin, lead). The family, designer and subs keep "Agreements". */
  const officeName = () => (L() === "en" ? "Office" : "Oficina");
  // Everything across the app that is waiting on the team, newest first within each kind.
  function officeTodo() {
    const en = L() === "en", out = [];
    (S.D.roomItems || []).filter((x) => x.kind === "quote" && ["open", "measure"].includes(x.status || "open") && !x.change_id && !x.archived_at)
      .forEach((x) => out.push({ chip: ["c-warn", en ? "Price" : "Precio"], title: `${first(x.created_by)} ${en ? "asked for a price" : "pidió precio"}: ${itemText(x, "title").replace(/^\s*(price for|precio para)\s*:\s*/i, "")}`,
        sub: `${fAgo(x.created_at)}${x.category ? " · " + qLabel(x.category) : ""}${x.status === "measure" ? " · " + (en ? "you're measuring" : "vas a medir") : ""}`, act: "room-item", id: x.id, btn: en ? "Price it" : "Dar precio" }));
    (S.D.agreements || []).filter((a) => a.status === "draft").forEach((a) => out.push({ chip: ["c-warn", en ? "Draft" : "Borrador"], title: `${a.title || ""}${a.amount_cents ? " · " + (a.amount_cents > 0 ? "+" : "") + fMoney(a.amount_cents) : ""}`,
      sub: a.level === 2 ? (en ? "Needs your signature, then the family's" : "Falta tu firma y luego la de la familia") : (en ? "Send it so the family can confirm" : "Mándalo para que la familia confirme"), act: "agreement-send", id: a.id, btn: en ? "Sign & send" : "Firmar y mandar", btn2: en ? "Set aside" : "Hacer a un lado", act2: "agreement-void" }));
    (S.D.payments || []).filter((p) => p.status === "sent").forEach((p) => out.push({ chip: ["c-info", en ? "Payment" : "Pago"], title: `${first(p.sent_by || "")} ${en ? "says they sent" : "dice que mandó"} ${fMoney(p.sent_amount_cents != null ? p.sent_amount_cents : p.amount_cents)}`,
      sub: `${p.sent_ref ? p.sent_ref + " · " : ""}${p.sent_at ? fAgo(p.sent_at) : ""}`, act: "pay-received", id: p.id, btn: en ? "Got it" : "Recibido" }));
    S.D.messages.filter((m) => m.needs_answer_from === S.email && !m.answered_at).forEach((m) => out.push({ chip: ["c-warn", en ? "Answer" : "Contestar"], title: `${first(m.author_email)}: “${msgText(m).slice(0, 70)}${msgText(m).length > 70 ? "…" : ""}”`,
      sub: `${en ? "Chat" : "Chat"} · ${fAgo(m.created_at)}`, go: "chat/" + m.thread_id }));
    const finds = (S.D.finds || []).filter((f) => f.status === "requested");
    if (finds.length) out.push({ chip: ["c-warn", en ? "Store" : "Tienda"], title: `${en ? nOf(finds.length, "store find", "store finds") : nOf(finds.length, "cosa de la tienda", "cosas de la tienda")} ${en ? "from" : "de"} ${[...new Set(finds.map((f) => first(f.created_by)))].join(en ? " & " : " y ")}`,
      sub: finds.slice(0, 2).map((f) => f.name).join(", ") + (finds.length > 2 ? "…" : ""), go: "compras" });
    (S.D.finds || []).filter((f) => f.status === "needs_price").forEach((f) => out.push({ chip: ["c-info", en ? "Price" : "Precio"], title: `${en ? "Send a price" : "Mandar precio"}: ${f.name}`, sub: `${first(f.created_by)} · ${findList(f)}`, act: "find-change", id: f.id, btn: en ? "Make change order" : "Hacer cambio" }));
    if (moneyReady()) {
      const J = jobTotals(), miss = missingLaborDays();
      if (miss.length) out.push({ chip: ["c-mute", en ? "Hours" : "Horas"], title: miss.length === 1 ? (en ? "A work day has no crew hours" : "Un día sin horas del equipo") : (en ? `${miss.length} work days have no crew hours` : `${miss.length} días sin horas del equipo`),
        sub: `${actLabel(miss[0].act)} · ${fDate(miss[0].cur.visit_date)}`, act: "labor-day", id: miss[0].v.id });
      if (J.unlinked.length) out.push({ chip: ["c-mute", en ? "Link" : "Ligar"], title: en ? nOf(J.unlinked.length, "receipt isn't linked to work", "receipts aren't linked to work") : nOf(J.unlinked.length, "recibo sin trabajo", "recibos sin trabajo"), sub: fM(J.unlinkedCents), act: "link-costs" });
      J.works.filter((r) => r.w.over).forEach((r) => out.push({ chip: ["c-err", en ? "Over" : "Pasado"], title: `${r.a.title} ${en ? "is over budget" : "pasó el presupuesto"}`, sub: `${en ? "Spent + still to pay" : "Gastado + por pagar"} ${fM(r.w.A + r.w.C)} · ${en ? "budget" : "presupuesto"} ${fM(r.w.B)}`, act: "work-money", id: r.a.id }));
      const noPrice = MX().mats.filter((m) => !m.archived_at && ["ordered", "backordered"].includes(m.status) && !m.est_cents);
      if (noPrice.length) out.push({ chip: ["c-mute", en ? "Price" : "Precio"], title: en ? nOf(noPrice.length, "ordered item has no price", "ordered items have no price") : nOf(noPrice.length, "pedido sin precio", "pedidos sin precio"), sub: noPrice.slice(0, 2).map((m) => m.name).join(", "), go: "compras" });
    }
    try { estTodos(en).forEach((x) => out.push(x)); } catch (e) { console.warn(e); }
    return out;
  }
  function officeRow(x) {
    const target = x.go ? `data-go="${esc(x.go)}"` : `data-act="${x.act}"${x.id ? ` data-id="${x.id}"` : ""}`;
    const head = `<div class="rowh" style="gap:8px;align-items:flex-start"><span class="ttl" style="flex:1">${esc(x.title)}</span><span class="chip ${x.chip[0]}">${esc(x.chip[1])}</span></div>${x.sub ? `<span class="small">${esc(x.sub)}</span>` : ""}`;
    return x.btn ? `<div class="item" style="flex-direction:column;align-items:stretch;gap:4px;cursor:default">${head}<div class="row" style="gap:8px;margin-top:4px"><button class="btn small primary" style="min-height:40px" ${target}>${esc(x.btn)}</button>${x.btn2 ? `<button class="btn small ghost" style="min-height:40px" data-act="${x.act2}" data-id="${x.id}">${esc(x.btn2)}</button>` : ""}</div></div>`
      : `<button class="item" style="flex-direction:column;align-items:stretch;gap:4px" ${target}>${head}</button>`;
  }
  function officeTile(icon, title, sub, attrs, primary) {
    return `<button class="otile${primary ? " primary" : ""}" ${attrs}>${ic(icon, 26, 2)}<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</button>`;
  }
  // Today's crew visit that still needs hours (subs log nothing), else the oldest missing day.
  function hoursTarget() {
    if (!moneyReady()) return { label: "" };
    const en = L() === "en", td = today(), logs = MX().logs;
    const todays = visitRows().filter((r) => r.act && r.cur.visit_date === td && r.v.crew_status !== "canceled" && !(r.act.sub_emails || []).length);
    const open = todays.find((r) => !logs.some((l) => l.activity_id === r.act.id && l.work_day === td));
    if (open) return { id: open.v.id, label: en ? "Today: not logged" : "Hoy: sin registrar" };
    const miss = hrsMissing();
    if (miss.length) return { id: miss[0].visitId, miss: miss[0], label: en ? nOf(miss.length, "day missing", "days missing") : nOf(miss.length, "día falta", "días faltan") };
    return { label: todays.length ? (en ? "Today: logged ✓" : "Hoy: registrado ✓") : (en ? "No crew day today" : "Hoy no hay día de equipo") };
  }
  /* --------------------------- Crew hours (2026-12-21): every logged day by phase, a week grid you can tap to fix, each person, and insights.
     One record per work item per day (crew_logs, written only by log_crew_day). Phase comes from the date, like receipts and Log today.
     Leads see hours only. Owners/admin (canRates) also see cost and Insights. Overtime marks show only when the job turns them on
     (projects.settings.crew_pay.overtime, owners, Settings or this page). Taking hours off saves 0 hours: nothing is deleted. */
  const hrsN = (n) => String(Math.round(n * 100) / 100);
  const crewNameOf = (e) => { const c = (S.D.crew || []).find((x) => x.id === e.crew_id); return (c && c.name) || e.name || "—"; };
  const crewPay = () => { const c = ((S.project && S.project.settings) || {}).crew_pay || {}; return { ot: c.overtime === true, day: c.pay === "day" }; };
  const logHrs = (l) => Number(l.total_hours) || (l.entries || []).reduce((t2, e) => t2 + (Number(e.hours) || 0), 0);
  const liveLogs = () => MX().logs.filter((l) => logHrs(l) > 0);
  const logEntries = (l) => (l.entries || []).filter((e) => Number(e.hours) > 0);
  const personKey = (e) => e.crew_id || "n:" + (e.name || "").toLowerCase();
  const phaseNums = () => { const l = phaseList().map((x) => x.n); return l.length ? l : [1]; };
  const phaseOfDay = (d) => { const l = phaseList(); if (!l.length) return 1; for (const r of l) if (inPhase(d, r.n)) return r.n; return curPhaseN(); };
  const phaseTtl = (n) => (hasPhases() ? phaseName(n) : (L() === "en" ? "This job" : "Esta obra"));
  // Downloading payroll stamps exported_at, which also moves updated_at; a later edit shows as "Changed after payroll".
  const changedAfterPay = (l) => !!(l.exported_at && l.updated_at && new Date(l.updated_at) - new Date(l.exported_at) > 5 * 60000);
  const sDay = (d) => fDate(d, { weekday: "short", month: "short", day: "numeric" });
  const rateOf = (crewId) => { const r = (S.D.crewRates || []).find((x) => x.crew_id === crewId); return r ? Number(r.rate_cents) : null; };
  // Cost of entries the way the database prices them (shown before saving; the saved cost comes from the database).
  const entriesCost = (ents) => ents.reduce((s2, e) => { const r = rateOf(e.crew_id); return s2 + (crewPay().day ? (r == null ? 21600 : r) : Number(e.hours) * (r == null ? 2700 : r)); }, 0);
  function crewHours(from, to) {
    const logs = liveLogs().filter((l) => l.work_day >= from && l.work_day <= to).slice().sort((x, y) => x.work_day.localeCompare(y.work_day));
    const map = {};
    logs.forEach((l) => logEntries(l).forEach((e) => { const h = Number(e.hours); const k = personKey(e);
      const p = map[k] || (map[k] = { key: k, name: crewNameOf(e), days: {}, total: 0 }); p.days[l.work_day] = (p.days[l.work_day] || 0) + h; p.total += h; }));
    return { logs, people: Object.values(map).sort((x, y) => x.name.localeCompare(y.name)) };
  }
  const weekOf = (d) => addDays(d, -((parseD(d).getDay() + 6) % 7));
  // Duplicates (2026-12-21, Marc): the same person with hours on two work items the same day. Allowed only on purpose ("split the day").
  const dupNames = (l) => logEntries(l).filter((e) => liveLogs().some((o) => o.id !== l.id && o.work_day === l.work_day && logEntries(o).some((x) => personKey(x) === personKey(e)))).map(crewNameOf);
  const dupLogs = () => liveLogs().filter((l) => dupNames(l).length);
  // A box in an hours sheet: lists people who already have hours that day on other work, and asks what to do before Save works.
  function dupGuard(m, sel, read, onChange) {
    const en = L() === "en"; let choice = "";
    const conflicts = () => { const { days, aid, ents, exceptId } = read(), keys = new Set(ents.map(personKey)), out = [];
      days.forEach((d) => liveLogs().filter((l) => l.work_day === d && l.id !== exceptId && (l.activity_id || null) !== (aid || null)).forEach((l) => {
        const names = logEntries(l).filter((e) => keys.has(personKey(e))); if (names.length) out.push({ l, names }); }));
      return out; };
    const g = {
      render() {
        const box = m.querySelector(sel), cs = conflicts(); if (!box) return true;
        if (!cs.length) { box.innerHTML = ""; choice = ""; return true; }
        const wk = (l) => { const a = (S.D.activities || []).find((x) => x.id === l.activity_id); return a ? actLabel(a) : (en ? "General" : "General"); };
        box.innerHTML = `<section class="card warnc" style="gap:8px;padding:10px 12px"><b>${en ? "Possible duplicate" : "Posible duplicado"}</b>
          ${cs.map((c) => `<span class="small" style="color:var(--ink)">${esc(sDay(c.l.work_day))}: <b>${esc(c.names.map(crewNameOf).join(", "))}</b> ${en ? "already " + (c.names.length === 1 ? "has" : "have") + " hours on" : "ya tiene horas en"} <b>${esc(wk(c.l))}</b> (${c.names.map((e) => hrsN(Number(e.hours)) + " h").join(", ")})</span>`).join("")}
          <div class="chips"><button type="button" class="pill" data-dup="move" aria-pressed="${choice === "move"}">${en ? "Replace those hours" : "Reemplazar esas horas"}</button><button type="button" class="pill" data-dup="split" aria-pressed="${choice === "split"}">${en ? "They split the day on purpose" : "Dividieron el día a propósito"}</button></div>
          <span class="small">${choice === "move" ? (en ? "Saving takes them off the other entry (kept in the history)." : "Al guardar se quitan de la otra entrada (queda en el historial).") : choice === "split" ? (en ? "Both entries stay. Check the total for the day." : "Las dos entradas quedan.") : (en ? "Pick one to save." : "Escoge una para guardar.")}</span></section>`;
        box.querySelectorAll("[data-dup]").forEach((b) => (b.onclick = () => { choice = b.dataset.dup; onChange(); }));
        return !!choice;
      },
      async apply() { if (choice !== "move") return;
        for (const c of conflicts()) { const keys = new Set(c.names.map(personKey));
          const r = await sb.rpc("log_crew_day", { p_project: S.project.id, p_activity: c.l.activity_id || null, p_visit: c.l.visit_id || null, p_day: c.l.work_day, p_entries: logEntries(c.l).filter((e) => !keys.has(personKey(e))) });
          if (r.error || !r.data || !r.data.ok) throw new Error(t("not_saved")); } },
      get choice() { return choice; },
    };
    return g;
  }
  // Work days with no hours: visits (as before) plus scheduled crew work with no visit days (work put on the schedule from the estimate).
  function hrsMissing() {
    if (!moneyReady()) return [];
    const td = today(), from = addDays(td, -21), logs = MX().logs, out = [], seen = new Set();
    const has = (aid, d) => logs.some((l) => l.activity_id === aid && l.work_day === d);
    missingLaborDays().forEach((r) => { seen.add(r.act.id + r.cur.visit_date); out.push({ day: r.cur.visit_date, act: r.act, visitId: r.v.id }); });
    const withVisits = new Set((S.D.visits || []).map((v) => v.activity_id));
    (S.D.activities || []).forEach((a) => {
      if (withVisits.has(a.id) || a.archived_at || (a.sub_emails || []).length || (a.done_by && a.done_by !== "crew") || ["tentative", "canceled"].includes(a.status) || !a.start_date || !a.end_date) return;
      for (let d = a.start_date > from ? a.start_date : from; d <= a.end_date && d < td; d = addDays(d, 1)) {
        if ([0, 6].includes(parseD(d).getDay()) || phaseClosed(phaseOfDay(d)) || has(a.id, d) || seen.has(a.id + d)) continue;
        out.push({ day: d, act: a });
      }
    });
    return out.sort((x, y) => y.day.localeCompare(x.day));
  }
  function pageCrewHours() {
    const en = L() === "en";
    if (!moneyReady()) return `<section class="card"><b>${en ? "Crew hours aren't turned on for this job." : "Las horas no están activas en esta obra."}</b></section>`;
    const money = canRates(), cp = crewPay();
    let v = S.hrsView || "days"; if (v === "insights" && !money) v = "days";
    const views = [["days", en ? "Days" : "Días"], ["week", en ? "Week" : "Semana"], ["people", en ? "People" : "Personas"]].concat(money ? [["insights", en ? "Insights" : "Análisis"]] : []);
    const seg = `<div class="seg" role="group" aria-label="${en ? "View" : "Vista"}">${views.map(([k, lb]) => `<button data-act="hrs-view" data-v="${k}" aria-pressed="${v === k}" style="flex:1;padding:0 6px">${lb}</button>`).join("")}</div>`;
    const pay = isOwner() ? `<button class="btn small ghost" data-act="crew-pay" style="align-self:flex-start;text-align:left">${en ? "Crew pay" : "Pago del equipo"}: ${cp.day ? (en ? "flat day rate" : "pago por día") : (en ? "hourly" : "por hora")} · ${en ? "overtime alerts" : "avisos de tiempo extra"} ${cp.ot ? (en ? "on" : "sí") : (en ? "off" : "no")} · ${en ? "Change" : "Cambiar"}</button>` : "";
    const top = `<section class="card" style="gap:10px">${seg}<button class="btn primary" data-act="hrs-add">+ ${en ? "Add hours" : "Agregar horas"}</button>${pay}</section>`;
    const miss = hrsMissing();
    const strip = miss.length && v !== "insights" ? `<section class="card warnc" style="gap:6px"><b>${en ? nOf(miss.length, "work day has no hours", "work days have no hours") : nOf(miss.length, "día de trabajo sin horas", "días de trabajo sin horas")}</b>
      <span class="small" style="color:var(--ink)">${esc(miss.slice(0, 3).map((x) => `${sDay(x.day)} · ${actLabel(x.act)}`).join(" · "))}${miss.length > 3 ? " …" : ""}</span>
      <button class="btn small primary" data-act="hrs-miss" style="align-self:flex-start">${en ? "Add hours" : "Agregar horas"}</button></section>` : "";
    const dn = dupLogs().length;
    const dupStrip = dn && v === "days" ? `<section class="card warnc" style="gap:4px"><b>⚠ ${en ? nOf(dn, "entry looks like a duplicate", "entries look like duplicates") : nOf(dn, "entrada parece duplicada", "entradas parecen duplicadas")}</b><span class="small" style="color:var(--ink)">${en ? "The same person has hours on two work items the same day. Open one and fix it, or take it off." : "La misma persona tiene horas en dos trabajos el mismo día. Abre una y corrígela o quítala."}</span></section>` : "";
    const body = v === "week" ? hrsWeek(en, cp) : v === "people" ? hrsPeople(en, cp, money) : v === "insights" ? hrsInsights(en, cp) : hrsDays(en, cp, money);
    return top + dupStrip + strip + body;
  }
  function hrsPhaseChips(cur, allLabel) {
    if (!hasPhases()) return "";
    const en = L() === "en";
    return `<div class="chips">${allLabel ? `<button type="button" class="pill" data-act="hrs-phase" data-n="all" aria-pressed="${cur === "all"}">${allLabel}</button>` : ""}${phaseNums().slice().reverse().map((n) => `<button type="button" class="pill" data-act="hrs-phase" data-n="${n}" aria-pressed="${String(cur) === String(n)}">${en ? "Phase" : "Fase"} ${n}</button>`).join("")}</div>`;
  }
  function hrsLogRow(l, en, cp, money, who) {
    const a = (S.D.activities || []).find((x) => x.id === l.activity_id), n = phaseOfDay(l.work_day), lock = phaseClosed(n) && !isOwner();
    const ents = logEntries(l).filter((e) => !who || personKey(e) === who).map((e) => `${crewNameOf(e)} ${hrsN(Number(e.hours))}${cp.ot && Number(e.hours) > 8 ? (en ? " (over 8 h)" : " (más de 8 h)") : ""}`).join(" · ");
    return `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(sDay(l.work_day))} · ${esc(a ? actLabel(a) : l.activity_id ? (en ? "Removed work" : "Trabajo quitado") : "General")}</span>
      <span class="small">${esc(ents)} · <b>${hrsN(logHrs(l))} h</b>${money ? " · " + fM(l.cost_cents) : ""}</span>${changedAfterPay(l) ? `<span class="small" style="color:#8A5A00;font-weight:600">${en ? "Changed after payroll" : "Cambiado después de la nómina"}</span>` : ""}${(() => { const dn = dupNames(l); return dn.length ? `<span class="small" style="color:#8A5A00;font-weight:600">⚠ ${en ? "Possible duplicate" : "Posible duplicado"}: ${esc(dn.join(", "))} ${en ? "also logged on other work this day" : "también tiene horas en otro trabajo este día"}</span>` : ""; })()}</div>
      ${lock ? `<span class="small">${en ? "Closed" : "Cerrada"}</span>` : `<button class="btn small ghost" data-act="hrs-edit" data-id="${l.id}">${en ? "Edit" : "Editar"}</button>`}</div>`;
  }
  function hrsDays(en, cp, money) {
    const ph = S.hrsPhase || "all", who = S.hrsWho || "", logs = liveLogs().slice().sort((x, y) => y.work_day.localeCompare(x.work_day) || String(y.updated_at || "").localeCompare(String(x.updated_at || "")));
    const ppl = {}; logs.forEach((l) => logEntries(l).forEach((e) => (ppl[personKey(e)] = crewNameOf(e))));
    const whoChips = Object.keys(ppl).length > 1 ? `<div class="chips"><button type="button" class="pill" data-act="hrs-who" data-k="" aria-pressed="${!who}">${en ? "Everyone" : "Todos"}</button>${Object.entries(ppl).sort((x, y) => x[1].localeCompare(y[1])).map(([k, nm]) => `<button type="button" class="pill" data-act="hrs-who" data-k="${esc(k)}" aria-pressed="${who === k}">${esc(nm)}</button>`).join("")}</div>` : "";
    const filters = hrsPhaseChips(ph, en ? "All phases" : "Todas") + whoChips;
    const mine = who ? logs.filter((l) => logEntries(l).some((e) => personKey(e) === who)) : logs;
    const hOf = (l) => (who ? logEntries(l).filter((e) => personKey(e) === who).reduce((s2, e) => s2 + Number(e.hours), 0) : logHrs(l));
    const cards = phaseNums().slice().reverse().filter((n) => ph === "all" || String(ph) === String(n)).map((n) => {
      const rows = mine.filter((l) => phaseOfDay(l.work_day) === n); if (!rows.length && ph === "all") return "";
      const hrs = rows.reduce((s2, l) => s2 + hOf(l), 0), cost = rows.reduce((s2, l) => s2 + Number(l.cost_cents || 0), 0), days = new Set(rows.map((l) => l.work_day)).size;
      const closed = phaseClosed(n), open = !closed || ph !== "all" || (S.hrsOpen || {})[n];
      const head = `<div class="rowh"><h2>${esc(phaseTtl(n))}</h2><b class="tnum">${hrsN(hrs)} h${money && !who ? " · " + fM(cost) : ""}</b></div>`;
      if (!open) return `<section class="card" style="gap:6px">${head}<button class="btn small ghost" data-act="hrs-open" data-n="${n}" style="align-self:flex-start">${en ? "Closed" : "Cerrada"} · ${en ? nOf(days, "day", "days") : nOf(days, "día", "días")} · ${en ? "Show days" : "Ver días"}</button></section>`;
      return `<section class="card${n === curPhaseN() && !closed ? " gold" : ""}" style="gap:6px">${head}${closed ? `<span class="small">${en ? "Closed" : "Cerrada"}${isOwner() ? (en ? " · owners can still fix hours; the saved report stays as it was" : " · los dueños aún pueden corregir; el reporte guardado no cambia") : ""}</span>` : ""}
        <div class="list">${rows.map((l) => hrsLogRow(l, en, cp, money, who)).join("") || `<div class="empty">${en ? "No hours in this phase yet." : "Sin horas en esta fase."}</div>`}</div></section>`;
    }).join("");
    return (filters ? `<section class="card" style="gap:8px">${filters}</section>` : "") + (cards || `<section class="card"><div class="empty">${en ? "No hours logged yet." : "Sin horas todavía."}</div><span class="small">${en ? "Tap + Add hours, or use Done for today at the end of a work day." : "Toca + Agregar horas, o Terminamos hoy al final del día."}</span></section>`);
  }
  function hrsWeek(en, cp) {
    const thisWk = weekOf(today()), mon = S.hrsWeek || thisWk, sun = addDays(mon, 6), days = [...Array(7)].map((_, i) => addDays(mon, i));
    const { people } = crewHours(mon, sun), total = people.reduce((t2, p) => t2 + p.total, 0);
    const dn = en ? ["M", "T", "W", "T", "F", "S", "S"] : ["L", "M", "M", "J", "V", "S", "D"];
    const rng = `${fDate(mon, { month: "short", day: "numeric" })} – ${fDate(sun, { month: "short", day: "numeric" })}`;
    const flag = `<span class="hrsflag" aria-hidden="true">!</span>`;
    const anyFlag = cp.ot && people.some((p) => p.total > 40 || days.some((d) => (p.days[d] || 0) > 8));
    const nav = `<section class="card" style="gap:8px"><div class="rowh"><button class="btn small ghost" data-act="hrs-week" data-w="${addDays(mon, -7)}" aria-label="${en ? "Week before" : "Semana anterior"}">‹</button>
      <div style="text-align:center"><b>${en ? "Week of" : "Semana del"} ${esc(rng)}</b><div class="small">${mon === thisWk ? (en ? "This week" : "Esta semana") : mon === addDays(thisWk, -7) ? (en ? "Last week" : "Semana pasada") : ""}</div></div>
      <button class="btn small ghost" data-act="hrs-week" data-w="${addDays(mon, 7)}" ${mon >= thisWk ? "disabled" : ""} aria-label="${en ? "Next week" : "Semana siguiente"}">›</button></div>
      <div class="grid2"><div><span class="small">${en ? "Total hours" : "Horas en total"}</span><div style="font-size:22px;font-weight:700" class="tnum">${hrsN(total)}</div></div><div><span class="small">${en ? "People" : "Personas"}</span><div style="font-size:22px;font-weight:700" class="tnum">${people.length}</div></div></div></section>`;
    const cell = (d, val, ot) => `<button type="button" role="cell" class="tnum hrscell" data-act="hrs-day" data-d="${d}" aria-label="${esc(sDay(d))}">${val ? hrsN(val) + (ot ? flag : "") : "–"}</button>`;
    const grid = `<section class="card" style="gap:8px"><h2>${en ? "By person" : "Por persona"}</h2>
      <div class="hrsgrid" role="table" aria-label="${en ? "Hours by person and day" : "Horas por persona y día"}">
        <div class="hrsrow hrshead" role="row"><span role="columnheader">${en ? "Name" : "Nombre"}</span>${days.map((d, i) => `<button type="button" role="columnheader" class="hrscell" data-act="hrs-day" data-d="${d}" title="${esc(fDate(d))}">${dn[i]}<br><small>${parseD(d).getDate()}</small></button>`).join("")}<span role="columnheader">${en ? "Total" : "Total"}</span></div>
        ${people.map((p) => `<div class="hrsrow" role="row"><span role="cell" class="hrsname">${esc(p.name)}</span>${days.map((d) => cell(d, p.days[d] || 0, cp.ot && (p.days[d] || 0) > 8)).join("")}<span role="cell" class="tnum"><b>${hrsN(p.total)}</b>${cp.ot && p.total > 40 ? flag : ""}</span></div>`).join("")}
      </div><span class="small">${people.length ? (en ? "Tap a number or a day to see and fix that day." : "Toca un número o un día para ver y corregir.") : (en ? "No hours this week. Tap a day to add hours." : "Sin horas esta semana. Toca un día para agregar.")}</span>
      ${anyFlag ? `<span class="small">! ${en ? "Over 8 hours in a day or 40 in the week on this job. Check overtime before you run payroll." : "Más de 8 horas en un día o 40 en la semana. Revisa el tiempo extra."}</span>` : ""}</section>`;
    const dl = `<section class="card" style="gap:8px"><h2>${en ? "Payroll" : "Nómina"}</h2>
      <button class="btn primary" data-act="hrs-csv" data-from="${mon}" data-to="${sun}" ${people.length ? "" : "disabled"}>${en ? "Download this week (CSV)" : "Descargar esta semana (CSV)"}</button>
      <button class="btn ghost" data-act="hrs-range">${en ? "Download other dates" : "Descargar otras fechas"}</button>
      <span class="small">${en ? "One row per person per day, then each person's total. Hours only, no pay rates. Opens in Excel or Google Sheets." : "Una fila por persona por día y el total de cada uno. Solo horas."}</span></section>`;
    return nav + grid + dl;
  }
  function hrsPeople(en, cp, money) {
    const ph = S.hrsPhase || "all", logs = liveLogs().filter((l) => ph === "all" || phaseOfDay(l.work_day) === Number(ph)), map = {};
    logs.forEach((l) => logEntries(l).forEach((e) => { const k = personKey(e), p = map[k] || (map[k] = { key: k, crewId: e.crew_id, name: crewNameOf(e), hrs: 0, days: new Set(), ot: 0 });
      p.hrs += Number(e.hours); p.days.add(l.work_day); if (Number(e.hours) > 8) p.ot++; }));
    const list = Object.values(map).sort((x, y) => y.hrs - x.hrs);
    const cost = (p) => { const r = p.crewId ? rateOf(p.crewId) : null; if (r == null) return null; return cp.day ? r * p.days.size : Math.round(r * p.hrs); };
    return `<section class="card" style="gap:8px">${hrsPhaseChips(ph, en ? "All phases" : "Todas")}<div class="list">${list.map((p) => { const c = money ? cost(p) : null;
      return `<button class="item" data-act="hrs-person" data-k="${esc(p.key)}"><div class="grow"><span class="ttl">${esc(p.name)}</span><span class="small">${hrsN(p.hrs)} h · ${en ? nOf(p.days.size, "day", "days") : nOf(p.days.size, "día", "días")}${cp.ot && p.ot ? ` · ${en ? nOf(p.ot, "day over 8 h", "days over 8 h") : nOf(p.ot, "día con más de 8 h", "días con más de 8 h")}` : ""}${money ? ` · ${c == null ? (en ? "no rate set" : "sin tarifa") : fM(c) + (en ? " at today's rate" : " a la tarifa de hoy")}` : ""}</span></div>${ic("chev", 18)}</button>`; }).join("") || `<div class="empty">${en ? "No hours yet." : "Sin horas todavía."}</div>`}</div></section>`;
  }
  function modalHrsPerson(k) {
    const en = L() === "en", cp = crewPay(), rows = [];
    liveLogs().forEach((l) => logEntries(l).forEach((e) => { if (personKey(e) === k) rows.push({ l, e }); }));
    rows.sort((x, y) => y.l.work_day.localeCompare(x.l.work_day));
    const name = rows.length ? crewNameOf(rows[0].e) : "—", total = rows.reduce((s2, r) => s2 + Number(r.e.hours), 0);
    const first = rows.length ? rows[rows.length - 1].l.work_day : today(), last = rows.length ? rows[0].l.work_day : today();
    openModal(name, `<div class="small">${hrsN(total)} h · ${en ? nOf(new Set(rows.map((r) => r.l.work_day)).size, "day", "days") : nOf(new Set(rows.map((r) => r.l.work_day)).size, "día", "días")}</div>
      <div class="list">${rows.map(({ l, e }) => { const a = (S.D.activities || []).find((x) => x.id === l.activity_id), lock = phaseClosed(phaseOfDay(l.work_day)) && !isOwner();
        return `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(sDay(l.work_day))} · ${hrsN(Number(e.hours))} h${cp.ot && Number(e.hours) > 8 ? (en ? " (over 8 h)" : " (más de 8 h)") : ""}</span><span class="small">${esc(a ? actLabel(a) : "General")} · ${esc(phaseTtl(phaseOfDay(l.work_day)))}</span></div>${lock ? "" : `<button class="btn small ghost" data-pe="${l.id}">${en ? "Edit" : "Editar"}</button>`}</div>`; }).join("")}</div>
      <button class="btn ghost" id="pDl" ${rows.length ? "" : "disabled"}>${en ? "Download their hours (CSV)" : "Descargar sus horas (CSV)"}</button>`, (m) => {
      m.querySelectorAll("[data-pe]").forEach((b) => (b.onclick = () => modalHours({ logId: b.dataset.pe })));
      m.querySelector("#pDl").onclick = () => payrollCsv(first, last, k);
    });
  }
  function hrsInsights(en, cp) {
    const ph = S.hrsInsPhase || curPhaseN(), logs = liveLogs(), inPh = logs.filter((l) => phaseOfDay(l.work_day) === Number(ph));
    const allLines = estSeesPrices() ? (S.D.estLines || []).filter((l) => !l.archived_at && l.section === "base" && l.status !== "declined") : [];
    const lines = allLines.filter((l) => (Number(l.phase) || 1) === Number(ph) && l.activity_id && (dayLike(l) || logs.some((g) => g.activity_id === l.activity_id)));
    const bar = (pct) => `<div style="height:10px;border-radius:5px;background:var(--line2);margin-top:4px" role="img" aria-label="${Math.round(pct)}%"><i style="display:block;height:10px;border-radius:5px;background:var(--primary);width:${Math.min(100, Math.max(0, pct))}%"></i></div>`;
    const row = (k, v2) => `<div class="rowh"><span>${k}</span><b class="tnum">${v2}</b></div>`;
    const lineCards = lines.map((l) => {
      const lg = logs.filter((g) => g.activity_id === l.activity_id), used = new Set(lg.map((g) => g.work_day)).size, planned = lineDays(l), labor = lg.reduce((s2, g) => s2 + Number(g.cost_cents || 0), 0);
      const price = lineTotal(l) || Math.round(Number(l.unit_price_cents || 0) * used), pace = planned && used ? Math.round((labor / used) * Math.max(planned, used)) : labor;
      const margin = price ? Math.round(((price - pace) / price) * 100) : null;
      return `<section class="card${used > planned && planned ? " warnc" : ""}" style="gap:6px"><h2>${esc(l.title)}</h2><span class="small">${esc(priceTxt(l))}${planned ? ` · ${en ? nOf(planned, "day planned", "days planned") : nOf(planned, "día planeado", "días planeados")}` : ""}</span>
        ${planned ? row(en ? "Days used" : "Días usados", `${used} ${en ? "of" : "de"} ${hrsN(planned)}`) + bar((used / planned) * 100) : row(en ? "Days worked" : "Días trabajados", used)}
        ${row(en ? "Labor so far" : "Mano de obra hasta hoy", fM(labor))}${used && planned ? row(en ? "At this pace" : "A este ritmo", `${fM(pace)}${margin == null ? "" : ` · ${margin}% ${en ? "margin" : "margen"}`}`) : margin != null ? row(en ? "Margin so far" : "Margen hasta hoy", margin + "%") : ""}
        ${used > planned && planned ? `<span class="small"><b>${en ? "Past the planned days" : "Pasó los días planeados"}</b></span>` : ""}</section>`;
    }).join("");
    const dayMap = {}; logs.forEach((l) => { const s2 = dayMap[l.work_day] || (dayMap[l.work_day] = new Set()); logEntries(l).forEach((e) => s2.add(personKey(e))); });
    const nDays = Object.keys(dayMap).length, labor = logs.reduce((s2, l) => s2 + Number(l.cost_cents || 0), 0), avgCrew = nDays ? Object.values(dayMap).reduce((s2, x) => s2 + x.size, 0) / nDays : 0;
    const phRows = phaseNums().map((n) => { const lg = logs.filter((l) => phaseOfDay(l.work_day) === n), lab = lg.reduce((s2, l) => s2 + Number(l.cost_cents || 0), 0), pr = allLines.filter((l) => (Number(l.phase) || 1) === n).reduce((s2, l) => s2 + lineTotal(l), 0);
      return lg.length ? row(esc(phaseTtl(n)), `${hrsN(lg.reduce((s2, l) => s2 + logHrs(l), 0))} h · ${fM(lab)}${pr ? ` · ${Math.round((lab / pr) * 100)}% ${en ? "of price" : "del precio"}` : ""}`) : ""; }).join("");
    const job = `<section class="card" style="gap:6px"><h2>${en ? "This job" : "Esta obra"}</h2>${row(en ? "Cost per crew day" : "Costo por día del equipo", nDays ? fM(labor / nDays) : "—")}${row(en ? "Average crew" : "Equipo promedio", nDays ? `${hrsN(Math.round(avgCrew * 10) / 10)} ${en ? "people" : "personas"}` : "—")}${row(en ? "Labor, all phases" : "Mano de obra, todas las fases", fM(labor))}${phRows}</section>`;
    const dups = dupLogs(), miss = hrsMissing(), chg = logs.filter(changedAfterPay), otDays = cp.ot ? inPh.reduce((s2, l) => s2 + logEntries(l).filter((e) => Number(e.hours) > 8).length, 0) : 0;
    const look = (miss.length || chg.length || otDays || dups.length) ? `<section class="card" style="gap:6px"><h2>${en ? "Needs a look" : "Para revisar"}</h2><div class="list">
      ${miss.length ? `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${en ? nOf(miss.length, "work day missing hours", "work days missing hours") : nOf(miss.length, "día sin horas", "días sin horas")}</span><span class="small">${esc(sDay(miss[0].day))}</span></div><button class="btn small ghost" data-act="hrs-miss">${en ? "Add" : "Agregar"}</button></div>` : ""}
      ${dups.map((l) => `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">⚠ ${en ? "Possible duplicate" : "Posible duplicado"}: ${esc(dupNames(l).join(", "))}</span><span class="small">${esc(sDay(l.work_day))} · ${hrsN(logHrs(l))} h</span></div><button class="btn small ghost" data-act="hrs-edit" data-id="${l.id}">${en ? "See" : "Ver"}</button></div>`).join("")}
      ${chg.map((l) => `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${en ? "Changed after payroll" : "Cambiado después de la nómina"}</span><span class="small">${esc(sDay(l.work_day))} · ${hrsN(logHrs(l))} h</span></div><button class="btn small ghost" data-act="hrs-edit" data-id="${l.id}">${en ? "See" : "Ver"}</button></div>`).join("")}
      ${otDays ? `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${en ? nOf(otDays, "person-day over 8 h", "person-days over 8 h") : nOf(otDays, "día-persona con más de 8 h", "días-persona con más de 8 h")}</span><span class="small">${esc(phaseTtl(Number(ph)))}</span></div></div>` : ""}</div></section>` : "";
    const chips = hasPhases() ? `<section class="card" style="gap:8px"><div class="chips">${phaseNums().slice().reverse().map((n) => `<button type="button" class="pill" data-act="hrs-insphase" data-n="${n}" aria-pressed="${Number(ph) === n}">${en ? "Phase" : "Fase"} ${n}</button>`).join("")}</div></section>` : "";
    const note = `<span class="small" style="padding:0 4px">${en ? `Labor is priced at each person's rate when the hours were saved${cp.day ? " (flat day rate: one rate per person per day)" : ""}. Owners only.` : "La mano de obra usa la tarifa de cada persona al guardar. Solo dueños."}</span>`;
    return chips + (lineCards || (estSeesPrices() ? `<section class="card"><div class="empty">${en ? "No scheduled estimate lines with hours in this phase yet." : "Aún no hay líneas con horas en esta fase."}</div></section>` : "")) + job + look + note;
  }
  // One sheet to add or fix hours: any day, any work (or an estimate line not on the schedule yet), several days at once.
  function modalHours(o = {}) {
    const en = L() === "en", cp = crewPay(), money = canRates(), logs = MX().logs;
    const edit = o.logId ? logs.find((l) => l.id === o.logId) : null;
    if (o.logId && !edit) { toast(t("not_saved")); return; }
    const crew = (S.D.crew || []).filter((c) => c.active !== false);
    const day0 = edit ? edit.work_day : o.day || today(), act0 = edit ? edit.activity_id || "" : o.actId || "";
    const acts = (S.D.activities || []).filter((a) => a.id === act0 || (!a.archived_at && !["canceled"].includes(a.status) && !(a.sub_emails || []).length)).slice().sort((x, y) => String(y.start_date || "").localeCompare(String(x.start_date || "")));
    const lines = estReady() ? estBase().filter((l) => !l.activity_id && (dayLike(l) || ["lump", "hour"].includes(l.unit))) : [];
    const workSel = `<select class="in" id="hW"><option value="">${en ? "General (not tied to work)" : "General (sin trabajo)"}</option>
      ${acts.length ? `<optgroup label="${en ? "Scheduled work" : "Trabajo en la agenda"}">${acts.map((a) => `<option value="${a.id}" ${a.id === act0 ? "selected" : ""}>${esc(actLabel(a))}${a.start_date ? " · " + esc(fDate(a.start_date, { month: "short", day: "numeric" })) : ""}</option>`).join("")}</optgroup>` : ""}
      ${lines.length ? `<optgroup label="${en ? "Estimate lines (puts it on the schedule)" : "Líneas del presupuesto (se agrega a la agenda)"}">${lines.map((l) => `<option value="line:${l.id}">${esc(l.title)}${estSeesPrices() ? " · " + esc(priceTxt(l)) : ""}</option>`).join("")}</optgroup>` : ""}</select>`;
    // People: the crew list, plus anyone on this day's entry who isn't on it (kept so nothing is lost).
    const extra = edit ? logEntries(edit).filter((e) => !e.crew_id || !crew.some((c) => c.id === e.crew_id)) : [];
    const ppl = crew.map((c) => ({ id: c.id, name: c.name })).concat(extra.map((e) => ({ id: e.crew_id || "", name: e.name || "—" })));
    const hrsFor = (p, l) => { const e = l && logEntries(l).find((x) => (p.id && x.crew_id === p.id) || (!p.id && !x.crew_id && x.name === p.name)); return e ? hrsN(Number(e.hours)) : ""; };
    const rowHtml = (p, i) => `<div class="item" style="cursor:default;flex-wrap:wrap;gap:6px"><div class="grow"><span class="ttl">${esc(p.name)}</span><span class="small" style="display:flex;gap:6px;margin-top:4px">${[4, 8, 10].map((q) => `<button type="button" class="pill" data-q="${q}" data-i="${i}" style="min-height:32px;padding:0 10px">${q}</button>`).join("")}</span></div>
      <input class="in hr" data-i="${i}" data-id="${esc(p.id)}" data-n="${esc(p.name)}" inputmode="decimal" style="width:76px;text-align:center" placeholder="0" value="${edit ? hrsFor(p, edit) : ""}" aria-label="${esc(p.name)} ${en ? "hours" : "horas"}"> h</div>`;
    openModal(edit ? (en ? "Fix hours" : "Corregir horas") : (en ? "Add hours" : "Agregar horas"), `
      <label class="f">${en ? "Day" : "Día"}<input class="in" type="date" id="hD" value="${day0}" max="${addDays(today(), 7)}"></label><div class="small" id="hPh"></div>
      <label class="f">${en ? "Work" : "Trabajo"}${workSel}</label>
      ${edit ? "" : `<button type="button" class="btn small ghost" id="hSame" style="align-self:flex-start">${en ? "Same as last day" : "Igual que el último día"}</button>`}
      <div class="f" style="font-size:13px;font-weight:600">${en ? "Who worked · hours" : "Quién trabajó · horas"}</div>
      <div class="list" id="hL">${ppl.map(rowHtml).join("") || `<span class="muted">${en ? "Add your crew below once. Next time it's one tap." : "Agrega tu equipo abajo una vez."}</span>`}</div>
      <div class="grid2"><label class="f">${en ? "Someone else" : "Otra persona"}<input class="in" id="hN" placeholder="${en ? "Name" : "Nombre"}"></label><label class="f">${en ? "Hours" : "Horas"}<input class="in" id="hH" inputmode="decimal"></label></div>
      ${edit ? "" : `<div class="f" style="font-size:13px;font-weight:600">${en ? "Also these days (same hours)" : "También estos días (mismas horas)"}</div><div class="chips" id="hX"></div>`}
      <div class="small" id="hWarn"></div><div id="hDup"></div><div class="card warnc" style="padding:10px 12px" id="hTot"></div>
      <button class="btn primary" id="save">${t("save")}</button>
      ${edit ? `<button class="btn ghost" id="hOff" style="color:var(--err);border-color:var(--err)">${en ? "Take these hours off" : "Quitar estas horas"}</button><span class="small">${en ? "Saved as 0 hours. The history keeps what it was." : "Se guarda en 0 horas. El historial guarda lo anterior."}</span>` : ""}`, (m) => {
      const extraDays = new Set();
      const curDay = () => m.querySelector("#hD").value || day0;
      const entries = () => [...m.querySelectorAll(".hr")].filter((el) => Number(el.value) > 0).map((el) => ({ crew_id: el.dataset.id || null, name: el.dataset.n, hours: Number(el.value) }))
        .concat(m.querySelector("#hN").value.trim() && Number(m.querySelector("#hH").value) > 0 ? [{ crew_id: null, name: m.querySelector("#hN").value.trim(), hours: Number(m.querySelector("#hH").value), isNew: true }] : []);
      const workId = () => m.querySelector("#hW").value;
      let refresh = () => {};
      const guard = dupGuard(m, "#hDup", () => { const w = workId(); return { days: [curDay(), ...extraDays], aid: w.startsWith("line:") ? "new" : w || null, ents: entries(), exceptId: edit ? edit.id : null }; }, () => refresh());
      refresh = () => {
        const d = curDay(), n = phaseOfDay(d), closed = phaseClosed(n), w = workId(), aid = w.startsWith("line:") ? null : w || null;
        m.querySelector("#hPh").innerHTML = `${en ? "Goes to" : "Va a"} <b>${esc(phaseTtl(n))}</b> ${en ? "(by date)" : "(por fecha)"}${closed ? `<br><b>${isOwner() ? (en ? "This phase is closed. Its saved report stays as it was; Job money updates." : "Esta fase está cerrada. Su reporte guardado no cambia; el dinero de la obra sí.") : (en ? "This phase is closed. Only an owner can change its hours." : "Esta fase está cerrada. Solo un dueño puede cambiar sus horas.")}</b>` : ""}`;
        m.querySelector("#save").disabled = closed && !isOwner();
        const xs = m.querySelector("#hX");
        if (xs) { const mon = weekOf(d); [...extraDays].forEach((x) => { if (weekOf(x) !== mon || x === d) extraDays.delete(x); });
          xs.innerHTML = [...Array(6)].map((_, i) => addDays(mon, i)).filter((x) => x !== d && !phaseClosed(phaseOfDay(x))).map((x) => `<button type="button" class="pill" data-xd="${x}" aria-pressed="${extraDays.has(x)}">${esc(fDate(x, { weekday: "short", day: "numeric" }))}</button>`).join("");
          xs.querySelectorAll("[data-xd]").forEach((b) => (b.onclick = () => { extraDays.has(b.dataset.xd) ? extraDays.delete(b.dataset.xd) : extraDays.add(b.dataset.xd); refresh(); })); }
        const ds = [d, ...extraDays], taken = ds.filter((x) => logs.some((l) => (l.activity_id || null) === aid && l.work_day === x && logHrs(l) > 0 && (!edit || l.id !== edit.id)));
        m.querySelector("#hWarn").innerHTML = taken.length ? `<b>${esc(taken.map(sDay).join(", "))}</b> ${en ? "already has hours for this work. Saving replaces them (the history keeps the old ones)." : "ya tiene horas para este trabajo. Guardar las reemplaza (el historial guarda las anteriores)."}` : "";
        const es = entries(), h = es.reduce((s2, e) => s2 + e.hours, 0);
        m.querySelector("#hTot").innerHTML = es.length ? `<b>${ds.length > 1 ? (en ? `${ds.length} days · ` : `${ds.length} días · `) : ""}${hrsN(h * ds.length)} h</b>${money ? ` · ${en ? "labor" : "mano de obra"} ${fM(entriesCost(es) * ds.length)}${cp.day ? (en ? " (day rate)" : " (por día)") : ""}` : ""}` : `<span class="small">${en ? "Enter hours for at least one person." : "Escribe horas para al menos una persona."}</span>`;
        m.querySelector("#save").textContent = ds.length > 1 ? (en ? `Save ${ds.length} days` : `Guardar ${ds.length} días`) : t("save");
        if (!guard.render()) m.querySelector("#save").disabled = true;
      };
      m.querySelector("#hD").onchange = refresh; m.querySelector("#hW").onchange = refresh;
      m.addEventListener("input", (e) => { if (e.target.matches(".hr,#hN,#hH")) refresh(); });
      m.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { const el = m.querySelector(`.hr[data-i="${b.dataset.i}"]`); el.value = b.dataset.q; modalDirty = true; refresh(); }));
      const same = m.querySelector("#hSame");
      if (same) same.onclick = () => { const d = curDay(), prev = liveLogs().filter((l) => l.work_day < d).sort((x, y) => y.work_day.localeCompare(x.work_day))[0];
        if (!prev) { toast(en ? "No earlier day to copy." : "No hay un día anterior."); return; }
        m.querySelectorAll(".hr").forEach((el) => { const e = logEntries(prev).find((x) => (el.dataset.id && x.crew_id === el.dataset.id) || (!el.dataset.id && x.name === el.dataset.n)); el.value = e ? hrsN(Number(e.hours)) : ""; });
        if (!edit && !o.actId && prev.activity_id && [...m.querySelector("#hW").options].some((op) => op.value === prev.activity_id)) m.querySelector("#hW").value = prev.activity_id;
        modalDirty = true; refresh(); toast((en ? "Copied " : "Copiado ") + sDay(prev.work_day)); };
      refresh();
      const call = async (aid, d, ents) => {
        const v = aid && (S.D.visits || []).find((x) => x.activity_id === aid && (curVersion(x) || {}).visit_date === d);
        const r = await sb.rpc("log_crew_day", { p_project: S.project.id, p_activity: aid, p_visit: v ? v.id : null, p_day: d, p_entries: ents.map(({ crew_id, name, hours }) => ({ crew_id, name, hours })) });
        if (r.error || !r.data || !r.data.ok) throw new Error(r.data && r.data.code === "phase_closed" ? (en ? "That phase is closed. Only an owner can change its hours." : "Esa fase está cerrada.") : t("not_saved"));
      };
      const off = m.querySelector("#hOff");
      if (off) off.onclick = (e) => saving(e.target, () => call(edit.activity_id || null, edit.work_day, []));
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const es = entries(); if (!es.length) throw new Error(en ? "Enter hours for at least one person." : "Escribe horas para al menos una persona.");
        if (es.some((x) => x.hours > 24)) throw new Error(en ? "A day can't be more than 24 hours." : "Un día no puede pasar de 24 horas.");
        for (const x of es.filter((y) => y.isNew)) { const r = await sb.from("crew").insert({ project_id: S.project.id, name: x.name }).select().single(); if (r.error) throw r.error; x.crew_id = r.data.id; }
        let w = workId(), d = curDay(), aid = w || null;
        if (w.startsWith("line:")) { // an estimate line that isn't on the schedule yet: put it on, starting this day
          const l = estBase().find((x) => x.id === w.slice(5)); if (!l) throw new Error(t("not_saved"));
          let end = d, left = Math.max(1, Math.ceil(lineDays(l) || 1)) - 1; while (left > 0) { end = addDays(end, 1); if (![0, 6].includes(parseD(end).getDay())) left--; }
          const a = await sb.from("activities").insert({ project_id: S.project.id, title: l.title, trade: /demo/i.test(l.title) ? "demo" : "other", done_by: "crew", room_ids: [], start_date: d, end_date: end, status: "in_progress", progress: 0 }).select().single(); if (a.error) throw a.error;
          const u = await sb.from("estimate_lines").update({ activity_id: a.data.id, updated_at: new Date().toISOString() }).eq("id", l.id); if (u.error) throw u.error;
          aid = a.data.id;
        }
        if (!guard.render()) throw new Error(en ? "Pick what to do with the possible duplicate first." : "Primero escoge qué hacer con el posible duplicado.");
        for (const x of [d, ...extraDays]) await call(aid, x, es);
        await guard.apply();
        // Moved to another day or work: the old one is set to 0 hours (kept in the history).
        if (edit && (edit.work_day !== d || (edit.activity_id || null) !== aid)) await call(edit.activity_id || null, edit.work_day, []);
      });
    });
  }
  function modalHoursDay(d) {
    const en = L() === "en", logs = liveLogs().filter((l) => l.work_day === d);
    if (!logs.length) return modalHours({ day: d });
    if (logs.length === 1) return modalHours({ logId: logs[0].id });
    const cp = crewPay(), money = canRates();
    openModal(sDay(d), `<div class="list">${logs.map((l) => hrsLogRow(l, en, cp, money, "")).join("")}</div><button class="btn primary" id="dAdd">+ ${en ? "Add hours this day" : "Agregar horas este día"}</button>`, (m) => {
      m.querySelectorAll("[data-act=hrs-edit]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); modalHours({ logId: b.dataset.id }); }));
      m.querySelector("#dAdd").onclick = () => modalHours({ day: d });
    });
  }
  // Re-price saved hours at today's rates and pay type (open phase only; closed phases keep their cost).
  async function repriceHours(n) {
    for (const l of MX().logs.filter((x) => logHrs(x) > 0 && phaseOfDay(x.work_day) === n)) {
      const r = await sb.rpc("log_crew_day", { p_project: S.project.id, p_activity: l.activity_id || null, p_visit: l.visit_id || null, p_day: l.work_day, p_entries: logEntries(l) });
      if (r.error || !r.data || !r.data.ok) throw new Error(t("not_saved"));
    }
  }
  function modalCrewPay() {
    const en = L() === "en", cp = crewPay(), n = curPhaseN(), canRe = !phaseClosed(n) && liveLogs().some((l) => phaseOfDay(l.work_day) === n);
    openModal(en ? "Crew pay for this job" : "Pago del equipo en esta obra", `<div class="small">${en ? "Owners only. Applies to this job." : "Solo dueños. Aplica a esta obra."}</div>
      <div class="f" style="font-size:13px;font-weight:600">${en ? "How the crew is paid" : "Cómo se le paga al equipo"}</div>
      <div class="seg" role="group" style="align-self:flex-start"><button data-pay="hour" aria-pressed="${!cp.day}">${en ? "Hourly" : "Por hora"}</button><button data-pay="day" aria-pressed="${cp.day}">${en ? "Flat day rate" : "Pago por día"}</button></div>
      <span class="small" id="cpNote"></span>
      <section class="card" style="padding:4px 14px;gap:0"><label class="check">${en ? "Overtime alerts (over 8 h a day or 40 h a week)" : "Avisos de tiempo extra (más de 8 h al día o 40 a la semana)"}<input type="checkbox" id="cpOt" ${cp.ot ? "checked" : ""}></label></section>
      <span class="small">${en ? "Alerts only change what the app marks. Hours are always saved exactly." : "Los avisos solo cambian lo que marca la app. Las horas se guardan exactas."}</span>
      ${canRe ? `<section class="card" style="padding:4px 14px;gap:0"><label class="check">${en ? `Also re-price ${phaseTtl(n)}'s saved hours` : `También recalcular las horas de ${phaseTtl(n)}`}<input type="checkbox" id="cpRe"></label></section>` : ""}
      <div class="small">${en ? "Not legal advice: California generally owes non-exempt workers overtime after 8 hours in a day or 40 in a week, day rate or not. Check with your payroll provider." : "No es consejo legal: en California normalmente se debe tiempo extra después de 8 horas al día o 40 a la semana, aunque sea pago por día. Confírmalo con tu nómina."}</div>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      let pay = cp.day ? "day" : "hour";
      const note = () => { m.querySelector("#cpNote").textContent = pay === "day" ? (en ? "Each person's rate in Crew & rates is per day. A 10-hour day costs one day rate." : "La tarifa de cada persona es por día. Un día de 10 horas cuesta un día.") : (en ? "Each person's rate in Crew & rates is per hour." : "La tarifa de cada persona es por hora."); const re = m.querySelector("#cpRe"); if (re && (pay === "day") !== cp.day) re.checked = true; };
      m.querySelectorAll("[data-pay]").forEach((b) => (b.onclick = () => { pay = b.dataset.pay; m.querySelectorAll("[data-pay]").forEach((x) => x.setAttribute("aria-pressed", x === b)); modalDirty = true; note(); }));
      note();
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const ot = m.querySelector("#cpOt").checked, r = await sb.rpc("set_crew_pay", { p: S.project.id, overtime: ot, pay });
        if (r.error) throw new Error(/set_crew_pay|function/i.test(r.error.message || "") ? (en ? "This needs the crew pay database update (2026-12-21) first." : "Primero hay que correr la actualización de la base de datos.") : t("not_saved"));
        if (r.data !== "ok") throw new Error(t("not_saved"));
        S.project.settings = Object.assign({}, S.project.settings || {}, { crew_pay: { overtime: ot, pay } }); LS.set("ra-proj-" + S.project.id, { settings: S.project.settings });
        const re = m.querySelector("#cpRe"); if (re && re.checked) await repriceHours(n);
      });
    });
  }
  function payrollCsv(from, to, only) {
    const en = L() === "en", cp = crewPay(), { logs, people: all } = crewHours(from, to), people = only ? all.filter((p) => p.key === only) : all;
    if (!people.length) { toast(en ? "No hours in those dates." : "Sin horas en esas fechas."); return; }
    const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const work = (id) => (S.D.activities.find((a) => a.id === id) || {}).title || "";
    const rows = [["employee", "date", "day", "week_of", "job", "work", "hours"]], byP = {};
    logs.forEach((l) => logEntries(l).forEach((e) => { if (only && personKey(e) !== only) return; const h = Number(e.hours) || 0; const n = crewNameOf(e);
      (byP[n] = byP[n] || []).push([n, l.work_day, parseD(l.work_day).toLocaleDateString("en-US", { weekday: "short" }), weekOf(l.work_day), S.project.name, work(l.activity_id), hrsN(h)]); }));
    Object.keys(byP).sort().forEach((n) => byP[n].sort((x, y) => x[1].localeCompare(y[1])).forEach((r) => rows.push(r)));
    rows.push([], ["TOTALS", `${from} to ${to}`], cp.ot ? ["employee", "total_hours", "days_worked", "days_over_8h", "weeks_over_40h"] : ["employee", "total_hours", "days_worked"]);
    people.forEach((p) => { const wk = {}; Object.keys(p.days).forEach((d) => (wk[weekOf(d)] = (wk[weekOf(d)] || 0) + p.days[d]));
      rows.push([p.name, hrsN(p.total), Object.keys(p.days).length].concat(cp.ot ? [Object.values(p.days).filter((v) => v > 8).length, Object.values(wk).filter((v) => v > 40).length] : [])); });
    const csv = rows.map((r) => r.map(q).join(",")).join("\n");
    const slug = (S.project.name || "job").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const who = only ? "-" + people[0].name.toLowerCase().replace(/[^a-z0-9]+/g, "-") : "";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `${slug}-payroll${who}-${from}-to-${to}.csv`; document.body.appendChild(a); a.click(); a.remove();
    toast("✓ " + (en ? "Downloaded" : "Descargado"));
    // A full download marks these days as sent to payroll, so later edits show "Changed after payroll".
    if (!only && logs.length) sb.from("crew_logs").update({ exported_at: new Date().toISOString() }).in("id", logs.map((l) => l.id)).then(() => loadAll(), () => {});
  }
  function modalPayrollRange() {
    const en = L() === "en", mon = S.hrsWeek || weekOf(today());
    openModal(en ? "Download payroll hours" : "Descargar horas de nómina", `<div class="chips"><button type="button" class="pill" data-pr="2">${en ? "Last 2 weeks" : "Últimas 2 semanas"}</button><button type="button" class="pill" data-pr="m">${en ? "This month" : "Este mes"}</button><button type="button" class="pill" data-pr="lm">${en ? "Last month" : "Mes pasado"}</button></div>
      <div class="grid2"><label class="f">${en ? "From" : "Desde"}<input class="in" type="date" id="prF" value="${addDays(mon, -7)}"></label><label class="f">${en ? "To" : "Hasta"}<input class="in" type="date" id="prT" value="${addDays(mon, 6)}"></label></div>
      <button class="btn primary" id="prGo">${en ? "Download (CSV)" : "Descargar (CSV)"}</button>`, (m) => {
      const set = (f, t2) => { m.querySelector("#prF").value = f; m.querySelector("#prT").value = t2; };
      m.querySelectorAll("[data-pr]").forEach((b) => (b.onclick = () => { const td = today(), first = td.slice(0, 8) + "01", k = b.dataset.pr;
        if (k === "2") set(addDays(weekOf(td), -7), addDays(weekOf(td), 6));
        else if (k === "m") set(first, td);
        else { const lmEnd = addDays(first, -1); set(lmEnd.slice(0, 8) + "01", lmEnd); }
        m.querySelectorAll("[data-pr]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
      m.querySelector("#prGo").onclick = () => { const f = val(m, "prF"), t2 = val(m, "prT");
        if (!f || !t2 || f > t2) { toast(en ? "Pick a start date before the end date." : "La fecha de inicio va antes del fin."); return; }
        payrollCsv(f, t2); closeModal(true); };
    });
  }
  /* --------------------------- Receipts (2026-12-21, Marc): every receipt in one place, tagged to a phase and a budget.
     List (photo, tags, filters, search, "Not sorted", duplicates, sort several at once) and Budgets (owners: each phase's estimate
     lines, other work budgets, sub agreements, job expenses, not sorted). The receipt sheet shows the photo and the AI-read items and
     lets you change where it counts. Phase = its estimate line's phase, else the phase set on it (costs.phase), else its date.
     Billed receipts lock amount, line and phase. Removing a receipt archives it (archived_at), never deletes. Team only. */
  const rcM = (c) => "$" + (Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rcLine = (c) => c.estimate_line_id ? (S.D.estLines || S.D.estScope || []).find((l) => l.id === c.estimate_line_id) || null : null;
  function phaseOfCost(c) { const l = rcLine(c); if (l) return Number(l.phase) || 1; if (c.phase) return Number(c.phase); return phaseOfDay(costDay(c) || today()); }
  const phaseSrc = (c) => { const en = L() === "en"; return rcLine(c) ? (en ? "from its estimate line" : "por su línea del presupuesto") : c.phase ? (en ? "set by you" : "puesta a mano") : (en ? "by date" : "por fecha"); };
  const rcLive = () => (S.D.costs || []).filter((c) => !c.archived_at);
  // Receipts from phase n that won't be on its final bill (2026-12-27, Marc: "make sure all the receipts are coming up and being billed"):
  // not on this phase's at-cost line (on work, on another line, or not sorted), or still on an earlier phase's at-cost line though dated in this phase.
  // Job expenses and sub receipts are never billed, so they're left out.
  function rcOffBill(c, n) {
    if (c.archived_at || isExp(c) || c.category === "subs" || c.agreement_id) return false;
    const l = rcLine(c), lp = l ? Number(l.phase) || 1 : 0;
    if (l && l.unit === "at_cost" && lp === n) return false;
    if (l && l.unit === "at_cost" && lp < n) return !c.billed_schedule_id && phaseOfDay(costDay(c) || today()) === n;
    return phaseOfCost(c) === n;
  }
  // Sharing with the family (2026-12-21): job setting projects.settings.receipts_share none | pick (default) | at_cost; costs.share shown | hidden.
  const rcShareMode = () => ((S.project && S.project.settings) || {}).receipts_share || "pick";
  const rcAtCost = (c) => { const l = rcLine(c); return !!(l && l.unit === "at_cost"); };
  const rcShared = (c) => { const m = rcShareMode(); return m !== "none" && (c.share === "shown" || (m === "at_cost" && rcAtCost(c) && c.share !== "hidden")); };
  const rcShareVal = (c, on) => (rcShareMode() === "at_cost" && rcAtCost(c) ? (on ? null : "hidden") : (on ? "shown" : null));
  const rcActOk = (id) => !!id && (S.D.activities || []).some((a) => a.id === id);
  const rcUnsorted = (c) => !c.estimate_line_id && !rcActOk(c.activity_id) && !c.agreement_id && !isExp(c) && !(S.D.costLines || []).some((l) => l.cost_id === c.id && rcActOk(l.activity_id));
  const rcBilled = (c) => !!c.billed_schedule_id;
  const rcVend = (c) => String(c.vendor || "").trim().toLowerCase();
  const rcDupOf = (c) => c.not_dup ? null : rcLive().find((o) => o.id !== c.id && !o.not_dup && rcVend(o) && rcVend(o) === rcVend(c) && Number(o.total_cents) === Number(c.total_cents) && Math.abs(parseD(costDay(o) || today()) - parseD(costDay(c) || today())) <= 2 * 86400000) || null;
  const rcAtt = (c) => c.attachment_id ? (S.D.attachments || []).find((a) => a.id === c.attachment_id) || { id: c.attachment_id, mime: "" } : null;
  const rcIsImg = (a) => a && (!a.mime || /^image\//.test(a.mime));
  function rcTags(c) {
    const en = L() === "en", out = [], l = rcLine(c), a = (S.D.activities || []).find((x) => x.id === c.activity_id);
    out.push(phaseTtl(phaseOfCost(c)));
    if (l) out.push(l.title); else if (a) out.push(actLabel(a));
    out.push(isExp(c) ? (en ? "Job expense: " : "Gasto: ") + catName(c.category).toLowerCase() : l && l.unit === "at_cost" ? (en ? "Materials (at cost)" : "Materiales (al costo)") : catName(c.category || "materials"));
    return out.join(" · ");
  }
  function rcStatus(c) {
    const en = L() === "en", out = [];
    if (rcDupOf(c)) out.push(`<span class="small" style="color:#8A5A00;font-weight:600">⚠ ${en ? "Possible duplicate" : "Posible duplicado"}</span>`);
    if (rcUnsorted(c)) out.push(`<span class="small" style="color:#8A5A00;font-weight:600">${en ? "Not sorted" : "Sin ordenar"}</span>`);
    const l = rcLine(c);
    if (rcBilled(c)) { const p = (S.D.schedule || []).find((r) => r.id === c.billed_schedule_id); out.push(`<span class="small">✓ ${en ? "Billed" : "Cobrado"}${p && p.created_at ? " " + esc(fDate(p.created_at.slice(0, 10), { month: "short", day: "numeric" })) : ""}</span>`); }
    else if (l && l.unit === "at_cost") out.push(`<span class="small" style="color:#8A5A00;font-weight:600">${en ? "Not billed yet" : "Sin cobrar"}</span>`);
    if (c.is_return) out.push(`<span class="small">${en ? "Return" : "Devolución"}</span>`);
    if (c.exported_at) out.push(`<span class="small">${en ? "Sent to bookkeeper" : "Enviado a contabilidad"}</span>`);
    if (rcShareMode() !== "none") out.push(rcShared(c) ? `<span class="small" style="font-weight:600">👁 ${esc(famName())} ${en ? "can see" : "lo ve"}</span>` : `<span class="small">🔒 ${en ? "Team only" : "Solo el equipo"}</span>`);
    return out.join("");
  }
  const rcThumb = (c, big) => { const a = rcAtt(c), st = big ? "width:100%;max-height:320px;object-fit:contain;border-radius:10px;background:var(--line2)" : "width:44px;height:54px;object-fit:cover;border-radius:6px;flex:none;background:var(--line2)";
    if (a && rcIsImg(a)) return `<img class="rcimg" src="${fileUrl(a.id)}" alt="${L() === "en" ? "Receipt photo" : "Foto del recibo"}" loading="lazy" style="${st}">`;
    if (a) return big ? `<a class="btn ghost" href="${fileUrl(a.id)}" target="_blank" rel="noopener">${ic("file", 20)} ${L() === "en" ? "Open the receipt (PDF)" : "Abrir el recibo (PDF)"}</a>` : `<span style="${st};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#46586B">PDF</span>`;
    return big ? `<span class="small">${L() === "en" ? "No photo on this receipt." : "Este recibo no tiene foto."}</span>` : `<span style="${st};display:flex;align-items:center;justify-content:center;font-size:10px;color:#46586B">${L() === "en" ? "No photo" : "Sin foto"}</span>`; };
  function rcFiltered() {
    const ph = S.rcPhase == null ? "all" : S.rcPhase, f = S.rcF || "";
    return rcLive().filter((c) => (ph === "all" || phaseOfCost(c) === Number(ph))
      && (!f || (f === "unsorted" && rcUnsorted(c)) || (f === "materials" && !isExp(c) && c.category !== "subs") || (f === "exp" && isExp(c)) || (f === "subs" && (c.category === "subs" || c.agreement_id))
        || (f === "returns" && c.is_return) || (f === "billed" && rcBilled(c)) || (f === "shared" && rcShared(c)) || (f === "unshared" && !rcShared(c)) || (f === "dup" && rcDupOf(c)) || (f === "offbill" && rcOffBill(c, Number(S.rcKey)))|| (f === "line" && c.estimate_line_id === S.rcKey) || (f === "work" && c.activity_id === S.rcKey && !c.estimate_line_id)))
      .sort((x, y) => String(costDay(y) || "").localeCompare(String(costDay(x) || "")));
  }
  function pageReceipts() {
    const en = L() === "en";
    if (!Array.isArray(S.D.costs)) return `<section class="card"><b>${en ? "Receipts are for the team." : "Los recibos son para el equipo."}</b></section>`;
    const money = seesProfit() && estSeesPrices();
    let v = S.rcView || "list"; if (v === "budgets" && !money) v = "list";
    const seg = `<div class="seg" role="group" aria-label="${en ? "View" : "Vista"}"><button data-act="rc-view" data-v="list" aria-pressed="${v === "list"}" style="flex:1">${en ? "List" : "Lista"}</button>${money ? `<button data-act="rc-view" data-v="budgets" aria-pressed="${v === "budgets"}" style="flex:1">${en ? "Budgets" : "Presupuestos"}</button>` : ""}</div>`;
    const ph = S.rcPhase == null ? "all" : S.rcPhase;
    const chips = `<div class="chips">${v === "list" ? `<button type="button" class="pill" data-act="rc-phase" data-n="all" aria-pressed="${ph === "all"}">${en ? "All" : "Todas"}</button>` : ""}${phaseNums().slice().reverse().map((n) => `<button type="button" class="pill" data-act="rc-phase" data-n="${n}" aria-pressed="${String(ph) === String(n) || (v === "budgets" && ph === "all" && n === curPhaseN())}">${hasPhases() ? (en ? "Phase " : "Fase ") + n : (en ? "This job" : "Esta obra")}</button>`).join("")}</div>`;
    const sm = rcShareMode(), smTxt = sm === "none" ? (en ? "none (set price)" : "ninguno") : sm === "at_cost" ? (en ? "every at-cost receipt" : "todos los al costo") : (en ? "only the ones you share" : "solo los que compartes");
    const shareLine = isOwner() ? `<button class="btn small ghost" data-act="rc-sharemode" style="align-self:flex-start;text-align:left">${en ? "Receipts the family sees" : "Recibos que ve la familia"}: ${smTxt} · ${en ? "Change" : "Cambiar"}</button>` : "";
    const top = `<section class="card" style="gap:10px">${seg}${hasPhases() ? chips : ""}${shareLine}<div class="row" style="gap:8px"><button class="btn primary" data-act="add-cost" style="flex:1">+ ${en ? "Receipt or cost" : "Recibo o gasto"}</button><button class="btn ghost" data-act="export-csv" style="flex:1">${en ? "Spreadsheet" : "Hoja (CSV)"}</button></div></section>`;
    return top + (v === "budgets" ? rcBudgets(en) : rcList(en, money));
  }
  function rcList(en, money) {
    const f = S.rcF || "", all = rcFiltered(), base = rcLive().filter((c) => (S.rcPhase == null || S.rcPhase === "all") || phaseOfCost(c) === Number(S.rcPhase));
    const nUns = base.filter(rcUnsorted).length, nDup = base.filter(rcDupOf).length;
    const fchip = (k, lb, n) => `<button type="button" class="pill" data-act="rc-f" data-f="${k}" aria-pressed="${f === k}">${lb}${n != null ? " · " + n : ""}</button>`;
    const filters = `<div class="chips">${fchip("", en ? "Everything" : "Todo")}${fchip("unsorted", en ? "Not sorted" : "Sin ordenar", nUns)}${nDup ? fchip("dup", en ? "Possible duplicates" : "Posibles duplicados", nDup) : ""}${fchip("materials", en ? "Materials" : "Materiales")}${fchip("exp", en ? "Job expenses" : "Gastos")}${fchip("subs", en ? "Subs" : "Subcontratos")}${fchip("returns", en ? "Returns" : "Devoluciones")}${fchip("billed", en ? "Billed" : "Cobrados")}${rcShareMode() !== "none" ? fchip("shared", en ? "Shared" : "Compartidos", base.filter(rcShared).length) + fchip("unshared", en ? "Not shared" : "Sin compartir") : ""}</div>
      ${f === "offbill" ? `<button class="btn small ghost" data-act="rc-f" data-f="" style="align-self:flex-start">✕ ${en ? `Not on Phase ${esc(S.rcKey)}'s final bill · show all` : "Fuera de la factura · ver todo"}</button>` : ""}
      ${["line", "work"].includes(f) ? `<button class="btn small ghost" data-act="rc-f" data-f="" style="align-self:flex-start">✕ ${en ? "Showing one budget · show all" : "Un presupuesto · ver todo"}</button>` : ""}
      <input class="in" id="rcQ" type="search" placeholder="${en ? "Search store, item or amount" : "Buscar tienda, artículo o monto"}" value="${esc(S.rcQ || "")}" aria-label="${en ? "Search receipts" : "Buscar recibos"}">`;
    const tot = (xs) => xs.reduce((s2, c) => s2 + jobAmt(c), 0);
    const mat = base.filter((c) => !isExp(c) && c.category !== "subs" && !c.agreement_id), exp = base.filter(isExp), subs = base.filter((c) => c.category === "subs" || c.agreement_id);
    const atc = base.filter((c) => { const l = rcLine(c); return l && l.unit === "at_cost"; });
    const sum = `<section class="card gold" style="gap:4px"><div class="rowh"><h2>${S.rcPhase == null || S.rcPhase === "all" ? (en ? "All receipts" : "Todos los recibos") : esc(phaseTtl(Number(S.rcPhase))) + (en ? " receipts" : "")}</h2><b class="tnum">${fM(tot(base))}</b></div>
      <span class="small">${en ? "Materials" : "Materiales"} ${fM(tot(mat))} · ${en ? "Job expenses" : "Gastos"} ${fM(tot(exp))} · ${en ? "Subs" : "Subcontratos"} ${fM(tot(subs))}</span>
      ${atc.length ? `<span class="small">${en ? "At cost" : "Al costo"}: ${fM(tot(atc.filter(rcBilled)))} ${en ? "billed" : "cobrado"} · <b>${fM(tot(atc.filter((c) => !rcBilled(c))))} ${en ? "not billed yet" : "sin cobrar"}</b></span>` : ""}
      ${nUns ? `<span class="small" style="color:#8A5A00;font-weight:600">${en ? nOf(nUns, "receipt isn't sorted", "receipts aren't sorted") : nOf(nUns, "recibo sin ordenar", "recibos sin ordenar")}</span>` : ""}</section>`;
    const sel = S.rcSel || new Set(), selOn = !!S.rcSelOn;
    const row = (c) => { const txt = [c.vendor, c.note, ...(S.D.costLines || []).filter((l) => l.cost_id === c.id).map((l) => l.name), (Number(c.total_cents) / 100).toFixed(2)].join(" ").toLowerCase();
      return `<div class="item rcrow" data-text="${esc(txt)}" style="cursor:pointer;align-items:flex-start">${selOn ? `<button type="button" class="rcck" data-act="rc-sel" data-id="${c.id}" aria-pressed="${sel.has(c.id)}" aria-label="${en ? "Select" : "Seleccionar"}">${sel.has(c.id) ? "✓" : ""}</button>` : ""}
        <button type="button" data-act="rc-open" data-id="${c.id}" style="all:unset;display:flex;gap:10px;flex:1;min-width:0;cursor:pointer">${rcThumb(c)}<div class="grow" style="min-width:0"><span class="ttl">${esc(c.vendor || (en ? "No store" : "Sin tienda"))} <span class="small" style="font-weight:400">· ${esc(costDay(c) ? fDate(costDay(c), { month: "short", day: "numeric" }) : "—")}</span></span>
        <span class="small">${esc(rcTags(c))}</span>${rcStatus(c)}</div><b class="tnum">${c.is_return ? "−" : ""}${rcM(c.total_cents)}</b></button></div>`; };
    const list = `<section class="card" style="gap:6px"><div class="list" id="rcList">${all.map(row).join("") || `<div class="empty">${f === "unsorted" ? (en ? "✓ Everything is sorted." : "✓ Todo está ordenado.") : (en ? "No receipts here." : "Sin recibos aquí.")}</div>`}</div>
      ${(() => { const left = rcShareMode() === "pick" ? base.filter((c) => rcAtCost(c) && !rcShared(c)).length : 0; return left ? `<button class="btn ghost" data-act="rc-shareall">👁 ${en ? `Share all at-cost receipts with ${esc(famName())} (${left} more)` : `Compartir todos los recibos al costo (${left})`}</button>` : ""; })()}
      ${all.length ? `<button class="btn ghost" data-act="rc-selon">${selOn ? (en ? "Done selecting" : "Listo") : (en ? "Select several" : "Seleccionar varios")}</button>` : ""}</section>`;
    const bar = selOn && sel.size ? rcBulkBar(en, sel) : "";
    return `<section class="card" style="gap:8px">${filters}</section>` + sum + bar + list;
  }
  function rcLineOpts(sel, any) { const en = L() === "en", lines = (S.D.estLines || S.D.estScope || []).filter((l) => !l.archived_at && l.status !== "declined").slice().sort((a, b) => (Number(b.phase) || 1) - (Number(a.phase) || 1) || a.n - b.n);
    return `<option value="">${any ? (en ? "Keep as is" : "Dejar igual") : (en ? "Not on the estimate" : "No está en el presupuesto")}</option>${any ? `<option value="__none">${en ? "Not on the estimate" : "No está en el presupuesto"}</option>` : ""}${lines.map((l) => `<option value="${l.id}" ${l.id === sel ? "selected" : ""}>${hasPhases() ? `P${Number(l.phase) || 1} · ` : ""}${esc(l.title)}${l.unit === "at_cost" ? (en ? " (at cost)" : " (al costo)") : ""}</option>`).join("")}`; }
  function rcBulkBar(en, sel) {
    const ids = [...sel], cs = rcLive().filter((c) => sel.has(c.id)), total = cs.reduce((s2, c) => s2 + jobAmt(c), 0);
    return `<section class="card gold" style="gap:8px" id="rcBulk"><b>${en ? `${ids.length} selected` : `${ids.length} seleccionados`} · ${fM(total)}</b>
      ${hasPhases() ? `<label class="f">${en ? "Phase" : "Fase"}<select class="in" id="rbP"><option value="">${en ? "Keep as is" : "Dejar igual"}</option>${phaseNums().slice().reverse().map((n) => `<option value="${n}">${esc(phaseTtl(n))}</option>`).join("")}</select></label>` : ""}
      ${estReady() ? `<label class="f">${en ? "Estimate line" : "Línea del presupuesto"}<select class="in" id="rbL">${rcLineOpts("", true)}</select></label>` : ""}
      <label class="f">${en ? "Work" : "Trabajo"}<select class="in" id="rbW"><option value="">${en ? "Keep as is" : "Dejar igual"}</option>${(S.D.activities || []).map((a) => `<option value="${a.id}">${esc(actLabel(a))}</option>`).join("")}</select></label>
      ${rcShareMode() !== "none" ? `<label class="f">${en ? "Family can see" : "La familia los ve"}<select class="in" id="rbS"><option value="">${en ? "Keep as is" : "Dejar igual"}</option><option value="on">👁 ${en ? `Share with ${esc(famName())}` : "Compartir"}</option><option value="off">🔒 ${en ? "Team only" : "Solo el equipo"}</option></select></label>` : ""}
      ${cs.some(rcBilled) ? `<span class="small">${en ? "Billed receipts keep their phase and estimate line." : "Los cobrados mantienen su fase y línea."}</span>` : ""}
      <button class="btn primary" data-act="rc-bulk">${en ? `Sort ${ids.length} receipts` : `Ordenar ${ids.length} recibos`}</button></section>`;
  }
  const rcShareRow = (c, on) => { const v = rcShareVal(c, on); return v === (c.share || null) ? {} : { share: v, shared_at: on ? new Date().toISOString() : null, shared_by: on ? S.email : null }; };
  async function rcSave(id, row) { // the phase / not_dup columns come with the 2026-12-21 receipts SQL; without it, save the rest
    let r = await sb.from("costs").update(row).eq("id", id);
    if (r.error && /share/.test(r.error.message || "") && "share" in row) throw new Error(L() === "en" ? "Sharing receipts needs the receipt sharing database update (2026-12-21) first." : "Compartir recibos necesita la actualización de la base de datos.");
    if (r.error && /phase|not_dup/.test(r.error.message || "") && ("phase" in row || "not_dup" in row)) { const x = Object.assign({}, row); delete x.phase; delete x.not_dup; r = await sb.from("costs").update(x).eq("id", id); if (!r.error) toast(L() === "en" ? "Saved. Setting a phase needs the receipts database update (2026-12-21)." : "Guardado. La fase necesita la actualización de la base de datos."); }
    if (r.error) throw r.error;
  }
  async function rcBulk() {
    const en = L() === "en", box = document.getElementById("rcBulk"); if (!box) return;
    const P = box.querySelector("#rbP") ? box.querySelector("#rbP").value : "", Ln = box.querySelector("#rbL") ? box.querySelector("#rbL").value : "", W = box.querySelector("#rbW").value;
    const SH = box.querySelector("#rbS") ? box.querySelector("#rbS").value : "";
    if (!P && !Ln && !W && !SH) { toast(en ? "Pick a phase, line, work or sharing first." : "Escoge fase, línea, trabajo o compartir."); return; }
    const btn = box.querySelector("[data-act=rc-bulk]"); btn.disabled = true;
    try {
      for (const c of rcLive().filter((x) => (S.rcSel || new Set()).has(x.id))) {
        const row = {}; if (W) row.activity_id = W;
        if (!rcBilled(c)) { if (P) row.phase = Number(P); if (Ln) row.estimate_line_id = Ln === "__none" ? null : Ln; if (Ln && Ln !== "__none" && isExp(c)) row.category = "materials"; }
        if (SH) Object.assign(row, rcShareRow(c, SH === "on"));
        if (Object.keys(row).length) await rcSave(c.id, row);
      }
      S.rcSel = new Set(); S.rcSelOn = false; toast("✓ " + (en ? "Sorted" : "Ordenados")); await loadAll();
    } catch (e) { console.warn(e); btn.disabled = false; toast(t("not_saved")); }
  }
  function modalReceipt(id) {
    const en = L() === "en", c = rcLive().find((x) => x.id === id); if (!c) { toast(t("not_saved")); return; }
    const billed = rcBilled(c), lines = (S.D.costLines || []).filter((l) => l.cost_id === c.id).sort((a, b) => (a.n || 0) - (b.n || 0)), dup = rcDupOf(c);
    const lock = (on) => (on ? "disabled" : "");
    const kindOpts = `<option value="materials" ${!isExp(c) && c.category !== "subs" && c.category !== "other" ? "selected" : ""}>${catName("materials")}</option><option value="other" ${c.category === "other" ? "selected" : ""}>${catName("other")}</option>${c.category === "subs" ? `<option value="subs" selected>${catName("subs")}</option>` : ""}<optgroup label="${en ? "Job expense (never billed)" : "Gasto de la obra (no se cobra)"}">${expOptions(c.category)}</optgroup>`;
    openModal(`${c.vendor || (en ? "Receipt" : "Recibo")} · ${rcM(c.total_cents)}`, `${rcThumb(c, true)}
      ${dup ? `<section class="card warnc" style="gap:6px;padding:10px 12px"><b>⚠ ${en ? "Possible duplicate" : "Posible duplicado"}</b><span class="small" style="color:var(--ink)">${esc(dup.vendor || "")} · ${fMoney(Number(dup.total_cents))} · ${esc(fDate(costDay(dup) || today()))}</span><div class="chips"><button type="button" class="pill" id="rNd">${en ? "Not a duplicate" : "No es duplicado"}</button><button type="button" class="pill" id="rOd">${en ? "Open the other one" : "Abrir el otro"}</button></div></section>` : ""}
      ${rcShareMode() === "none" ? `<section class="card" style="padding:10px 12px;gap:4px"><span class="small">🔒 ${en ? "Sharing receipts with the family is off for this job (set price)." : "Compartir recibos está apagado en esta obra."}</span>${isOwner() ? `<button type="button" class="btn small ghost" id="rSm" style="align-self:flex-start">${en ? "Change" : "Cambiar"}</button>` : ""}</section>`
        : `<section class="card${rcShared(c) ? " gold" : ""}" style="padding:4px 14px;gap:0"><label class="check" style="border:0"><span><b>${esc(famName())} ${en ? "can see this receipt" : "puede ver este recibo"}</b><br><span class="small">${en ? "Photo, store, date, total and items. Never your notes, margin or crew." : "Foto, tienda, fecha, total y artículos. Nunca tus notas, margen ni equipo."}</span></span><input type="checkbox" id="rSh" ${rcShared(c) ? "checked" : ""}></label></section>`}
      ${billed ? `<section class="card" style="padding:10px 12px;gap:4px"><b>✓ ${en ? "Billed to the family" : "Cobrado a la familia"}</b><span class="small">${en ? "Amount, estimate line and phase are locked. To fix a billed amount, add a credit or a return." : "Monto, línea y fase bloqueados. Para corregir, agrega un crédito o devolución."}</span></section>` : ""}
      <div class="grid2"><label class="f">${en ? "Store" : "Tienda"}<input class="in" id="rV" value="${esc(c.vendor || "")}"></label><label class="f">${en ? "Total ($)" : "Total ($)"}<input class="in" id="rT" inputmode="decimal" value="${(Number(c.total_cents || 0) / 100).toFixed(2)}" ${lock(billed)}></label></div>
      <div class="grid2"><label class="f">${t("date")}<input class="in" type="date" id="rD" value="${esc(c.spent_on || "")}"></label><label class="f">${en ? "Kind" : "Tipo"}<select class="in" id="rK" ${lock(billed)}>${kindOpts}</select></label></div>
      <label class="check" style="border:0;padding:0">${en ? "This is a return (money back)" : "Es devolución (reembolso)"}<input type="checkbox" id="rRet" ${c.is_return ? "checked" : ""} ${lock(billed)}></label>
      <div class="f" style="font-size:13px;font-weight:600">${en ? "Where it counts" : "Dónde cuenta"}</div>
      ${hasPhases() ? `<label class="f">${en ? "Phase" : "Fase"}<select class="in" id="rP" ${lock(billed || !!c.estimate_line_id)}><option value="">${en ? "By date" : "Por fecha"} (${esc(phaseTtl(phaseOfDay(costDay(c) || today())))})</option>${phaseNums().slice().reverse().map((n) => `<option value="${n}" ${Number(c.phase) === n ? "selected" : ""}>${esc(phaseTtl(n))}</option>`).join("")}</select></label>
        <span class="small" id="rPs">${esc(phaseTtl(phaseOfCost(c)))} · ${esc(phaseSrc(c))}</span>` : ""}
      ${estReady() ? `<label class="f">${en ? "Estimate line" : "Línea del presupuesto"}<select class="in" id="rL" ${lock(billed)}>${rcLineOpts(c.estimate_line_id || "")}</select></label>` : ""}
      <label class="f">${en ? "Work" : "Trabajo"}<select class="in" id="rW">${workOptions(rcActOk(c.activity_id) ? c.activity_id : "")}</select></label>
      <label class="f" id="rPctW" ${c.category === "exp_tools" ? "" : "hidden"}>${en ? "Share of this tool that counts against this job (%)" : "Parte de esta herramienta para esta obra (%)"}<input class="in" id="rPct" inputmode="numeric" value="${jobPct(c)}"></label>
      ${lines.length ? `<div class="f" style="font-size:13px;font-weight:600">${en ? "Read from the receipt" : "Leído del recibo"}</div><div class="list">${lines.map((l) => `<div class="item" style="cursor:default;flex-wrap:wrap;gap:6px"><div class="grow"><span class="ttl">${esc(l.name)}</span><span class="small">${esc(workLabel(l.trade || c.trade || "other"))}${l.is_rest ? (en ? " · couldn't read this part" : " · no se leyó") : ""}</span></div><b class="tnum">${rcM(l.share_cents || l.amount_cents)}</b>
        <select class="in rLw" data-id="${l.id}" style="flex-basis:100%"><option value="">${en ? "Same work as the receipt" : "Mismo trabajo que el recibo"}</option>${(S.D.activities || []).map((a) => `<option value="${a.id}" ${a.id === l.activity_id ? "selected" : ""}>${esc(actLabel(a))}</option>`).join("")}</select></div>`).join("")}</div>` : `<span class="small">${en ? "No items were read off this receipt." : "No se leyeron artículos de este recibo."}</span>`}
      <label class="f">${en ? "Note" : "Nota"}<textarea class="in grow" id="rN" rows="2">${esc(c.note || "")}</textarea></label>
      <button class="btn primary" id="save">${t("save")}</button>
      ${billed ? "" : `<button class="btn ghost" id="rRm" style="color:var(--err);border-color:var(--err)">${en ? "Remove this receipt" : "Quitar este recibo"}</button><span class="small">${en ? "It comes off the job's costs. Nothing is deleted; it stays in the history." : "Sale de los gastos. No se borra nada."}</span>`}`, (m) => {
      const k = m.querySelector("#rK"); if (k) k.onchange = () => { m.querySelector("#rPctW").hidden = k.value !== "exp_tools"; if (EXP[k.value] && m.querySelector("#rL")) m.querySelector("#rL").value = ""; };
      const rl = m.querySelector("#rL"), rp = m.querySelector("#rP");
      if (rl && rp && !billed) rl.onchange = () => { rp.disabled = !!rl.value; const l = (S.D.estLines || S.D.estScope || []).find((x) => x.id === rl.value); const ps = m.querySelector("#rPs"); if (ps) ps.textContent = l ? `${phaseTtl(Number(l.phase) || 1)} · ${en ? "from its estimate line" : "por su línea"}` : ""; };
      const sm2 = m.querySelector("#rSm"); if (sm2) sm2.onclick = () => modalReceiptShare();
      const nd = m.querySelector("#rNd"); if (nd) nd.onclick = (e) => saving(e.target, () => rcSave(c.id, { not_dup: true }));
      const od = m.querySelector("#rOd"); if (od) od.onclick = () => modalReceipt(dup.id);
      const rm = m.querySelector("#rRm");
      if (rm) rm.onclick = () => openModal(en ? "Remove this receipt?" : "¿Quitar este recibo?", `<span>${esc(c.vendor || "")} · ${fMoney(Number(c.total_cents || 0))} · ${esc(fDate(costDay(c) || today()))}</span>
        <label class="f">${en ? "Why? (optional)" : "¿Por qué? (opcional)"}<textarea class="in grow oneline" id="rmWhy" rows="1" placeholder="${en ? "Entered twice" : "Se capturó dos veces"}"></textarea></label>
        <span class="small">${en ? "It comes off the job's costs and Job money. Nothing is deleted; it stays in the history." : "Sale de los gastos. No se borra nada."}</span><button class="btn primary" id="rmY">${en ? "Remove the receipt" : "Quitar el recibo"}</button>`, (m2) => {
        m2.querySelector("#rmY").onclick = (e) => saving(e.target, () => rcSave(c.id, { archived_at: new Date().toISOString(), note: [c.note, val(m2, "rmWhy") ? (en ? "Removed: " : "Quitado: ") + val(m2, "rmWhy") : ""].filter(Boolean).join("\n") || null }));
      });
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const row = { vendor: val(m, "rV") || null, spent_on: val(m, "rD") || null, activity_id: m.querySelector("#rW").value || null, note: val(m, "rN") || null };
        if (!billed) {
          const tc = toCents(val(m, "rT")); if (!(tc > 0)) throw new Error(en ? "Enter the total." : "Escribe el total.");
          Object.assign(row, { total_cents: tc, category: m.querySelector("#rK").value, is_return: m.querySelector("#rRet").checked });
          if (rl) row.estimate_line_id = rl.value || null;
          if (row.estimate_line_id && EXP[row.category]) row.category = "materials";
          if (rp) row.phase = row.estimate_line_id ? null : (rp.value ? Number(rp.value) : null);
          if (row.category === "exp_tools") row.job_pct = Math.max(0, Math.min(100, Number(val(m, "rPct")) || 100));
        }
        const sh = m.querySelector("#rSh"); if (sh) { const after = Object.assign({}, c, row); Object.assign(row, rcShareRow(after, sh.checked)); }
        await rcSave(c.id, row);
        for (const el of m.querySelectorAll(".rLw")) { const l = lines.find((x) => x.id === el.dataset.id); if (l && (l.activity_id || "") !== el.value) { const r = await sb.from("cost_lines").update({ activity_id: el.value || null }).eq("id", l.id); if (r.error) throw r.error; } }
      });
    });
  }
  function modalReceiptShare() {
    const en = L() === "en", cur = rcShareMode();
    const opt = (k, t1, t2) => `<label class="item" style="cursor:pointer;gap:10px"><input type="radio" name="rsm" value="${k}" ${cur === k ? "checked" : ""} style="width:22px;height:22px;flex:none"><div class="grow"><span class="ttl">${t1}</span><span class="small">${t2}</span></div></label>`;
    openModal(en ? "Receipts the family sees" : "Recibos que ve la familia", `<span class="small">${esc(S.project.name || "")}. ${en ? "Only decision-makers who see money. Never viewers, the designer or subs." : "Solo los responsables que ven dinero."}</span>
      <div class="list">${opt("none", en ? "None" : "Ninguno", en ? "Set price job. The family never sees a Receipts section." : "Precio fijo. La familia no ve recibos.")}${opt("pick", en ? "Only the ones I share" : "Solo los que comparto", en ? "Recommended. You turn on each receipt." : "Recomendado. Tú prendes cada recibo.")}${opt("at_cost", en ? "Every at-cost receipt" : "Todos los al costo", en ? "Receipts on at-cost lines show by themselves. You can still hide one." : "Los recibos en líneas al costo se ven solos. Puedes ocultar uno.")}</div>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const v = (m.querySelector("input[name=rsm]:checked") || {}).value || "pick", r = await sb.rpc("set_receipt_share", { p: S.project.id, mode: v });
        if (r.error) throw new Error(/set_receipt_share|function/i.test(r.error.message || "") ? (en ? "This needs the receipt sharing database update (2026-12-21) first." : "Primero hay que correr la actualización.") : t("not_saved"));
        if (r.data !== "ok") throw new Error(t("not_saved"));
        S.project.settings = Object.assign({}, S.project.settings || {}, { receipts_share: v }); LS.set("ra-proj-" + S.project.id, { settings: S.project.settings });
      });
    });
  }
  async function rcShareAll() {
    const en = L() === "en", base = rcLive().filter((c) => (S.rcPhase == null || S.rcPhase === "all") || phaseOfCost(c) === Number(S.rcPhase)), list = base.filter((c) => rcAtCost(c) && !rcShared(c));
    try { for (const c of list) await rcSave(c.id, rcShareRow(c, true)); toast("✓ " + (en ? `Shared ${list.length} with ${famName()}` : `Compartidos ${list.length}`)); await loadAll(); }
    catch (e) { console.warn(e); toast(e.message && e.message.length < 140 ? e.message : t("not_saved")); }
  }
  // The family's Binder: only receipts the team shared (family_receipts()). Never notes, kind, work, margins or crew.
  function familyReceiptsCard() {
    const en = L() === "en", list = Array.isArray(S.D.famReceipts) ? S.D.famReceipts : [];
    if (!list.length) return "";
    const ph = (r) => Number(r.line_phase) || Number(r.phase) || phaseOfDay(r.spent_on || today());
    const total = list.reduce((s2, r) => s2 + (r.is_return ? -1 : 1) * Number(r.total_cents || 0), 0);
    const thumb = (r) => r.attachment_id && (!r.attachment_mime || /^image\//.test(r.attachment_mime)) ? `<img class="rcimg" src="${fileUrl(r.attachment_id)}" alt="" loading="lazy" style="width:44px;height:54px;object-fit:cover;border-radius:6px;flex:none;background:var(--line2)">` : `<span style="width:44px;height:54px;border-radius:6px;flex:none;background:var(--line2);display:flex;align-items:center;justify-content:center;font-size:11px;color:#46586B">${r.attachment_id ? "PDF" : "—"}</span>`;
    return `<section class="card" style="gap:6px"><div class="rowh"><h2>${en ? "Receipts" : "Recibos"}</h2><b class="tnum">${rcM(total)}</b></div><span class="small">${en ? "Shared with you by the project lead" : "Compartidos contigo por el encargado"}</span>
      <div class="list">${list.map((r) => `<button class="item" data-act="fam-rc" data-id="${r.id}" style="align-items:flex-start">${thumb(r)}<div class="grow" style="margin-left:10px"><span class="ttl">${esc(r.vendor || (en ? "Receipt" : "Recibo"))} <span class="small" style="font-weight:400">· ${esc(r.spent_on ? fDate(r.spent_on, { month: "short", day: "numeric" }) : "—")}</span></span>
        <span class="small">${hasPhases() ? esc(phaseTtl(ph(r))) + " · " : ""}${esc(r.line_title || (en ? "Materials" : "Materiales"))}</span><span class="small">${r.billed ? (en ? "✓ On a bill" : "✓ En una factura") : (en ? "On your next bill" : "En tu próxima factura")}</span></div><b class="tnum">${r.is_return ? "−" : ""}${rcM(r.total_cents)}</b></button>`).join("")}</div></section>`;
  }
  function modalFamReceipt(id) {
    const en = L() === "en", r = (S.D.famReceipts || []).find((x) => x.id === id); if (!r) return;
    const img = r.attachment_id ? (!r.attachment_mime || /^image\//.test(r.attachment_mime) ? `<img class="rcimg" src="${fileUrl(r.attachment_id)}" alt="${en ? "Receipt photo" : "Foto del recibo"}" style="width:100%;max-height:360px;object-fit:contain;border-radius:10px;background:var(--line2)">` : `<a class="btn ghost" href="${fileUrl(r.attachment_id)}" target="_blank" rel="noopener">${en ? "Open the receipt (PDF)" : "Abrir el recibo (PDF)"}</a>`) : "";
    const items = Array.isArray(r.items) ? r.items : [];
    openModal(`${r.vendor || (en ? "Receipt" : "Recibo")} · ${rcM(r.total_cents)}`, `${img}<span class="small">${esc(r.spent_on ? fDate(r.spent_on) : "")}${r.line_title ? " · " + esc(r.line_title) : ""} · ${r.billed ? (en ? "On a bill" : "En una factura") : (en ? "On your next bill" : "En tu próxima factura")}</span>
      ${items.length ? `<div class="list">${items.map((x) => `<div class="item" style="cursor:default"><span class="grow">${esc(x.name || "")}</span><b class="tnum">${rcM(x.cents)}</b></div>`).join("")}</div>` : ""}`);
  }
  function rcBudgets(en) {
    const n = S.rcPhase == null || S.rcPhase === "all" ? curPhaseN() : Number(S.rcPhase), cs = rcLive().filter((c) => phaseOfCost(c) === n), logs = liveLogs();
    const tot = (xs) => xs.reduce((s2, c) => s2 + jobAmt(c), 0), row = (k, v2, st) => `<div class="rowh"><span${st ? ` style="${st}"` : ""}>${k}</span><b class="tnum">${v2}</b></div>`;
    const open = (f, key) => `data-act="rc-open-f" data-f="${f}" data-k="${key}"`;
    const lines = (S.D.estLines || []).filter((l) => !l.archived_at && l.section === "base" && l.status !== "declined" && (Number(l.phase) || 1) === n);
    lines.sort((x, y) => (y.unit === "at_cost") - (x.unit === "at_cost"));
    const cards = lines.map((l) => {
      const rec = cs.filter((c) => c.estimate_line_id === l.id), r$ = tot(rec);
      if (l.unit === "at_cost") { const b = tot(rec.filter(rcBilled));
        return `<button class="card" ${open("line", l.id)} style="gap:4px;text-align:left"><h2>${esc(l.title)}</h2>${row(en ? "Spent" : "Gastado", fM(r$))}${row(en ? "Billed to the family" : "Cobrado a la familia", fM(b))}${r$ - b ? row(en ? "Not billed yet" : "Sin cobrar", fM(r$ - b), "color:#8A5A00;font-weight:600") : ""}<span class="small">${en ? nOf(rec.length, "receipt", "receipts") : nOf(rec.length, "recibo", "recibos")}</span></button>`; }
      const crew = l.activity_id ? logs.filter((g) => g.activity_id === l.activity_id && phaseOfDay(g.work_day) === n).reduce((s2, g) => s2 + Number(g.cost_cents || 0), 0) : 0;
      const price = lineTotal(l) || lineEarned(l), cost = r$ + crew, mg = price && cost ? Math.round(((price - cost) / price) * 100) : null;
      if (!cost && !price) return "";
      return `<button class="card${n === curPhaseN() && l.unit === "lump" ? " gold" : ""}" ${open("line", l.id)} style="gap:4px;text-align:left"><h2>${esc(l.title)}</h2><span class="small">${esc(priceTxt(l))}</span>
        ${row(en ? "Receipts" : "Recibos", fM(r$))}${crew ? row(en ? "Crew" : "Equipo", fM(crew)) : ""}${price && cost ? `<div style="height:8px;border-radius:4px;background:var(--line2);margin-top:4px"><i style="display:block;height:8px;border-radius:4px;background:var(--primary);width:${Math.min(100, Math.round((cost / price) * 100))}%"></i></div>` : ""}
        <span class="small">${mg != null ? `${mg}% ${en ? "margin so far" : "margen hasta hoy"} · ` : ""}${en ? nOf(rec.length, "receipt", "receipts") : nOf(rec.length, "recibo", "recibos")}${!cost ? (en ? " · nothing spent yet" : " · nada gastado aún") : ""}</span></button>`;
    }).join("");
    const wb = (S.D.workBudgets || []), byWork = {};
    cs.filter((c) => !c.estimate_line_id && rcActOk(c.activity_id) && !isExp(c)).forEach((c) => (byWork[c.activity_id] = (byWork[c.activity_id] || []).concat(c)));
    const other = Object.entries(byWork).map(([aid, xs]) => { const a = S.D.activities.find((x) => x.id === aid), b = wb.find((x) => x.activity_id === aid), bud = b ? Number(b.materials_cents || 0) : 0, sp = tot(xs);
      return `<button class="item" ${open("work", aid)}><div class="grow"><span class="ttl">${esc(actLabel(a))}</span><span class="small">${bud ? `${fM(sp)} ${en ? "of" : "de"} ${fM(bud)} ${en ? "materials budget" : "presupuesto de materiales"}${sp > bud ? (en ? " · over" : " · pasado") : ""}` : `${fM(sp)} · ${en ? "no budget set" : "sin presupuesto"}`}</span></div>${ic("chev", 18)}</button>`; }).join("");
    const exp = cs.filter(isExp), expBy = {}; exp.forEach((c) => (expBy[c.category] = (expBy[c.category] || 0) + jobAmt(c)));
    const subs = cs.filter((c) => c.agreement_id || c.category === "subs"), uns = cs.filter(rcUnsorted);
    return (cards || `<section class="card"><div class="empty">${en ? "No estimate lines in this phase yet." : "Aún no hay líneas en esta fase."}</div></section>`)
      + (other ? `<section class="card" style="gap:6px"><h2>${en ? "Other budgets (work items)" : "Otros presupuestos (trabajos)"}</h2><div class="list">${other}</div></section>` : "")
      + (subs.length ? `<button class="card" data-act="rc-f" data-f="subs" style="gap:4px;text-align:left"><div class="rowh"><h2>${en ? "Subcontractors" : "Subcontratistas"}</h2><b class="tnum">${fM(tot(subs))}</b></div></button>` : "")
      + `<button class="card" data-act="rc-f" data-f="exp" style="gap:4px;text-align:left"><div class="rowh"><h2>${en ? "Job expenses" : "Gastos de la obra"}</h2><b class="tnum">${fM(tot(exp))}</b></div><span class="small">${Object.entries(expBy).map(([k, v2]) => `${esc(catName(k))} ${fM(v2)}`).join(" · ") || (en ? "None this phase" : "Ninguno")}</span></button>`
      + `<button class="card${uns.length ? " warnc" : ""}" data-act="rc-f" data-f="unsorted" style="gap:4px;text-align:left"><div class="rowh"><h2>${en ? "Not sorted" : "Sin ordenar"}</h2><b class="tnum">${uns.length} · ${fM(tot(uns))}</b></div>${uns.length ? `<span class="small">${en ? "Tap to sort them" : "Toca para ordenarlos"}</span>` : `<span class="small">✓ ${en ? "Everything is sorted" : "Todo ordenado"}</span>`}</button>`
      + `<span class="small" style="padding:0 4px">${en ? "Receipts count toward a phase by their estimate line, the phase you set, or their date. Crew labor comes from Crew hours." : "Los recibos cuentan por su línea, la fase puesta o la fecha."}</span>`;
  }
  /* --------------------------- Phases and close-out: each phase ends with a final bill and a saved report; the job closes after the last one.
     Full money only (owners, a lead with full money). The family sees the final bill as a recorded agreement they confirm. */
  /* --------------------------- Billing (2026-12-27, Marc: "make it more clear what's been billed"): one page per job.
     A phase picker, then a ladder (work done, billed, paid, owed now), what's ready to bill with the only Bill it button,
     and every bill with one status. Paid counts only when the team taps received (Marc: "only when I say I've received it"). */
  const localMd = (t) => (t ? new Date(t).toLocaleDateString(locale(), { month: "short", day: "numeric" }) : "");
  const billPay = (sid) => (S.D.payments || []).filter((p) => p.schedule_id === sid).sort((a, b) => String(b.created_at || b.requested_at || "").localeCompare(String(a.created_at || a.requested_at || "")))[0] || null;
  function phaseBillIds(n) {
    const ids = new Set((S.D.estLines || []).filter((l) => (Number(l.phase) || 1) === n).map((l) => l.id)), out = new Set();
    (S.D.estUsage || []).forEach((u) => { if (u.billed_schedule_id && ids.has(u.line_id)) out.add(u.billed_schedule_id); });
    (S.D.costs || []).forEach((c) => { if (!c.archived_at && c.billed_schedule_id && ids.has(c.estimate_line_id)) out.add(c.billed_schedule_id); });
    return out;
  }
  const billPaid = (p) => (p && p.status === "received" ? Number(p.received_amount_cents != null ? p.received_amount_cents : p.amount_cents) || 0 : 0);
  function billTotals(n) {
    const ids = phaseBillIds(n), bills = (S.D.schedule || []).filter((r) => ids.has(r.id)).sort((a, b) => (b.n || 0) - (a.n || 0));
    const billed = bills.reduce((s2, r) => s2 + Number(r.amount_cents || 0), 0), paid = bills.reduce((s2, r) => s2 + billPaid(billPay(r.id)), 0);
    return { bills, billed, paid, owed: Math.max(0, billed - paid) };
  }
  function billStatus(p) {
    const en = L() === "en";
    if (!p) return ["c-mute", en ? "Not sent" : "Sin mandar"];
    if (p.status === "received") return ["c-ok", `✓ ${en ? "Paid" : "Pagado"}${p.received_at ? " " + localMd(p.received_at) : ""}`];
    if (p.status === "sent") return ["c-info", en ? `${first(p.sent_by || "") || famName()} sent it · check your Zelle` : "Dice que lo mandó · revisa tu Zelle"];
    if (p.status === "mismatch") return ["c-err", en ? "Amount doesn't match" : "No coincide el monto"];
    return ["c-warn", en ? `Waiting for ${famName()}` : `Esperando a ${famName()}`];
  }
  function billRowHtml(r) {
    const en = L() === "en", p = billPay(r.id), [cc, txt] = billStatus(p);
    return `<div class="item" style="cursor:default;flex-wrap:wrap"><button class="grow" data-act="bill-open" data-id="${r.id}" style="all:unset;cursor:pointer;flex:1;display:flex;flex-direction:column;gap:2px;min-width:0"><span class="ttl">#${r.n} · ${esc(r.label || (en ? "Bill" : "Cobro"))}</span><span class="small">${p && p.created_at ? (en ? "Sent " : "Mandado ") + localMd(p.created_at) : ""}</span></button>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"><b class="num">${fMoney(r.amount_cents)}</b><span class="chip ${cc}">${esc(txt)}</span>${p && (p.status === "sent" || p.status === "requested" || p.status === "mismatch") ? `<button class="btn small ${p.status === "sent" ? "primary" : "ghost"}" data-act="pay-received" data-id="${p.id}">${en ? "I received it" : "Lo recibí"}</button>` : ""}</div></div>`;
  }
  function pageBilling() {
    const en = L() === "en";
    if (!(seesProfit() && estSeesPrices())) return `<div class="empty">${en ? "Only owners and full-money office see billing." : "Solo dueños y oficina con dinero ven los cobros."}</div>`;
    const cur = curPhaseN(), nums = hasPhases() ? phaseList().map((x) => x.n) : [1];
    if (!nums.includes(cur)) nums.push(cur);
    const n = nums.includes(Number(S.billPh)) ? Number(S.billPh) : cur, open = n === cur && !phaseClosed(n) && !jobClosed();
    const T = billTotals(n), ready = open ? readyCents() : 0, rest = open ? flatRestCents() : 0;
    const chip = (k) => { const t2 = billTotals(k), lbl = phaseClosed(k) ? (t2.owed ? (en ? "owed" : "debe") : (en ? "paid" : "pagado")) : (en ? "in progress" : "en curso"); return `<button class="pill" data-act="bill-ph" data-n="${k}" aria-pressed="${k === n}">${hasPhases() ? `${en ? "Phase" : "Fase"} ${k}` : (en ? "This job" : "Esta obra")} · ${lbl}</button>`; };
    const step = (dot, lbl, sub, val, strong) => `<div class="kvrow" style="align-items:center;gap:10px;padding:8px 0"><span class="chip ${strong ? "c-warn" : "c-mute"}" style="min-width:26px;justify-content:center">${dot}</span><div style="flex:1;min-width:0;display:flex;flex-direction:column;text-align:left;align-items:flex-start"><span style="font-weight:600">${lbl}</span>${sub ? `<span class="small">${sub}</span>` : ""}</div><b class="num" style="font-size:17px">${fMoney(val)}</b></div>`;
    const all = new Set(); nums.forEach((k) => phaseBillIds(k).forEach((id) => all.add(id)));
    const earlier = (S.D.schedule || []).filter((r) => !all.has(r.id)).sort((a, b) => (a.n || 0) - (b.n || 0));
    const sent = T.bills.map((r) => billPay(r.id)).filter((p) => p && p.status === "sent");
    return `<div class="small">🔒 ${en ? `Team only. ${famName()} sees what's billed and due in their Binder, never costs or margins.` : "Solo el equipo."}</div>
      ${nums.length > 1 ? `<div class="chips">${nums.map(chip).join("")}</div>` : ""}
      <section class="card" style="gap:6px"><h2>${esc(phaseTtl(n))}</h2>
        ${open ? step("1", en ? "Work done" : "Trabajo hecho", en ? "At contract prices, plus materials at cost" : "A precio de contrato, más materiales al costo", T.billed + ready) : ""}
        ${step(open ? "2" : "1", en ? `Billed to ${famName()}` : `Cobrado a ${famName()}`, `${T.bills.length} ${en ? (T.bills.length === 1 ? "bill" : "bills") : "cobros"}`, T.billed)}
        ${step(open ? "3" : "2", en ? "Paid" : "Pagado", en ? "Counts when you tap I received it" : "Cuenta cuando tocas Lo recibí", T.paid)}
        ${step("!", en ? "Owed now" : "Por pagar", sent.length ? (en ? `${sent.length} marked sent by ${famName()}: check your Zelle` : "Marcado como mandado: revisa tu Zelle") : (en ? "Billed, not paid yet" : "Cobrado, sin pagar"), T.owed, T.owed > 0)}
        ${open ? `<div class="card quiet" style="gap:4px;margin-top:6px"><div class="rowh"><b>${en ? "Ready to bill" : "Listo para cobrar"}</b><b class="num" style="font-size:19px">${fMoney(ready)}</b></div><span class="small">${ready ? (en ? "Work done and receipts at cost, not billed yet." : "Trabajo hecho y recibos al costo, sin cobrar.") : (en ? "Everything done so far is billed." : "Todo lo hecho ya está cobrado.")}</span></div>
          ${ready ? `<button class="btn primary" data-act="est-bill">${en ? "Bill it" : "Cobrar"} · ${fMoney(ready)}</button>` : ""}
          ${rest ? `<span class="small">${en ? `Left on flat prices: ${fMoney(rest)}. The final bill adds it.` : `Falta del precio fijo: ${fMoney(rest)}. La factura final lo agrega.`}</span>` : ""}` : ""}</section>
      <section class="card"><h2>${en ? "Bills" : "Cobros"}</h2>${T.bills.length ? `<div class="list">${T.bills.map(billRowHtml).join("")}</div><span class="small">${en ? "Tap a bill to see what's on it." : "Toca un cobro para ver qué incluye."}</span>` : `<span class="muted">${en ? "No bills for this phase yet." : "Aún no hay cobros en esta fase."}</span>`}</section>
      ${billFinalHtml(n, open)}
      ${billDaysHtml(n)}
      ${open && hasPhases() && finalBillOf(n) ? `<button class="btn ghost" data-go="closeout">${en ? `Close ${phaseName(n)}` : "Cerrar la fase"}</button>` : ""}
      ${earlier.length ? `<details class="card"><summary><b>${en ? "Earlier payment plan" : "Plan de pagos anterior"}</b> <span class="small">${earlier.length}</span></summary><div class="list" style="margin-top:8px">${earlier.map(billRowHtml).join("")}</div></details>` : ""}`;
  }
  // By day (2026-12-27, Marc: "receipts and all the info from the phases go to that day's work"): every day of the phase with
  // the work logged, crew hours and the receipts dated that day, and whether each is billed.
  function billDaysHtml(n) {
    const en = L() === "en", lines = new Map((S.D.estLines || []).filter((l) => (Number(l.phase) || 1) === n).map((l) => [l.id, l])), D = {};
    const at = (d) => (D[d] = D[d] || { work: [], recs: [], hrs: 0, crew: 0 });
    (S.D.estUsage || []).forEach((u) => { const l = lines.get(u.line_id); if (!l || u.archived_at || !u.day || !(Number(u.qty) > 0)) return; if (l.unit === "lump" && u.billed_schedule_id) return; at(u.day).work.push({ u, l }); });
    (S.D.costs || []).forEach((c) => { if (c.archived_at || phaseOfCost(c) !== n) return; at(costDay(c) || String(c.created_at || "").slice(0, 10)).recs.push(c); });
    (S.D.crewLogs || []).forEach((g) => { if (!g.work_day || !inPhase(g.work_day, n)) return; const h = Number(g.total_hours) || (g.entries || []).reduce((t2, e) => t2 + (Number(e.hours) || 0), 0); if (!h) return; const d = at(g.work_day); d.hrs += h; d.crew = Math.max(d.crew, (g.entries || []).filter((e) => Number(e.hours) > 0).length); });
    const days = Object.keys(D).filter(Boolean).sort().reverse(); if (!days.length) return "";
    const schN = (sid) => ((S.D.schedule || []).find((x) => x.id === sid) || {}).n;
    const tag = (sid, ready) => (sid ? `<span class="small" style="color:#1E6B35">✓ ${en ? "Billed" : "Cobrado"} #${schN(sid) || ""}</span>` : ready ? `<span class="small" style="color:#8A5A00;font-weight:600">${en ? "Ready to bill" : "Listo para cobrar"}</span>` : "");
    const dayHtml = (d) => { const x = D[d];
      return `<div class="item" style="cursor:default;flex-direction:column;align-items:stretch;gap:4px"><b>${esc(fDate(d, { weekday: "short", month: "short", day: "numeric" }))}</b>
        ${x.work.map(({ u, l }) => `<div class="kvrow small" style="color:var(--ink)"><span>${esc(l.title)} · ${l.unit === "lump" ? (en ? "1 day of the flat price" : "1 día del precio fijo") : esc(qtyTxt(u.qty, l.unit))}</span>${l.unit === "lump" ? "" : tag(u.billed_schedule_id, true)}</div>`).join("")}
        ${x.hrs ? `<div class="kvrow small"><span>${en ? "Crew" : "Equipo"}${x.crew ? " " + x.crew : ""} · ${Math.round(x.hrs * 10) / 10} h</span><span class="small">${en ? "your cost" : "tu costo"}</span></div>` : ""}
        ${x.recs.map((c) => { const l = lines.get(c.estimate_line_id), ac = l && l.unit === "at_cost"; return `<button class="kvrow small" data-act="rc-open" data-id="${c.id}" style="all:unset;display:flex;justify-content:space-between;gap:8px;cursor:pointer;color:var(--ink)"><span>🧾 ${esc(c.vendor || "—")} · ${fMoney(costAmt(c))}</span>${ac ? tag(c.billed_schedule_id, true) : `<span class="small">${isExp(c) ? (en ? "job expense" : "gasto") : l ? esc(l.title) : (en ? "not on the bill" : "no va en la factura")}</span>`}</button>`; }).join("")}</div>`; };
    return `<section class="card"><h2>${en ? "By day" : "Por día"}</h2><div class="list">${days.slice(0, 7).map(dayHtml).join("")}</div>${days.length > 7 ? `<details><summary class="small">${en ? "Earlier days" : "Días anteriores"} (${days.length - 7})</summary><div class="list">${days.slice(7).map(dayHtml).join("")}</div></details>` : ""}</section>`;
  }
  // The phase's final bill on the Billing page: send it (emails the family the letterhead PDF with every receipt), or open and
  // download the one sent. A sent bill is a permanent record, so its PDF is always there.
  function billFinalHtml(n, open) {
    const en = L() === "en", fb = finalBillOf(n);
    if (fb) { const F = (fb.body || {}).final_bill || {}, done = fb.status === "complete";
      return `<section class="card" style="gap:6px"><div class="rowh"><h2>${en ? "Final bill" : "Factura final"} A-${fb.number}</h2><span class="chip ${done ? "c-ok" : "c-warn"}">${done ? (en ? "✓ Confirmed" : "✓ Confirmada") : (en ? `Sent · waiting for ${famName()}` : "Mandada")}</span></div>
        <span class="small">${fMoney(F.total_cents)} ${en ? "total" : "total"}${(F.receipts || []).length ? ` · ${(F.receipts || []).length} ${en ? "receipts attached" : "recibos"}` : ""} · ${en ? "emailed to" : "enviada a"} ${esc(famName())}${fb.sent_at ? " " + esc(localMd(fb.sent_at)) : ""}</span>
        <button class="btn ghost" data-act="bill-pdf" data-id="${fb.id}">${ic("file", 16, 2)} ${en ? "Open or download the PDF" : "Abrir o descargar el PDF"}</button>
        <span class="small">${en ? "Saved for good with the job. It stays here after the phase is closed." : "Se guarda para siempre con la obra."}</span></section>`; }
    if (!open) return "";
    return `<section class="card" style="gap:6px"><h2>${hasPhases() ? (en ? `Bill the whole ${phaseName(n)}` : `Cobrar toda la ${phaseName(n)}`) : (en ? "Bill the whole job" : "Cobrar toda la obra")}</h2><span class="small">${en ? `One step: bills everything not billed yet, emails ${famName()} the letterhead PDF with every receipt, and puts it in their Binder to pay.` : "Un paso: cobra lo que falta y manda el PDF con todos los recibos."}</span>
      <button class="btn primary" data-act="final-bill" data-n="${n}">${en ? "Make the final bill" : "Hacer la factura final"}</button></section>`;
  }
  function modalBill(sid) {
    const en = L() === "en", r = (S.D.schedule || []).find((x) => x.id === sid); if (!r) return;
    const lines = new Map((S.D.estLines || []).map((l) => [l.id, l]));
    const uses = (S.D.estUsage || []).filter((u) => u.billed_schedule_id === sid && !u.archived_at), cs = (S.D.costs || []).filter((c) => c.billed_schedule_id === sid && !c.archived_at);
    const g = {}; uses.forEach((u) => { const l = lines.get(u.line_id); if (!l) return; const k = l.id; (g[k] = g[k] || { l, qty: 0 }).qty += Number(u.qty) || 0; });
    const p = billPay(sid), [cc, txt] = billStatus(p);
    openModal(`#${r.n} · ${fMoney(r.amount_cents)}`, `<span class="chip ${cc}" style="align-self:flex-start">${esc(txt)}</span><span class="small">${esc(r.label || "")}</span>
      <div class="list">${Object.values(g).map(({ l, qty }) => `<div class="kvrow"><span>${esc(l.title)}${l.unit === "lump" ? (qty < 0.999 ? ` · ${Math.round(qty * 100)}% ${en ? "of the flat price" : "del precio fijo"}` : ` · ${en ? "flat price" : "precio fijo"}`) : estCounts(l.unit) ? " · " + esc(qtyTxt(qty, l.unit)) : ""}</span></div>`).join("")}
        ${cs.map((c) => `<div class="kvrow"><span>${en ? "At cost" : "Al costo"}: ${esc(c.vendor || "—")}${c.spent_on ? " · " + fDate(c.spent_on, { month: "short", day: "numeric" }) : ""}</span><span class="num">${fMoney(costAmt(c))}</span></div>`).join("")}
        ${!Object.keys(g).length && !cs.length ? `<span class="small">${en ? "A payment-plan line (not tied to logged work)." : "Una línea del plan de pagos."}</span>` : ""}</div>
      ${p && p.sent_ref ? `<span class="small">${en ? "Their note" : "Su nota"}: ${esc(p.sent_ref)}</span>` : ""}
      ${p && p.status !== "received" ? `<button class="btn primary" data-act="pay-received" data-id="${p.id}">${en ? "I received it" : "Lo recibí"}</button>` : ""}`);
  }
  function phaseReport(n = curPhaseN()) {
    const lines = estBase(), lineIds = new Set(estLinesAll().map((l) => l.id)), x = MX();
    const costsIn = (x.costs || []).filter((c) => !c.archived_at && phaseOfCost(c) === n);
    const logsIn = (x.logs || []).filter((l) => inPhase(l.work_day, n));
    const useRows = (S.D.estUsage || []).filter((u) => !u.archived_at && lineIds.has(u.line_id));
    const schedIds = new Set([...useRows.map((u) => u.billed_schedule_id), ...costsIn.map((c) => c.billed_schedule_id)].filter(Boolean));
    const billed = (S.D.schedule || []).filter((r) => schedIds.has(r.id)).reduce((s2, r) => s2 + Number(r.amount_cents || 0), 0);
    const received = (S.D.payments || []).filter((p2) => schedIds.has(p2.schedule_id) && p2.status === "received").reduce((s2, p2) => s2 + Number(p2.received_amount_cents || 0), 0);
    const items = lines.filter((l) => l.unit !== "included").map((l) => ({ id: l.id, title: l.title, unit: l.unit, used: lineUsed(l), price: Number(l.unit_price_cents || 0), earned: lineEarned(l), cost: lineCost(l) })).filter((r) => r.earned || r.used || r.cost);
    const earned = items.reduce((s2, r) => s2 + r.earned, 0);
    const labor = logsIn.reduce((s2, l) => s2 + Number(l.cost_cents || 0), 0), hours = logsIn.reduce((s2, l) => s2 + (Number(l.total_hours) || (l.entries || []).reduce((t2, e) => t2 + (Number(e.hours) || 0), 0)), 0);
    const noRate = logsIn.filter((l) => !Number(l.cost_cents) && (l.entries || []).some((e) => Number(e.hours) > 0)).length;
    const exp = {}; costsIn.filter(isExp).forEach((c) => (exp[c.category] = (exp[c.category] || 0) + jobAmt(c)));
    const subs = costsIn.filter((c) => c.category === "subs").reduce((s2, c) => s2 + costAmt(c), 0);
    const materials = costsIn.filter((c) => !isExp(c) && c.category !== "subs").reduce((s2, c) => s2 + costAmt(c), 0);
    const expTotal = Object.values(exp).reduce((s2, v) => s2 + v, 0), cost = labor + materials + subs + expTotal;
    const revenue = Math.max(billed, earned), profit = revenue - cost;
    // Materials billed at cost pass straight through to the family (2026-12-27, Marc): shown apart, not as a cost or as earnings,
    // and left out of the margin. Profit is the same either way.
    const acIds = new Set(lines.filter((l) => l.unit === "at_cost").map((l) => l.id));
    const passCost = costsIn.filter((c) => !isExp(c) && c.category !== "subs" && acIds.has(c.estimate_line_id)).reduce((s2, c) => s2 + costAmt(c), 0);
    const passEarned = items.filter((it) => it.unit === "at_cost").reduce((s2, it) => s2 + it.earned, 0);
    const workRev = revenue - passEarned;
    const T = estTotals();
    return { n, name: (phaseRow(n) || {}).name || "", range: phaseRange(n), billed, received, earned, owed: Math.max(0, billed - received), unbilled: Math.max(0, earned - billed),
      labor, hours: Math.round(hours * 10) / 10, days: logsIn.length, noRate, materials, subs, exp, expTotal, cost, revenue, profit, passCost, passEarned, margin: workRev > 0 ? Math.round((profit / workRev) * 100) : revenue ? Math.round((profit / revenue) * 100) : null,
      estTotal: T.total, estMargin: T.hasCost && T.total ? Math.round(((T.total - T.cost) / T.total) * 100) : null, items, at: new Date().toISOString() };
  }
  const finalBillOf = (n) => (S.D.agreements || []).filter((a) => a.kind === "final_signoff" && ((a.body || {}).final_bill || {}).phase === n && !["void", "declined"].includes(a.status)).sort((a, b) => b.number - a.number)[0] || null;
  function reportHtml(r, en) {
    const row = (k, v, b) => `<div class="kvrow"><span>${k}</span>${b ? `<b class="num">${v}</b>` : `<span class="num">${v}</span>`}</div>`;
    const neg = (c) => (c ? "−" + fMoney(c) : fMoney(0)), sm = (c) => (c < 0 ? "−" + fMoney(-c) : fMoney(c));
    const pass = r.passCost != null && (r.passCost || r.passEarned) ? true : false;
    return `<div class="kgrid"><div class="kpi"><span class="lbl">${en ? "Profit" : "Ganancia"}</span><b class="kbig">${sm(r.profit)}</b><span class="small">${r.margin == null ? "—" : r.margin + "%"}${r.estMargin != null ? ` · ${en ? "estimate said" : "el presupuesto decía"} ${r.estMargin}%` : ""}</span></div>
      <div class="kpi"><span class="lbl">${en ? "Billed" : "Cobrado"}</span><b class="kbig">${fMoney(r.billed)}</b><span class="small">${en ? "paid" : "pagado"} ${fMoney(r.received)}</span></div></div>
      ${pass ? `<div class="card quiet" style="gap:2px;margin:4px 0"><div class="kvrow"><span>${en ? `Materials billed to ${esc(famName())} at cost` : "Materiales cobrados al costo"}</span><b class="num">${fMoney(r.passEarned || r.passCost)}</b></div><span class="small">${en ? `${fMoney(r.passCost)} in receipts, passed straight through. Not a cost to you and not profit.` : "Pasan directo al cliente. No es costo ni ganancia."}</span>${r.passEarned - r.passCost > 99 || r.passCost - r.passEarned > 99 ? `<span class="small" style="color:var(--ink)">⚠ ${en ? `Billed ${fMoney(r.passEarned)} vs receipts ${fMoney(r.passCost)}` : "No coinciden"}</span>` : ""}</div>` : ""}
      ${row(pass ? (en ? "Work done at contract prices (labor, loads)" : "Trabajo a precio de contrato") : (en ? "Work done at contract prices" : "Trabajo hecho a precio de contrato"), fMoney(r.earned - (pass ? r.passEarned : 0)))}
      ${row(en ? `Crew labor (${r.hours} h, ${r.days} ${r.days === 1 ? "day" : "days"})` : `Mano de obra (${r.hours} h, ${r.days} días)`, neg(r.labor))}
      ${pass ? (r.materials - r.passCost > 0 ? row(en ? "Materials not billed (your cost)" : "Materiales no cobrados", neg(r.materials - r.passCost)) : "") : row(en ? "Materials and receipts" : "Materiales y recibos", neg(r.materials))}
      ${pass && (r.passEarned - r.passCost) ? row(en ? "Materials billed vs receipts" : "Diferencia en materiales", sm(r.passEarned - r.passCost)) : ""}
      ${r.subs ? row(en ? "Subcontractors" : "Subcontratistas", neg(r.subs)) : ""}
      ${row(en ? "Job expenses" : "Gastos de la obra", neg(r.expTotal))}
      ${Object.keys(r.exp || {}).map((k) => `<div class="kvrow small" style="padding-left:12px"><span>${esc(catName(k))}</span><span class="num">−${fMoney(r.exp[k])}</span></div>`).join("")}
      ${row(en ? "Profit" : "Ganancia", sm(r.profit), true)}
      ${(r.items || []).length ? `<details><summary class="small">${en ? "By estimate line" : "Por línea"}</summary>${r.items.map((it) => `<div class="kvrow small"><span>${esc(it.title)}${estCounts(it.unit) ? " · " + esc(qtyTxt(it.used, it.unit)) : ""}</span><span class="num">${fMoney(it.earned)} · ${en ? "cost" : "costo"} ${fMoney(it.cost)}</span></div>`).join("")}</details>` : ""}`;
  }
  /* --------------------------- Phase hub (2026-12-17): the open phase's steps in order on Phases and close-out:
     1 prices (copy the last phase's in one tap), 2 the family signs (a 1-page change order to the signed contract, or a full contract),
     3 log the work, 4 final bill and close (below). */
  const prevPhaseLines = (n) => (S.D.estLines || []).filter((l) => !l.archived_at && (Number(l.phase) || 1) === n - 1 && l.section === "base" && l.status !== "declined").sort((a, b) => a.n - b.n);
  const isCO = (a) => !!(a && (a.body || {}).change_order);
  const phaseAgreement = (n) => (S.D.agreements || []).filter((a) => a.kind === "contract" && (a.body || {}).estimate && Number((a.body || {}).phase) === n && !["void", "declined"].includes(a.status)).sort((x, y) => y.number - x.number)[0] || null;
  const baseContract = () => (S.D.agreements || []).filter((a) => a.kind === "contract" && a.status === "complete" && !a.cancelled_at && !isCO(a)).sort((x, y) => x.number - y.number)[0] || null;
  function phaseHub(n) {
    const en = L() === "en", lines = estBase(), prev = prevPhaseLines(n), ag = phaseAgreement(n), signed = estStatus() === "accepted" || (ag && ag.status === "complete");
    const st = (state) => ({ done: `<span class="chip c-ok">✓ ${en ? "Done" : "Listo"}</span>`, now: `<span class="chip c-warn">${en ? "Next" : "Sigue"}</span>`, later: `<span class="chip">${en ? "Later" : "Después"}</span>`, wait: `<span class="chip">${en ? "Waiting" : "Esperando"}</span>` }[state]);
    const card = (k, title, state, inner) => `<div class="card" style="gap:8px;${state === "now" ? "border:2px solid var(--primary)" : ""}"><div class="rowh"><b style="font-size:16px">${k}. ${title}</b>${st(state)}</div>${inner}</div>`;
    const kv = (a, b) => `<div class="rowh small"><span>${a}</span><b style="color:var(--ink);text-align:right">${b}</b></div>`;
    const p1 = card(1, en ? "Prices for this phase" : "Precios de esta fase", lines.length ? "done" : "now", lines.length
      ? lines.map((l) => kv(esc(l.title), esc(priceTxt(l)))).join("") + `<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn small ghost" data-go="estimate">${en ? "Edit prices" : "Editar precios"}</button>${signed ? "" : `<button class="btn small ghost" data-act="extra-labor">+ ${en ? "Extra labor" : "Mano de obra extra"}</button>`}</div>`
      : `${prev.length ? `<button class="btn primary" data-act="phase-copy">${en ? `Copy Phase ${n - 1}'s prices` : `Copiar precios de la Fase ${n - 1}`}</button><span class="small">${prev.map((l) => `${esc(l.title)} ${esc(priceTxt(l))}`).join(" · ")}. ${en ? "Change or remove any after." : "Puedes cambiarlos después."}</span>` : ""}
         <button class="btn ${prev.length ? "small ghost" : "primary"}" data-act="est-line" data-id="">+ ${en ? "Add a line" : "Agregar línea"}</button>`);
    const p2 = card(2, en ? `${esc(famName())} signs` : `${esc(famName())} firma`, signed ? "done" : !lines.length ? "later" : ag && ag.status !== "draft" ? "wait" : "now",
      signed ? `<span class="small">${ag ? `${isCO(ag) ? (en ? "Change order" : "Orden de cambio") : (en ? "Contract" : "Contrato")} A-${ag.number} ${en ? "signed" : "firmado"}.` : (en ? "Signed." : "Firmado.")}</span>${ag ? `<button class="btn small ghost" data-act="agreement" data-id="${ag.id}">${en ? "Open" : "Abrir"}</button>` : ""}`
      : !lines.length ? `<span class="small">${en ? "After the prices: a 1-page change order to the contract they signed, or a new full contract." : "Después de los precios."}</span>`
      : ag && ag.status !== "draft" ? `<span class="small">${en ? `Sent ${fAgo(ag.sent_at || ag.created_at)}. Waiting for ${esc(famName())} to sign.` : "Enviado. Esperando la firma."}</span><button class="btn small ghost" data-act="agreement" data-id="${ag.id}">${en ? "Open" : "Abrir"}</button>`
      : `<button class="btn primary" data-act="phase-co">${en ? "Send as a change order" : "Mandar como orden de cambio"}</button><span class="small">${en ? `One page, added to ${baseContract() ? `contract A-${baseContract().number}` : "the contract"} ${esc(famName())} already signed: same terms, these prices. They sign on their phone.` : "Una página, agregada al contrato firmado."}</span>
         <button class="btn small ghost" data-act="ct-make">${en ? "Use a new full contract instead" : "Usar un contrato nuevo"}</button><span class="small">${en ? "For bigger or different work with new terms." : "Para trabajo más grande o distinto."}</span>`);
    const used = lines.filter((l) => estCounts(l.unit) && lineUsed(l) > 0);
    const p3 = card(3, en ? "Log the work" : "Registrar el trabajo", !lines.length ? "later" : used.length ? "done" : "now",
      !lines.length ? `<span class="small">${en ? "Days and loads, with photos. The family gets an update each time." : "Días y viajes, con fotos."}</span>`
      : `${used.length ? used.map((l) => kv(esc(l.title), `${qtyTxt(lineUsed(l), l.unit)} · ${fMoney(lineEarned(l))}`)).join("") : kv(en ? "So far" : "Hasta ahora", en ? "nothing logged" : "nada registrado")}<button class="btn ${used.length ? "small ghost" : "primary"}" data-act="est-log">${en ? "Log today" : "Registrar hoy"}</button>`);
    const p4 = card(4, en ? "Final bill and close" : "Factura final y cierre", "later", `<span class="small">${en ? "When this phase is done: the checklist and buttons below." : "Al terminar: abajo."}</span>`);
    return `<section class="card" style="gap:10px"><div class="rowh"><h2>${en ? "This phase" : "Esta fase"}</h2><button class="btn small ghost" data-act="phase-rename">${en ? "Rename" : "Renombrar"}</button></div>${p1}${p2}${p3}${p4}</section>`;
  }
  // Extra labor (2026-12-27, Marc: "add an extra labor item to the phases. It may be less than the actual days."):
  // a flat line for the days you choose to charge. If the crew works more days, the price stays the same
  // (same rule as any flat line with days); their hours still count in your labor cost. Goes on this phase's change order.
  // The day rate for extra labor is its own number (Marc: "day labor is more like 1500, different from the contract labor").
  // Filled in from the last extra labor line with days on this job, else left blank.
  function extraLaborRate() {
    const ls = estLinesAll().filter((l) => l.unit === "lump" && flatDays(l) > 0 && /extra labor/i.test(l.title || "") && Number(l.unit_price_cents) > 0).sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    return ls.length ? Math.round(Number(ls[0].unit_price_cents) / flatDays(ls[0])) : 0;
  }
  function modalExtraLabor() {
    const en = L() === "en", n = curPhaseN(), nm = phaseName(n), ag = phaseAgreement(n), rate = extraLaborRate();
    if (estStatus() === "accepted" || (ag && ag.status === "complete")) { toast(en ? `${nm} is already signed.` : "Ya está firmada."); return; }
    const sent = ag && !["draft", "void", "declined"].includes(ag.status);
    openModal(en ? `Extra labor · ${nm}` : `Mano de obra extra · ${nm}`, `<span class="small">${en ? `Charge any amount you choose. If the crew ends up working more days, the price stays the same. Their hours still count in your labor cost.` : "Cobra la cantidad que elijas. Si trabajan más días, el precio no cambia."}</span>
      <label class="f">${en ? "What the extra labor is" : "Qué es"}<textarea class="in grow oneline" id="xlT" rows="1" maxlength="300" placeholder="${en ? "Extra labor: grading and leveling the back yard" : "Mano de obra extra: nivelar el patio"}"></textarea></label>
      <div class="grid2"><label class="f">${en ? "Days (optional)" : "Días (opcional)"}<input class="in" id="xlN" inputmode="decimal" placeholder="${en ? "e.g. 1" : "ej. 1"}"></label><label class="f">${en ? "Day rate ($, optional)" : "Tarifa por día ($)"}<input class="in" id="xlR" inputmode="decimal" placeholder="1500" value="${rate ? rate / 100 : ""}"></label></div>
      <span class="small" style="margin-top:-6px">${en ? "Its own day rate, separate from the contract's. Days × day rate fills in the amount; you can still change the amount." : "Tarifa propia, aparte del contrato. Días × tarifa llena la cantidad."}</span>
      <label class="f">${en ? "Amount to charge ($)" : "Cantidad ($)"}<input class="in" id="xlA" inputmode="decimal" placeholder="${en ? "e.g. 1800" : "ej. 1800"}"></label>
      <label class="f">${en ? `Explanation ${esc(famName())} sees (optional)` : "Explicación (opcional)"}<textarea class="in grow" id="xlD" rows="4" placeholder="${en ? "Why it's extra and what the crew did, e.g. Ground was harder than expected; one extra day of grading. Charging half a day." : "Por qué es extra y qué hizo el equipo"}"></textarea></label>
      <span class="small" style="margin-top:-6px">${en ? "Shows under the item on the change order, in their budget and on the final bill." : "Sale en la orden de cambio, el presupuesto y la factura final."}</span>
      <div class="card quiet" style="gap:4px"><div class="rowh"><b>${en ? "Adds" : "Agrega"}</b><b class="num" id="xlTot">—</b></div><span class="small" id="xlSub"></span></div>
      ${sent ? `<div class="card warnc"><span class="small" style="color:var(--ink)">${en ? `Change order A-${ag.number} was already sent without this. After adding it, send ${esc(famName())} a new change order for ${esc(nm)}.` : "La orden de cambio ya se mandó sin esto."}</span></div>` : ""}
      <button class="btn primary" id="xlS">${en ? `Add it to ${esc(nm)}` : `Agregar a ${esc(nm)}`}</button>`, (m) => {
      const read = () => ({ d: Number(val(m, "xlN") || 0), tot: toCents(val(m, "xlA") || "0") });
      const upd = () => { const { d, tot } = read(); m.querySelector("#xlTot").textContent = tot > 0 ? fMoney(tot) : "—";
        m.querySelector("#xlSub").textContent = tot > 0 ? (en ? `Flat price${d > 0 ? ` · about ${qtyTxt(d, "day")}` : ""} · on the change order with the other ${nm} prices` : `Precio fijo${d > 0 ? ` · aprox. ${qtyTxt(d, "day")}` : ""}`) : (en ? "Enter the amount to charge." : "Escribe la cantidad."); };
      const calc = () => { const d = Number(val(m, "xlN") || 0), r = toCents(val(m, "xlR") || "0"); if (d > 0 && r > 0) m.querySelector("#xlA").value = String(Math.round(d * r) / 100); upd(); };
      m.querySelector("#xlA").oninput = upd; ["xlN", "xlR"].forEach((k) => (m.querySelector("#" + k).oninput = calc)); upd();
      m.querySelector("#xlS").onclick = (e) => saving(e.target, async () => {
        const title = (val(m, "xlT") || "").replace(/\s*\n+\s*/g, " ").trim(), { d, tot } = read();
        if (!title) throw new Error(en ? "Say what the extra labor is." : "Escribe qué es.");
        if (!(tot > 0)) throw new Error(en ? "Enter the amount to charge." : "Escribe la cantidad.");
        if (d && !(d > 0 && d <= 365)) throw new Error(en ? "Days it covers: more than 0, up to 365." : "Días: más de 0, hasta 365.");
        await ensureEstimate();
        const row = { project_id: S.project.id, section: "base", title, details: val(m, "xlD") || null, unit: "lump", unit_price_cents: tot, est_qty: 1, updated_at: new Date().toISOString(),
          n: estLinesAll().filter((x) => x.section === "base").reduce((mx, x) => Math.max(mx, x.n), 0) + 1 };
        if (d > 0) row.est_days = d;
        if (n > 1) row.phase = n;
        const r = await sb.from("estimate_lines").insert(row); if (r.error) throw r.error;
        await loadAll(); toast("✓ " + (en ? `Added ${fMoney(tot)} to ${nm}` : `Agregado a ${nm}`));
      });
    });
  }
  async function phaseCopy() {
    const en = L() === "en", n = curPhaseN(), prev = prevPhaseLines(n);
    if (!prev.length || estBase().length) return;
    await ensureEstimate();
    const rows = prev.map((l, i) => ({ project_id: S.project.id, phase: n, n: i + 1, section: "base", title: l.title, details: l.details || null, unit: l.unit, ...(flatDays(l) ? { est_days: flatDays(l) } : {}), unit_price_cents: Number(l.unit_price_cents || 0), est_qty: Number(l.est_qty == null ? 1 : l.est_qty), updated_at: new Date().toISOString() }));
    const r = await sb.from("estimate_lines").insert(rows); if (r.error) { console.warn(r.error); toast(t("not_saved")); return; }
    toast("✓ " + (en ? `Copied ${rows.length} prices` : `${rows.length} precios copiados`)); await loadAll();
  }
  function modalPhaseRename() {
    const en = L() === "en", n = curPhaseN(), cur = (phaseRow(n) || {}).name || "";
    openModal(en ? `Rename Phase ${n}` : `Renombrar Fase ${n}`, `<label class="f">${en ? "What is this phase?" : "¿Qué es esta fase?"}<textarea class="in grow oneline" id="prN" rows="1" placeholder="${en ? "Front yard demo" : "Demolición del frente"}">${esc(/^phase \d+$/i.test(cur) ? "" : cur)}</textarea></label>
      <button class="btn primary" id="prS">${t("save")}</button>`, (m) => {
      m.querySelector("#prS").onclick = (e) => saving(e.target, async () => {
        const x = await sb.rpc("rename_phase", { p_project: S.project.id, p_n: n, p_name: val(m, "prN") });
        if (x.error) throw x.error.code === "PGRST202" ? new Error(en ? "Renaming needs a quick database update (2026-12-17-rename-phase.sql)." : "Falta una actualización.") : x.error;
        if (x.data !== "ok") throw new Error(en ? "Give the phase a name." : "Ponle nombre.");
      });
    });
  }
  // A 1-page change order: this phase's prices added to the contract the family already signed. Signed like a contract, so it
  // sets the phase's estimate as accepted and adds to the contract total.
  // Pictures for a document (change order): up to 6, uploaded or picked from job photos, each with a caption and a
  // "Concept (AI)" switch. Same look as the contract's picture picker. Returns () => the chosen pictures.
  function mountPhotoPicker(m, initial, pre, what) {
    const en = L() === "en"; let photos = (initial || []).map((p2) => Object.assign({}, p2));
    const keep = () => photos.forEach((p2, i) => { const c = m.querySelector(`#${pre}c_${i}`); if (c) p2.caption = c.value.trim(); });
    const draw = () => { const box = m.querySelector(`#${pre}Ph`), cnt = m.querySelector(`#${pre}PhN`);
      cnt.textContent = photos.length ? (en ? `${photos.length} of 6 in the ${what}.` : `${photos.length} de 6.`) : (en ? `No pictures in the ${what}.` : "Sin fotos.");
      const g0 = m.querySelector(`#${pre}Grid`); if (g0) g0.querySelectorAll("[data-pk]").forEach((b) => b.setAttribute("aria-pressed", String(photos.some((p2) => p2.attachment_id === b.dataset.pk))));
      box.innerHTML = photos.map((p2, i) => `<div class="ctphrow"><img src="${fileUrl(p2.attachment_id)}" alt="" width="96" height="72"><div class="grow" style="display:flex;flex-direction:column;gap:6px;min-width:0">
        <textarea class="in grow oneline" rows="1" id="${pre}c_${i}" placeholder="${en ? "Caption, e.g. Deck layout" : "Descripción"}" aria-label="${en ? "Caption" : "Descripción"}">${esc(p2.caption || "")}</textarea>
        <div class="row" style="gap:6px"><button type="button" class="pill" data-pc="${i}" aria-pressed="${!!p2.concept}">${en ? "Concept (AI)" : "Concepto (IA)"}</button><button type="button" class="btn small ghost ctphx" data-px="${i}" aria-label="${en ? `Remove picture ${i + 1}` : `Quitar la foto ${i + 1}`}">✕ ${en ? "Remove" : "Quitar"}</button></div></div></div>`).join("");
      box.querySelectorAll("[data-pc]").forEach((b) => (b.onclick = () => { keep(); const p2 = photos[+b.dataset.pc]; p2.concept = !p2.concept; draw(); modalDirty = true; }));
      box.querySelectorAll("[data-px]").forEach((b) => (b.onclick = () => { keep(); photos.splice(+b.dataset.px, 1); draw(); modalDirty = true; })); };
    const add = (ids) => { keep(); ids.forEach((id2) => { if (photos.length < 6 && !photos.some((p2) => p2.attachment_id === id2)) photos.push({ attachment_id: id2, caption: "", concept: false }); }); draw(); modalDirty = true; };
    draw();
    m.querySelector(`#${pre}Up`).onclick = async (e) => { const b2 = e.currentTarget; const files = await pickFiles("image/*", true); if (!files.length) return; const old = b2.innerHTML; b2.disabled = true; b2.textContent = "…";
      try { add(await uploadPhotos(files.slice(0, 6 - photos.length))); } catch (err) { console.warn(err); toast(t("not_saved")); } b2.disabled = false; b2.innerHTML = old; };
    m.querySelector(`#${pre}Pick`).onclick = () => { const g = m.querySelector(`#${pre}Grid`); if (!g.hidden) { g.hidden = true; return; }
      const ph = (S.D.attachments || []).filter((x) => x.kind === "photo" && !x.private_to_team).slice().sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).slice(0, 18);
      g.innerHTML = ph.length ? `<span class="small" style="grid-column:1/-1">${en ? "Tap to add. Tap again to take it out." : "Toca para agregar."}</span>` + ph.map((x) => `<button type="button" data-pk="${x.id}" aria-label="${en ? "Add or remove this picture" : "Agregar o quitar"}"><img src="${fileUrl(x.id)}" alt="" loading="lazy"><span class="ctpk" aria-hidden="true">✓</span></button>`).join("") : `<span class="small">${en ? "No job photos yet." : "Aún no hay fotos."}</span>`;
      g.hidden = false; g.querySelectorAll("[data-pk]").forEach((b) => (b.onclick = () => { const i2 = photos.findIndex((p2) => p2.attachment_id === b.dataset.pk);
        if (i2 >= 0) { keep(); photos.splice(i2, 1); draw(); modalDirty = true; } else if (photos.length >= 6) toast(en ? "6 pictures max. Remove one first." : "Máximo 6."); else add([b.dataset.pk]); })); draw(); };
    return () => { keep(); return photos.map((p2) => ({ attachment_id: p2.attachment_id, caption: p2.caption || "", concept: !!p2.concept })); };
  }
  const photoPickerHtml = (pre, what) => { const en = L() === "en"; return `<div class="lab">${en ? "Pictures (optional)" : "Fotos (opcional)"}</div><span class="small" id="${pre}PhN" style="margin-top:-6px"></span><div id="${pre}Ph" class="ctph"></div>
      <div class="grid2"><button type="button" class="btn ghost" id="${pre}Up">${ic("cam", 18, 2)} ${en ? "Upload pictures" : "Subir fotos"}</button><button type="button" class="btn ghost" id="${pre}Pick">${en ? "From job photos" : "De la obra"}</button></div>
      <div id="${pre}Grid" class="ctgrid" hidden></div>
      <span class="small" style="margin-top:-6px">${en ? `Up to 6. Mark AI pictures as "Concept" and the ${what} adds: for illustration only; actual conditions may vary.` : `Hasta 6. Marca las fotos de IA como "Concepto".`}</span>`; };
  function modalPhaseCO() {
    const en = L() === "en", n = curPhaseN(), T = estTotals(), base = estBase(), co = coDetails(), bc = baseContract(), nm = phaseName(n);
    if (!base.length) return;
    const owners = (S.D.members || []).filter((m) => m.role === "decision" && m.status !== "removed" && m.sees_money !== false);
    const needed = base.filter(asNeeded);
    const estTxt = `${fMoney(T.total)}${needed.map((l) => ` + ${l.title.toLowerCase()} ${en ? "as needed" : "según se necesite"}`).join("")}${T.atCost ? (en ? " + materials" : " + materiales") : ""}`;
    openModal(en ? `Change order · Phase ${n}` : `Orden de cambio · Fase ${n}`, `<span class="small">${en ? `Adds this work to ${esc(famName())}'s signed ${bc ? `contract A-${bc.number}` : "contract"}. Same terms; only the work and prices below are new.` : "Se agrega al contrato firmado. Mismos términos."}</span>
      <div class="card" style="gap:4px">${base.map((l) => `<div class="rowh small"><span>${esc(l.title)}</span><b style="color:var(--ink);text-align:right">${esc(priceTxt(l))}${!estFree(l.unit) && !asNeeded(l) && l.unit !== "lump" ? ", " + (en ? "about " : "aprox. ") + qtyTxt(l.est_qty, l.unit) : ""}</b></div>`).join("")}<div class="rowh"><span>${en ? "Estimated" : "Estimado"}</span><b>${esc(estTxt)}</b></div></div>
      <label class="f">${en ? "What's the work (one line)" : "Qué trabajo es (una línea)"}<textarea class="in grow oneline" id="coW" rows="1" placeholder="${en ? "Demolish and haul off the front yard hardscape" : "Demoler el frente"}">${esc(((phaseRow(n) || {}).name && !/^phase \d+$/i.test(phaseRow(n).name) ? phaseRow(n).name : ""))}</textarea></label>
      <label class="f">${en ? "Scope of work (optional, shows on the change order)" : "Alcance (opcional)"}<textarea class="in grow" id="coS" rows="4" placeholder="${en ? "What the crew will do. Exclusions stay in Not included on the estimate." : "Qué hará el equipo."}">${esc((((S.D.agreements || []).filter((a) => (a.body || {}).change_order && (a.body || {}).phase === n && a.status === "draft").slice(-1)[0] || {}).body || { contract: {} }).contract.scope || "")}</textarea></label>
      ${photoPickerHtml("co", en ? "change order" : "orden de cambio")}
      ${docNoField("coNo")}
      <button class="btn ghost" id="coP">${ic("file", 18, 2)} ${en ? "Preview the change order" : "Vista previa"}</button>
      <button class="btn primary" id="coN">${en ? "Next: sign" : "Siguiente: firmar"}</button>`, (m) => {
      const prevCo = (S.D.agreements || []).filter((a) => (a.body || {}).change_order && (a.body || {}).phase === n && a.status === "draft").slice(-1)[0];
      const getPhotos = mountPhotoPicker(m, prevCo ? ((prevCo.body || {}).contract || {}).photos : [], "co", en ? "change order" : "orden de cambio");
      const row = () => {
        const work = val(m, "coW"); if (work.length < 4) throw new Error(en ? "Say what the work is." : "Escribe el trabajo.");
        const lines = base.map((l) => ({ title: l.title, details: l.details || "", unit: l.unit, price_cents: Number(l.unit_price_cents || 0), est_qty: Number(l.est_qty == null ? 1 : l.est_qty), est_days: flatDays(l) || null, section: "base" }));
        const num = ((S.D.agreements || []).reduce((mx, a) => Math.max(mx, a.number), 0) || 0) + 1;
        return { project_id: S.project.id, number: num, status: "draft", level: 2, kind: "contract", audience: "money", rules: "california", title: `Change order: ${work}`.slice(0, 120),
          summary: `Change order to ${bc ? "contract A-" + bc.number : "your contract"} for ${nm}: ${work}. Estimated ${estTxt}. Same terms.`, amount_cents: T.total, days_impact: 0,
          owner_signers: Math.max(1, Math.min(owners.length, Math.abs(T.total) >= SIGN_LIMIT ? 2 : 1)),
          body: { estimate: true, phase: n, change_order: { of_number: bc ? bc.number : null, of_signed: bc ? bc.signed_on || (bc.completed_at || "").slice(0, 10) : null, phase_name: nm },
            contract: { title: work, company: { legal_name: co.legal_name, address: co.address, phone: co.phone, email: co.email, license: co.license }, owner_names: owners.map((x) => x.name || x.email).join(" and "), owner_email: owners[0] ? owners[0].email : "", project_address: S.project.address || "", proposal_date: today(), lines, est_total_cents: T.total, cancel_days: 3, scope: val(m, "coS") || "", photos: getPhotos() },
            includes: base.map((l) => `${l.title}: ${priceTxt(l)}`), new_total_cents: T.total } };
      };
      let draft = prevCo || null; // keep working on this phase's draft instead of stacking new ones
      const save = async () => { const rw = row(); if (draft) { delete rw.number; }
        if (draft) { const u = await sb.from("agreements").update(rw).eq("id", draft.id).select().single(); if (u.error) throw u.error; draft = u.data; } else { const r = await sb.from("agreements").insert(rw).select().single(); if (r.error) throw r.error; draft = r.data; } return draft; };
      m.querySelector("#coP").onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const a = await save(); await loadAll(); openAgreementPdf(a); } catch (er) { toast(er.message || t("not_saved")); } b.disabled = false; };
      m.querySelector("#coN").onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const no = readDocNo(m, "coNo"); const a = await save(); closeModal(true); await sendContract(a, no); } catch (er) { b.disabled = false; toast(er.message || t("not_saved")); } };
    });
  }
  function pageCloseout() {
    const en = L() === "en";
    if (!seesProfit()) return `<section class="card"><b>${en ? "Only owners see this." : "Solo los dueños ven esto."}</b></section>`;
    if (!Array.isArray(S.D.phaseList)) return `<section class="card"><b>${en ? "Phases need a quick database update first." : "Las fases necesitan una actualización."}</b><span class="small">${en ? "Run supabase/changes/2026-12-15-phases.sql (back up first)." : "Corre el SQL de fases."}</span></section>`;
    estOpenPhase();
    const n = curPhaseN(), closedNow = phaseClosed(n), list = phaseList(), saved = (S.D.phaseRows || []).filter((r) => r.status === "closed");
    const nm = phaseName(n), rng = phaseRange(n);
    const head = `<section class="card" style="gap:6px"><span class="small">${esc(S.project.name)}${jobClosed() ? ` · <b>${en ? "Job closed" : "Obra cerrada"}</b>` : ""}</span><h2>${esc(nm)}</h2>
      <span class="small">${closedNow ? `✓ ${en ? "Closed" : "Cerrada"} ${fDate(rng.to)}` : `${en ? "In progress" : "En curso"}${rng.from ? ` · ${en ? "since" : "desde"} ${fDate(rng.from)}` : ""}`}</span></section>`;
    let body = "";
    if (!closedNow) {
      const r = phaseReport(n), miss = missingLaborDays().filter((m) => inPhase(m.cur.visit_date, n)), toBill = unbilled().length + flatUnbilled().length + atCostUnbilled().length;
      const fb = finalBillOf(n), loose = looseReceipts().length;
      const step = (ok, txt, sub, btn) => `<div class="item" style="cursor:default"><span class="chip ${ok ? "c-ok" : "c-warn"}">${ok ? "✓" : "!"} ${ok ? (en ? "Done" : "Listo") : (en ? "To do" : "Falta")}</span><div class="grow"><span class="ttl">${txt}</span>${sub ? `<span class="small">${sub}</span>` : ""}</div>${!ok && btn ? btn : ""}</div>`;
      const checks = [
        step(!miss.length, en ? "Crew hours in for every work day" : "Horas en cada día de trabajo", miss.length ? (en ? nOf(miss.length, "day is missing hours", "days are missing hours") : nOf(miss.length, "día sin horas", "días sin horas")) : "", `<button class="btn small" data-act="labor-day" data-id="${miss.length ? miss[0].v.id : ""}">${en ? "Add" : "Agregar"}</button>`),
        step(!r.noRate, en ? "Crew rates set" : "Tarifas del equipo", r.noRate ? (en ? "Some crew days have hours but no cost, so profit looks too high." : "Hay días sin costo.") : "", canRates() ? `<button class="btn small" data-act="crew-rates">${en ? "Rates" : "Tarifas"}</button>` : ""),
        step(!loose, en ? "Every receipt sorted" : "Recibos ordenados", loose ? (en ? `${loose} not on the estimate: pick a line or mark them job expenses` : `${loose} sin línea`) : "", `<button class="btn small" data-act="est-link">${en ? "Sort" : "Ordenar"}</button>`),
        step(!toBill, en ? "All work billed" : "Todo cobrado", toBill ? [`${fMoney(readyCents())} ${en ? "ready to bill" : "listo para cobrar"}`, flatRestCents() ? `${fMoney(flatRestCents())} ${en ? "left on flat prices (the final bill adds it)" : "del precio fijo (la factura final lo agrega)"}` : ""].filter(Boolean).join(" · ") : "", `<button class="btn small" data-go="billing">${en ? "Billing" : "Cobros"}</button>`),
        step(!!fb && fb.status === "complete", en ? "Final bill confirmed by the family" : "Factura final confirmada", fb ? (fb.status === "complete" ? "" : (en ? `Sent ${fAgo(fb.sent_at || fb.created_at)} · waiting for ${famName()}` : "Enviada · esperando")) : (en ? "Not sent yet" : "No enviada"), fb ? `<button class="btn small" data-act="agreement" data-id="${fb.id}">${en ? "Open" : "Abrir"}</button>` : `<button class="btn small primary" data-act="final-bill">${en ? "Send" : "Enviar"}</button>`),
        step(!r.owed && !r.unbilled, en ? "Paid in full" : "Pagado completo", r.owed ? `${fMoney(r.owed)} ${en ? "still owed" : "por cobrar"}` : r.unbilled ? (en ? "Bill the work first" : "Cobra primero") : ""),
      ];
      body = `${phaseHub(n)}<section class="card"><h2>${en ? "Before you close it" : "Antes de cerrar"}</h2><div class="list">${checks.join("")}</div></section>
        <section class="card" style="gap:6px"><h2>${en ? "How it did" : "Cómo quedó"}</h2>${reportHtml(r, en)}<span class="small">🔒 ${en ? "Only you see this. Saved for good when you close the phase." : "Solo tú lo ves. Se guarda al cerrar."}</span></section>
        <section class="card" style="gap:8px">${fb ? "" : `<button class="btn ghost" data-act="final-bill">${en ? "Send the final bill to" : "Mandar la factura final a"} ${esc(famName())}</button>`}
          <button class="btn primary" data-act="phase-close">${en ? "Close out" : "Cerrar"} ${esc(nm)}</button>
          <span class="small">${en ? "Saves this report and the scorecard as they stand, and locks this phase's estimate lines. Nothing is deleted." : "Guarda el reporte y bloquea las líneas de esta fase."}</span></section>`;
    } else {
      body = `<section class="card" style="gap:8px">${jobClosed() ? `<b>✓ ${en ? "The whole job is closed." : "La obra está cerrada."}</b><button class="btn ghost" data-act="job-reopen">${en ? "Reopen the job" : "Reabrir la obra"}</button>`
        : `<b>${en ? "What's next?" : "¿Qué sigue?"}</b><button class="btn primary" data-act="phase-start">${en ? `Start Phase ${n + 1}` : `Empezar Fase ${n + 1}`}</button><span class="small">${en ? "Same job, chat, photos and people. It gets its own estimate, contract, bills and report." : "Misma obra; su propio presupuesto, contrato y reporte."}</span>
        <button class="btn ghost" data-act="job-close">${en ? "Close the whole job" : "Cerrar toda la obra"}</button><span class="small">${en ? "When everything is done. It moves to Closed and stays readable." : "Cuando todo esté terminado. Se puede seguir viendo."}</span>`}</section>`;
    }
    const past = saved.length ? `<section class="card"><h2>${en ? "Closed phases" : "Fases cerradas"}</h2>${saved.slice().reverse().map((p2) => `<details ${p2.n === n && closedNow ? "open" : ""}><summary><b>${esc(phaseName(p2.n))}</b> · ${en ? "closed" : "cerrada"} ${fDate(p2.closed_on)}${p2.report ? ` · ${p2.report.profit < 0 ? "−" + fMoney(-p2.report.profit) : fMoney(p2.report.profit)} ${en ? "profit" : "ganancia"}` : ""}</summary><div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">${(() => { const fbc = finalBillOf(p2.n);
        return fbc ? `<div class="rowh"><span class="small">${en ? "Final bill" : "Factura final"} · ${fbc.status === "complete" ? (en ? "confirmed by " : "confirmada por ") + esc(famName()) : (en ? "sent, waiting for " : "enviada, esperando a ") + esc(famName())}</span><button class="btn small ghost" data-act="agreement" data-id="${fbc.id}">${en ? "Open" : "Abrir"}</button></div>`
          : `<button class="btn primary" data-act="final-bill" data-n="${p2.n}">${en ? `Send the final bill to ${esc(famName())}` : `Mandar la factura final a ${esc(famName())}`}</button>`; })()}${p2.report ? reportHtml(p2.report, en) : ""}<span class="small">${en ? "Saved" : "Guardado"} ${esc(fWhen(p2.closed_at))} · ${esc(nameOf(p2.closed_by))}</span></div></details>`).join("")}</section>` : "";
    return head + body + past;
  }
  function modalFinalBill(nArg) {
    const en = L() === "en", n = nArg || curPhaseN(), nm = phaseName(n), closedRep = ((S.D.phaseRows || []).find((x) => x.n === n && x.status === "closed") || {}).report || null;
    // A closed phase bills from its saved report (its own lines and dates); paid so far is live while no later phase has started.
    const r = closedRep ? Object.assign({}, closedRep, { received: curPhaseN() === n ? phaseReport(n).received : closedRep.received || 0, range: closedRep.range || phaseRange(n) }) : phaseReport(n);
    const bill = closedRep ? { rows: [], days: [] } : billableRows();
    // Receipts billed at cost in this phase (2026-12-26, Marc): listed on the bill, with copies of the photos at the end.
    const acLines = (S.D.estLines || []).filter((l) => l.unit === "at_cost" && (Number(l.phase) || 1) === n);
    const recs = (S.D.costs || []).filter((c) => !c.archived_at && acLines.some((l) => l.id === c.estimate_line_id)).sort((x, y) => String(costDay(x) || "").localeCompare(String(costDay(y) || "")))
      .map((c) => { const a2 = (S.D.attachments || []).find((x) => x.id === c.attachment_id); return { id: c.id, line_id: c.estimate_line_id, vendor: c.vendor || "", date: costDay(c) || "", cents: costAmt(c), attachment_id: c.attachment_id || null, mime: (a2 && a2.mime) || "" }; });
    const off = closedRep ? [] : (S.D.costs || []).filter((c) => rcOffBill(c, n)).sort((x, y) => String(costDay(x) || "").localeCompare(String(costDay(y) || "")));
    const recFor = (title) => { const l = acLines.find((x) => x.title === title); return l ? recs.filter((x) => x.line_id === l.id) : []; };
    // Estimated loads or days not logged yet aren't billed: say so before sending.
    const short = closedRep ? [] : (S.D.estLines || []).filter((l) => !l.archived_at && l.section === "base" && l.status !== "declined" && (Number(l.phase) || 1) === n && estCounts(l.unit) && !asNeeded(l) && lineUsed(l) < Number(l.est_qty || 0) - 1e-9);
    const items = r.items.filter((it) => it.earned).map((it) => { const cnt = estCounts(it.unit);
      return { title: it.title, qty_txt: cnt ? qtyTxt(it.used, it.unit) : it.unit === "at_cost" ? "" : "1", price_txt: cnt ? `${fMoney(it.price)} ${unitTxt(it.unit)}` : it.unit === "at_cost" ? "at cost, with receipts" : "flat",
        detail: cnt ? `${qtyTxt(it.used, it.unit)} × ${fMoney(it.price)}` : it.unit === "at_cost" ? (recFor(it.title).length ? `at cost, ${recFor(it.title).length} receipts listed on the bill` : "at cost, receipts in the app") : "flat price", amount_cents: it.earned, ...((() => { const l0 = estLinesAll().find((x) => x.id === it.id); return l0 && l0.details && l0.unit === "lump" ? { note: String(l0.details).slice(0, 400) } : {}; })()) }; });
    items.forEach((it) => { if (it.price_txt === "at cost, with receipts" && recFor(it.title).length) it.price_txt = `at cost, ${recFor(it.title).length} receipts`; });
    // Flat items (like the restroom) only count as earned once billed; ones not billed yet go on the bill too, so it matches the request.
    bill.rows.filter((x) => x.kind === "flat").forEach((x) => { const it = items.find((i2) => i2.title === x.l.title && i2.price_txt === "flat");
      if (!it) items.push({ title: x.l.title, qty_txt: "1", price_txt: "flat", detail: "flat price", amount_cents: x.cents }); else it.amount_cents = Number(it.amount_cents || 0) + x.cents; });
    const flatAdd = bill.rows.filter((x) => x.kind === "flat").reduce((s2, x) => s2 + x.cents, 0);
    const total = items.reduce((s2, it) => s2 + Number(it.amount_cents || 0), 0), paid = r.received, bal = Math.max(0, total - paid), unb = bill.rows.reduce((s2, x) => s2 + x.cents, 0);
    const summary = [`${nm} is done. Final bill for the work done${r.range.from ? ` from ${fDate(r.range.from)}` : ""}:`, ...items.map((it) => `• ${it.title}: ${it.detail} = ${fMoney(it.amount_cents)}`),
      `Total: ${fMoney(total)}. Paid so far: ${fMoney(paid)}. Balance due: ${fMoney(bal)}.`].join("\n");
    openModal(en ? `Final bill · ${nm}` : `Factura final · ${nm}`, `<span class="small">${en ? `${famName()} gets this on Mason Pacific letterhead, in their Binder and by email${unb ? ", with a payment request for what isn't billed yet" : ""}. Only the budget items: no costs or margins.` : "Le llega con el membrete de Mason Pacific, en su Carpeta y por correo."}</span>
      <div class="card" style="gap:6px">${items.map((it) => `<div class="kvrow"><span>${esc(it.title)}<br><span class="small">${esc(it.detail)}</span></span><b class="num">${fMoney(it.amount_cents)}</b></div>`).join("") || `<span class="muted">${en ? "No work logged in this phase yet." : "Nada registrado aún."}</span>`}
        <div class="kvrow"><span>${en ? `Total for ${nm}` : `Total de ${nm}`}</span><b class="num">${fMoney(total)}</b></div><div class="kvrow"><span>${en ? "Paid so far" : "Pagado"}</span><span class="num">${fMoney(paid)}</span></div><div class="kvrow"><b>${en ? "Balance due" : "Saldo"}</b><b class="num" style="font-size:17px">${fMoney(bal)}</b></div></div>
      ${unb ? `<div class="card warnc" style="gap:4px"><b>${fMoney(unb)} ${en ? "isn't billed yet" : "sin cobrar"}</b>${!closedRep && flatRestCents() ? `<span class="small" style="color:var(--ink)">${en ? `Ready to bill ${fMoney(Math.max(0, unb - flatRestCents()))} + the rest of the flat price ${fMoney(flatRestCents())}.` : `Listo ${fMoney(Math.max(0, unb - flatRestCents()))} + resto del precio fijo ${fMoney(flatRestCents())}.`}</span>` : ""}<span class="small" style="color:var(--ink)">${en ? "It's billed and requested when you send. Nothing is billed twice." : "Se cobra al mandar. Nada se cobra dos veces."}</span></div>` : ""}
      ${short.length ? `<div class="card warnc" style="gap:6px"><b>${en ? "Check before sending: not everything estimated is logged" : "Revisa: no todo está registrado"}</b>${short.map((l) => `<span class="small" style="color:var(--ink)">${esc(l.title)}: ${qtyTxt(lineUsed(l), l.unit)} ${en ? "of" : "de"} ${qtyTxt(Number(l.est_qty), l.unit)} ${en ? "logged" : "registrados"}</span>`).join("")}<span class="small" style="color:var(--ink)">${en ? "Only what's logged is billed. Log the rest first if it was done." : "Solo se cobra lo registrado."}</span><button type="button" class="btn small ghost" id="fbLog" style="align-self:flex-start">${en ? "Log the work done" : "Registrar lo trabajado"}</button></div>` : ""}
      ${off.length ? `<div class="card warnc" style="gap:6px"><div class="kvrow"><b style="text-align:left">${en ? `${off.length} receipt${off.length === 1 ? "" : "s"} from ${esc(nm)} won't be on this bill` : `${off.length} recibos de ${esc(nm)} no van en la factura`}</b><b class="num">${fMoney(off.reduce((s2, c) => s2 + costAmt(c), 0))}</b></div>
        ${off.slice(0, 6).map((c) => { const l = rcLine(c); return `<div class="kvrow"><span class="small" style="color:var(--ink)">${esc(costDay(c) ? fDate(costDay(c), { month: "short", day: "numeric" }) : "—")} · ${esc(c.vendor || "—")} · ${esc(l ? (en ? `on "${l.title}"` : `en "${l.title}"`) : rcActOk(c.activity_id) ? (en ? "on scheduled work" : "en un trabajo") : (en ? "not sorted" : "sin ordenar"))}</span><span class="num small">${fMoney(costAmt(c))}</span></div>`; }).join("")}${off.length > 6 ? `<span class="small">+${off.length - 6} ${en ? "more" : "más"}</span>` : ""}
        <span class="small" style="color:var(--ink)">${en ? `If they're materials for ${esc(nm)}, put them on the at-cost line so they're billed and listed.` : "Si son materiales de esta fase, pásalos a la línea al costo."}</span>
        <button class="btn small ghost" id="fbOff">${en ? "Sort them" : "Ordenarlos"}</button></div>` : ""}
      ${recs.length ? `<div class="card" style="gap:6px"><div class="kvrow"><b>${en ? `Receipts on this bill · ${recs.length}` : `Recibos en la factura · ${recs.length}`}</b><b class="num">${fMoney(recs.reduce((s2, x) => s2 + x.cents, 0))}</b></div>
        ${recs.map((x) => `<div class="kvrow"><span class="small">${esc(x.date ? fDate(x.date, { month: "short", day: "numeric" }) : "—")} · ${esc(x.vendor || "—")}${x.attachment_id ? "" : (en ? " · no photo" : " · sin foto")}</span><span class="num small">${fMoney(x.cents)}</span></div>`).join("")}
        <label class="check" style="border:0;padding:4px 0">${en ? "Attach copies of the receipts at the end of the PDF" : "Agregar copias de los recibos al final del PDF"}<input type="checkbox" id="fbRc" checked></label>
        ${rcShareMode() !== "none" ? `<label class="check" style="border:0;padding:4px 0">${en ? `Also show these receipts in ${esc(famName())}'s Binder` : "También mostrarlos en su Binder"}<input type="checkbox" id="fbSh" checked></label>` : ""}
        <span class="small">${en ? "Only receipts on the at-cost line are billed. Job expenses (gas, food, tools) never are. Move a receipt in Office > Receipts if it's in the wrong place." : "Solo se cobran los recibos de la línea al costo."}</span></div>` : ""}
      <span class="small">${en ? `How to pay on the bill: Zelle is currently the suggested payment method (${esc(coDetails().zelle || coDetails().phone || "")}).` : "Forma de pago: Zelle es el método sugerido."}${coOwner() ? ` <a href="#" id="fbZ">${en ? "Change" : "Cambiar"}</a>` : ""}</span>
      <button class="btn ghost" id="fbP">${ic("file", 18, 2)} ${en ? "Preview the final bill" : "Vista previa"}</button>
      <button class="btn primary" id="fbS">${unb ? (en ? `Send and request ${fMoney(unb)}` : `Mandar y pedir ${fMoney(unb)}`) : (en ? "Send the final bill" : "Mandar la factura final")}</button>`, (m) => {
      const ob = m.querySelector("#fbOff"); if (ob) ob.onclick = () => { closeModal(true); S.rcPhase = "all"; S.rcF = "offbill"; S.rcKey = String(n); S.rcView = "list"; location.hash = "#receipts"; render(); window.scrollTo(0, 0); };
      const lg = m.querySelector("#fbLog"); if (lg) lg.onclick = () => { closeModal(true); modalEstLog(); };
      const z = m.querySelector("#fbZ"); if (z) z.onclick = (e) => { e.preventDefault(); closeModal(true); modalContractDetails(() => modalFinalBill()); };
      const row = () => { const num = ((S.D.agreements || []).reduce((mx, a) => Math.max(mx, a.number), 0) || 0) + 1;
        return { project_id: S.project.id, number: num, level: 1, kind: "final_signoff", audience: "money", title: `${nm}: final bill`.slice(0, 120), summary, amount_cents: 0,
          body: { final_bill: { phase: n, name: nm, job_title: S.project.name, pay: { zelle: coDetails().zelle || coDetails().phone || "", venmo: coDetails().venmo || "", legal_name: coDetails().legal_name || "" }, items, total_cents: total, paid_cents: paid, balance_cents: bal, from: r.range.from, to: today(), receipts: recs.map(({ id, vendor, date, cents, attachment_id, mime }) => ({ id, vendor, date, cents, attachment_id, mime })), attach_receipts: !(m.querySelector("#fbRc") && !m.querySelector("#fbRc").checked) } }, rules: (S.project.settings || {}).agreement_rules || "california" }; };
      // Preview: built on the server from what would be sent; nothing is saved.
      m.querySelector("#fbP").onclick = () => { const rw = row();
        pdfSheet(en ? "Final bill preview" : "Vista previa", async () => { const { data } = await sb.auth.getSession(); const tok = data && data.session && data.session.access_token;
          const r2 = await fetch("/api/agreement-pdf", { method: "POST", headers: { authorization: "Bearer " + tok, "content-type": "application/json" }, body: JSON.stringify({ project_id: S.project.id, number: rw.number, preview_final_bill: rw.body.final_bill }) });
          if (!r2.ok) throw new Error("pdf " + r2.status); return new Uint8Array(await r2.arrayBuffer()); }, "Final-bill-preview.pdf");
      };
      m.querySelector("#fbS").onclick = (e) => saving(e.target, async () => {
        if (!items.length) throw new Error(en ? "Nothing to put on the bill yet." : "Nada que facturar.");
        if (bill.rows.length) await billRows(bill.rows, bill.days);
        const fsh = m.querySelector("#fbSh"); if (fsh && fsh.checked) for (const x of recs) { const c = (S.D.costs || []).find((y) => y.id === x.id); const ch = c ? rcShareRow(c, true) : {}; if (Object.keys(ch).length) await sb.from("costs").update(ch).eq("id", x.id); }
        const ins = await sb.from("agreements").insert(row()).select().single(); if (ins.error) throw ins.error; const id = ins.data.id;
        await numberForSend(ins.data); // next number after the last one sent, never a parked draft's 1000+
        const s2 = await sb.rpc("send_agreement", { p_id: id, p_name: S.myName || S.email, p_signature: null, p_device: navigator.userAgent.slice(0, 180) });
        if (s2.error || !(s2.data || {}).ok) throw s2.error || new Error(t("not_saved"));
        const th = await threadFor("general");
        if (th) await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, kind: "text", body: `${nm}: the final bill is in your Binder.`, lang: "en", meta: { agreement_id: id }, client_id: uid() });
        api("agreement-pdf", { agreement_id: id, email: "final_bill" }).catch(() => {}); // the family's email: bill attached, balance, how to pay
      });
    });
  }

  function modalPhaseClose() {
    const en = L() === "en", n = curPhaseN(), r = phaseReport(n), fb = finalBillOf(n);
    const open = [missingLaborDays().some((m) => inPhase(m.cur.visit_date, n)) && (en ? "some work days have no crew hours" : "días sin horas"), r.unbilled && (en ? `${fMoney(r.unbilled)} isn't billed` : "trabajo sin cobrar"),
      r.owed && (en ? `${fMoney(r.owed)} isn't paid yet` : "falta pago"), !fb && (en ? "no final bill sent" : "sin factura final"), looseReceipts().length && (en ? "receipts not sorted" : "recibos sin ordenar")].filter(Boolean);
    const cur = (phaseRow(n) || {}).name || "";
    openModal(en ? `Close out Phase ${n}` : `Cerrar Fase ${n}`, `<label class="f">${en ? "Name this phase" : "Nombre de la fase"}<textarea class="in grow oneline" id="pcN" rows="1" placeholder="${en ? "Demo" : "Demolición"}">${esc(cur)}</textarea></label>
      <label class="f">${en ? "Last day of this phase" : "Último día"}<input class="in" type="date" id="pcD" value="${today()}"></label>
      ${open.length ? `<div class="card warnc" style="gap:4px"><b>${en ? "Still open" : "Pendiente"}</b><span class="small" style="color:var(--ink)">${esc(open.join(" · "))}. ${en ? "You can close anyway; the report is saved as it stands now." : "Puedes cerrar igual."}</span></div>` : `<span class="small">✓ ${en ? "Everything is done." : "Todo listo."}</span>`}
      <div class="kvrow"><span>${en ? "Profit" : "Ganancia"}</span><b class="num">${r.profit < 0 ? "−" + fMoney(-r.profit) : fMoney(r.profit)}${r.margin != null ? " · " + r.margin + "%" : ""}</b></div>
      <button class="btn primary" id="pcS">${en ? "Close out and save the report" : "Cerrar y guardar"}</button>`, (m) => {
      m.querySelector("#pcS").onclick = (e) => saving(e.target, async () => {
        const name = (val(m, "pcN") || "").trim(), day = val(m, "pcD") || today();
        const rep = Object.assign(phaseReport(n), { name, closed_on: day, open_items: open, scorecard: { estimate_total: r.estTotal, est_margin: r.estMargin } });
        const x = await sb.rpc("close_phase", { p_project: S.project.id, p_n: n, p_name: name, p_closed_on: day, p_report: rep, p_final_bill: fb ? fb.id : null });
        if (x.error) throw x.error; if (x.data !== "ok") throw new Error(x.data === "already" ? (en ? "Already closed." : "Ya está cerrada.") : t("not_saved"));
        toast("✓ " + (en ? "Phase closed. The report is saved." : "Fase cerrada."));
      });
    });
  }
  function modalPhaseStart() {
    const en = L() === "en", n = curPhaseN() + 1;
    openModal(en ? `Start Phase ${n}` : `Empezar Fase ${n}`, `<label class="f">${en ? "What is this phase?" : "¿Qué es esta fase?"}<textarea class="in grow oneline" id="psN" rows="1" placeholder="${en ? "Landscaping" : "Jardinería"}"></textarea></label>
      <label class="f">${en ? "First day" : "Primer día"}<input class="in" type="date" id="psD" value="${addDays(phaseRange(n - 1).to || today(), 1)}"></label>
      <span class="small">${en ? "Next: Office > Estimate to write this phase's lines, then make its contract." : "Luego: Oficina > Presupuesto."}</span>
      <button class="btn primary" id="psS">${en ? "Start it" : "Empezar"}</button>`, (m) => {
      m.querySelector("#psS").onclick = (e) => saving(e.target, async () => {
        const name = (val(m, "psN") || "").trim(); if (!name) throw new Error(en ? "Give the phase a name." : "Ponle nombre.");
        const x = await sb.rpc("start_phase", { p_project: S.project.id, p_name: name, p_start: val(m, "psD") || today() }); if (x.error) throw x.error;
      });
    });
  }
  async function jobCloseOrReopen(reopen) {
    const en = L() === "en";
    if (!reopen && !confirm(en ? "Close the whole job? It moves to Closed and stays readable. You can reopen it." : "¿Cerrar toda la obra?")) return;
    const x = await sb.rpc("close_job", { p_project: S.project.id, p_reopen: !!reopen });
    if (x.error || x.data !== "ok") { toast(x.data === "phase_open" ? (en ? "Close the phase in progress first." : "Cierra la fase primero.") : t("not_saved")); return; }
    S.project.closed_at = reopen ? null : new Date().toISOString(); S.project.status = reopen ? "active" : "done"; if (typeof refreshJobs === "function") refreshJobs(); toast("✓ " + (reopen ? (en ? "Reopened" : "Reabierta") : (en ? "Job closed" : "Obra cerrada"))); loadAll().then(render);
  }
  function viewOffice() {
    const en = L() === "en", todo = officeTodo(), ready = moneyReady();
    const quotes = (S.D.roomItems || []).filter((x) => x.kind === "quote" && ["open", "measure"].includes(x.status || "open") && !x.change_id && !x.archived_at);
    const toBuy = ready ? MX().mats.filter((m) => !m.archived_at && m.status === "to_buy") : [];
    const stores = [...new Set(toBuy.map((m) => m.store).filter(Boolean))];
    const hrs = hoursTarget();
    const tiles = `<div class="otiles">
      ${officeTile("cam", "+ " + (en ? "Cost" : "Gasto"), en ? "Receipt photo or just type it" : "Foto del recibo o escríbelo", 'data-act="add-cost"', true)}
      ${ready ? officeTile("clock", en ? "Crew hours" : "Horas del equipo", hrs.label, 'data-go="crewhours"') : ""}
      ${Array.isArray(S.D.costs) ? (() => { const u = rcLive().filter(rcUnsorted).length; return officeTile("file", en ? "Receipts" : "Recibos", u ? (en ? `${u} not sorted` : `${u} sin ordenar`) : (en ? "All sorted" : "Todo ordenado"), 'data-go="receipts"'); })() : ""}
      ${ready ? officeTile("cart", en ? "Shopping list" : "Lista de compras", toBuy.length ? `${toBuy.length} ${en ? "to buy" : "por comprar"}${stores.length ? " · " + stores.slice(0, 2).join(", ") : ""}` : (en ? "Nothing to buy" : "Nada por comprar"), 'data-go="compras"') : ""}
      ${officeTile("tag", en ? "Price or change" : "Precio o cambio", quotes.length ? (en ? nOf(quotes.length, "request waiting", "requests waiting") : nOf(quotes.length, "pedido esperando", "pedidos esperando")) : (en ? "New change order" : "Nuevo cambio"), 'data-act="office-price"')}</div>`;
    const SHOW = 5;
    const waiting = `<section class="card"><h2>${en ? "Waiting on you" : "Te toca"}${todo.length ? " · " + todo.length : ""}</h2>
      ${todo.length ? `<div class="list">${todo.slice(0, SHOW).map(officeRow).join("")}</div>${todo.length > SHOW ? `<details><summary class="small">${en ? "Show all" : "Ver todos"} (${todo.length})</summary><div class="list">${todo.slice(SHOW).map(officeRow).join("")}</div></details>` : ""}`
        : `<b>✓ ${en ? "Nothing is waiting on you." : "No te toca nada."}</b>`}</section>`;
    let money = "";
    const score = `<button class="item scoreitem" data-go="scorecard">${ic("score", 22, 2)}<div class="grow"><span class="ttl">${en ? "Job scorecard" : "Reporte de la obra"}</span><span class="small">${seesProfit() && isOwner() ? (en ? "Crew, schedule, family, budget and money" : "Equipo, agenda, familia, presupuesto y dinero") : (en ? "Crew on time, schedule, family, budget lights" : "Llegadas, agenda, familia, semáforo")}</span></div>${ic("chev", 18, 2)}</button>`;
    if (ready && !seesProfit()) money = `<section class="card">${score}</section>`;
    else if (ready) {
      const J = jobTotals(), from = addDays(today(), -6);
      const week = MX().costs.filter((c) => (c.spent_on || "") >= from).reduce((t2, c) => t2 + costAmt(c), 0) + MX().logs.filter((l) => l.work_day >= from).reduce((t2, l) => t2 + Number(l.cost_cents || 0), 0);
      const used = J.budget ? Math.round((J.spent / J.budget) * 100) + "%" : "—";
      const pct = J.rev.revenue ? Math.round((J.profit / J.rev.revenue) * 100) : 0;
      const bar = (v, max) => `<div style="height:8px;border-radius:4px;background:var(--line);overflow:hidden"><div style="height:100%;width:${Math.min(100, max ? Math.round((v / max) * 100) : 0)}%;background:${v > max && max ? "var(--err)" : "var(--primary)"}"></div></div>`;
      const works = J.works.filter((r) => r.w.B || r.w.A || r.w.C).sort((x, y) => (y.w.over - x.w.over) || ((y.w.A + y.w.C) - (x.w.A + x.w.C))).slice(0, 3);
      money = `<section class="hero">${seesProfit() ? `<div class="lbl">${en ? "Projected profit" : "Ganancia proyectada"}</div><div class="big" style="font-size:30px">${fM(J.profit)} <span style="font-size:15px;font-weight:600">${pct}%</span></div>` : `<div class="lbl">${en ? "Projected cost" : "Costo proyectado"}</div><div class="big" style="font-size:30px">${fM(J.projected)}</div>`}
        <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr));font-size:12px;color:#DCE7EE">
          <div>${en ? "Spent last 7 days" : "Gastado 7 días"}<br><b style="color:#fff;font-size:14px">${fM(week)}</b></div>
          <div>${en ? "Budget used" : "Presupuesto usado"}<br><b style="color:#fff;font-size:14px">${used}</b></div>
          <div>${en ? "Still to collect" : "Por cobrar"}<br><b style="color:#fff;font-size:14px">${fM(Math.max(0, J.rev.revenue - J.rev.received))}</b></div></div></section>
        <section class="card"><div class="rowh"><h2>${en ? "Job money" : "Dinero de la obra"}</h2><button class="btn small ghost" data-go="money">${en ? "See all" : "Ver todo"}</button></div>
          <div class="list">${works.map((r) => `<button class="item" data-act="work-money" data-id="${r.a.id}"><div class="grow" style="gap:4px"><span class="ttl">${esc(r.a.title)} ${r.w.over ? `<span class="chip c-err">${en ? "Over" : "Pasado"}</span>` : ""}</span>${bar(r.w.A + r.w.C, r.w.B)}<span class="small">${en ? "Spent" : "Gastado"} ${fM(r.w.A)}${r.w.C ? ` · ${en ? "still to pay" : "por pagar"} ${fM(r.w.C)}` : ""} · ${en ? "budget" : "presupuesto"} ${r.w.B ? fM(r.w.B) : "—"}</span></div></button>`).join("") || `<span class="muted">${en ? "No budgets or costs yet." : "Aún no hay presupuestos ni gastos."}</span>`}</div></section>`;
      money += `<section class="card">${score}</section>`;
    } else money = `<section class="card"><b>${en ? "Job money isn't turned on yet." : "Dinero de la obra aún no está activo."}</b></section><section class="card">${score}</section>`;
    // Everything else
    const ags = (S.D.agreements || []), drafts = ags.filter((a) => a.status === "draft").length, sentPays = (S.D.payments || []).filter((p) => p.status === "sent").length;
    const subsList = ready ? MX().agrees : [];
    const owed = subsList.reduce((t2, g) => t2 + Math.max(0, Number(g.agreed_cents || 0) - MX().costs.filter((c) => c.agreement_id === g.id).reduce((u, c) => u + costAmt(c), 0)), 0);
    const area = (title, sub, attrs, badge) => `<button class="item" ${attrs}><div class="grow"><span class="ttl">${esc(title)}${badge ? ` <span class="chip c-warn">${badge}</span>` : ""}</span><span class="small">${esc(sub)}</span></div>${ic("chev", 18, 2)}</button>`;
    const rem = (() => { const total = (S.D.contract && S.D.contract.total_cents) || 0; const r = revenueParts(); return total ? r.revenue - r.received : null; })();
    const eT = estReady() ? estTotals() : null, eSt = estStatus();
    const estArea = estReady() ? area(en ? "Estimate" : "Presupuesto", estBase().length ? `${estSeesPrices() ? fM(eT.total) + " · " : ""}${eT.days ? (en ? "about " : "aprox. ") + qtyTxt(eT.days, "day") + " · " : ""}${eSt === "accepted" ? (en ? "signed" : "firmado") : eSt === "sent" ? (en ? "waiting for signature" : "falta firma") : (en ? "draft" : "borrador")}` : (en ? "Read a proposal PDF or add lines" : "Lee una propuesta o agrega líneas"), 'data-go="estimate"', estAddons().filter((l) => addonState(l) === "requested").length || "") : "";
    const billArea = seesProfit() && estReady() && estSeesPrices() ? (() => { const rc = readyCents(), ow = billTotals(curPhaseN()).owed; return area(en ? "Billing" : "Cobros", [rc ? `${fM(rc)} ${en ? "ready to bill" : "listo para cobrar"}` : (en ? "Nothing ready to bill" : "Nada listo para cobrar"), ow ? `${fM(ow)} ${en ? "owed" : "por pagar"}` : ""].filter(Boolean).join(" · "), 'data-go="billing"', sentPays || ""); })() : "";
    const phArea = seesProfit() && estReady() && estSeesPrices() ? area(en ? "Phases and close-out" : "Fases y cierre", `${phaseName(curPhaseN())} · ${jobClosed() ? (en ? "job closed" : "obra cerrada") : phaseClosed(curPhaseN()) ? (en ? "closed" : "cerrada") : (en ? "in progress" : "en curso")}`, 'data-go="closeout"') : "";
    const areas = `<section class="card"><h2>${en ? "Everything else" : "Todo lo demás"}</h2><div class="list">
      ${estArea}${billArea}${phArea}
      ${area(en ? "Agreements & payments" : "Acuerdos y pagos", `${ags.filter((a) => a.status !== "draft").length} ${en ? "agreements" : "acuerdos"} · ${en ? "payment plan" : "plan de pagos"}${rem != null ? ` · ${en ? "balance" : "saldo"} ${fMoney(rem)}` : ""}`, 'data-go="agreements"', drafts + sentPays || "")}
      ${ready && seesProfit() ? area(en ? "Subcontractors" : "Subcontratistas", subsList.length ? `${subsList.length} ${en ? "agreements" : "acuerdos"}${owed ? ` · ${fM(owed)} ${en ? "still to pay" : "por pagar"}` : ""}` : (en ? "Sub agreements and payments" : "Acuerdos y pagos a subs"), 'data-go="subs"') : ""}
      ${ready ? area(canRates() ? (en ? "Crew & rates" : "Equipo y tarifas") : (en ? "Crew" : "Equipo"), `${(S.D.crew || []).filter((c) => c.active !== false).length} ${en ? "people" : "personas"}`, 'data-act="crew-rates"') : ""}
      ${prefsOn() ? (() => { const pr = S.prefs.filter((r) => !r.archived_at), d = pr.filter((r) => r.status === "completed").length; return area(en ? "Client preferences" : "Preferencias del cliente", pr.length ? `${d} ${en ? "of" : "de"} ${pr.length} ${en ? "answered" : "contestadas"}` : (en ? "Not sent yet · 9 quick questions for the family" : "Sin enviar · 9 preguntas rápidas para la familia"), 'data-go="prefs"'); })() : ""}
      ${area(en ? "Documents (vault)" : "Documentos (archivo)", `${S.D.documents.length} ${en ? "files" : "archivos"} · ${en ? "contract, plans, uploads" : "contrato, planos, archivos"}`, 'data-go="docs"')}
      ${area(en ? "Daily log" : "Bitácora diaria", en ? "Everything that happened, by day" : "Todo lo que pasó, por día", 'data-go="log"')}
      ${ready ? area(en ? "For the bookkeeper" : "Para contabilidad", en ? "Download spreadsheet (CSV)" : "Descargar hoja (CSV)", 'data-act="export-csv"') : ""}</div></section>`;
    return tiles + contractWindowCard() + waiting + money + areas + `<div class="small">🔒 ${en ? "Team only. The family, designer and subcontractors never see this tab; theirs is called Binder." : "Solo el equipo. La familia, la diseñadora y los subcontratistas nunca ven esta pestaña; la de ellos se llama Carpeta."}</div>`;
  }
  function modalOfficePrice() {
    const en = L() === "en";
    const quotes = (S.D.roomItems || []).filter((x) => x.kind === "quote" && ["open", "measure"].includes(x.status || "open") && !x.change_id && !x.archived_at);
    openModal(en ? "Price or change" : "Precio o cambio", `${quotes.length ? `<section class="card"><h2>${en ? "The family asked for a price" : "La familia pidió precio"}</h2><div class="list">${quotes.map((x) => `<button class="item" data-q="${x.id}"><div class="grow"><span class="ttl">${esc(itemText(x, "title"))}</span><span class="small">${esc(first(x.created_by))} · ${esc(fAgo(x.created_at))}${x.room_id ? " · " + esc(roomName(x.room_id)) : ""}</span></div>${ic("chev", 18, 2)}</button>`).join("")}</div></section>` : ""}
      <button class="btn ${quotes.length ? "ghost" : "primary"}" id="newChg">+ ${en ? "New change order" : "Nuevo cambio"}</button>
      <div class="small">${en ? "A change order lists the work, the price and the effect on the schedule. It becomes an agreement the family signs." : "Un cambio dice el trabajo, el precio y cómo cambia la agenda. Se vuelve un acuerdo que la familia firma."}</div>`, (m) => {
      m.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { closeModal(true); const x = (S.D.roomItems || []).find((r) => r.id === b.dataset.q); if (x) modalQuoteView(x); }));
      m.querySelector("#newChg").onclick = () => { closeModal(true); modalChange(); };
    });
  }
  function pageSubAgreements() {
    const en = L() === "en"; if (!moneyReady()) return pageMoney();
    const rows = MX().agrees.map((g) => { const a = S.D.activities.find((x) => x.id === g.activity_id); const paid = MX().costs.filter((c) => c.agreement_id === g.id).reduce((t2, c) => t2 + costAmt(c), 0);
      return `<button class="item" data-act="sub-agree" data-id="${g.id}"><div class="grow"><span class="ttl">${esc(g.sub_name || "—")}${a ? " · " + esc(a.title) : ""}</span><span class="small">${en ? "Agreed" : "Acordado"} ${fM(g.agreed_cents)} · ${en ? "paid" : "pagado"} ${fM(paid)} · <b>${en ? "still to pay" : "por pagar"} ${fM(Math.max(0, Number(g.agreed_cents || 0) - paid))}</b></span></div>${ic("chev", 18, 2)}</button>`; }).join("");
    return `<div class="small">🔒 ${en ? "Team only." : "Solo el equipo."}</div><section class="card"><h2>${en ? "Sub agreements" : "Acuerdos con subs"}</h2><div class="list">${rows || `<span class="muted">${en ? "None yet." : "Todavía no hay."}</span>`}</div>
      <div class="small">${en ? "To add one, open the piece of work in Job money and tap Add sub agreement. To give a sub the app, use People in Settings." : "Para agregar uno, abre el trabajo en Dinero de la obra. Para darle la app a un sub, usa Personas en Ajustes."}</div></section>`;
  }
  function viewFiles() {
    if (isTeam()) return viewOffice();
    if (isFamily()) return familyFiles();
    return agreementsSection() + filesPayments() + filesDocs();
  }
  /* --------------------------- Family Agreements tab: their project record */
  function familyHero(total, extras, paid, remaining) {
    const en = L() === "en", ags = (S.D.agreements || []).filter((a) => a.status !== "draft");
    // Your money (2026-12-27 billing review): once anything is billed, the family sees billed, paid and due now first.
    // Paid counts only after the project lead confirms it was received.
    const pays = (S.D.payments || []).filter((p) => (S.D.schedule || []).some((x) => x.id === p.schedule_id));
    if (pays.length) {
      const billedC = pays.reduce((s2, p) => s2 + Number(p.amount_cents || 0), 0), paidC = pays.filter((p) => p.status === "received").reduce((s2, p) => s2 + Number(p.received_amount_cents != null ? p.received_amount_cents : p.amount_cents || 0), 0);
      const dueC = pays.filter((p) => p.status === "requested").reduce((s2, p) => s2 + Number(p.amount_cents || 0), 0), sentC = pays.filter((p) => p.status === "sent").reduce((s2, p) => s2 + Number(p.sent_amount_cents != null ? p.sent_amount_cents : p.amount_cents || 0), 0);
      const k = (l, v) => `<div>${l}<br><b style="color:#fff;font-size:17px">${fMoney(v)}</b></div>`;
      return `<section class="hero"><div class="lbl">${en ? "Your money" : "Tu dinero"}</div>
        <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr));font-size:12px;color:#DCE7EE">${k(en ? "Billed" : "Cobrado", billedC)}${k(en ? "Paid" : "Pagado", paidC)}${k(en ? "Due now" : "Por pagar", dueC)}</div>
        ${sentC ? `<div style="font-size:13px;color:#fff">${fMoney(sentC)} ${en ? "sent · waiting for the project lead to confirm it arrived" : "mandado · esperando que el encargado confirme"}</div>` : ""}
        ${total ? `<div style="font-size:12px;color:#DCE7EE;border-top:1px solid rgba(255,255,255,.2);padding-top:8px">${en ? "Contract and changes" : "Contrato y cambios"} ${fMoney(total + (extras || 0))} · ${en ? "you're billed for work done, never ahead" : "se cobra lo hecho, nunca antes"}</div>` : ""}</section>`;
    }
    const done = ags.filter((a) => a.status === "complete").length, chosen = (S.D.selections || []).filter((x) => x.chosen_option).length;
    const stats = `<div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr));font-size:12px;color:#DCE7EE">
      <div>${en ? "Agreements" : "Acuerdos"}<br><b style="color:#fff;font-size:14px">${done}${ags.length > done ? ` <span style="font-weight:500;font-size:12px">+${ags.length - done} ${en ? "open" : "abiertos"}</span>` : ""}</b></div>
      <div>${en ? "Choices made" : "Elecciones"}<br><b style="color:#fff;font-size:14px">${chosen}</b></div>
      <div>${en ? "Documents" : "Documentos"}<br><b style="color:#fff;font-size:14px">${S.D.documents.length}</b></div></div>`;
    if (!total) return `<section class="hero">${HOUSE_ART}<div class="lbl">${en ? "Your project record" : "El registro de tu proyecto"}</div>
      <div class="big" style="font-size:22px;line-height:1.25;max-width:72%">${en ? "Everything you and the project lead agree on, in one place" : "Todo lo que acuerdas con el encargado, en un solo lugar"}</div>
      <div style="font-size:13px;color:#DCE7EE;line-height:1.45">${en ? "Agreements, payments and documents are saved with names and times, so nobody has to remember who said what." : "Los acuerdos, pagos y documentos se guardan con nombres y horas, para que nadie tenga que acordarse de quién dijo qué."}</div>${stats}</section>`;
    const all = total + extras, pct = all ? Math.min(100, Math.round((paid / all) * 100)) : 0;
    const next = S.D.schedule.slice().sort((a, b) => a.n - b.n).find((x) => !S.D.payments.some((p) => p.schedule_id === x.id && p.status === "received"));
    return `<section class="hero">${HOUSE_ART}<div class="lbl">${en ? "Your project" : "Tu proyecto"}</div>
      <div class="big" style="font-size:28px">${fMoney(all)}</div>
      <div style="height:10px;border-radius:5px;background:rgba(255,255,255,.18);overflow:hidden" role="img" aria-label="${pct}% ${en ? "paid" : "pagado"}"><div style="height:100%;width:${pct}%;background:#fff"></div></div>
      <div style="font-size:13px;color:#DCE7EE">${fMoney(paid)} ${en ? "paid" : "pagado"} · <b style="color:#fff">${fMoney(remaining)} ${en ? "left" : "por pagar"}</b></div>
      <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr));font-size:12px;color:#DCE7EE"><div>${t("contract")}<br><b style="color:#fff;font-size:14px">${fMoney(total)}</b></div><div>${t("changes")}<br><b style="color:#fff;font-size:14px">+${fMoney(extras)}</b></div><div>${t("paid")}<br><b style="color:#fff;font-size:14px">${fMoney(paid)}</b></div></div>
      ${next ? `<div style="font-size:13px;color:#fff;border-top:1px solid rgba(255,255,255,.2);padding-top:8px">${en ? "Next payment" : "Siguiente pago"}: <b>${esc(next.label)} · ${fMoney(next.amount_cents)}</b>${next.trigger_note ? ` <span style="color:#DCE7EE">· ${esc(next.trigger_note)}</span>` : ""}</div>` : ""}</section>`;
  }
  // What happened, newest first: agreements sent and finished, payments, choices and documents.
  function familyActivity() {
    const en = L() === "en", ev = [];
    (S.D.agreements || []).filter((a) => a.status !== "draft").forEach((a) => {
      if (a.sent_at) { const who = a.created_by ? first(a.created_by) : (L() === "en" ? "The project lead" : "El encargado"); ev.push([a.sent_at, "📝", `${who} ${en ? "sent" : "mandó"} A-${a.number} · ${a.title}`, "agreement", a.id]); }
      if (a.completed_at) ev.push([a.completed_at, "✓", `A-${a.number} ${a.level === 2 ? (en ? "signed by everyone" : "firmado por todos") : (en ? "confirmed" : "confirmado")}`, "agreement", a.id]); });
    (S.D.payments || []).forEach((p) => { const sch = S.D.schedule.find((x) => x.id === p.schedule_id) || {}, lb = sch.label || t("payments");
      if (p.requested_at) ev.push([p.requested_at, "💵", `${lb} ${en ? "requested" : "solicitado"} · ${fMoney(p.amount_cents)}`]);
      if (p.sent_at) ev.push([p.sent_at, "↗", `${p.sent_by ? first(p.sent_by) + " " + (en ? "sent" : "mandó") : (en ? "Sent" : "Se mandó")} ${fMoney(p.sent_amount_cents)} · ${lb}`]);
      if (p.received_at) ev.push([p.received_at, "✓", `${en ? "Project lead received" : "El encargado recibió"} ${fMoney(p.received_amount_cents)} · ${lb}`]); });
    (S.D.approvals || []).forEach((a) => ev.push([a.created_at, a.decision === "approved" ? "✓" : "✕", `${first(a.email)}: ${a.summary || ""}`]));
    S.D.documents.forEach((d) => ev.push([d.created_at, "📄", `${en ? "Added" : "Se agregó"}: ${d.title}`]));
    return ev.filter((e) => e[0]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  }
  /* --------------------------- Send Ramon something (family's Binder): file, question, price, change */
  const leadOf = () => (S.D.members || []).find((m) => m.role === "lead" && m.status !== "removed") || null;
  const leadFirst = () => { const l = leadOf(); return l ? first(l.email) : (L() === "en" ? "the project lead" : "el encargado"); };
  function sendRamonCard() {
    const en = L() === "en", who = leadFirst();
    const tile = (icon, title, sub, attrs) => `<button class="otile small" ${attrs}>${ic(icon, 24, 2)}<b>${esc(title)}</b><span>${esc(sub)}</span></button>`;
    return `<section class="card"><h2>${en ? `Send ${who} something` : `Mándale algo a ${who}`}</h2>
      <div class="otiles">
        ${canDecide() && S.findsOk ? tile("cam", en ? "Store find" : "De la tienda", en ? "Snap the shelf tag; it goes on his list" : "Foto a la etiqueta y va a su lista", 'data-act="store-find"') : ""}
        ${tile("clip", en ? "File or photo" : "Archivo o foto", en ? "Receipt, permit, HOA letter, a look you like" : "Recibo, permiso, carta, una idea", 'data-act="fam-send" data-k="file"')}
        ${tile("ask", en ? "Ask a question" : "Hacer una pregunta", en ? `${who} gets a "needs an answer"` : `${who} lo ve como "falta contestar"`, 'data-act="fam-send" data-k="ask"')}
        ${canDecide() ? tile("tag", en ? "Ask for a price" : "Pedir precio", en ? "Guided, with photos and links" : "Guiado, con fotos y links", 'data-act="quote-request"') : ""}
        ${canDecide() ? tile("pencil", en ? "Request a change" : "Pedir un cambio", en ? "Something done differently" : "Algo diferente", 'data-act="fam-send" data-k="change"') : ""}
      </div><div class="small">${en ? `It goes to ${who} in the project chat, translated, and stays on the record.` : `Le llega a ${who} en el chat del proyecto, traducido, y queda en el registro.`}</div></section>`;
  }
  function modalAskMenu() {
    const en = L() === "en", who = leadFirst(), dec = canDecide();
    const it = (icon, title, sub, attrs) => `<button class="item" ${attrs} style="gap:12px">${ic(icon, 22, 2)}<div class="grow"><span class="ttl">${esc(title)}</span><span class="small">${esc(sub)}</span></div>${ic("chev", 18, 2)}</button>`;
    openModal(en ? "Ask or add" : "Pedir o agregar", `<div class="list">
      ${it("ask", en ? "Ask a question" : "Hacer una pregunta", en ? `${who} gets it as "needs an answer"` : `${who} lo ve como "falta contestar"`, 'data-act="fam-send" data-k="ask"')}
      ${dec ? it("cal", en ? "Ask for something on a work day" : "Pedir algo para un día", en ? "Added to that day's plan, or another day is suggested" : "Se agrega al plan de ese día", `data-act="day-ask" data-d="${today()}"`) : ""}
      ${dec ? it("cal", en ? "Ask for a work day" : "Pedir un día de trabajo", en ? "Pick a date and say what you'd like done" : "Escoge una fecha y di qué quieres", 'data-act="day-askday"') : ""}
      ${dec ? it("tag", en ? "Ask for a price" : "Pedir precio", en ? "Guided, with photos and links" : "Guiado, con fotos y links", 'data-act="quote-request"') : ""}
      ${dec ? it("pencil", en ? "Request a change" : "Pedir un cambio", en ? "Something done differently" : "Algo diferente", 'data-act="fam-send" data-k="change"') : ""}
      ${dec ? it("brief", en ? "Add a task" : "Agregar una tarea", en ? "A to-do for you or the team" : "Un pendiente para ti o el equipo", 'data-act="add-task"') : ""}
      ${dec ? it("tool", en ? "Add to the punch list" : "Agregar a pendientes", en ? "Something to fix or finish" : "Algo que arreglar o terminar", 'data-act="add-punch"') : ""}
      ${dec ? it("clock", en ? "Mark time you're away" : "Marcar cuando no estás", en ? "So the crew plans around it" : "Para que el equipo lo tome en cuenta", 'data-act="block"') : ""}
      ${dec && S.findsOk ? it("cam", en ? "Store find" : "De la tienda", en ? "Snap the shelf tag; it goes on the list" : "Foto a la etiqueta y va a la lista", 'data-act="store-find"') : ""}
      ${it("clip", en ? "Send a file, photo or receipt" : "Mandar archivo, foto o recibo", en ? "Permit, HOA letter, a look you like" : "Permiso, carta, una idea", 'data-act="fam-send" data-k="file"')}
      ${dec ? it("home", en ? "Add a room" : "Agregar un cuarto", en ? "For finishes, photos and updates by room" : "Para acabados y fotos por cuarto", 'data-act="add-room"') : ""}
    </div><span class="small">${en ? `Everything goes to ${who}, translated, and stays on the record.` : `Todo le llega a ${who}, traducido, y queda en el registro.`}</span>`);
  }
  function modalFamSend(k) {
    const en = L() === "en", who = leadFirst(), lead = leadOf();
    const th = S.D.threads.find((x) => x.kind === "general");
    const title = { file: en ? `Send ${who} a file or photo` : `Mándale un archivo a ${who}`, ask: en ? `Ask ${who} a question` : `Pregúntale a ${who}`, change: en ? "Request a change" : "Pedir un cambio" }[k];
    const rooms = S.D.rooms.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("");
    openModal(title, `${k === "change" ? `<label class="f">${en ? "Which room? (optional)" : "¿Qué cuarto? (opcional)"}<select class="in" id="fsR"><option value="">${en ? "Whole house / not sure" : "Toda la casa / no sé"}</option>${rooms}</select></label>` : ""}
      <label class="f">${k === "file" ? (en ? "Note (optional)" : "Nota (opcional)") : k === "ask" ? (en ? "Your question" : "Tu pregunta") : (en ? "What would you like done differently?" : "¿Qué te gustaría diferente?")}<textarea class="in" id="fsB" rows="${k === "file" ? 2 : 4}" placeholder="${k === "change" ? (en ? "e.g. Move the vanity light 6 inches left, or use matte black hardware instead of chrome" : "ej. Mover la luz del baño 15 cm a la izquierda") : ""}"></textarea></label>
      <label class="btn ghost" style="position:relative">${ic("clip", 20, 2)} <span id="fsL">${k === "file" ? (en ? "Choose files (photos, videos or PDFs)" : "Elegir archivos (fotos, videos o PDFs)") : (en ? "Add a photo (optional)" : "Agregar foto (opcional)")}</span><input type="file" id="fsF" ${k === "file" ? 'accept="image/*,video/*,application/pdf" multiple' : 'accept="image/*"'} style="position:absolute;inset:0;opacity:0"></label>
      ${k === "change" ? `<div class="small">${en ? `${who} will reply with a price and any change to the schedule. Nothing changes until you both agree in writing.` : `${who} te va a contestar con precio y si cambia la agenda. Nada cambia hasta que los dos lo acuerden por escrito.`}</div>` : ""}
      <button class="btn primary" id="fsSend">${en ? `Send to ${who}` : `Mandar a ${who}`}</button>`, (m) => {
      const fi = m.querySelector("#fsF");
      fi.onchange = () => { modalDirty = true; m.querySelector("#fsL").textContent = fi.files.length ? `${fi.files.length} ${en ? (fi.files.length === 1 ? "file chosen" : "files chosen") : (fi.files.length === 1 ? "archivo" : "archivos")}` : ""; };
      m.querySelector("#fsSend").onclick = (e) => saving(e.target, async () => {
        const note = val(m, "fsB"), files = [...(fi.files || [])];
        if (k === "file" && !files.length) throw new Error(en ? "Choose at least one file." : "Elige al menos un archivo.");
        if (k !== "file" && !note) throw new Error(en ? "Write a few words first." : "Escribe algo primero.");
        if (!th) throw new Error(t("not_saved"));
        const list = [];
        for (const f of files) {
          if (/^video\//.test(f.type)) { if (f.size > 80 * 1024 * 1024) throw new Error(en ? "Video is too long (keep it under 60 seconds)." : "El video es muy largo."); list.push({ blob: f, name: f.name || "video.mp4", kind: "video" }); }
          else if (f.type === "application/pdf") { if (f.size > 25 * 1024 * 1024) throw new Error(en ? "That PDF is too large (25 MB max)." : "El PDF es muy grande."); list.push({ blob: f, name: f.name || "file.pdf", kind: "pdf" }); }
          else list.push({ blob: await shrink(f), name: "photo.jpg", kind: "photo" });
        }
        const room = k === "change" ? val(m, "fsR") : "";
        const body = k === "change" ? `${en ? "Change request" : "Pido un cambio"}${room ? " · " + roomName(room) : ""}: ${note}` : note;
        await queueMessage({ thread_id: th.id, kind: list.some((x) => x.kind === "video") ? "video" : list.length ? "photo" : "text", body, files: list,
          needs_answer_from: k === "file" ? null : (lead ? lead.email : null), meta: k === "change" ? { change_request: true, room_id: room || null } : {} });
      });
    });
  }
  function familyFiles() {
    const en = L() === "en", hasAg = agrReady() && (S.D.agreements || []).some((a) => a.status !== "draft");
    const waiting = agrReady() && ((S.D.agreements || []).some(waitingOnMe) || (canDecide() && (S.D.payments || []).some((p) => p.status === "requested")));
    const calm = !waiting ? `<section class="card" style="flex-direction:row;align-items:center;gap:10px"><span class="chip c-ok">✓</span><b>${en ? "Nothing to sign or pay right now." : "No hay nada que firmar ni pagar ahorita."}</b></section>` : "";
    const how = !hasAg && agrReady() ? `<section class="card"><h2>${en ? "How agreements work" : "Cómo funcionan los acuerdos"}</h2>
      <div class="list">
        <div class="item" style="cursor:default"><span class="chip c-warn">1</span><div class="grow"><span class="ttl">${en ? "The project lead sends it" : "El encargado lo manda"}</span><span class="small">${en ? "A change, a finish upgrade or anything worth writing down. You'll see it here and under Your turn." : "Un cambio, un acabado extra o algo que vale la pena dejar por escrito. Lo vas a ver aquí y en Te toca."}</span></div></div>
        <div class="item" style="cursor:default"><span class="chip c-warn">2</span><div class="grow"><span class="ttl">${en ? "You review it" : "Lo revisas"}</span><span class="small">${en ? "What's included, what's not, the price and the effect on the schedule." : "Qué incluye, qué no, el precio y cómo cambia la agenda."}</span></div></div>
        <div class="item" style="cursor:default"><span class="chip c-warn">3</span><div class="grow"><span class="ttl">${en ? "You sign or confirm" : "Firmas o confirmas"}</span><span class="small">${en ? "Price, schedule or contract changes get signatures. Smaller things are one tap. A PDF copy is saved for both of you." : "Los cambios de precio, agenda o contrato se firman. Lo demás es un toque. Se guarda un PDF para los dos."}</span></div></div>
      </div></section>` : "";
    const ev = familyActivity();
    const act = ev.length ? `<section class="card"><h2>${en ? "Recent activity" : "Actividad reciente"}</h2><div class="list">${ev.slice(0, 6).map((e) => `<${e[3] ? `button data-act="${e[3]}" data-id="${e[4]}"` : `div style="cursor:default"`} class="item"><span aria-hidden="true" style="width:24px;text-align:center">${e[1]}</span><div class="grow"><span class="ttl" style="font-weight:600">${esc(e[2])}</span><span class="small">${esc(fAgo(e[0]))}</span></div></${e[3] ? "button" : "div"}>`).join("")}</div>
      ${ev.length > 6 ? `<details><summary class="small">${en ? "Show all" : "Ver todo"} (${ev.length})</summary><div class="list">${ev.slice(6).map((e) => `<div class="item" style="cursor:default"><span aria-hidden="true" style="width:24px;text-align:center">${e[1]}</span><div class="grow"><span class="ttl" style="font-weight:600">${esc(e[2])}</span><span class="small">${esc(fAgo(e[0]))}</span></div></div>`).join("")}</div></details>` : ""}</section>` : "";
    const pay = filesPayments();
    // hero first, then anything waiting, then how it works / the list, then money details, history and documents
    const heroEnd = pay.indexOf("</section>") + "</section>".length;
    const hero = S.seesMoney ? pay.slice(0, heroEnd) : "", rest = S.seesMoney ? pay.slice(heroEnd) : "";
    // Binder in three tabs (2026-12-27 client review): Money, Budget, Papers. Anything waiting on them stays on top, once.
    // Nothing is taken away: the + Ask button (every tab) holds the send/ask actions; Papers holds every contract,
    // change order, bill and agreement with its PDF, plus documents and recent activity.
    const budget = familyEstimateCard(), tabs = [S.seesMoney ? ["money", en ? "Money" : "Dinero"] : null, budget ? ["budget", en ? "Budget" : "Presupuesto"] : null, ["papers", en ? "Papers" : "Papeles"]].filter(Boolean);
    const signWaiting = (S.D.agreements || []).some((a) => a.kind === "contract" && waitingOnMe(a));
    const cur = tabs.some((x) => x[0] === S.binTab) ? S.binTab : signWaiting ? "papers" : budget && estReady() && canDecide() && openNotices().length ? "budget" : tabs[0][0];
    const seg = tabs.length > 1 ? `<div class="seg" role="tablist" style="display:flex">${tabs.map(([k, l]) => `<button role="tab" data-act="bin-tab" data-k="${k}" aria-pressed="${k === cur}" style="flex:1">${esc(l)}</button>`).join("")}</div>` : "";
    const body = cur === "money" ? hero + rest + (S.seesMoney ? familyReceiptsCard() : "")
      : cur === "budget" ? budget
      : familyPapers() + contractWindowCard() + how + docsIfAny() + act;
    return agreementsSection("wait") + calm + seg + body;
  }
  // Papers (2026-12-27 client review): contracts and change orders (sign the ones waiting), bills, other agreements; each opens
  // with its PDF. Signed papers are permanent records, so this list is the family's saved copy.
  function familyPapers() {
    if (!agrReady()) return "";
    // Anything waiting on them is in "Waiting for you" above, except contracts, which are signed here: nothing shows twice.
    const en = L() === "en", list = (S.D.agreements || []).filter((a) => a.status !== "draft" && a.status !== "void" && !(waitingOnMe(a) && a.kind !== "contract")).sort((x, y) => (y.sent_at || y.created_at || "").localeCompare(x.sent_at || x.created_at || ""));
    const st = (a) => waitingOnMe(a) ? ["c-warn", a.level === 2 ? (en ? "Sign" : "Firmar") : (en ? "Confirm" : "Confirmar")] : a.status === "complete" ? ["c-ok", a.level === 2 ? (en ? "✓ Signed" : "✓ Firmado") : (en ? "✓ Confirmed" : "✓ Confirmado")] : a.status === "declined" ? ["c-mute", en ? "Declined" : "Rechazado"] : ["c-mute", en ? "Waiting" : "Pendiente"];
    const row = (a) => { const [cc, tx] = st(a), w = waitingOnMe(a), d = a.sent_at || a.created_at;
      return `<div class="item" style="cursor:default;flex-wrap:wrap;gap:6px"><button data-act="agreement" data-id="${a.id}" style="all:unset;cursor:pointer;flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span class="ttl">A-${a.number} · ${esc(a.title)}</span><span class="small">${d ? esc(new Date(d).toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" })) : ""}${a.amount_cents ? " · " + (a.amount_cents > 0 ? "+" : "−") + fMoney(Math.abs(a.amount_cents)) : ""}</span></button>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"><span class="chip ${cc}">${w && a.kind === "final_signoff" ? (en ? "To pay" : "Por pagar") : tx}</span>${w && a.kind !== "final_signoff" ? `<button class="btn small primary" data-act="agreement" data-id="${a.id}">${a.level === 2 ? (en ? "Review and sign" : "Revisar y firmar") : (en ? "Review" : "Revisar")}</button>` : `<button class="btn small ghost" data-act="bill-pdf" data-id="${a.id}">PDF</button>`}</div></div>`; };
    const contracts = list.filter((a) => a.kind === "contract"), bills = list.filter((a) => a.kind === "final_signoff" && (a.body || {}).final_bill), other = list.filter((a) => !contracts.includes(a) && !bills.includes(a));
    const sec = (title, sub, arr) => (arr.length ? `<section class="card"><h2>${title}</h2>${sub ? `<span class="small">${sub}</span>` : ""}<div class="list">${arr.map(row).join("")}</div></section>` : "");
    return sec(en ? "Contracts and change orders" : "Contratos y órdenes de cambio", en ? "Sign here when one is waiting. Signed ones stay here with their PDF." : "Firma aquí cuando haya uno pendiente. Los firmados quedan aquí con su PDF.", contracts)
      + sec(en ? "Bills" : "Facturas", "", bills) + sec(en ? "Other agreements" : "Otros acuerdos", "", other);
  }
  // The vault's signed papers (2026-12-27, Marc: contracts "saved along with everything to the vault"): every contract,
  // change order, bill and agreement that was signed or confirmed, each with its PDF. They're permanent records.
  function signedPapers() {
    if (!agrReady()) return "";
    const en = L() === "en", list = (S.D.agreements || []).filter((a) => a.status === "complete").sort((x, y) => (y.sent_at || y.created_at || "").localeCompare(x.sent_at || x.created_at || ""));
    if (!list.length) return "";
    return `<section class="card"><h2>${en ? "Signed papers" : "Papeles firmados"}</h2><span class="small">${en ? "Contracts, change orders, bills and agreements, signed or confirmed. Saved for good." : "Contratos, órdenes de cambio, facturas y acuerdos firmados. Guardados para siempre."}</span>
      <div class="list">${list.map((a) => `<div class="item" style="cursor:default"><button data-act="agreement" data-id="${a.id}" style="all:unset;cursor:pointer;flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span class="ttl">A-${a.number} · ${esc(a.title)}</span><span class="small">${a.level === 2 ? (en ? "✓ Signed" : "✓ Firmado") : (en ? "✓ Confirmed" : "✓ Confirmado")}</span></button><button class="btn small ghost" data-act="bill-pdf" data-id="${a.id}">PDF</button></div>`).join("")}</div></section>`;
  }
  // Documents only when there are some (the contract and bills are in Papers above).
  const docsIfAny = () => (S.D.documents.length ? filesDocs() : "");
  function filesPayments() {
    let money = "";
    if (S.seesMoney) {
      const total = (S.D.contract && S.D.contract.total_cents) || 0;
      const approvedChanges = S.D.changes.filter((c) => c.status === "approved").reduce((s, c) => { const v = S.D.changeVersions.find((x) => x.change_id === c.id && x.version === c.current_version); return s + ((v && v.price_cents) || 0); }, 0);
      const chosenExtras = S.D.selections.reduce((a, x) => { const o = selOptions(x).find((k) => k.key === x.chosen_option); return a + ((o && o.price_delta_cents) || 0); }, 0);
      const approvedAll = approvedChanges + chosenExtras;
      const paid = S.D.payments.filter((p) => p.status === "received").reduce((s, p) => s + Number(p.received_amount_cents || 0), 0);
      const remaining = total + approvedAll - paid;
      const pending = S.D.payments.filter((p) => p.status !== "received" && !(agrReady() && canDecide() && !isTeam() && p.status === "requested"));
      const sch = S.D.schedule;
      const unapproved = sch.length && sch.some((x) => !x.approved_at && !isWorkBill(x));
      money = (isFamily() ? familyHero(total, approvedAll, paid, remaining) : `<section class="hero">${HOUSE_ART}<div class="lbl">${t("remaining")}</div><div class="big" style="font-size:28px">${fMoney(remaining)}</div>
        <div class="grid2" style="grid-template-columns:repeat(3,minmax(0,1fr));font-size:12px;color:#DCE7EE"><div>${t("contract")}<br><b style="color:#fff;font-size:14px">${fMoney(total)}</b></div><div>${t("changes")}<br><b style="color:#fff;font-size:14px">+${fMoney(approvedAll)}</b></div><div>${t("paid")}<br><b style="color:#fff;font-size:14px">${fMoney(paid)}</b></div></div></section>`) + `
        ${isFamily() ? "" : pending.map((p) => paymentCard(p)).join("")}
        <section class="card"><div class="rowh"><h2>${isFamily() ? (L() === "en" ? "Your bills" : "Tus cobros") : t("schedule_payments")}</h2>${isTeam() ? `<button class="btn small ghost" data-act="money-setup">${L() === "en" ? "Set up" : "Configurar"}</button>` : ""}</div>
          <div class="list">${sch.map((x) => { const pay = S.D.payments.filter((p) => p.schedule_id === x.id).slice(-1)[0];
            const st = !pay ? (isTeam() && x.approved_at ? `<button class="btn small primary" data-act="request-pay" data-id="${x.id}">${t("request_payment")}</button>` : `<span class="chip c-mute">${t("upcoming")}</span>`) : pay.status === "received" ? `<span class="chip c-ok">✓ ${L() === "en" ? "Paid" : "Pagado"}</span>` : pay.status === "mismatch" ? `<span class="chip c-err">${t("mismatch")}</span>` : `<span class="chip c-warn">${isFamily() ? (pay.status === "requested" ? (L() === "en" ? "To pay" : "Por pagar") : pay.status === "sent" ? (L() === "en" ? "Sent · waiting to be confirmed" : "Mandado · por confirmar") : t(pay.status)) : t(pay.status)}</span>`;
            return `<div class="item"><div class="grow"><span class="ttl">${x.n}. ${esc(x.label)}</span><span class="small">${fMoney(x.amount_cents)}${x.trigger_note ? " · " + esc(x.trigger_note) : ""}${pay && pay.sent_by ? " · " + t("sent") + ": " + esc(first(pay.sent_by)) : ""}${pay && pay.received_by ? " · " + t("received") + ": " + esc(first(pay.received_by)) : ""}</span></div>${st}</div>`; }).join("") || `<div class="empty">${L() === "en" ? (isTeam() ? "No payment plan yet. Tap Set up." : "The project lead hasn't set up the payment plan yet. You'll see each payment and approve the plan here before anything is due.") : (isTeam() ? "Aún no hay plan de pagos." : "El encargado todavía no arma el plan de pagos. Aquí vas a ver cada pago y aprobar el plan antes de que se deba algo.")}</div>`}</div>
          ${unapproved && canDecide() && !isTeam() ? `<button class="btn primary" data-act="approve-schedule">${t("approve_schedule")}</button><div class="small">${t("decision_note")}</div>` : unapproved ? `<div class="small">${L() === "en" ? "Waiting for the family to approve the schedule." : "Esperando que la familia apruebe el plan."}</div>` : ""}</section>`;
      const aps = S.D.approvals;
      if (aps.length) money += `<section class="card"><h2>${t("approvals")}</h2><div class="list">${aps.slice().reverse().map((a) => `<div class="item"><div class="grow"><span class="ttl">${esc(a.summary)}</span><span class="small">${a.decision === "approved" ? "✓" : "✕"} ${esc(nameOf(a.email))} · ${esc(fAgo(a.created_at))} · v${a.version ?? ""} · #${esc((a.hash || "").slice(0, 8))}</span></div></div>`).join("")}</div></section>`;
    }
    return money;
  }
  function filesDocs() {
    const docs = S.D.documents.map((d) => `<a class="item" href="${fileUrl(d.attachment_id)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">${ic("file", 22)}<div class="grow"><span class="ttl">${esc(d.title)}</span><span class="small">${esc(d.kind)}${!d.published ? " · " + t("private_team") : ""}</span></div></a>`).join("");
    return `<section class="card"><div class="rowh"><h2>${t("documents")}</h2>${isTeam() ? `<button class="btn small ghost" data-act="add-doc">${t("upload_doc")}</button>` : ""}</div><div class="list">${docs || `<div class="empty">${L() === "en" ? "Your contract, plans and signed agreement PDFs will show up here." : "Aquí van a aparecer el contrato, los planos y los PDFs de acuerdos firmados."}</div>`}</div></section>`;
  }
  // The family's newest final bill that isn't void: it carries how to pay (Zelle/Venmo) as sent.
  const payBill = () => (S.D.agreements || []).filter((a) => a.kind === "final_signoff" && (a.body || {}).final_bill && !["void", "declined", "draft"].includes(a.status)).sort((x, y) => y.number - x.number)[0] || null;
  // A payment-plan row that bills work done (Bill it / the final bill), not a plan agreed up front: never needs schedule approval.
  // Also: a row that already has a payment request can't need approving any more.
  const isWorkBill = (x) => /^(Billed for work done|Trabajo hecho)$/.test(x.trigger_note || "") || /^(Work done|Trabajo hecho)\b/.test(x.label || "") || (S.D.payments || []).some((p) => p.schedule_id === x.id) || (S.D.estUsage || []).some((u) => u.billed_schedule_id === x.id) || (S.D.costs || []).some((c) => c.billed_schedule_id === x.id);
  const billPhaseTitle = (F) => { const en = L() === "en", m = String((F && F.name) || "").match(/^(Phase|Fase)\s*(\d+)/i); return m ? `${en ? "Phase" : "Fase"} ${m[2]} ${en ? "bill" : "factura"}` : (en ? "Your bill" : "Tu factura"); };
  // The one bill the family acts on (2026-12-27 client review): the open final bill plus every payment request due, as one card.
  function familyBill() {
    const due = (S.D.payments || []).filter((p) => p.status === "requested"), fb = payBill(), F = fb ? fb.body.final_bill : null;
    const tot = due.reduce((s2, p) => s2 + Number(p.amount_cents || 0), 0), confirm = fb && waitingOnMe(fb);
    if (!due.length && !confirm) return null;
    const one = !fb && due.length === 1 ? (S.D.schedule || []).find((x) => x.id === due[0].schedule_id) : null;
    return { due, fb, F, tot: tot || (F ? Number(F.balance_cents || 0) : 0), confirm, title: F ? billPhaseTitle(F) : one ? String(one.label || "").replace(/:.*$/, "") : (L() === "en" ? "Bills due" : "Cobros pendientes"),
      what: F ? [(F.items || []).length ? (F.items || []).map((it) => it.title).slice(0, 3).join(", ") : "", (F.receipts || []).length ? `${F.receipts.length} ${L() === "en" ? "receipts" : "recibos"}` : ""].filter(Boolean).join(" · ") : due.map((p) => ((S.D.schedule || []).find((x) => x.id === p.schedule_id) || {}).label || "").filter(Boolean).join(" · ") };
  }
  const payInfo = (fb) => Object.assign({ legal_name: S.project.branding_business || "Mason Pacific Construction, LLC" }, ((fb && fb.body.final_bill.pay) || {}));
  const payMemo = (fb) => `${S.project.name}${fb ? " " + String(fb.body.final_bill.name || "").replace(/:.*$/, "") : ""}`.trim();
  const venmoUrl = (handle, cents, memo) => `https://venmo.com/${encodeURIComponent(String(handle).replace(/^@/, ""))}?txn=pay&amount=${(cents / 100).toFixed(2)}&note=${encodeURIComponent(memo)}`;
  // One card for everything due: the balance, how to pay, and one "I sent it" (Zelle/Venmo now; a card or bank option can go here later).
  // The bill in the Binder: the same card as on home (phase, amount, what it covers) and the same sheet.
  function payCard() {
    const en = L() === "en", B = familyBill(); if (!B) return "";
    return `<div class="card paycard" style="gap:8px;margin-top:8px"><div class="rowh"><b style="font-size:17px">${esc(B.title)}</b><span class="chip c-warn">${B.due.length ? (en ? "To pay" : "Por pagar") : (en ? "Confirm" : "Confirmar")}</span></div>
      ${B.what ? `<span class="small">${esc(B.what)}</span>` : ""}
      <div class="rowh"><span>${B.due.length ? (en ? "Due now" : "Por pagar") : (en ? "Balance" : "Saldo")}</span><b class="num" style="font-size:22px">${fMoney(B.tot)}</b></div>
      <button class="btn primary" data-act="bill-pay">${B.due.length ? (en ? "Review and pay" : "Revisar y pagar") : (en ? "Review and confirm" : "Revisar y confirmar")}</button></div>`;
  }

  // One tap for the whole balance: marks each open request sent (in order, up to the amount) and confirms the final bill.
  // The one bill sheet (2026-12-27 client review): what the bill is for (items, paid so far, balance, the PDF), how to pay
  // (Zelle with Copy, memo, Venmo), then "I sent it". Sending also confirms the final bill. Nothing due = just Confirm.
  function modalPayAll() {
    const en = L() === "en", B = familyBill(); if (!B) { toast(en ? "Nothing to pay right now." : "No hay nada que pagar."); return; }
    const { due, fb, F, tot } = B, pi = payInfo(fb), memo = payMemo(fb);
    const consent = (S.D.consents || []).some((c) => c.email === S.email), confirmFb = fb && waitingOnMe(fb);
    const money2 = (c) => fMoney(c);
    const items = F ? (F.items || []).map((it) => `<div class="kvrow"><span style="text-align:left">${esc(it.title)}${it.qty_txt ? ` <span class="small">· ${esc(it.qty_txt)}</span>` : ""}${it.note ? `<br><span class="small">${esc(it.note)}</span>` : ""}</span><b class="num">${money2(it.amount_cents)}</b></div>`).join("")
      : due.map((p) => { const sc = (S.D.schedule || []).find((x) => x.id === p.schedule_id) || {}; return `<div class="kvrow"><span style="text-align:left">${esc(sc.label || t("payments"))}</span><b class="num">${money2(p.amount_cents)}</b></div>`; }).join("");
    const head = `<div class="card" style="gap:6px">${items}
      ${F ? `<div class="kvrow" style="border-top:1px solid var(--line);padding-top:6px"><span>${en ? "Total" : "Total"}</span><b class="num">${money2(F.total_cents)}</b></div><div class="kvrow"><span>${en ? "Paid so far" : "Pagado"}</span><span class="num">${money2(F.paid_cents)}</span></div>` : ""}
      ${fb ? `<button class="btn small ghost" data-act="pay-bill">${ic("file", 16, 2)} ${en ? `Open the full bill${(F.receipts || []).length ? ` with ${F.receipts.length} receipt copies` : ""} (PDF)` : "Ver la factura completa (PDF)"}</button>` : ""}</div>`;
    if (!due.length) {
      openModal(B.title, `${head}<span class="small">${en ? "Nothing is due on this bill. Confirm you received it." : "No hay saldo. Confirma que la recibiste."}</span>
        ${!consent ? `<label class="check" style="align-items:flex-start;gap:12px"><span>${en ? "I agree to receive and confirm bills electronically." : "Acepto recibir y confirmar facturas electrónicamente."}</span><input type="checkbox" id="paC"></label>` : ""}
        <button class="btn primary" id="paOk">${en ? "Confirm I received it" : "Confirmar que la recibí"}</button>`, (m) => {
        m.querySelector("#paOk").onclick = (e) => saving(e.target, async () => {
          if (!consent) { const c = m.querySelector("#paC"); if (!c || !c.checked) throw new Error(en ? "Tick the box to agree to e-bills first." : "Marca la casilla primero."); await sb.from("esign_consents").insert({ project_id: S.project.id, statement: "I agree to receive and confirm bills electronically." }); }
          const c2 = await sb.rpc("sign_agreement", { p_id: fb.id, p_name: S.myName || S.email, p_signature: null, p_hash: fb.content_hash, p_device: navigator.userAgent.slice(0, 180) }); if (c2.error) throw c2.error;
        });
      });
      return;
    }
    openModal(`${B.title} · ${money2(tot)}`, `${head}
      <div class="card" style="gap:8px;background:var(--navy,#0B1F3A);color:#fff;border:0"><div class="kvrow"><span>${en ? "Due now" : "Por pagar"}</span><b class="num" style="font-size:22px">${money2(tot)}</b></div>
        <b>${en ? "Pay with Zelle (suggested)" : "Paga con Zelle (sugerido)"}</b>
        ${pi.zelle ? `<div class="kvrow"><span style="font-size:17px;font-weight:600">${esc(pi.zelle)}</span><button class="btn small ghost" style="color:#0B1F3A" data-act="pay-copy" data-v="${esc(pi.zelle)}">${en ? "Copy" : "Copiar"}</button></div>` : `<span class="small" style="color:#DCE7EE">${en ? "Ask the project lead for the Zelle details." : "Pide los datos de Zelle al encargado."}</span>`}
        <span class="small" style="color:#DCE7EE">${en ? "To" : "Para"} ${esc(pi.legal_name)} · ${en ? "memo" : "nota"}: ${esc(memo)}</span>
        ${pi.venmo ? `<a class="btn small ghost" style="color:#0B1F3A" href="${esc(venmoUrl(pi.venmo, tot, memo))}" target="_blank" rel="noopener">${en ? "Or pay with Venmo" : "O paga con Venmo"} (@${esc(String(pi.venmo).replace(/^@/, ""))})</a>` : ""}</div>
      <b>${en ? "After you send it" : "Después de mandarlo"}</b>
      <label class="f">${en ? "Amount you sent" : "Monto que mandaste"}<input class="in" id="paA" inputmode="decimal" value="${esc(money2(tot).replace(/^\$/, ""))}"></label>
      <div class="chips" id="paM"><button type="button" class="pill" data-m="Zelle" aria-pressed="true">Zelle</button>${pi.venmo ? `<button type="button" class="pill" data-m="Venmo" aria-pressed="false">Venmo</button>` : ""}</div>
      <label class="f">${en ? "Confirmation # (optional)" : "Número de confirmación (opcional)"}<input class="in" id="paR" placeholder="${en ? "From your bank or Venmo" : "De tu banco o Venmo"}"></label>
      <label class="btn ghost" style="position:relative">${ic("cam", 18, 2)} <span id="paSl">${en ? "Add a screenshot (optional)" : "Agregar captura (opcional)"}</span><input type="file" id="paS" accept="image/*,application/pdf" style="position:absolute;inset:0;opacity:0"></label>
      ${confirmFb && !consent ? `<label class="check" style="align-items:flex-start;gap:12px"><span>${en ? "I agree to receive and confirm bills electronically." : "Acepto recibir y confirmar facturas electrónicamente."}</span><input type="checkbox" id="paC"></label>` : ""}
      <button class="btn primary" id="paGo">${en ? `I sent ${money2(tot)}` : `Ya mandé ${money2(tot)}`}</button>
      <span class="small">${confirmFb ? (en ? "This also confirms you received the bill. " : "Esto también confirma que recibiste la factura. ") : ""}${en ? "The project lead is told right away. You'll get a \"Payment received\" email when it lands, then the lien release." : "Se avisa al encargado. Te llega un correo de \"Pago recibido\" cuando llegue."}</span>
      <button class="btn small ghost" data-act="send-ramon" data-k="question">${en ? "Ask a question about this bill" : "Preguntar sobre esta factura"}</button>`, (m) => {
      let method = "Zelle";
      m.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { method = b.dataset.m; m.querySelectorAll("[data-m]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
      m.querySelector("#paS").onchange = (e) => { const f = (e.target.files || [])[0]; m.querySelector("#paSl").textContent = f ? "✓ " + (f.name || (en ? "Added" : "Agregada")) : (en ? "Add a screenshot (optional)" : "Agregar captura"); };
      const amt = m.querySelector("#paA"), go = m.querySelector("#paGo");
      amt.addEventListener("input", () => { go.textContent = (en ? "I sent " : "Ya mandé ") + fMoney(toCents(amt.value)); });
      go.onclick = (e) => saving(e.target, async () => {
        let left = toCents(amt.value); if (!(left > 0)) throw new Error(en ? "Enter the amount you sent." : "Escribe el monto.");
        if (confirmFb && !consent) { const c = m.querySelector("#paC"); if (!c || !c.checked) throw new Error(en ? "Tick the box to agree to e-bills first." : "Marca la casilla de facturas electrónicas."); }
        const shot = (m.querySelector("#paS").files || [])[0], ref = [method, val(m, "paR")].filter(Boolean).join(" ").slice(0, 80);
        const att = shot ? (await uploadPhotos([shot], "payment", due[0].id))[0] || null : null;
        let firstId = null;
        for (let i = 0; i < due.length && left > 0; i++) {
          const p = due[i], put = i === due.length - 1 ? left : Math.min(left, Number(p.amount_cents)); // anything extra lands on the last one
          const r = await sb.rpc("mark_payment_sent", { p_payment: p.id, p_amount: put, p_ref: ref, p_attachment: i === 0 ? att : null }); if (r.error) throw r.error;
          left -= put; if (!firstId) firstId = p.id;
        }
        if (confirmFb) {
          if (!consent) await sb.from("esign_consents").insert({ project_id: S.project.id, statement: "I agree to receive and confirm bills electronically." });
          const c = await sb.rpc("sign_agreement", { p_id: fb.id, p_name: S.myName || S.email, p_signature: null, p_hash: fb.content_hash, p_device: navigator.userAgent.slice(0, 180) });
          if (c.error) console.warn(c.error);
        }
        if (firstId) notify("payment_sent", firstId);
      });
    });
  }
  function paymentCard(p) {
    const sch = S.D.schedule.find((x) => x.id === p.schedule_id) || {};
    const steps = [["requested", true], ["sent", !!p.sent_by], ["received", !!p.received_by]];
    const action = p.status === "requested" && canDecide() && !isTeam() ? `<button class="btn primary" data-act="pay-sent" data-id="${p.id}">${t("i_sent_it")} · Zelle</button>`
      : (p.status === "sent" || p.status === "requested") && isTeam() ? `<button class="btn primary" data-act="pay-received" data-id="${p.id}">${t("mark_received")}</button>` : "";
    return `<section class="card" style="border:2px solid ${p.status === "mismatch" ? "var(--err)" : "var(--warn)"}"><div class="rowh"><h2>${esc(sch.label || t("payments"))}</h2><span class="chip ${p.status === "mismatch" ? "c-err" : "c-warn"}">${esc(p.status === "mismatch" ? t("mismatch") : t(p.status))}</span></div>
      <div class="muted">${fMoney(p.amount_cents)} · ${L() === "en" ? "Pay" : "Pagar a"} ${esc(S.project.branding_business || "Mason Pacific Remodeling")} ${L() === "en" ? "by Zelle" : "por Zelle"}${p.sent_ref ? " · #" + esc(p.sent_ref) : ""}</div>
      <div class="chips">${steps.map(([k, on]) => `<span class="chip ${on ? "c-ok" : "c-mute"}">${on ? "✓ " : ""}${t(k)}</span>`).join("")}</div>${action}</section>`;
  }

  /* --------------------------- Schedule PDF: a dated snapshot of the next two weeks */
  function printSchedule() {
    const start = today(), end = addDays(start, 13);
    const rows = visitRows().filter((r) => r.cur.visit_date >= start && r.cur.visit_date <= end).sort((a, b) => (a.cur.visit_date + (a.cur.arrive_from || "")).localeCompare(b.cur.visit_date + (b.cur.arrive_from || "")));
    const stamp = new Date().toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
    const en = L() === "en";
    const accTxt = (r) => { const a = accessState(r); return r.v.crew_status === "canceled" ? (en ? "Canceled" : "Cancelado") : a.state === "na" ? "—" : a.state === "confirmed" ? "✓ " + first(a.by) : a.state === "suggested" ? "↻ " + first(a.by) : (en ? "! Needed" : "! Falta"); };
    return `<div class="print">
      <div class="noprint" style="display:flex;gap:8px;padding:12px;position:sticky;top:0;background:var(--canvas)"><button class="btn ghost small" data-act="back">${ic("back", 18, 2)} ${en ? "Back" : "Atrás"}</button><button class="btn primary small" data-act="print">${en ? "Save as PDF / Print" : "Guardar PDF / Imprimir"}</button></div>
      <div class="sheetp">
        <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid var(--ink);padding-bottom:10px">
          <div><div style="width:28px;height:3px;background:var(--accent);margin-bottom:8px"></div><h1 style="font-size:22px">${esc(S.project.name)}</h1><div class="muted">${en ? "Two-week schedule" : "Agenda de dos semanas"} · ${esc(fDate(start, { month: "short", day: "numeric" }))} – ${esc(fDate(end, { month: "short", day: "numeric", year: "numeric" }))}</div></div>
          <div style="text-align:right;font-size:12px"><b>${esc(S.project.branding_business || "Mason Pacific Remodeling")}</b><br>${esc(t("lead"))}</div></div>
        <p class="small" style="margin:8px 0 12px">${en ? "Snapshot generated" : "Generado"} ${esc(stamp)}. ${en ? "Times can change: the live schedule in the app is always current." : "Los horarios pueden cambiar: la agenda en la app siempre está al día."}</p>
        <table class="pt"><thead><tr><th>${t("date")}</th><th>${en ? "Work" : "Trabajo"}</th><th>${en ? "Arrival" : "Llegada"}</th><th>${en ? "Until" : "Hasta"}</th><th>${t("rooms")}</th><th>${t("prep")}</th><th>${t("access")}</th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td>${esc(fDate(r.cur.visit_date))}</td><td>${esc(actLabel(r.act))}${r.act && r.act.done_by && r.act.done_by !== "crew" ? `<br><span class="small">${esc(r.act.done_by)}</span>` : ""}</td><td>${esc(fWin(r.cur.arrive_from, r.cur.arrive_to))}</td><td>${esc(fTime(r.cur.work_until))}</td><td>${esc(roomsText(r.cur.room_ids))}</td><td>${esc(recText("visit_version", r.cur.id, "prep", r.cur.prep))}${r.cur.shutoff ? `<br><b>${r.cur.shutoff === "water" ? t("water") : t("power")} ${en ? "off" : "cortada"}</b>` : ""}</td><td>${esc(accTxt(r))}</td></tr>`).join("") || `<tr><td colspan="7">${esc(t("none_scheduled"))}</td></tr>`}</tbody></table>
        ${S.D.blocks.filter((b) => b.ends_on >= start && b.starts_on <= end).length ? `<h2 style="font-size:14px;margin:14px 0 6px">${en ? "Household unavailable" : "Familia no disponible"}</h2><ul style="margin:0;padding-left:18px;font-size:13px">${S.D.blocks.filter((b) => b.ends_on >= start && b.starts_on <= end).map((b) => `<li>${esc(fDate(b.starts_on))}${b.ends_on !== b.starts_on ? " – " + esc(fDate(b.ends_on)) : ""}: ${esc(b.room_id ? roomName(b.room_id) : t("whole_house"))}${b.reason ? " · " + esc(b.reason) : ""}</li>`).join("")}</ul>` : ""}
        ${NEW_LOOK ? `<div class="pfoot"><img src="/brand/mp-logo-pdf.png" alt="Mason Pacific Remodeling" width="120"></div>` : ""}
      </div></div>`;
  }

  /* --------------------------- Daily log (project team): built from what already happened */
  function pageLog() {
    const en = L() === "en";
    const days = {};
    const add = (iso, line) => { const d = ymd(new Date(iso)); (days[d] = days[d] || []).push({ at: iso, line }); };
    S.D.messages.forEach((m) => {
      if (m.kind === "quick") add(m.created_at, `${first(m.author_email)}: ${msgText(m)}`);
      else if (m.kind === "system") add(m.created_at, msgText(m));
      else if (m.kind === "photo" || m.kind === "video") add(m.created_at, `${first(m.author_email)} ${en ? "posted" : "subió"} ${(m.attachment_ids || []).length} ${m.kind === "video" ? "video" : (en ? "photo(s)" : "foto(s)")}${m.body ? ": " + msgText(m) : ""}`);
      else if (m.kind === "approval") add(m.created_at, `${en ? "Change sent for approval" : "Cambio enviado para aprobar"}: ${m.body || ""}`);
    });
    S.D.versions.filter((v) => v.version > 1).forEach((v) => { const vis = S.D.visits.find((x) => x.id === v.visit_id); const a = vis && S.D.activities.find((x) => x.id === vis.activity_id); add(v.created_at, `${first(v.created_by)} ${en ? "changed" : "cambió"} ${actLabel(a)} → ${fDate(v.visit_date)} ${fWin(v.arrive_from, v.arrive_to)}${v.change_note ? " (" + recText("visit_version", v.id, "change_note", v.change_note) + ")" : ""}${v.agreed_by_phone ? " · " + t("by_phone") : ""}`); });
    S.D.responses.forEach((r) => add(r.created_at, `${first(r.email)} ${r.response === "confirmed" ? (en ? "confirmed access" : "confirmó acceso") : (en ? "suggested another time" : "sugirió otra hora")}`));
    S.D.approvals.forEach((a) => add(a.created_at, `${first(a.email)} ${a.decision === "approved" ? (en ? "approved" : "aprobó") : (en ? "declined" : "rechazó")}: ${a.summary}`));
    S.D.payments.forEach((p) => { if (p.sent_at) add(p.sent_at, `${first(p.sent_by)} ${en ? "marked a payment sent" : "marcó un pago enviado"} (${fMoney(p.sent_amount_cents)})`); if (p.received_at) add(p.received_at, `${first(p.received_by)} ${en ? "marked a payment received" : "marcó un pago recibido"} (${fMoney(p.received_amount_cents)})`); });
    const keys = Object.keys(days).sort().reverse().slice(0, 30);
    return `<div class="small">${en ? "Built automatically from the quick buttons, photos, schedule changes, confirmations, approvals and payments. Project team only." : "Se arma solo con los botones, fotos, cambios, confirmaciones, aprobaciones y pagos. Solo el equipo."}</div>` +
      (keys.map((d) => `<section class="card"><h2>${esc(fDate(d, { weekday: "long", month: "short", day: "numeric" }))}</h2><div class="list">${days[d].sort((a, b) => a.at.localeCompare(b.at)).map((e) => `<div class="item" style="cursor:default"><span class="small" style="min-width:64px">${esc(new Date(e.at).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" }))}</span><div class="grow">${esc(e.line)}</div></div>`).join("")}</div></section>`).join("") || `<section class="card"><div class="empty">—</div></section>`);
  }

  /* --------------------------- email typo check */
  const MAIL_DOMAINS = ["gmail.com", "hotmail.com", "yahoo.com", "outlook.com", "icloud.com", "aol.com", "live.com", "msn.com", "comcast.net", "att.net", "sbcglobal.net", "cox.net", "me.com", "ymail.com", "proton.me", "masonpacificconstruction.com"];
  function editDist(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function emailSuggest(email) {
    const at = email.lastIndexOf("@"); if (at < 1) return null;
    let dom = email.slice(at + 1);
    if (MAIL_DOMAINS.includes(dom)) return null;
    dom = dom.replace(/\.(con|cmo|ocm|vom|comm|co)$/, ".com");
    let best = null, bd = 3;
    for (const d of MAIL_DOMAINS) { const x = editDist(dom, d); if (x < bd) { bd = x; best = d; } }
    if (!best && dom !== email.slice(at + 1)) best = dom;
    return best ? email.slice(0, at + 1) + best : null;
  }
  const fWhen = (iso) => iso ? new Date(iso).toLocaleString(locale(), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

  /* --------------------------- People (owner) */
  // Project lead: add and manage subcontractors only, with the steps spelled out.
  function pageSubs() {
    const en = L() === "en", subs = S.D.members.filter((m) => m.role === "sub");
    const step = (n, txt) => `<div style="display:flex;gap:10px;align-items:flex-start"><span class="chip c-info" style="min-width:28px;justify-content:center">${n}</span><span style="line-height:1.45">${txt}</span></div>`;
    const list = subs.map((m) => { const exp = m.status === "invited" && m.invite_expires_at && new Date(m.invite_expires_at) < new Date();
      const work = S.D.activities.filter((a) => (a.sub_emails || []).includes(m.email)).map((a) => a.title);
      return `<div class="item" style="flex-wrap:wrap"><div class="grow"><span class="ttl">${esc(m.name || m.email)}</span><span class="small">${esc(m.email)} · ${m.language === "en" ? "English" : "Español"}</span>
        <span class="small" style="color:${work.length ? "var(--ink)" : "var(--warn)"};font-weight:${work.length ? 400 : 600}">${work.length ? (en ? "Linked to: " : "Ligado a: ") + esc(work.join(", ")) : "! " + (en ? "Not linked to any work yet (step 3)" : "Todavía no está ligado a ningún trabajo (paso 3)")}</span></div>
        <span class="chip ${m.status === "active" ? "c-ok" : m.status === "removed" ? "c-mute" : exp ? "c-err" : "c-warn"}">${m.status === "active" ? (en ? "Signed in" : "Ya entró") : m.status === "removed" ? t("removed") : exp ? (en ? "Expired" : "Vencido") : (en ? "Invited" : "Invitado")}</span>
        ${m.status !== "active" && m.status !== "removed" ? `<button class="btn small ghost" data-act="resend" data-email="${esc(m.email)}">${t("resend")}</button>` : ""}${m.status !== "removed" ? `<button class="btn small ghost" data-act="edit-person" data-email="${esc(m.email)}" aria-label="${esc(m.name || m.email)}">…</button>` : ""}</div>`; }).join("");
    return `<section class="card" style="gap:10px"><h2>${en ? "Add a subcontractor" : "Agregar subcontratista"}</h2>
      <div class="small" style="font-size:14px;color:var(--ink)">${en ? "Four steps. The sub can't see anything until step 3." : "Cuatro pasos. El subcontratista no ve nada hasta el paso 3."}</div>
      ${step(1, en ? "<b>Fill in their name and email</b> below and pick their language. Use the email of the person who will tap \"On the way\" and answer chat, usually the crew leader." : "<b>Escribe su nombre y correo</b> abajo y elige su idioma. Usa el correo de quien va a tocar \"En camino\" y contestar el chat, normalmente el jefe de la cuadrilla.")}
      ${step(2, en ? "<b>Tap Send invite.</b> They get an email with a Sign in button and a 6-digit code. No password." : "<b>Toca Enviar invitación.</b> Les llega un correo con botón para entrar y un código de 6 dígitos. Sin contraseña.")}
      ${step(3, en ? "<b>Link them to their work.</b> Open the work (Schedule, or the room's Scheduled work), tick their name under \"Subcontractor logins\", and tap Save. That's what lets them see it." : "<b>Lígalos a su trabajo.</b> Abre el trabajo (en Agenda o en Trabajo agendado del cuarto), marca su nombre en \"Subcontratistas\" y toca Guardar. Eso es lo que les deja verlo.")}
      ${step(4, en ? "<b>Ask them to sign in</b> from the email and add the app to their home screen. Their status here changes to \"Signed in\"." : "<b>Pídeles que entren</b> desde el correo y agreguen la app a su pantalla de inicio. Aquí su estado cambia a \"Ya entró\".")}
      <div class="grid2"><label class="f">${t("name")}<input class="in" id="pName" autocomplete="off" placeholder="${en ? "Omar (crew leader)" : "Omar (jefe de cuadrilla)"}"></label><label class="f">${t("email")}<input class="in" id="pEmail" type="email" autocomplete="off"></label></div>
      <input type="hidden" id="pRole" value="sub"><input type="checkbox" id="pMoney" hidden>
      <div class="seg" role="group" aria-label="${esc(t("language"))}"><button data-act="plang" data-l="en" aria-pressed="${(S.inviteLang || "es-MX-SON") === "en"}">English</button><button data-act="plang" data-l="es-MX-SON" aria-pressed="${(S.inviteLang || "es-MX-SON") === "es-MX-SON"}">Español</button></div>
      <button class="btn primary" data-act="invite">${en ? "Send invite" : "Enviar invitación"}</button>
      <details class="small"><summary style="font-size:14px;font-weight:600;color:var(--ink)">${en ? "What the subcontractor can see and do" : "Qué puede ver y hacer el subcontratista"}</summary>
        <div style="line-height:1.5;margin-top:8px">${en ? "<b>Can:</b> see only the work you link them to: dates, arrival window, the room, prep notes and the finish chosen. Tap On the way, Running late, Arrived and Done for today (the family sees it). Add photos to their visits. Chat with you, Marc and Mario in a private crew chat, translated. See punch items you assign to them.<br><b>Can't:</b> see money, the family's chat, the Job board, other trades' work, the family's schedule or their requests. They can't approve or change anything." : "<b>Puede:</b> ver solo el trabajo al que lo ligues: fechas, horario de llegada, el cuarto, la preparación y el acabado elegido. Tocar En camino, Voy tarde, Ya llegamos y Terminamos por hoy (la familia lo ve). Subir fotos de sus visitas. Hablar contigo, Marc y Mario en un chat privado del equipo, con traducción. Ver los pendientes que le asignes.<br><b>No puede:</b> ver dinero, el chat de la familia, el Pizarrón, el trabajo de otros, la agenda de la familia ni sus pedidos. No puede aprobar ni cambiar nada."}</div></details>
      <details class="small"><summary style="font-size:14px;font-weight:600;color:var(--ink)">${en ? "What you can do as project lead" : "Qué puedes hacer como encargado"}</summary>
        <div style="line-height:1.5;margin-top:8px">${en ? "Add subcontractors, resend their invite, fix a typo in their email before they sign in, and remove them (that ends their access right away; their messages and photos stay on record). Link or unlink them on any work. Marc gets an email each time you add or remove someone. To add anyone else (family, admins), ask Marc." : "Agregar subcontratistas, reenviar su invitación, corregir su correo antes de que entren y quitarlos (se les corta el acceso de inmediato; sus mensajes y fotos quedan guardados). Ligarlos o desligarlos de cualquier trabajo. A Marc le llega un correo cada vez que agregas o quitas a alguien. Para agregar a otra persona (familia, administradores), pídeselo a Marc."}</div></details></section>
      <section class="card"><h2>${en ? "Your subcontractors" : "Tus subcontratistas"}</h2><div class="list">${list || `<div class="empty">${en ? "None yet." : "Ninguno todavía."}</div>`}</div></section>`;
  }
  function pagePeople() {
    if (S.role === "lead") return leadSubs() ? pageSubs() : `<section class="card"><span class="muted">${L() === "en" ? "Only the owner adds people to this project." : "Solo el dueño agrega personas a este proyecto."}</span></section>`;
    if (!isOwner()) return `<section class="card"><div class="empty">${t("owner_only")}</div></section>`;
    const roles = ["decision", "lead", "admin", "sub", "viewer"];
    const people = S.D.members.map((m) => {
      const exp = m.status === "invited" && m.invite_expires_at && new Date(m.invite_expires_at) < new Date();
      return `<div class="item"><div class="grow"><span class="ttl">${esc(m.name || m.email)}</span><span class="small">${esc(t(m.role))} · ${m.language === "en" ? "English" : "Español"} · ${esc(m.email)}${m.sees_money || ["owner", "admin", "lead"].includes(m.role) ? "" : " · no $"}</span>${m.status === "invited" && m.invited_at ? `<span class="small">${L() === "en" ? "Invite emailed" : "Invitación enviada"} ${esc(fWhen(m.invited_at))}</span>` : ""}</div>
        ${m.role === "owner" ? `<span class="chip c-ok">${t("owner")}</span>` : `<span class="chip ${m.status === "active" ? "c-ok" : exp ? "c-err" : "c-warn"}">${exp ? (L() === "en" ? "Expired" : "Vencido") : t(m.status)}</span>
        ${m.status !== "active" ? `<button class="btn small ghost" data-act="resend" data-email="${esc(m.email)}">${t("resend")}</button>` : ""}<button class="btn small ghost" data-act="edit-person" data-email="${esc(m.email)}" aria-label="${esc(m.name)}">…</button>`}</div>`;
    }).join("");
    return `<section class="card"><h2>${L() === "en" ? "Add a person" : "Agregar persona"}</h2>
      <div class="grid2"><label class="f">${t("name")}<input class="in" id="pName" autocomplete="off"></label><label class="f">${t("email")}<input class="in" id="pEmail" type="email" autocomplete="off"></label></div>
      <label class="f">${t("role")}<select class="in" id="pRole">${roles.map((r) => `<option value="${r}">${esc(t(r))}</option>`).join("")}</select></label>
      <div class="rowh" style="align-items:center"><div class="seg" role="group" aria-label="${esc(t("language"))}"><button data-act="plang" data-l="en" aria-pressed="${(S.inviteLang || "en") === "en"}">English</button><button data-act="plang" data-l="es-MX-SON" aria-pressed="${S.inviteLang === "es-MX-SON"}">Español</button></div>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px">${t("sees_money")}<input type="checkbox" id="pMoney" checked style="width:20px;height:20px;accent-color:var(--primary)"></label></div>
      <button class="btn primary" data-act="invite">${t("invite")}</button>
      <div class="small">${L() === "en" ? "They get an email with a sign-in button, an emailed code, and home-screen steps for iPhone and Android. Invites expire after 7 days." : "Les llega un correo con botón para entrar, código por correo y pasos para la pantalla de inicio."}</div></section>
      <section class="card"><div class="list">${people}</div></section>`;
  }

  /* ------------------------------------------------------------------ pop-ups (X in the top-right corner) */
  let modalDirty = false;
  // Full-screen photo viewer inside the app. Closes only with the X (top right) or the Back key; arrows or swipe move between photos.
  function openViewer(el) {
    const box = el.closest(".thumbs, .bubble, .card, .sheet, main") || document;
    const list = [...box.querySelectorAll('[data-act="view-photo"]')].map((x) => x.dataset.id).filter((v, i, a) => v && a.indexOf(v) === i);
    let i = Math.max(0, list.indexOf(el.dataset.id));
    document.getElementById("viewer")?.remove();
    const v = document.createElement("div");
    v.id = "viewer"; v.className = "viewer"; v.setAttribute("role", "dialog"); v.setAttribute("aria-modal", "true"); v.setAttribute("aria-label", L() === "en" ? "Photo" : "Foto");
    v.innerHTML = `<button class="vx" data-vx aria-label="${esc(t("close"))}">${ic("x", 26, 2.4)}</button>
      <img class="vimg" alt="">
      ${list.length > 1 ? `<button class="vnav vprev" aria-label="${L() === "en" ? "Previous photo" : "Foto anterior"}">‹</button><button class="vnav vnext" aria-label="${L() === "en" ? "Next photo" : "Foto siguiente"}">›</button><div class="vcount"></div>` : ""}`;
    document.body.appendChild(v); document.body.style.overflow = "hidden";
    const img = v.querySelector(".vimg");
    const show = () => { img.src = fileUrl(list[i]); const c = v.querySelector(".vcount"); if (c) c.textContent = `${i + 1} / ${list.length}`; };
    const move = (d) => { if (list.length > 1) { i = (i + d + list.length) % list.length; show(); } };
    const close = () => { v.remove(); document.body.style.overflow = ""; document.removeEventListener("keydown", key); };
    const key = (e) => { if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") move(-1); else if (e.key === "ArrowRight") move(1); };
    document.addEventListener("keydown", key);
    v.querySelector("[data-vx]").onclick = close;
    v.querySelector(".vprev")?.addEventListener("click", () => move(-1));
    v.querySelector(".vnext")?.addEventListener("click", () => move(1));
    let sx = null;
    img.addEventListener("touchstart", (e) => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    img.addEventListener("touchend", (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) move(dx < 0 ? 1 : -1); sx = null; });
    show(); v.querySelector("[data-vx]").focus();
  }
  function openModal(title, html, onReady) {
    closeModal(true);
    const m = document.createElement("div");
    m.className = "modal"; m.id = "modal";
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="iconbtn" data-x aria-label="${esc(t("close"))}">${ic("x", 22, 2)}</button></header><div class="body">${html}</div></div>`;
    document.body.appendChild(m);
    modalDirty = false;
    m.querySelectorAll("input,select,textarea").forEach((el) => el.addEventListener("input", () => (modalDirty = true)));
    m.querySelector("[data-x]").onclick = () => closeModal();
    document.body.style.overflow = "hidden";
    if (onReady) onReady(m);
    // Text boxes wrap and grow as you type (2026-12-19, Marc): see everything you're writing. One-line boxes skip Enter.
    const growTa = (ta) => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight + 2, Math.round(window.innerHeight * 0.5)) + "px"; };
    m.querySelectorAll("textarea").forEach((ta) => requestAnimationFrame(() => growTa(ta)));
    m.addEventListener("input", (e) => { if (e.target.tagName === "TEXTAREA") growTa(e.target); });
    m.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing && e.target.classList && e.target.classList.contains("oneline")) e.preventDefault(); });
    m.querySelectorAll("[data-act]").forEach((b) => { if (!b.onclick) b.onclick = (e) => { e.preventDefault(); act(b.dataset.act, b); }; }); // photo buttons inside pop-ups
    const f = m.querySelector("input,select,textarea,button:not([data-x])"); if (f) setTimeout(() => f.focus(), 30);
    return m;
  }
  function closeModal(force) {
    const m = document.getElementById("modal"); if (!m) return;
    if (!force && modalDirty) {
      const bar = m.querySelector(".discard");
      if (!bar) {
        const d = document.createElement("div"); d.className = "card discard"; d.style.cssText = "background:var(--warnbg);border-color:var(--warnbg)";
        d.innerHTML = `<b style="color:var(--warn)">${t("discard_q")}</b><div class="row"><button class="btn small red" data-d="y">${t("discard")}</button><button class="btn small ghost" data-d="n">${t("keep_editing")}</button></div>`;
        m.querySelector(".body").prepend(d);
        d.querySelector('[data-d="y"]').onclick = () => closeModal(true);
        d.querySelector('[data-d="n"]').onclick = () => d.remove();
      }
      return;
    }
    m.remove(); document.body.style.overflow = ""; modalDirty = false;
  }
  const val = (m, id) => { const el = m.querySelector("#" + id); return el ? el.value.trim() : ""; };
  async function saving(btn, fn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = "…";
    try { await fn(); closeModal(true); toast(t("saved")); await loadAll(); return true; }
    catch (e) { console.warn(e); btn.disabled = false; btn.textContent = old; toast(e.message && e.message.length < 120 ? e.message : t("not_saved")); return false; }
  }
  const roomPicker = (sel) => `<div class="chips">${S.D.rooms.map((r) => `<button type="button" class="pill" data-room="${r.id}" aria-pressed="${(sel || []).includes(r.id)}">${esc(r.name)}</button>`).join("") || `<span class="small">${L() === "en" ? "Add rooms first (Rooms tab)." : "Primero agrega cuartos."}</span>`}</div>`;
  const pickedRooms = (m) => [...m.querySelectorAll("[data-room][aria-pressed=true]")].map((b) => b.dataset.room);
  // Pick photos from the phone (camera or library) or the computer.
  function pickFiles(accept, multiple) {
    return new Promise((res) => { const i = document.createElement("input"); i.type = "file"; i.accept = accept || "image/*"; i.multiple = !!multiple; i.style.display = "none"; document.body.appendChild(i);
      i.onchange = () => { const f = [...i.files]; i.remove(); res(f); }; i.click(); });
  }
  const isPhoto = (f) => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name || "");
  async function uploadPhotos(files, parentKind, parentId, extra) {
    const ids = [];
    for (const f of files.slice(0, 10)) {
      const video = /^video\//.test(f.type), pdf = /pdf/.test(f.type);
      if (!video && !pdf && !isPhoto(f)) { toast(L() === "en" ? "That file type isn't supported." : "Ese tipo de archivo no se puede subir."); continue; }
      const blob = video || pdf ? f : await shrink(f);
      const a = await uploadBlob(blob, Object.assign({ name: f.name || "photo.jpg", kind: video ? "video" : pdf ? "pdf" : "photo", client_id: uid(), parent_kind: parentKind, parent_id: parentId }, extra || {}));
      ids.push(a.id);
    }
    return ids;
  }
  const photosOf = (kind, id) => S.D.attachments.filter((a) => a.parent_kind === kind && a.parent_id === id && (a.kind === "photo" || a.kind === "video"));
  const thumbs = (list, alt) => `<div class="thumbs">${list.map((p) => p.kind === "video" ? `<video src="${fileUrl(p.id)}#t=0.1" controls preload="metadata" playsinline></video>` : `<img src="${fileUrl(p.id)}" alt="${esc(p.caption || alt || "")}" loading="lazy" data-act="view-photo" data-id="${p.id}">`).join("") || `<div class="empty">${L() === "en" ? "No photos yet." : "Todavía no hay fotos."}</div>`}</div>`;
  const photoCard = (kind, id, title) => `<section class="card"><div class="rowh"><h2>${esc(title || (L() === "en" ? "Photos" : "Fotos"))}</h2>${S.role !== "viewer" ? `<button class="btn small ghost" data-act="add-photo" data-pk="${kind}" data-id="${id}">+ ${t("photo")}</button>` : ""}</div>${thumbs(photosOf(kind, id))}</section>`;
  function bindPills(m) { m.querySelectorAll("[data-room],[data-work]").forEach((b) => (b.onclick = () => { b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); modalDirty = true; })); }

  // Remove a room made by mistake (2026-12-19, Marc): archived, never deleted. Shows what's tied to it first.
  function modalRoomRemove(r) {
    const en = L() === "en";
    const acts = (S.D.activities || []).filter((a) => !a.archived_at && (a.room_ids || []).includes(r.id));
    const items = (S.D.roomItems || []).filter((x) => x.room_id === r.id && !x.archived_at);
    const sels = (S.D.selections || []).filter((x) => x.room_id === r.id && !x.archived_at);
    const tied = [acts.length ? (en ? `${acts.length} scheduled work` : `${acts.length} trabajo(s) agendado(s)`) : "", items.length ? (en ? `${items.length} item${items.length === 1 ? "" : "s"} on its list` : `${items.length} cosa(s) en su lista`) : "", sels.length ? (en ? `${sels.length} finish decision${sels.length === 1 ? "" : "s"}` : `${sels.length} decisión(es)`) : ""].filter(Boolean);
    openModal(en ? `Remove ${r.name}?` : `¿Quitar ${r.name}?`, `<span>${tied.length ? (en ? `Tied to this room: ${tied.join(", ")}. Those stay as they are; they just won't show this room anymore.` : `Ligado a este cuarto: ${tied.join(", ")}. Eso se queda igual.`) : (en ? "Nothing is tied to this room." : "No hay nada ligado a este cuarto.")}</span>
      <span class="small">${en ? "It comes off the Rooms list for everyone. Nothing is deleted; it stays in the history." : "Sale de la lista de cuartos. No se borra nada."}</span>
      <button class="btn primary" id="rRmY">${en ? "Remove the room" : "Quitar el cuarto"}</button>`, (m) => {
      m.querySelector("#rRmY").onclick = (e) => saving(e.target, async () => {
        const res = await sb.from("rooms").update({ archived_at: new Date().toISOString() }).eq("id", r.id); if (res.error) throw res.error;
        closeModal(true); toast("✓ " + (en ? `${r.name} removed` : `${r.name} quitado`)); go("rooms"); loadAll();
      });
    });
  }
  function modalRoom(r) {
    r = r || {};
    let type = r.type || "other"; // a new room starts as "Other" (was Bathroom, which gave custom rooms a tub)
    const html = `<div class="tiles">${Object.keys(ROOM_TYPES).map((k) => `<button type="button" class="tile" data-type="${k}" aria-pressed="${k === type}">${roomIcon(k)}${esc({ en: { kitchen: "Kitchen", bathroom: "Bathroom", bedroom: "Bedroom", living: "Living", hallway: "Hallway", stairs: "Stairs", laundry: "Laundry", exterior: "Exterior", yard: "Yard / patio", other: "Other" }, "es-MX-SON": { kitchen: "Cocina", bathroom: "Baño", bedroom: "Recámara", living: "Sala", hallway: "Pasillo", stairs: "Escaleras", laundry: "Lavandería", exterior: "Exterior", yard: "Patio / jardín", other: "Otro" } }[L()][k])}</button>`).join("")}</div>
      <label class="f">${t("room_name")}<input class="in" id="rName" value="${esc(r.name || "")}"></label>
      <div class="f" style="font-size:13px;font-weight:600">${t("work_in_room")}</div><div class="chips">${WORK.map((w) => `<button type="button" class="pill" data-work="${w}" aria-pressed="${(r.work_types || []).includes(w)}">${esc(workLabel(w))}</button>`).join("")}</div>
      <section class="card" style="padding:4px 14px;gap:0">${[["daily_use", "used_daily", r.id ? r.daily_use : true], ["must_empty", "must_empty", r.must_empty], ["only_bathroom", "only_bath", r.only_bathroom], ["sleepers", "sleepers", r.sleepers]].map(([k, l, v]) => `<label class="check">${t(l)}<input type="checkbox" id="c_${k}" ${v ? "checked" : ""}></label>`).join("")}</section>
      <div class="small" style="background:var(--sel);color:var(--primary);padding:10px 12px;border-radius:12px">${L() === "en" ? "These settings power the auto flags: work order, cure times, water shutoffs and the family's prep tasks." : "Estos datos activan los avisos automáticos."}</div>
      <button class="btn primary" id="save">${t("save")}</button>
      ${r.id && (isTeam() || canDecide()) ? `<button class="btn ghost" id="rRm">${L() === "en" ? "Remove this room" : "Quitar este cuarto"}</button><span class="small">${L() === "en" ? "Made it by mistake? Removing takes it off the job. Nothing is deleted; it stays in the history." : "¿Fue un error? Se quita de la obra; queda en el historial."}</span>` : ""}`;
    openModal(r.id ? r.name : t("add_room"), html, (m) => {
      const rm = m.querySelector("#rRm"); if (rm) rm.onclick = () => modalRoomRemove(r);
      bindPills(m);
      m.querySelectorAll("[data-type]").forEach((b) => (b.onclick = () => { type = b.dataset.type; m.querySelectorAll("[data-type]").forEach((x) => x.setAttribute("aria-pressed", x === b)); modalDirty = true; }));
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const row = { project_id: S.project.id, name: val(m, "rName") || "Room", type, work_types: [...m.querySelectorAll("[data-work][aria-pressed=true]")].map((b) => b.dataset.work),
          daily_use: m.querySelector("#c_daily_use").checked, must_empty: m.querySelector("#c_must_empty").checked, only_bathroom: m.querySelector("#c_only_bathroom").checked, sleepers: m.querySelector("#c_sleepers").checked };
        const res = r.id ? await sb.from("rooms").update(row).eq("id", r.id) : await sb.from("rooms").insert(row);
        if (res.error) throw res.error;
      });
    });
  }

  const TRADES = ["paint", "flooring", "lighting", "fixtures", "tile", "drywall", "plumbing", "electrical", "demo", "other"];
  // Which household-impact questions make sense for each trade (the rest stay hidden, their saved values untouched).
  const IMPACT = {
    dust: ["paint", "flooring", "tile", "drywall", "demo", "other"],
    fumes: ["paint", "flooring", "tile", "other"],
    insp: ["electrical", "lighting", "plumbing", "demo", "other"],
    cure: ["paint", "flooring", "tile", "drywall", "other"],
  };
  // "What's included" counts, so the family sees exactly what they're getting.
  const SCOPE = {
    electrical: [["lights", "Lights", "Luces"], ["switches", "Switches", "Apagadores"], ["outlets", "Outlets", "Contactos"], ["fans", "Ceiling fans", "Abanicos de techo"]],
  };
  SCOPE.lighting = SCOPE.electrical;
  function scopeText(a) {
    const list = SCOPE[a && a.trade], it = (a && a.scope_items) || {}, en = L() === "en";
    if (!list) return "";
    const parts = list.filter(([k]) => Number(it[k]) > 0).map(([k, e, sp]) => `${Number(it[k])} ${(en ? e : sp).toLowerCase()}`);
    if (it.other) parts.push(String(it.other));
    return parts.join(" · ");
  }
  function modalActivity(a, onCreated) {
    a = a || {};
    const editing = !!a.id;
    if (editing && !isTeam()) return modalActivityView(a);
    const v = editing ? S.D.visits.find((x) => x.activity_id === a.id) : null;
    const html = `<label class="f">${t("title")}<textarea class="in grow oneline" id="aTitle" rows="1" placeholder="${L() === "en" ? "Downstairs painting" : "Pintura de abajo"}">${esc(a.title || "")}</textarea></label>
      <div class="grid2"><label class="f">${t("trade")}<select class="in" id="aTrade">${TRADES.map((x) => `<option value="${x}" ${a.trade === x ? "selected" : ""}>${esc(workLabel(x))}</option>`).join("")}</select></label>
      <label class="f">${t("done_by")}<input class="in" id="aBy" value="${esc(a.done_by && a.done_by !== "crew" ? a.done_by : "")}" placeholder="${L() === "en" ? "Project lead's crew" : "Equipo del encargado"}"></label></div>
      <div class="f" style="font-size:13px;font-weight:600">${t("rooms")}</div>${roomPicker(a.room_ids)}
      ${S.D.members.some((p) => p.role === "sub" && p.status !== "removed") ? `<div class="f" style="font-size:13px;font-weight:600">${L() === "en" ? "Subcontractor logins (they see only this work)" : "Subcontratistas (solo ven este trabajo)"}</div>
        <section class="card" style="padding:4px 14px;gap:0">${S.D.members.filter((p) => p.role === "sub" && p.status !== "removed").map((p) => `<label class="check">${esc(p.name || p.email)}<input type="checkbox" class="aSub" value="${esc(p.email)}" ${(a.sub_emails || []).includes(p.email) ? "checked" : ""}></label>`).join("")}</section>
        ${editing && (a.sub_emails || []).length ? `<button class="btn ghost small" data-act="open-thread" data-kind="crew" data-ref="${a.id}" style="align-self:flex-start">${L() === "en" ? "Crew chat with the sub" : "Chat con el subcontratista"}</button>` : ""}` : ""}
      <div class="grid2"><label class="f">${t("start")}<input class="in" type="date" id="aStart" value="${esc(a.start_date || today())}"></label><label class="f">${t("end")}<input class="in" type="date" id="aEnd" value="${esc(a.end_date || today())}"></label></div>
      <label class="f">${t("status")}<select class="in" id="aStatus">${["tentative", "confirmed", "in_progress", "waiting", "complete"].map((s) => `<option value="${s}" ${(a.status || "tentative") === s ? "selected" : ""}>${esc(t(s))}</option>`).join("")}</select></label>
      ${editing ? `<label class="f">${L() === "en" ? "Progress" : "Avance"} (%)<input class="in" type="number" min="0" max="100" step="10" id="aProg" value="${a.progress || 0}"></label>` : ""}
      <section class="card" id="aScope" style="gap:8px"><h2>${L() === "en" ? "What's included" : "Qué incluye"}</h2>
        <div class="grid2">${(SCOPE.electrical).map(([k, e, sp]) => `<label class="f">${L() === "en" ? e : sp}<input class="in sc" type="number" min="0" inputmode="numeric" data-k="${k}" value="${esc(String(((a.scope_items || {})[k]) || ""))}" placeholder="0"></label>`).join("")}</div>
        <label class="f">${L() === "en" ? "Other (optional)" : "Otro (opcional)"}<textarea class="in grow" id="aScOther" rows="3" placeholder="${L() === "en" ? "1 dimmer, new breaker" : "1 dimmer, breaker nuevo"}">${esc((a.scope_items || {}).other || "")}</textarea></label>
        <div class="small">${L() === "en" ? "The family sees this list so they know exactly what's being done." : "La familia ve esta lista para que sepan exactamente qué se hace."}</div></section>
      <section class="card" style="padding:4px 14px;gap:0" id="aImpact">
        <label class="check" data-imp="dust">${L() === "en" ? "Dusty (sanding, drywall, tile cutting)" : "Hace polvo"}<input type="checkbox" id="aDust" ${a.dust ? "checked" : ""}></label>
        <label class="check" data-imp="fumes">${L() === "en" ? "Strong smell" : "Olor fuerte"}<input type="checkbox" id="aFumes" ${a.fumes ? "checked" : ""}></label>
        <label class="check" data-imp="insp">${L() === "en" ? "Needs inspection" : "Necesita inspección"}<input type="checkbox" id="aInsp" ${a.needs_inspection ? "checked" : ""}></label>
        ${a.needs_inspection ? `<label class="check" data-imp="insp">${L() === "en" ? "Inspection passed" : "Pasó la inspección"}<input type="checkbox" id="aPassed" ${a.inspection_passed_at ? "checked" : ""}></label>` : ""}</section>
      <div class="grid2"><label class="f" data-imp="cure">${L() === "en" ? "Cure time (hours)" : "Secado (horas)"}<input class="in" type="number" min="0" id="aCure" value="${a.cure_hours || 0}"></label>
        <label class="f">${L() === "en" ? "Material" : "Material"}<select class="in" id="aMat"><option value="">${t("none")}</option><option value="ordered" ${a.material_status === "ordered" ? "selected" : ""}>${L() === "en" ? "Ordered" : "Pedido"}</option><option value="received" ${a.material_status === "received" ? "selected" : ""}>${L() === "en" ? "Received" : "Llegó"}</option></select></label></div>
      ${!editing ? `${dhHtml()}${crewPickHtml([])}${forFamilyHtml()}` : v ? `<button class="btn ghost" data-go-visit="${v.id}">${L() === "en" ? "Open crew visit" : "Abrir visita"}</button>` : ""}
      <button class="btn primary" id="save">${!editing && jcOn() ? (L() === "en" ? "Save and notify the crew" : "Guardar y avisar al equipo") : t("save")}</button>${editing && isTeam() ? (() => { const left = workDaysLeft(a); return (a.end_date || a.start_date) >= today() ? `<button class="btn ghost" id="aDays">${L() === "en" ? "Hours and crew for each day" : "Horario y equipo de cada día"}</button><span class="small">${L() === "en" ? "Days without a crew time don't show On the way, Arrived or Done for today until you set them." : "Los días sin horario no muestran En camino, Llegamos ni Terminamos hoy."}</span>` : ""; })() : ""}${editing && isTeam() ? `<button class="btn ghost" id="aRm">${L() === "en" ? "Remove this work" : "Quitar este trabajo"}</button><span class="small">${L() === "en" ? "Made it twice or by mistake? Removing takes it off the schedule. Nothing is deleted." : "¿Lo hiciste doble o por error? Quitarlo lo saca de la agenda. No se borra nada."}</span>` : ""}${editing && isTeam() && moneyReady() ? `<button class="btn ghost" id="aMoney">🔒 ${L() === "en" ? "Money & materials for this work" : "Dinero y materiales de este trabajo"} · ${fMoney(workMoney(a).A)} / ${fMoney(workMoney(a).B)}</button>` : ""}`;
    openModal(editing ? a.title : t("add_activity").replace("+ ", ""), html, (m) => {
      bindPills(m);
      const arm = m.querySelector("#aRm"); if (arm) arm.onclick = () => modalWorkRemove(a);
      const ady = m.querySelector("#aDays"); if (ady) ady.onclick = () => { closeModal(true); modalWorkHours(a); };
      let dh = null;
      if (!editing) {
        dh = mountDH(m, { range: () => [val(m, "aStart"), val(m, "aEnd")], onChange: () => crewPickNotes(m, dh.rows) });
        ["aStart", "aEnd"].forEach((k) => m.querySelector("#" + k).addEventListener("change", () => { if (k === "aStart" && val(m, "aEnd") < val(m, "aStart")) m.querySelector("#aEnd").value = val(m, "aStart"); dh.redraw(); crewPickNotes(m, dh.rows); }));
        crewPickNotes(m, dh.rows);
        if (jcOn() && !S.jc) loadJobCrew().then(() => { const box = m.querySelector("#cpBox") || [...m.querySelectorAll("section.card h2")].map((h) => h.closest("section")).find((x) => x && /Crew on this work|Equipo en este trabajo/.test(x.textContent)); if (box) { box.outerHTML = crewPickHtml([]); crewPickNotes(m, dh.rows); } }).catch(() => {});
      }
      const am = m.querySelector("#aMoney"); if (am) am.onclick = () => { closeModal(true); modalWorkMoney(a); };
      const fit = () => { const tr = val(m, "aTrade");
        m.querySelectorAll("[data-imp]").forEach((el) => { el.style.display = IMPACT[el.dataset.imp].includes(tr) ? "" : "none"; });
        m.querySelector("#aScope").style.display = SCOPE[tr] ? "" : "none";
        const box = m.querySelector("#aImpact"); box.style.display = [...box.querySelectorAll("[data-imp]")].some((el) => el.style.display !== "none") ? "" : "none"; };
      m.querySelector("#aTrade").addEventListener("change", fit); fit();
      const gv = m.querySelector("[data-go-visit]"); if (gv) gv.onclick = () => { closeModal(true); go("visit/" + gv.dataset.goVisit); };
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const row = { project_id: S.project.id, title: val(m, "aTitle") || workLabel(val(m, "aTrade")), trade: val(m, "aTrade"), done_by: val(m, "aBy") || "crew", room_ids: pickedRooms(m),
          start_date: val(m, "aStart"), end_date: val(m, "aEnd") < val(m, "aStart") ? val(m, "aStart") : val(m, "aEnd"), status: val(m, "aStatus"),
          dust: m.querySelector("#aDust").checked, fumes: m.querySelector("#aFumes").checked, needs_inspection: m.querySelector("#aInsp").checked,
          cure_hours: Number(val(m, "aCure")) || 0, material_status: val(m, "aMat") || null };
        if (m.querySelector(".aSub")) row.sub_emails = [...m.querySelectorAll(".aSub:checked")].map((c) => c.value);
        if (SCOPE[row.trade]) { const si = {}; m.querySelectorAll(".sc").forEach((el) => { const n = parseInt(el.value, 10); if (n > 0) si[el.dataset.k] = n; }); if (val(m, "aScOther")) si.other = val(m, "aScOther"); row.scope_items = si; }
        const save = async (fn) => { let r = await fn(row); if (r.error && /scope_items|sub_emails/.test(r.error.message || "")) { delete row.scope_items; delete row.sub_emails; r = await fn(row); } return r; }; // before the database update
        if (editing) {
          row.progress = Math.max(0, Math.min(100, Number(val(m, "aProg")) || 0));
          if (row.status === "complete") row.progress = 100;
          const passed = m.querySelector("#aPassed");
          if (passed) row.inspection_passed_at = passed.checked ? (a.inspection_passed_at || new Date().toISOString()) : null;
          const r = await save((x) => sb.from("activities").update(x).eq("id", a.id)); if (r.error) throw r.error;
          return;
        }
        const rows = dh.rows(), live = rows.filter((x) => x.mode !== "off");
        for (const x of live) if (!x.from || (x.to && x.to <= x.from)) throw new Error(L() === "en" ? `Check the hours on ${fDate(x.d)}: the end has to be after the start.` : `Revisa el horario del ${fDate(x.d)}.`);
        const r = await save((x) => sb.from("activities").insert(x).select().single()); if (r.error) throw r.error;
        if (onCreated) await onCreated(r.data.id);
        const made = [];
        for (const x of live) {
          const vr = await sb.from("visits").insert({ project_id: S.project.id, activity_id: r.data.id }).select().single(); if (vr.error) throw vr.error;
          const p = await sb.rpc("publish_visit_version", { p_visit: vr.data.id, p_date: x.d, p_from: x.from, p_to: null, p_until: x.to || null, p_rooms: row.room_ids, p_prep: val(m, "vPrep") || null, p_shutoff: val(m, "vShut") || null, p_needs_access: m.querySelector("#vAccess").checked, p_note: null, p_by_phone: false });
          if (p.error) throw p.error;
          if (val(m, "vPrep")) await translateNow({ visit_id: vr.data.id, version: p.data });
          made.push(Object.assign({}, x, { visit: vr.data.id }));
        }
        await syncShifts(r.data.id, made, pickedCrew(m));
        loadJobCrew().catch(() => {});
        notify("schedule_new", r.data.id);
      });
    });
  }
  /* ------------------------------------------------------------------ Hours each day + crew on scheduled work (2026-12-30)
     Marc: "add work and have a start date and end date and the hours on each day; if different, different hours for each day,
     or same as the day before, or same as standard job hours" and "select the people assigned… notifications… a way for them
     to confirm or say they can't work". One sheet makes the family's crew days (visits) and each person's shifts. */
  const jobStd = () => { const s = (S.project && S.project.settings) || {}; return [(s.day_start || "07:00").slice(0, 5), (s.day_end || "15:30").slice(0, 5)]; };
  const crewHrs = (cur) => (cur && cur.work_until ? `${fTime(cur.arrive_from)} – ${fTime(cur.work_until)}` : fWin(cur && cur.arrive_from, cur && cur.arrive_to));
  const jcOn = () => (S.co === "owner" || S.co === "office") && ["owner", "admin"].includes(S.role) && !isFamily();
  async function loadJobCrew() {
    if (!S.project || !jcOn()) { S.jc = null; return; }
    const P = S.project.id;
    const [w, sh, wd] = await Promise.all([
      sb.from("workers").select("id,name,language,status").eq("status", "active").order("name"),
      sb.from("shifts").select("*").eq("project_id", P).gte("day", addDays(today(), -14)).is("archived_at", null),
      sb.from("worker_days").select("worker_id,day,mark,note").gte("day", today()).neq("mark", "none"),
    ]);
    if (w.error) { S.jc = { missing: true }; return; }
    const ids = (sh.data || []).map((x) => x.id);
    const pp = ids.length ? await sb.from("shift_people").select("*").in("shift_id", ids) : { data: [] };
    if (!S.project || S.project.id !== P) return;
    S.jc = { workers: w.data || [], shifts: sh.error ? [] : sh.data || [], people: pp.data || [], days: wd.error ? [] : wd.data || [], shiftsOk: !sh.error };
  }
  const jcShiftOf = (vid) => ((S.jc && S.jc.shifts) || []).find((s) => s.visit_id === vid && s.status === "open");
  const jcPeopleOf = (sid) => ((S.jc && S.jc.people) || []).filter((p) => p.shift_id === sid && p.status !== "removed");
  const jcWorker = (id) => ((S.jc && S.jc.workers) || []).find((w) => w.id === id) || { name: "?" };
  // Crew answers on the schedule (team only): ✓ Luis · Carlos waiting · ✕ Eddie can't.
  function jcChips(vid) {
    if (!S.jc || S.jc.missing) return "";
    const s = jcShiftOf(vid); if (!s) return "";
    const ppl = jcPeopleOf(s.id); if (!ppl.length) return "";
    const en = L() === "en", fn = (id) => esc(jcWorker(id).name.split(" ")[0]);
    const no = ppl.filter((p) => p.status === "declined").length, yes = ppl.filter((p) => ["accepted", "assigned", "claimed"].includes(p.status)).length;
    return `<span class="crewchips">${ppl.map((p) => p.status === "declined" ? `<span class="chip c-err">✕ ${fn(p.worker_id)} ${en ? "can't" : "no puede"}</span>` : p.status === "offered" ? `<span class="chip c-mute">${fn(p.worker_id)} · ${en ? "waiting" : "esperando"}</span>` : `<span class="chip c-ok">✓ ${fn(p.worker_id)}</span>`).join("")}</span>${no ? `<span class="small warnline">⚠ ${yes} ${en ? "of" : "de"} ${ppl.length} ${en ? "crew · find someone" : "del equipo · busca a alguien"}</span>` : ""}`;
  }

  // The editor: one row per day between the dates (Sundays skipped; Saturdays optional). Each day: Standard hours, Same as the
  // day before, Custom or No crew. Typing a time makes that day Custom. Days that already exist can be removed ("No crew").
  function dhHtml() {
    const en = L() === "en", [a, b] = jobStd();
    return `<section class="card dh" id="dhBox"><div class="row" style="justify-content:space-between;align-items:baseline;gap:8px"><h2 style="margin:0">${en ? "Hours each day" : "Horario de cada día"}</h2>
        <button class="linkbtn small" type="button" id="dhStdBtn">${en ? "Standard" : "Normal"} <b id="dhStdTxt">${esc(fTime(a))}–${esc(fTime(b))}</b> · ${en ? "Change" : "Cambiar"}</button></div>
      <div id="dhStdEdit" hidden><div class="grid2"><label class="f">${en ? "Standard start" : "Entrada normal"}<input class="in" type="time" id="dhSA" value="${a}"></label><label class="f">${en ? "Standard end" : "Salida normal"}<input class="in" type="time" id="dhSB" value="${b}"></label></div>
        <button class="btn ghost small" type="button" id="dhStdSave">${en ? "Save as this job's standard hours" : "Guardar como horario normal de la obra"}</button></div>
      <label class="check" style="border:0;padding:0">${en ? "Include Saturdays" : "Incluir sábados"}<input type="checkbox" id="dhSat" checked></label>
      <div id="dhRows"></div>
      <span class="small">${en ? "Pick Standard, Same as the day before, Custom or No crew for each day." : "Escoge Normal, Igual que el día anterior, Otro horario o Sin equipo para cada día."}</span></section>`;
  }
  function mountDH(m, o) {
    // o.range() -> [start, end]; o.existing: { "YYYY-MM-DD": { from, to, visit } }; o.fromDay: first day shown
    const en = L() === "en", st = { mode: {}, t: {} }, ex = o.existing || {};
    const box = m.querySelector("#dhRows");
    const days = () => {
      const [a0, b0] = o.range(); const a = o.fromDay && o.fromDay > a0 ? o.fromDay : a0, b = b0 < a ? a : b0, out = [];
      const sat = m.querySelector("#dhSat").checked;
      for (let d = a; d <= b && out.length < 62; d = addDays(d, 1)) { const wd = parseD(d).getDay(); if (!ex[d] && (wd === 0 || (wd === 6 && !sat))) continue; out.push(d); }
      Object.keys(ex).filter((d) => d >= a && !out.includes(d)).forEach((d) => out.push(d));
      return out.sort();
    };
    // Existing work that already has crew days: days without one start as "No crew", so saving never adds days you didn't pick.
    const newOff = Object.keys(ex).length > 0;
    const modeOf = (d, i) => st.mode[d] || (ex[d] ? (ex[d].from === jobStd()[0] && ex[d].to === jobStd()[1] ? "std" : "custom") : newOff ? "off" : i === 0 ? "std" : "prev");
    const resolve = () => {
      let last = null;
      return days().map((d, i) => {
        const md = modeOf(d, i); let hrs = null;
        if (md === "std") hrs = jobStd(); else if (md === "prev") hrs = last || jobStd(); else if (md === "custom") hrs = st.t[d] || (ex[d] ? [ex[d].from, ex[d].to] : last || jobStd());
        if (hrs) last = hrs;
        return { d, mode: md, from: hrs ? hrs[0] : null, to: hrs ? hrs[1] : null, visit: ex[d] ? ex[d].visit : null, old: ex[d] || null };
      });
    };
    const draw = () => {
      const rows = resolve();
      box.innerHTML = rows.map((r, i) => `<div class="dhrow${r.mode === "off" ? " off" : ""}" data-d="${r.d}"><div class="dhd"><b>${esc(fDate(r.d, { weekday: "short" }))}</b><span>${esc(fDate(r.d, { month: "short", day: "numeric" }))}</span></div>
        <div class="dhc"><select class="in dhm" aria-label="${esc(fDate(r.d))}"><option value="std" ${r.mode === "std" ? "selected" : ""}>${en ? "Standard" : "Normal"}</option>${i ? `<option value="prev" ${r.mode === "prev" ? "selected" : ""}>${en ? "Same as day before" : "Igual que el día anterior"}</option>` : ""}<option value="custom" ${r.mode === "custom" ? "selected" : ""}>${en ? "Custom" : "Otro horario"}</option><option value="off" ${r.mode === "off" ? "selected" : ""}>${r.visit ? (en ? "Remove this day" : "Quitar este día") : (en ? "No crew" : "Sin equipo")}</option></select>
        ${r.mode === "off" ? `<span class="small">${r.visit ? (en ? "Comes off the schedule" : "Sale de la agenda") : (en ? "Not scheduled" : "Sin agendar")}</span>` : `<span class="dht"><input class="in dhf" type="time" value="${esc(r.from)}" aria-label="${en ? "Start" : "Entrada"}"><span>–</span><input class="in dhto" type="time" value="${esc(r.to)}" aria-label="${en ? "End" : "Salida"}"></span>`}</div></div>`).join("") || `<div class="empty">${en ? "Pick the dates first." : "Escoge las fechas primero."}</div>`;
      box.querySelectorAll(".dhrow").forEach((row) => {
        const d = row.dataset.d;
        row.querySelector(".dhm").onchange = (e) => { st.mode[d] = e.target.value; modalDirty = true; draw(); if (o.onChange) o.onChange(); };
        row.querySelectorAll(".dhf,.dhto").forEach((inp) => (inp.onchange = () => { st.mode[d] = "custom"; st.t[d] = [row.querySelector(".dhf").value, row.querySelector(".dhto").value]; modalDirty = true; draw(); }));
      });
    };
    m.querySelector("#dhSat").onchange = () => { draw(); if (o.onChange) o.onChange(); };
    m.querySelector("#dhStdBtn").onclick = () => { const e = m.querySelector("#dhStdEdit"); e.hidden = !e.hidden; };
    m.querySelector("#dhStdSave").onclick = async (e) => {
      const a = val(m, "dhSA"), b = val(m, "dhSB"); if (!a || !b || b <= a) { toast(en ? "The end has to be after the start." : "La salida debe ser después de la entrada."); return; }
      e.target.disabled = true; const r = await sb.rpc("set_job_hours", { p: S.project.id, p_start: a, p_end: b }); e.target.disabled = false;
      S.project.settings = Object.assign({}, S.project.settings || {}, { day_start: a, day_end: b });
      if (r.error || r.data !== "ok") toast(en ? "Used for now; saving standard hours needs the latest database change." : "Se usa por ahora; falta el cambio en la base de datos.");
      else toast(en ? "Standard hours saved for this job" : "Horario normal guardado");
      m.querySelector("#dhStdTxt").textContent = `${fTime(a)}–${fTime(b)}`; m.querySelector("#dhStdEdit").hidden = true; draw();
    };
    draw();
    return { rows: resolve, redraw: draw };
  }
  // Who's on this work. Shows days they marked off (availability) inside the work's days, and for existing work their answers.
  function crewPickHtml(picked) {
    if (!jcOn()) return "";
    const en = L() === "en";
    if (!S.jc) return `<section class="card"><h2>${en ? "Crew on this work" : "Equipo en este trabajo"}</h2><span class="small">${en ? "Loading the crew…" : "Cargando…"}</span></section>`;
    if (S.jc.missing || !S.jc.shiftsOk) return "";
    return `<section class="card" id="cpBox"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${en ? "Crew on this work" : "Equipo en este trabajo"}</h2><span class="small" id="cpN"></span></div>
      <div class="list">${S.jc.workers.map((w) => `<label class="item cpw" style="cursor:pointer"><div class="grow"><span class="ttl">${esc(w.name)}</span><span class="small cpnote" data-w="${w.id}"></span></div><input type="checkbox" class="cpc" value="${w.id}" ${picked.includes(w.id) ? "checked" : ""} style="width:26px;height:26px"></label>`).join("") || `<div class="empty">${en ? "Add your crew from All jobs > Crew." : "Agrega tu equipo en Todas las obras > Equipo."}</div>`}</div>
      <span class="small">${en ? "They get an email and a card in the crew app to confirm, or say which days they can't work. If you change a day's hours, they're asked again." : "Les llega un correo y una tarjeta en la app para confirmar o decir qué días no pueden. Si cambias el horario, se les pregunta otra vez."}</span></section>`;
  }
  function crewPickNotes(m, rowsFn, actId) {
    if (!m.querySelector("#cpBox")) return;
    const en = L() === "en", ds = rowsFn().filter((r) => r.mode !== "off").map((r) => r.d);
    m.querySelector("#cpN").textContent = ds.length ? `${ds.length} ${en ? (ds.length === 1 ? "day" : "days") : (ds.length === 1 ? "día" : "días")}` : "";
    m.querySelectorAll(".cpnote").forEach((el) => {
      const wid = el.dataset.w, offs = S.jc.days.filter((x) => x.worker_id === wid && x.mark === "off" && ds.includes(x.day));
      const mine = actId ? S.jc.shifts.filter((s) => s.activity_id === actId && s.status === "open" && s.day >= today()).flatMap((s) => S.jc.people.filter((p) => p.shift_id === s.id && p.worker_id === wid && p.status !== "removed").map((p) => ({ p, s }))) : [];
      const yes = mine.filter((x) => ["accepted", "assigned", "claimed"].includes(x.p.status)).length, wait = mine.filter((x) => x.p.status === "offered").length, no = mine.filter((x) => x.p.status === "declined");
      el.innerHTML = [offs.length ? `<span class="chip c-err">✕ ${en ? "Can't work" : "No puede"} ${offs.map((x) => esc(fDate(x.day, { weekday: "short", month: "short", day: "numeric" }))).join(", ")}${offs[0].note ? " · " + esc(offs[0].note) : ""}</span>` : "",
        yes ? `✓ ${yes} ${en ? "confirmed" : "confirmados"}` : "", wait ? `${wait} ${en ? "waiting" : "esperando"}` : "", no.length ? `✕ ${en ? "can't" : "no puede"} ${no.map((x) => esc(fDate(x.s.day, { weekday: "short" }))).join(", ")}` : ""].filter(Boolean).join(" · ");
    });
  }
  const pickedCrew = (m) => [...m.querySelectorAll(".cpc:checked")].map((c) => c.value);
  // Make or update each day's shift with the picked crew (asked to confirm), then send the emails.
  async function syncShifts(actId, days, people) {
    if (!jcOn() || !S.jc || S.jc.missing || !S.jc.shiftsOk) return;
    for (const d of days) {
      const has = jcShiftOf(d.visit);
      if (!people.length && !has) continue;
      const r = await sb.rpc("save_shift", { p: { project_id: S.project.id, activity_id: actId, visit_id: d.visit, day: d.d, start_time: d.from, end_time: d.to || null, people: people.map((w) => ({ worker_id: w, status: "offered" })) } });
      if (r.error || !r.data || !r.data.ok) throw new Error((r.error && r.error.message) || t("not_saved"));
    }
    crewNotify();
  }
  const crewNotify = () => api("crew-notify", { project_id: S.project.id }).catch(() => {});
  const forFamilyHtml = (o) => {
    const en = L() === "en";
    return `<details class="card fam"${o && o.open ? " open" : ""}><summary><h2 style="display:inline">${en ? "For the family" : "Para la familia"}</h2> <span class="small">${en ? "Prep note, shutoff, confirm access" : "Preparación, cortes, confirmar acceso"}</span></summary>
      <label class="f">${t("prep")}<textarea class="in grow" id="vPrep" rows="3" placeholder="${en ? "Clear furniture from the walls" : "Retirar muebles de las paredes"}"></textarea></label>
      <div class="grid2"><label class="f">${t("shutoff")}<select class="in" id="vShut"><option value="">${t("none")}</option><option value="water">${t("water")}</option><option value="power">${t("power")}</option></select></label>
      <label class="check" style="border:0">${t("needs_access")}<input type="checkbox" id="vAccess"></label></div></details>`;
  };
  // Existing work: change hours day by day, add or remove days, and who's on it.
  function modalWorkHours(a) {
    const en = L() === "en", td = today();
    const ex = {};
    visitRows().filter((r) => r.v.activity_id === a.id && r.v.crew_status !== "canceled" && r.cur.visit_date >= td).forEach((r) => { ex[r.cur.visit_date] = { from: (r.cur.arrive_from || "").slice(0, 5) || jobStd()[0], to: (r.cur.work_until || "").slice(0, 5), visit: r.v.id, cur: r.cur }; });
    const onIt = jcOn() && S.jc && !S.jc.missing ? [...new Set(S.jc.shifts.filter((s) => s.activity_id === a.id && s.status === "open" && s.day >= td).flatMap((s) => S.jc.people.filter((p) => p.shift_id === s.id && p.status !== "removed").map((p) => p.worker_id)))] : [];
    openModal(en ? `Hours and crew · ${actLabel(a)}` : `Horario y equipo · ${actLabel(a)}`, `<div class="grid2"><label class="f">${t("start")}<input class="in" type="date" id="whA" value="${esc(a.start_date)}"></label><label class="f">${t("end")}<input class="in" type="date" id="whB" value="${esc(a.end_date || a.start_date)}"></label></div>
      ${a.start_date < td ? `<span class="small">${en ? "Days before today stay as they were." : "Los días antes de hoy se quedan igual."}</span>` : ""}
      ${dhHtml()}${crewPickHtml(onIt)}<button class="btn primary" id="whSave">${en ? "Save" : "Guardar"}${jcOn() ? (en ? " and notify the crew" : " y avisar al equipo") : ""}</button>`, (m) => {
      const dh = mountDH(m, { range: () => [val(m, "whA"), val(m, "whB")], existing: ex, fromDay: td, onChange: () => crewPickNotes(m, dh.rows, a.id) });
      ["whA", "whB"].forEach((k) => (m.querySelector("#" + k).onchange = () => { dh.redraw(); crewPickNotes(m, dh.rows, a.id); }));
      m.querySelectorAll(".cpc").forEach((c) => (c.onchange = () => { modalDirty = true; }));
      crewPickNotes(m, dh.rows, a.id);
      m.querySelector("#whSave").onclick = (e) => saving(e.target, async () => {
        const A = val(m, "whA"), B = val(m, "whB") < A ? A : val(m, "whB"), rows = dh.rows();
        for (const r of rows) if (r.mode !== "off" && (!r.from || (r.to && r.to <= r.from))) throw new Error(en ? `Check the hours on ${fDate(r.d)}: the end has to be after the start.` : `Revisa el horario del ${fDate(r.d)}.`);
        if (A !== a.start_date || B !== a.end_date) { const u = await sb.from("activities").update({ start_date: A, end_date: B }).eq("id", a.id); if (u.error) throw u.error; }
        const first = Object.values(ex)[0];
        const live = [];
        for (const r of rows) {
          if (r.mode === "off") { if (r.visit) { const u = await sb.from("visits").update({ crew_status: "canceled" }).eq("id", r.visit); if (u.error) throw u.error; } continue; }
          if (r.visit) {
            const c = r.old.cur;
            if ((c.arrive_from || "").slice(0, 5) !== r.from || (c.work_until || "").slice(0, 5) !== (r.to || "")) {
              const p = await sb.rpc("publish_visit_version", { p_visit: r.visit, p_date: r.d, p_from: r.from, p_to: null, p_until: r.to || null, p_rooms: c.room_ids || [], p_prep: c.prep || null, p_shutoff: c.shutoff || null, p_needs_access: c.needs_access, p_note: en ? "New hours" : "Nuevo horario", p_by_phone: false });
              if (p.error) throw p.error;
            }
            live.push(r);
          } else {
            const vr = await sb.from("visits").insert({ project_id: S.project.id, activity_id: a.id }).select().single(); if (vr.error) throw vr.error;
            const p = await sb.rpc("publish_visit_version", { p_visit: vr.data.id, p_date: r.d, p_from: r.from, p_to: null, p_until: r.to || null, p_rooms: a.room_ids || [], p_prep: first ? first.cur.prep || null : null, p_shutoff: null, p_needs_access: first ? first.cur.needs_access : false, p_note: null, p_by_phone: false });
            if (p.error) throw p.error;
            live.push(Object.assign({}, r, { visit: vr.data.id }));
          }
        }
        await syncShifts(a.id, live, pickedCrew(m));
        notify("schedule_new", a.id);
        loadJobCrew().catch(() => {});
      });
    });
  }
  // Removing work from the schedule (2026-12-30, Marc: "easily delete work so it doesn't pile up"): days come off as canceled,
  // nothing is deleted; their shifts are canceled and the crew is told. Select mode on the Schedule list.
  async function removeDays(visitIds) {
    for (const id of visitIds) { const r = await sb.from("visits").update({ crew_status: "canceled" }).eq("id", id); if (r.error) throw r.error; }
    if (jcOn()) crewNotify();
  }
  // Days of a work item (today on) that have no crew day yet. Sundays skipped; Saturdays counted only if asked.
  function workDaysLeft(a, sat = true) {
    if (!a || !a.start_date) return [];
    const have = new Set(visitRows().filter((r) => r.v.activity_id === a.id && r.v.crew_status !== "canceled").map((r) => r.cur.visit_date)), out = [];
    for (let d = a.start_date > today() ? a.start_date : today(); d <= (a.end_date || a.start_date) && out.length < 62; d = addDays(d, 1)) { const wd = parseD(d).getDay(); if (wd === 0 || (wd === 6 && !sat) || have.has(d)) continue; out.push(d); }
    return out;
  }
  // Set crew times for the days of work that has none (2026-12-22, Marc): one crew day per day, so On the way / Arrived / Done for today,
  // crew hours and the master schedule all work for it.
  function modalWorkDays(a) {
    const en = L() === "en", st = ((S.project.settings || {}).day_start || "07:00").slice(0, 5);
    openModal(en ? `Crew times · ${actLabel(a)}` : `Horario · ${actLabel(a)}`, `<div class="grid2"><label class="f">${en ? "Crew arrives from" : "Llega desde"}<input class="in" type="time" id="wdF" value="${st}"></label><label class="f">${en ? "to" : "hasta"}<input class="in" type="time" id="wdT" value=""></label></div>
      <label class="f">${en ? "Work until (optional)" : "Trabajan hasta (opcional)"}<input class="in" type="time" id="wdU" value=""></label>
      <section class="card" style="padding:4px 14px;gap:0"><label class="check">${en ? "Include Saturdays" : "Incluir sábados"}<input type="checkbox" id="wdS" checked></label><label class="check">${en ? "The family needs to confirm access" : "La familia confirma el acceso"}<input type="checkbox" id="wdA"></label></section>
      <div class="small" id="wdL"></div><button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      const days = () => workDaysLeft(a, m.querySelector("#wdS").checked);
      const show = () => { const ds = days(); m.querySelector("#wdL").textContent = ds.length ? `${en ? "Adds" : "Agrega"} ${ds.length} ${en ? (ds.length === 1 ? "day" : "days") : (ds.length === 1 ? "día" : "días")}: ${ds.map((d) => fDate(d, { weekday: "short", month: "short", day: "numeric" })).join(", ")}` : (en ? "Every day already has a crew time." : "Todos los días ya tienen horario."); m.querySelector("#save").disabled = !ds.length; };
      m.querySelector("#wdS").onchange = show; show();
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        for (const d of days()) {
          const vr = await sb.from("visits").insert({ project_id: S.project.id, activity_id: a.id }).select().single(); if (vr.error) throw vr.error;
          const p = await sb.rpc("publish_visit_version", { p_visit: vr.data.id, p_date: d, p_from: val(m, "wdF") || null, p_to: val(m, "wdT") || null, p_until: val(m, "wdU") || null, p_rooms: a.room_ids || [], p_prep: null, p_shutoff: null, p_needs_access: m.querySelector("#wdA").checked, p_note: null, p_by_phone: false });
          if (p.error) throw p.error;
        }
        notify("schedule_new", a.id);
      });
    });
  }
  // Remove scheduled work made twice or by mistake (2026-12-21, Marc): archives it (archived_at), never deletes.
  // Its crew hours can move to the work you keep (days that work already has stay as they are); future crew days are canceled;
  // estimate lines pointing at it are pointed at the kept work (or freed to be scheduled again). Receipts and materials keep their link.
  function modalWorkRemove(a) {
    const en = L() === "en", td = today();
    const others = (S.D.activities || []).filter((x) => x.id !== a.id && !x.archived_at);
    const logs = (MX().logs || []).filter((l) => l.activity_id === a.id && logHrs(l) > 0);
    const visits = (S.D.visits || []).filter((v) => v.activity_id === a.id);
    const future = visits.filter((v) => { const c = curVersion(v); return c && c.visit_date >= td && !["done", "canceled"].includes(v.crew_status); });
    const lines = (S.D.estLines || S.D.estScope || []).filter((l) => l.activity_id === a.id && !l.archived_at);
    const costs = (S.D.costs || []).filter((c) => c.activity_id === a.id && !c.archived_at), mats = (MX().mats || []).filter((x) => x.activity_id === a.id && !x.archived_at);
    const same = others.find((x) => x.start_date <= a.end_date && x.end_date >= a.start_date) || others[0];
    const tied = [logs.length ? (en ? nOf(logs.length, "day of crew hours", "days of crew hours") : nOf(logs.length, "día de horas", "días de horas")) : "",
      future.length ? (en ? nOf(future.length, "crew day coming up", "crew days coming up") : nOf(future.length, "día de equipo próximo", "días de equipo próximos")) : "",
      lines.length ? (en ? nOf(lines.length, "estimate line", "estimate lines") : nOf(lines.length, "línea del presupuesto", "líneas del presupuesto")) : "",
      costs.length ? (en ? nOf(costs.length, "receipt", "receipts") : nOf(costs.length, "recibo", "recibos")) : "", mats.length ? (en ? nOf(mats.length, "material", "materials") : nOf(mats.length, "material", "materiales")) : ""].filter(Boolean);
    const opts = others.map((x) => `<option value="${x.id}" ${same && x.id === same.id ? "selected" : ""}>${esc(actLabel(x))} · ${esc(fDate(x.start_date, { month: "short", day: "numeric" }))}</option>`).join("");
    openModal(en ? `Remove "${actLabel(a)}"?` : `¿Quitar "${actLabel(a)}"?`, `<span class="small">${esc(fDate(a.start_date))} – ${esc(fDate(a.end_date))}${a.done_by && a.done_by !== "crew" ? " · " + esc(a.done_by) : ""}</span>
      <span>${tied.length ? (en ? `Tied to this work: ${tied.join(", ")}.` : `Ligado a este trabajo: ${tied.join(", ")}.`) : (en ? "Nothing else is tied to this work." : "Nada más está ligado a este trabajo.")}</span>
      ${(logs.length || lines.length || costs.length || mats.length) && others.length ? `<label class="f">${en ? "Move its hours, receipts and estimate lines to" : "Pasar sus horas, recibos y líneas del presupuesto a"}<select class="in" id="wrTo"><option value="">${en ? "Don't move them" : "No pasarlas"}</option>${opts}</select></label>
        <span class="small">${en ? "If the work you keep already has hours on a day, that day keeps its own hours and these are taken off (kept in the history)." : "Si el trabajo que se queda ya tiene horas ese día, se quedan las suyas y éstas se quitan (quedan en el historial)."}</span>` : logs.length ? `<span class="small">${en ? "Its hours stay and show as \"Removed work\" in Crew hours." : "Sus horas se quedan como \"Trabajo quitado\"."}</span>` : ""}
      ${costs.length || mats.length ? `<span class="small">${en ? "Receipts and materials are never removed. If you don't move them, they show as \"not linked to work\" and still count in Job money." : "Los recibos y materiales nunca se quitan. Si no los pasas, quedan \"sin ligar a un trabajo\" y siguen contando."}</span>` : ""}
      ${future.length ? `<span class="small">${en ? "Its upcoming crew days are canceled." : "Sus próximos días de equipo se cancelan."}</span>` : ""}
      <span class="small">${en ? "It comes off the schedule for everyone. Nothing is deleted; it stays in the history." : "Sale de la agenda para todos. No se borra nada."}</span>
      <button class="btn primary" id="wrY">${en ? "Remove the work" : "Quitar el trabajo"}</button>`, (m) => {
      m.querySelector("#wrY").onclick = (e) => saving(e.target, async () => {
        const to = m.querySelector("#wrTo") ? m.querySelector("#wrTo").value : "";
        if (to) {
          for (const l of logs) {
            if (MX().logs.some((g) => g.activity_id === to && g.work_day === l.work_day && logHrs(g) > 0)) continue; // the kept work's own day stays as it is
            const r = await sb.rpc("log_crew_day", { p_project: S.project.id, p_activity: to, p_visit: null, p_day: l.work_day, p_entries: logEntries(l) });
            if (r.error || !r.data || !r.data.ok) throw new Error(t("not_saved"));
          }
          // then take this work's hours off (0 hours, history kept)
          for (const l of logs) { const r = await sb.rpc("log_crew_day", { p_project: S.project.id, p_activity: a.id, p_visit: null, p_day: l.work_day, p_entries: [] }); if (r.error || !r.data || !r.data.ok) throw new Error(t("not_saved")); }
        }
        for (const l of lines) await sb.from("estimate_lines").update({ activity_id: to || null, updated_at: new Date().toISOString() }).eq("id", l.id); // locked lines just keep their link
        // Receipts (and their split lines) and materials follow the work you keep, or become "not linked to work". Never deleted.
        for (const c of costs) { const r = await sb.from("costs").update({ activity_id: to || null }).eq("id", c.id); if (r.error) throw r.error; }
        for (const cl of (S.D.costLines || []).filter((x) => x.activity_id === a.id)) { const r = await sb.from("cost_lines").update({ activity_id: to || null }).eq("id", cl.id); if (r.error) throw r.error; }
        for (const mt of mats) { const r = await sb.from("materials").update({ activity_id: to || null }).eq("id", mt.id); if (r.error) throw r.error; }
        for (const v of future) { const r = await sb.from("visits").update({ crew_status: "canceled" }).eq("id", v.id); if (r.error) throw r.error; }
        const res = await sb.from("activities").update({ archived_at: new Date().toISOString() }).eq("id", a.id); if (res.error) throw res.error;
      });
    });
  }
  function modalActivityView(a) {
    openModal(a.title, `<div class="muted" style="color:var(--ink)">${esc(fDate(a.start_date))} – ${esc(fDate(a.end_date))}</div><div>${esc(roomsText(a.room_ids))}</div><div class="chips"><span class="chip ${statusChip(a.status)}">${esc(t(a.status))}</span><span class="chip c-mute">${a.progress || 0}%</span></div>
      ${scopeText(a) ? `<div class="card" style="gap:4px"><b>${L() === "en" ? "What's included" : "Qué incluye"}</b><span>${esc(scopeText(a))}</span></div>` : ""}
      ${a.done_by && a.done_by !== "crew" ? `<div class="small">${t("done_by")}: ${esc(a.done_by)}</div>` : ""}`);
  }

  function checkTimes(m) {
    const a = val(m, "vFrom"), b = val(m, "vTo"), u = val(m, "vUntil"), en = L() === "en";
    if (a && b && b < a) throw new Error(en ? "The arrival window ends before it starts. Check the times." : "La hora de llegada termina antes de empezar.");
    if (a && u && u <= a) throw new Error(en ? "Work ends before the crew arrives. Check 'Work ends at'." : "El trabajo termina antes de llegar. Revisa la hora.");
    const mins = (x) => { const [h, mm] = x.split(":").map(Number); return h * 60 + (mm || 0); };
    if (a && b && mins(b) - mins(a) > 120 && m.dataset.wideOk !== a + b) {
      m.dataset.wideOk = a + b;
      const hrs = Math.round((mins(b) - mins(a)) / 30) / 2;
      const box = m.querySelector("#vTo"); if (box) box.style.borderColor = "var(--warn)";
      throw new Error(en ? `Arrival window is ${hrs} hours. Usually it's 1–2. Tap again to keep it.` : `La ventana de llegada es de ${hrs} horas. Normalmente es 1–2. Toca otra vez para dejarla.`);
    }
  }
  function modalEditVisit(v) {
    const cur = curVersion(v);
    const html = `<div class="grid2"><label class="f">${t("date")}<input class="in" type="date" id="vDate" value="${esc(cur.visit_date)}"></label><label class="f">${L() === "en" ? "Work ends at" : "Terminan a las"}<input class="in" type="time" id="vUntil" value="${esc((cur.work_until || "").slice(0, 5))}"></label></div>
      <div class="grid2"><label class="f">${L() === "en" ? "Arrival window starts" : "Llegan desde"}<input class="in" type="time" id="vFrom" value="${esc((cur.arrive_from || "").slice(0, 5))}"></label><label class="f">${L() === "en" ? "Arrival window ends" : "Llegan a más tardar"}<input class="in" type="time" id="vTo" value="${esc((cur.arrive_to || "").slice(0, 5))}"></label></div>
      <div class="f" style="font-size:13px;font-weight:600">${t("rooms")}</div>${roomPicker(cur.room_ids)}
      <label class="f">${t("prep")}<textarea class="in grow" id="vPrep" rows="3">${esc(cur.prep || "")}</textarea></label>
      <div class="grid2"><label class="f">${t("shutoff")}<select class="in" id="vShut"><option value="">${t("none")}</option><option value="water" ${cur.shutoff === "water" ? "selected" : ""}>${t("water")}</option><option value="power" ${cur.shutoff === "power" ? "selected" : ""}>${t("power")}</option></select></label>
      <label class="check" style="border:0">${t("needs_access")}<input type="checkbox" id="vAccess" ${cur.needs_access ? "checked" : ""}></label></div>
      <label class="f">${t("change_note")}<textarea class="in grow" id="vNote" rows="3" placeholder="${L() === "en" ? "Arrival moved to 9 AM" : "La llegada cambió a las 9"}"></textarea></label>
      <label class="check" style="border:0">${t("by_phone")}<input type="checkbox" id="vPhone"></label>
      <div class="small">${L() === "en" ? "Publishing makes a new version. Earlier access confirmations stop counting, and the family is asked again." : "Publicar crea una nueva versión. La familia confirma otra vez."}</div>
      <div class="row"><button class="btn primary" id="save">${t("publish")}</button><button class="btn ghost" id="cancelVisit" style="color:var(--err);border-color:var(--err)">${L() === "en" ? "Cancel visit" : "Cancelar visita"}</button></div>`;
    openModal(L() === "en" ? "Change visit" : "Cambiar visita", html, (m) => {
      bindPills(m);
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        checkTimes(m);
        const p = await sb.rpc("publish_visit_version", { p_visit: v.id, p_date: val(m, "vDate"), p_from: val(m, "vFrom") || null, p_to: val(m, "vTo") || null, p_until: val(m, "vUntil") || null, p_rooms: pickedRooms(m), p_prep: val(m, "vPrep") || null, p_shutoff: val(m, "vShut") || null, p_needs_access: m.querySelector("#vAccess").checked, p_note: val(m, "vNote") || null, p_by_phone: m.querySelector("#vPhone").checked });
        if (p.error) throw p.error;
        await translateNow({ visit_id: v.id, version: p.data });
        const th = await threadFor("visit", v.id);
        if (th) { const sm = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, kind: "system", body: `${nameOf(S.email)}: ${val(m, "vNote") || (L() === "en" ? "Visit updated" : "Visita actualizada")} → ${fDate(val(m, "vDate"))} ${fWin(val(m, "vFrom"), val(m, "vTo"))}`, lang: L(), client_id: uid() }).select().single(); if (sm.data && val(m, "vNote")) api("translate", { message_id: sm.data.id }).catch(() => {}); }
        notify("visit_changed", v.id);
      });
      m.querySelector("#cancelVisit").onclick = (e) => saving(e.target, async () => {
        const r = await sb.from("visits").update({ crew_status: "canceled" }).eq("id", v.id); if (r.error) throw r.error;
        notify("visit_canceled", v.id);
      });
    });
  }

  function modalSuggest(visitId, ver) {
    const v = S.D.visits.find((x) => x.id === visitId); const cur = v && curVersion(v);
    const html = `<div class="grid2"><label class="f">${t("date")}<input class="in" type="date" id="sDate" value="${esc(cur ? cur.visit_date : today())}"></label><span></span></div>
      <div class="grid2"><label class="f">${t("from")}<input class="in" type="time" id="sFrom" value="09:00"></label><label class="f">${t("to")}<input class="in" type="time" id="sTo" value="10:00"></label></div>
      <label class="f">${t("reason")}<textarea class="in grow" id="sWhy" rows="3"></textarea></label>
      <button class="btn primary" id="save">${t("send")}</button><div class="small">${t("decision_note")}</div>`;
    openModal(t("suggest_time"), html, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const r = await sb.rpc("respond_access", { p_visit: visitId, p_version: Number(ver), p_response: "suggested", p_date: val(m, "sDate"), p_from: val(m, "sFrom"), p_to: val(m, "sTo"), p_reason: val(m, "sWhy") || null });
        if (r.error) throw r.error;
        if (r.data === "outdated") { toast(t("outdated")); return; }
        notify("access_suggested", visitId);
      });
    });
  }
  async function confirmAccess(visitId, ver) {
    const r = await sb.rpc("respond_access", { p_visit: visitId, p_version: Number(ver), p_response: "confirmed" });
    if (r.error) { toast(t("not_saved")); return; }
    if (r.data === "outdated") { toast(t("outdated")); await loadAll(); go("visit/" + visitId); return; }
    toast("✓ " + t("access_confirmed")); notify("access_confirmed", visitId); loadAll();
  }

  function modalBlock() {
    const html = `<div class="f" style="font-size:13px;font-weight:600">${t("room")}</div>
      <div class="chips"><button type="button" class="pill" data-whole aria-pressed="true">${t("whole_house")}</button>${S.D.rooms.map((r) => `<button type="button" class="pill" data-one="${r.id}" aria-pressed="false">${esc(r.name)}</button>`).join("")}</div>
      <div class="grid2"><label class="f">${t("from")}<input class="in" type="date" id="bFrom" value="${today()}"></label><label class="f">${t("to")}<input class="in" type="date" id="bTo" value="${today()}"></label></div>
      <label class="f">${t("reason")}<textarea class="in grow" id="bWhy" rows="3"></textarea></label><button class="btn primary" id="save">${t("save")}</button>`;
    openModal(t("add_unavailable").replace("+ ", ""), html, (m) => {
      let room = null;
      m.querySelectorAll("[data-whole],[data-one]").forEach((b) => (b.onclick = () => { room = b.dataset.one || null; m.querySelectorAll("[data-whole],[data-one]").forEach((x) => x.setAttribute("aria-pressed", x === b)); modalDirty = true; }));
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const r = await sb.from("household_blocks").insert({ project_id: S.project.id, room_id: room, starts_on: val(m, "bFrom"), ends_on: val(m, "bTo") < val(m, "bFrom") ? val(m, "bFrom") : val(m, "bTo"), reason: val(m, "bWhy") || null, created_by: S.email }).select().single();
        if (r.error) throw r.error;
        notify("conflict_flagged", r.data.id);
      });
    });
  }

  function modalTask(x) {
    x = x || {};
    if (x.id) {
      const mine = isMyTask(x), many = taskWho(x).length > 1, en = L() === "en";
      openModal(x.title, `<div class="muted" style="color:var(--ink)">${en ? "From" : "De"} ${esc(nameOf(x.created_by))} → ${esc(taskWho(x).map(nameOf).join(", "))}${x.due_on ? " · " + t("due") + " " + esc(fDate(x.due_on)) : ""}</div>
        ${many && x.status !== "done" ? `<div class="small">${en ? "Only one person needs to do this. Whoever finishes first closes it for everyone." : "Solo una persona tiene que hacerlo. El primero que termine la cierra para todos."}</div>` : ""}
        <span class="chip ${x.status === "done" ? "c-ok" : x.status === "clarify" ? "c-warn" : "c-info"}" style="align-self:flex-start">${x.status === "done" ? "✓ " + t("done") + (x.done_by ? " · " + (en ? "by " : "por ") + esc(first(x.done_by)) : "") : x.status === "clarify" ? t("clarify") : t("due")}</span>
        <div class="small">${L() === "en" ? "Tasks never change the schedule, the scope or the price." : "Las tareas no cambian agenda, trabajo ni precio."}</div>
        ${mine && x.status !== "done" ? `<div class="row"><button class="btn primary" id="tDone">${t("done")}</button><button class="btn ghost" id="tQ">${t("clarify")}</button></div>` : ""}
        ${x.created_by === S.email && x.status === "done" ? `<button class="btn ghost" id="tReopen">${L() === "en" ? "Reopen" : "Reabrir"}</button>` : ""}`, (m) => {
        const set = (status, btn) => saving(btn, async () => { const r = await sb.from("tasks").update({ status, done_at: status === "done" ? new Date().toISOString() : null }).eq("id", x.id); if (r.error) throw r.error; notify("task_" + status, x.id); });
        const d = m.querySelector("#tDone"); if (d) d.onclick = (e) => set("done", e.target);
        const q = m.querySelector("#tQ"); if (q) q.onclick = (e) => set("clarify", e.target);
        const ro = m.querySelector("#tReopen"); if (ro) ro.onclick = (e) => set("open", e.target);
      });
      return;
    }
    const people = S.D.members.filter((p) => p.status !== "removed" && p.role !== "viewer");
    openModal(t("add_task").replace("+ ", ""), `<label class="f">${t("title")}<textarea class="in grow oneline" id="tTitle" rows="1" placeholder="${L() === "en" ? "Clear living room furniture" : "Mover muebles de la sala"}"></textarea></label>
      <div class="f" style="font-size:13px;font-weight:600">${t("assign_to")}</div>
      <section class="card" style="padding:4px 14px;gap:0">${people.map((p) => `<label class="check">${esc(p.name || p.email)}<span class="small" style="margin-left:auto;margin-right:10px">${esc(t(p.role))}</span><input type="checkbox" class="tWho" value="${esc(p.email)}"></label>`).join("")}</section>
      <div class="small" id="tWhoNote">${L() === "en" ? "Pick one or more. If you pick more than one, only one of them has to do it." : "Elige una o más personas. Si eliges varias, solo una tiene que hacerlo."}</div>
      <label class="f">${t("due")}<input class="in" type="date" id="tDue"></label><button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const who = [...m.querySelectorAll(".tWho:checked")].map((c) => c.value);
        if (!val(m, "tTitle")) throw new Error(L() === "en" ? "Add a title." : "Escribe un título.");
        if (!who.length) throw new Error(L() === "en" ? "Pick at least one person." : "Elige al menos una persona.");
        const row = { project_id: S.project.id, title: val(m, "tTitle"), owner_email: who[0], assignees: who, due_on: val(m, "tDue") || null, created_by: S.email };
        let r = await sb.from("tasks").insert(row).select().single();
        if (r.error && /assignees/.test(r.error.message || "")) {  // database not updated yet: one task per person
          for (const w of who) { r = await sb.from("tasks").insert(Object.assign({}, row, { owner_email: w, assignees: undefined })).select().single(); if (r.error) throw r.error; notify("task_assigned", r.data.id); }
          return;
        }
        if (r.error) throw r.error; notify("task_assigned", r.data.id);
      });
    });
  }

  function modalSettings() {
    const me = S.D.members.find((x) => x.email === S.email) || {};
    openModal(t("settings"), `<div class="f" style="font-size:13px;font-weight:600">${t("language")}</div>
      <div class="seg" role="group" aria-label="${esc(t("language"))}" style="align-self:flex-start"><button data-l="en" aria-pressed="${L() === "en"}">English</button><button data-l="es-MX-SON" aria-pressed="${L() !== "en"}">Español</button></div>
      <label class="f">${t("phone")}<input class="in" id="sPhone" type="tel" value="${esc(me.phone || "")}"></label>
      <div class="f" style="font-size:13px;font-weight:600">${L() === "en" ? "Alerts" : "Avisos"}</div>
      <section class="card" style="padding:4px 14px;gap:0">
        <label class="check">${L() === "en" ? "Email alerts" : "Avisos por correo"}<input type="checkbox" id="sEmail" ${me.email_alerts !== false ? "checked" : ""}></label>
        <label class="check">${L() === "en" ? "Phone alerts" : "Avisos en el teléfono"}<input type="checkbox" id="sPush" ${me.push_alerts !== false ? "checked" : ""}></label>
        <label class="check">${L() === "en" ? "Chat messages" : "Mensajes del chat"}<input type="checkbox" id="sChat" ${me.chat_alerts !== false ? "checked" : ""}></label>
        <label class="check">${t("quiet_hours")}<input type="checkbox" id="sQuiet" ${me.quiet_hours !== false ? "checked" : ""}></label></section>
      <div class="small">${L() === "en" ? "Urgent items always reach you: crew problems, payments, changes waiting for approval, and questions asked to you. Everything still shows in the app." : "Lo urgente siempre te llega: problemas del equipo, pagos, cambios por aprobar y preguntas para ti. Todo sigue en la app."}</div>
      <button class="btn primary" id="save">${t("save")}</button>
      ${isOwner() && jobRow(S.project.id) && S.jobs[0] && "is_pilot" in S.jobs[0] && S.co === "owner" ? `<button class="btn ghost" data-act="job-details">${ic("pencil", 20)} ${L() === "en" ? "Job details and logo" : "Datos y logo de la obra"}</button>` : ""}
      ${isOwner() && Array.isArray(S.D.costs) ? `<button class="btn ghost" data-act="rc-sharemode">${ic("file", 20)} ${L() === "en" ? "Receipts the family sees" : "Recibos que ve la familia"}</button>` : ""}
      ${isOwner() && moneyReady() ? `<button class="btn ghost" data-act="crew-pay">${ic("people", 20)} ${L() === "en" ? "Crew pay and overtime alerts" : "Pago del equipo y tiempo extra"}</button>` : ""}
      ${isOwner() ? `<button class="btn ghost" id="people">${ic("people", 20)} ${t("people")}</button>` : leadSubs() ? `<button class="btn ghost" id="people">${ic("people", 20)} ${L() === "en" ? "Subcontractors" : "Subcontratistas"}</button>` : ""}
      ${S.worker ? `<button class="btn ghost" id="myShifts">${ic("clock", 20)} ${L() === "en" ? "My crew shifts and clock-in" : "Mis turnos y entrada"}</button>` : ""}
      <button class="btn ghost" id="push">${L() === "en" ? "Turn on alerts on this phone" : "Activar avisos en este teléfono"}</button>
      <a class="btn ghost" id="hsGuide" href="/guides/add-to-home-screen-${L() === "en" ? "en" : "es"}.pdf" target="_blank" rel="noopener" style="text-decoration:none;display:flex;align-items:center;justify-content:center;text-align:center">${L() === "en" ? "Home screen guide" : "Guía de pantalla de inicio"}</a>
      ${isOwner() ? `<section class="card" style="gap:8px"><b>${L() === "en" ? "Backup" : "Respaldo"}</b><div class="small">${L() === "en" ? "Saves every table and every row to the private backup storage, with today's date. Nothing is changed." : "Guarda todas las tablas en el almacenamiento privado, con la fecha de hoy. No cambia nada."}</div>
        <button class="btn ghost" id="bk">${L() === "en" ? "Back up now" : "Respaldar ahora"}</button><div id="bkOut"></div></section>` : ""}
      <div class="small">${esc(S.email)} · ${esc(t(S.role))}</div><div class="small" id="appVer">${L() === "en" ? "App version: checking…" : "Versión: revisando…"}</div><button class="btn ghost" id="out" style="color:var(--err);border-color:var(--err)">${t("sign_out")}</button>`, (m) => {
      let lang = L();
      m.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { lang = b.dataset.l; m.querySelectorAll("[data-l]").forEach((x) => x.setAttribute("aria-pressed", x === b)); modalDirty = true; }));
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const r = await sb.rpc("update_my_settings", { p: S.project.id, lang, ph: val(m, "sPhone"), cemail: "", quiet: m.querySelector("#sQuiet").checked });
        const al = await sb.rpc("update_my_alerts", { p: S.project.id, email_on: m.querySelector("#sEmail").checked, push_on: m.querySelector("#sPush").checked, chat_on: m.querySelector("#sChat").checked });
        if (al.error && !/update_my_alerts|function/i.test(al.error.message || "")) throw al.error;
        if (al.error) toast(L() === "en" ? "Alert switches need a quick database update (ask Marc)." : "Los avisos necesitan una actualización (pregúntale a Marc).");
        if (r.error) throw r.error;
        S.lang = lang; LS.set("ra-lang", lang); LS.set("ra-lang-set", true); document.documentElement.lang = lang === "en" ? "en" : "es";
      });
      const pp = m.querySelector("#people"); if (pp) pp.onclick = () => { closeModal(true); go("people"); };
      m.querySelector("#push").onclick = () => enablePush();
      const msh = m.querySelector("#myShifts"); if (msh) msh.onclick = () => { closeModal(true); openCrew(); };
      const bk = m.querySelector("#bk");
      if (bk) bk.onclick = async () => {
        const en = L() === "en", out = m.querySelector("#bkOut");
        bk.disabled = true; bk.textContent = en ? "Backing up… (keep the app open)" : "Respaldando…"; out.innerHTML = "";
        try {
          const r = await api("backup", { project_id: S.project.id });
          const rows = Object.values(r.counts).reduce((t2, n) => t2 + (n || 0), 0), bad = Object.keys(r.errors || {});
          out.innerHTML = `<div class="small" style="background:var(--line2);padding:8px;border-radius:8px;line-height:1.5"><b>${bad.length ? "⚠ " + (en ? "Saved, with problems" : "Guardado, con problemas") : "✓ " + (en ? "Backup saved" : "Respaldo guardado")}</b><br>
            ${en ? "File" : "Archivo"}: <b>${esc(r.key)}</b><br>${r.tables} ${en ? "tables" : "tablas"} · ${rows.toLocaleString()} ${en ? "rows" : "filas"} · ${(r.bytes / 1048576).toFixed(2)} MB
            ${bad.length ? `<br>${en ? "Couldn't read" : "No se leyó"}: ${esc(bad.join(", "))}` : ""}
            <details><summary>${en ? "Rows per table" : "Filas por tabla"}</summary>${Object.entries(r.counts).map(([k, n]) => `${esc(k)}: ${n == null ? "—" : n}`).join("<br>")}</details></div>
            <button class="btn small ghost" id="bkDl">${en ? "Download a copy" : "Descargar una copia"}</button>`;
          m.querySelector("#bkDl").onclick = async () => {
            const res = await fetch(`/api/backup?project_id=${S.project.id}&key=${encodeURIComponent(r.key)}`, { headers: { Authorization: "Bearer " + (await token()) } });
            if (!res.ok) { toast(t("not_saved")); return; }
            const url = URL.createObjectURL(await res.blob()), a2 = document.createElement("a");
            a2.href = url; a2.download = "remodel-app-" + r.key.split("/").pop(); document.body.appendChild(a2); a2.click(); a2.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
          };
          bk.textContent = en ? "Back up again" : "Respaldar otra vez";
        } catch (e) { out.innerHTML = `<div class="small" style="color:var(--err)">✕ ${esc(en ? "Backup didn't finish: " : "No se terminó: ")}${esc(e.message || "")}</div>`; bk.textContent = en ? "Try again" : "Intentar otra vez"; }
        bk.disabled = false;
      };
      fetch("/api/version", { cache: "no-store" }).then((r) => r.json()).then((v) => {
        const el = m.querySelector("#appVer"); if (!el) return;
        el.textContent = (L() === "en" ? "App updated " : "App actualizada ") + (v.timestamp ? fWhen(v.timestamp) : "—") + (v.id ? " · " + String(v.id).slice(0, 8) : "");
      }).catch(() => { const el = m.querySelector("#appVer"); if (el) el.textContent = ""; });
      m.querySelector("#out").onclick = async () => { if (OUT.length && !confirm(L() === "en" ? "Some messages haven't sent yet. Sign out anyway?" : "Hay mensajes sin enviar. ¿Salir de todos modos?")) return; await sb.auth.signOut(); localStorage.clear(); location.reload(); };
    });
  }

  function modalPaySent(p) {
    openModal(t("i_sent_it"), `<label class="f">${t("amount")}<input class="in" id="pAmt" inputmode="decimal" value="${(p.amount_cents / 100).toFixed(2)}"></label>
      <label class="f">${t("zelle_ref")}<input class="in" id="pRef"></label>
      <label class="f">${L() === "en" ? "Zelle screenshot (optional)" : "Captura de Zelle (opcional)"}<input class="in" type="file" id="pShot" accept="image/*,application/pdf"></label><button class="btn primary" id="save">${t("i_sent_it")}</button><div class="small">${t("decision_note")}</div>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const shot = (m.querySelector("#pShot").files || [])[0];
        const att = shot ? (await uploadPhotos([shot], "payment", p.id))[0] || null : null;
        const r = await sb.rpc("mark_payment_sent", { p_payment: p.id, p_amount: toCents(val(m, "pAmt")), p_ref: val(m, "pRef"), p_attachment: att });
        if (r.error) throw r.error;
        if (String(r.data).startsWith("already_sent_by:")) throw new Error((L() === "en" ? "Already marked sent by " : "Ya lo marcó ") + nameOf(String(r.data).split(":")[1]));
        notify("payment_sent", p.id);
      });
    });
  }
  function modalPayReceived(p) {
    openModal(t("mark_received"), `<div class="muted" style="color:var(--ink)">${t("requested")}: ${fMoney(p.amount_cents)}${p.sent_amount_cents != null ? " · " + t("sent") + ": " + fMoney(p.sent_amount_cents) + (p.sent_ref ? " #" + esc(p.sent_ref) : "") : ""}</div>
      <label class="f">${t("amount")}<input class="in" id="pAmt" inputmode="decimal" value="${((p.sent_amount_cents || p.amount_cents) / 100).toFixed(2)}"></label><button class="btn primary" id="save">${t("mark_received")}</button>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const r = await sb.rpc("mark_payment_received", { p_payment: p.id, p_amount: toCents(val(m, "pAmt")) });
        if (r.error) throw r.error;
        notify("payment_received", p.id);
      });
    });
  }
  function modalMoneySetup() {
    const c = S.D.contract || {};
    const rows = S.D.schedule.length ? S.D.schedule : [{ n: 1, label: t("deposit"), amount_cents: 0 }];
    openModal(t("schedule_payments"), `<label class="f">${t("contract_total")}<input class="in" id="mTotal" inputmode="decimal" value="${c.total_cents ? (c.total_cents / 100).toFixed(2) : ""}"></label>
      <div id="mRows" style="display:flex;flex-direction:column;gap:8px">${rows.map((r, i) => moneyRow(r, i)).join("")}</div>
      <button class="btn ghost small" id="mAdd">+ ${L() === "en" ? "Add payment" : "Agregar pago"}</button>
      <div class="small">${L() === "en" ? "Once the family approves the schedule, it's locked. Changes after that need a change order." : "Cuando la familia aprueba el plan, queda fijo."}</div>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      m.querySelector("#mAdd").onclick = () => { const d = document.createElement("div"); d.innerHTML = moneyRow({ n: m.querySelectorAll(".mrow").length + 1, label: "", amount_cents: 0 }, 0); m.querySelector("#mRows").appendChild(d.firstElementChild); };
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const total = toCents(val(m, "mTotal"));
        const cr = await sb.from("contract").upsert({ project_id: S.project.id, total_cents: total }); if (cr.error) throw cr.error;
        for (const el of m.querySelectorAll(".mrow")) {
          const n = Number(el.dataset.n); const ex = S.D.schedule.find((x) => x.n === n);
          if (ex && ex.approved_at) continue;
          const row = { project_id: S.project.id, n, label: el.querySelector(".ml").value.trim() || ("#" + n), amount_cents: toCents(el.querySelector(".ma").value), trigger_note: el.querySelector(".mt").value.trim() || null };
          const r = ex ? await sb.from("payment_schedule").update(row).eq("id", ex.id) : await sb.from("payment_schedule").insert(row);
          if (r.error) throw r.error;
        }
      });
    });
  }
  const moneyRow = (r) => `<div class="card mrow" data-n="${r.n}" style="padding:10px;gap:6px"><b>#${r.n}${r.approved_at ? " · ✓" : ""}</b><div class="grid2"><input class="in ml" placeholder="${esc(t("label"))}" value="${esc(r.label || "")}" ${r.approved_at ? "disabled" : ""}><input class="in ma" placeholder="$" inputmode="decimal" value="${r.amount_cents ? (r.amount_cents / 100).toFixed(2) : ""}" ${r.approved_at ? "disabled" : ""}></div><input class="in mt" placeholder="${L() === "en" ? "When (e.g. after painting)" : "Cuándo"}" value="${esc(r.trigger_note || "")}" ${r.approved_at ? "disabled" : ""}></div>`;

  function modalChange(fromMsg) {
    openModal(L() === "en" ? "New change" : "Nuevo cambio", `<label class="f">${t("title")}<textarea class="in grow oneline" id="cTitle" rows="1"></textarea></label>
      <label class="f">${L() === "en" ? "Scope" : "Alcance"}<textarea class="in" id="cScope">${esc(fromMsg ? msgText(fromMsg) : "")}</textarea></label>
      <div class="grid2"><label class="f">${L() === "en" ? "Price ($, blank = pending)" : "Precio ($)"}<input class="in" id="cPrice" inputmode="decimal"></label><label class="f">${L() === "en" ? "Days added (blank = pending)" : "Días extra"}<input class="in" id="cDays" type="number"></label></div>
      ${moneyReady() ? `<label class="f">🔒 ${L() === "en" ? "Your cost ($, team only, never shown to the family)" : "Tu costo ($, solo el equipo)"}<input class="in" id="cCost" inputmode="decimal"></label>` : ""}
      <div class="f" style="font-size:13px;font-weight:600">${t("rooms")}</div>${roomPicker([])}
      <div class="small">${L() === "en" ? "This posts an approval card in the chat. Nothing changes until a decision-maker approves it." : "Se publica en el chat para aprobación."}</div>
      <button class="btn primary" id="save">${L() === "en" ? "Send for approval" : "Enviar para aprobar"}</button>`, (m) => {
      bindPills(m);
      let made = null;
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const n = (S.D.changes.reduce((x, c) => Math.max(x, c.number), 0) || 0) + 1;
        const c = await sb.from("changes").insert({ project_id: S.project.id, number: n, title: val(m, "cTitle") || "Change " + n, current_version: 1, status: "sent" }).select().single(); if (c.error) throw c.error;
        const pr = val(m, "cPrice"), dy = val(m, "cDays");
        const cv = await sb.from("change_versions").insert({ change_id: c.data.id, project_id: S.project.id, version: 1, scope: val(m, "cScope") || val(m, "cTitle"), price_cents: pr === "" ? null : toCents(pr), days_impact: dy === "" ? null : Number(dy), room_ids: pickedRooms(m) }).select().single(); if (cv.error) throw cv.error;
        if (val(m, "cCost")) await upsert("change_costs", { change_version_id: cv.data.id, project_id: S.project.id, materials_cents: toCents(val(m, "cCost")) }, "change_version_id");
        await translateNow({ change_version_id: cv.data.id });
        const th = fromMsg ? S.D.threads.find((x) => x.id === fromMsg.thread_id) : await threadFor("general");
        const mr = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, kind: "approval", body: val(m, "cTitle"), lang: L(), meta: { change_id: c.data.id }, client_id: uid() }).select().single();
        if (mr.error) throw mr.error;
        notify("change_needs_approval", c.data.id);
        if (cv.data.price_cents != null && cv.data.days_impact != null) made = { id: c.data.id, cv: cv.data, extra: { number: n, title: val(m, "cTitle") } };
      }).then((ok) => { if (ok && made) afterChangeCreated(made.id, made.cv, made.extra); });
    });
  }
  async function approveChange(id, ver) {
    const ch = S.D.changes.find((c) => c.id === id); const cv = S.D.changeVersions.find((x) => x.change_id === id && x.version === Number(ver));
    if (!ch || !cv) return;
    if (cv.price_cents == null || cv.days_impact == null) { toast(L() === "en" ? "The project lead is still pricing this." : "Falta precio y tiempo."); return; }
    if (cv.valid_until && cv.valid_until < today()) { toast(L() === "en" ? "This price expired. Ask the project lead for an updated price." : "Este precio ya venció."); return; }
    const tTitle = recText("change_version", cv.id, "title", ch.title), tScope = recText("change_version", cv.id, "scope", cv.scope);
    const orig = tTitle !== ch.title || tScope !== cv.scope ? ` [Original: ${ch.title} · ${cv.scope}]` : "";
    const incl = (cv.includes || []).length ? ` · Included: ${cv.includes.join("; ")}` : "", excl = (cv.excludes || []).length ? ` · Not included: ${cv.excludes.join("; ")}` : "";
    const summary = `Change #${ch.number} v${ver}: ${tTitle} · +${fMoney(cv.price_cents)} · ${cv.days_impact || 0} days · ${tScope}${incl}${excl}${cv.valid_until ? " · price good until " + cv.valid_until : ""}${orig}`;
    openModal(t("approve"), `<div class="card"><b>${esc(tTitle)}</b><span class="muted">${esc(summary)}</span></div><div class="small">${t("decision_note")}</div><button class="btn primary" id="save">${t("approve")}</button>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const r = await sb.rpc("approve_record", { p_kind: "change", p_record: id, p_version: Number(ver), p_decision: "approved", p_summary: summary, p_device: navigator.userAgent.slice(0, 180) });
        if (r.error) throw r.error; notify("change_approved", id);
      });
    });
  }
  async function approveSchedule() {
    const sch = S.D.schedule.filter((x) => !x.approved_at);
    const summary = "Payment schedule: " + S.D.schedule.map((x) => `${x.n}. ${x.label} ${fMoney(x.amount_cents)}${x.trigger_note ? " (" + x.trigger_note + ")" : ""}`).join("; ") + ` · Contract ${fMoney((S.D.contract || {}).total_cents)}`;
    openModal(t("approve_schedule"), `<div class="card"><span class="muted" style="color:var(--ink)">${esc(summary)}</span></div><div class="small">${t("decision_note")}</div><button class="btn primary" id="save">${t("approve")}</button>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const r = await sb.rpc("approve_record", { p_kind: "payment_schedule", p_record: S.project.id, p_version: 0, p_decision: "approved", p_summary: summary, p_device: navigator.userAgent.slice(0, 180) });
        if (r.error) throw r.error; notify("schedule_approved", S.project.id);
      });
    });
    return sch;
  }

  /* --------------------------- quick buttons: logged in the chat, plus a prewritten text from the lead's phone */
  // Start today's crew day for work that has none (team only): a visit for today at the job's start time, no access needed.
  async function startCrewDay(actId) {
    const a = (S.D.activities || []).find((x) => x.id === actId); if (!a) throw new Error(t("not_saved"));
    const vr = await sb.from("visits").insert({ project_id: S.project.id, activity_id: a.id }).select().single(); if (vr.error) throw vr.error;
    const st = ((S.project.settings || {}).day_start || "07:00").slice(0, 5);
    const p = await sb.rpc("publish_visit_version", { p_visit: vr.data.id, p_date: today(), p_from: st, p_to: null, p_until: null, p_rooms: a.room_ids || [], p_prep: null, p_shutoff: null, p_needs_access: false, p_note: null, p_by_phone: false });
    if (p.error) throw p.error;
    S.D.visits = (S.D.visits || []).concat([Object.assign({}, vr.data, { current_version: p.data || 1 })]);
    return vr.data.id;
  }
  async function quick(key, visitId) {
    if (String(visitId).startsWith("new:")) {
      try { visitId = await startCrewDay(visitId.slice(4)); await loadAll(); }
      catch (e) { console.warn(e); toast(t("not_saved")); return; }
    }
    let eta = "";
    if (key === "late" || key === "on_the_way") {
      eta = await askTime(key === "late" ? t("eta_q") : (L() === "en" ? "Arriving around" : "Llegada aproximada"));
      if (eta === null) return;
    }
    const status = { on_the_way: "on_the_way", late: "late", arrived: "arrived", done: "done" }[key];
    if (isSub()) {
      const meta = { key, who: (S.myName || nameOf(S.email)).split(" ")[0], eta: eta || "" };
      const r = await sb.rpc("crew_status", { p_visit: visitId, p_status: status, p_eta: eta || "", p_body: QUICK[key].en(meta), p_meta: meta });
      if (r.error || r.data !== "ok") { toast(t("not_saved")); return; }
      notify("crew_" + key, visitId, { eta }); toast("✓ " + t("saved")); loadAll(); return;
    }
    const u = await sb.from("visits").update({ crew_status: status, eta: eta || null }).eq("id", visitId);
    if (u.error) { toast(t("not_saved")); return; }
    const th = await threadFor("visit", visitId);
    const meta = { key, who: (S.myName || nameOf(S.email)).split(" ")[0], eta: eta || "" };
    await queueMessage({ thread_id: th.id, kind: "quick", body: QUICK[key].en(meta), meta });
    notify("crew_" + key, visitId, { eta });
    const phones = S.D.members.filter((m) => m.role === "decision" && m.phone).map((m) => m.phone.replace(/[^\d+]/g, ""));
    const text = QUICK[key].en(meta) + " (Mason Pacific Remodeling app)";
    const vv = S.D.visits.find((x) => x.id === visitId); const va = vv && S.D.activities.find((x) => x.id === vv.activity_id);
    if (key === "done" && moneyReady() && !(va && (va.sub_emails || []).length)) { loadAll(); modalLaborDay(visitId, phones.length ? () => openModal(t("text_family"), `<div class="card"><span>${esc(text)}</span></div><a class="btn primary" style="text-decoration:none" href="sms:${phones.join(",")}${/iPhone|iPad/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(text)}">${t("text_family")}</a>`) : null); return; }
    if (phones.length) {
      openModal(t("text_family"), `<div class="card"><span>${esc(text)}</span></div><a class="btn primary" style="text-decoration:none" href="sms:${phones.join(",")}${/iPhone|iPad/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(text)}">${t("text_family")}</a><div class="small">${L() === "en" ? "Already saved in the app. The text is optional." : "Ya quedó en la app. El texto es opcional."}</div>`);
    } else toast("✓ " + t("saved"));
    loadAll();
  }
  function askTime(title) {
    return new Promise((res) => {
      const now = new Date(Date.now() + 30 * 60000);
      const m = openModal(title, `<label class="f">${esc(title)}<input class="in" type="time" id="qT" value="${pad(now.getHours())}:${pad(Math.round(now.getMinutes() / 15) * 15 % 60)}"></label><button class="btn primary" id="ok">${t("send")}</button>`);
      m.querySelector("#ok").onclick = () => { const v = val(m, "qT"); closeModal(true); res(v ? fTime(v) : ""); };
      m.querySelector("[data-x]").onclick = () => { closeModal(true); res(null); };
    });
  }

  /* --------------------------- photos: pick, shrink, optional markup, queue */
  async function shrink(file) {
    if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) return file;
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const sc = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    } catch (e) { return file; }
  }
  function markup(blob) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const m = openModal(t("markup"), `<div class="mk"><canvas id="mkc"></canvas></div><div class="row"><button class="btn ghost small" id="mkUndo">${L() === "en" ? "Undo" : "Deshacer"}</button><button class="btn ghost small" id="mkCircle">○</button><button class="btn ghost small" id="mkArrow">➚</button><button class="btn ghost small" id="mkPen">✎</button></div>
        <label class="f">${L() === "en" ? "Caption (optional)" : "Nota (opcional)"}<textarea class="in grow" id="mkCap" rows="3"></textarea></label><button class="btn primary" id="mkDone">${t("send")}</button>`);
      const cv = m.querySelector("#mkc"); const ctx = cv.getContext("2d"); const img = new Image();
      let tool = "circle", strokes = [], cur = null;
      img.onload = () => { cv.width = img.naturalWidth; cv.height = img.naturalHeight; draw(); };
      img.src = url;
      const lw = () => Math.max(4, cv.width / 160);
      function draw() {
        ctx.drawImage(img, 0, 0); ctx.strokeStyle = "#FF5C18"; ctx.lineWidth = lw(); ctx.lineCap = "round"; ctx.lineJoin = "round";
        for (const s of strokes.concat(cur ? [cur] : [])) {
          ctx.beginPath();
          if (s.t === "pen") { s.p.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); }
          else { const [a, b] = [s.p[0], s.p[s.p.length - 1]];
            if (s.t === "circle") { ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 || 1, Math.abs(b[1] - a[1]) / 2 || 1, 0, 0, 7); }
            else { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), h = lw() * 4; ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - h * Math.cos(ang - 0.5), b[1] - h * Math.sin(ang - 0.5)); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - h * Math.cos(ang + 0.5), b[1] - h * Math.sin(ang + 0.5)); } }
          ctx.stroke();
        }
      }
      const pt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
      cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); cur = { t: tool, p: [pt(e)] }; modalDirty = true; };
      cv.onpointermove = (e) => { if (!cur) return; cur.p.push(pt(e)); draw(); };
      cv.onpointerup = () => { if (cur) strokes.push(cur); cur = null; draw(); };
      m.querySelector("#mkUndo").onclick = () => { strokes.pop(); draw(); };
      [["mkCircle", "circle"], ["mkArrow", "arrow"], ["mkPen", "pen"]].forEach(([id, k]) => (m.querySelector("#" + id).onclick = () => (tool = k)));
      m.querySelector("#mkDone").onclick = () => { const cap = val(m, "mkCap"); cv.toBlob((b) => { closeModal(true); URL.revokeObjectURL(url); resolve({ blob: b, markup: strokes.length ? { strokes: strokes.map((s) => ({ t: s.t, p: s.p.filter((_, i, a) => s.t === "pen" || i === 0 || i === a.length - 1) })) } : null, caption: cap }); }, "image/jpeg", 0.85); };
      m.querySelector("[data-x]").onclick = () => { closeModal(true); URL.revokeObjectURL(url); resolve(null); };
    });
  }
  async function pickAndSend(files, target) {
    const list = [];
    for (const f of files) {
      if (/^video\//.test(f.type)) {
        if (f.size > 80 * 1024 * 1024) { toast(L() === "en" ? "Video is too long (keep it under 60 seconds)." : "El video es muy largo."); continue; }
        list.push({ blob: f, name: f.name || "video.mp4", kind: "video" }); continue;
      }
      const small = await shrink(f);
      const canDraw = /^image\/(jpeg|png|webp)$/.test(small.type || "");
      const marked = files.length === 1 && canDraw ? await markup(small) : { blob: small };
      if (!marked) return;
      list.push({ blob: marked.blob, name: "photo.jpg", kind: "photo", markup: marked.markup, caption: marked.caption });
    }
    if (!list.length) return;
    if (target && target.room) {
      for (const it of list) { try { await uploadBlob(it.blob, { name: it.name, kind: it.kind, client_id: uid(), parent_kind: "room", parent_id: target.room, markup: it.markup, caption: it.caption }); } catch (e) { toast(t("not_saved")); } }
      loadAll(); return;
    }
    const inp = document.getElementById("msg");
    const cap = list.map((x) => x.caption).filter(Boolean).join(" ");
    if (inp && cap && !inp.value) inp.value = cap;
    await sendText({ kind: list.some((x) => x.kind === "video") ? "video" : "photo", files: list });
  }

  /* --------------------------- voice notes (transcribed and translated on the server) */
  let rec = null;
  async function toggleMic(btn) {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const chunks = []; rec = new MediaRecorder(stream, { mimeType: type });
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => { stream.getTracks().forEach((x) => x.stop()); rec = null; btn.style.background = "var(--primary)"; const blob = new Blob(chunks, { type }); if (blob.size < 2000) return; await sendText({ kind: "voice", files: [{ blob, name: "voice." + (type.includes("webm") ? "webm" : "m4a"), kind: "voice" }] }); };
      rec.start(); btn.style.background = "var(--err)"; toast(L() === "en" ? "Recording… tap again to send" : "Grabando… toca otra vez para enviar");
      setTimeout(() => rec && rec.state === "recording" && rec.stop(), 120000);
    } catch (e) { toast(L() === "en" ? "Microphone not available." : "Micrófono no disponible."); }
  }

  /* --------------------------- push alerts */
  async function enablePush() {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) { toast(/iPhone|iPad/.test(navigator.userAgent) ? (L() === "en" ? "On iPhone, add the app to your Home Screen first (Share → Add to Home Screen), then open it from there." : "En iPhone, primero agrégala a la pantalla de inicio.") : "Alerts aren't supported on this browser."); return; }
      const perm = await Notification.requestPermission(); if (perm !== "granted") { toast(L() === "en" ? "Alerts are off for this phone." : "Avisos apagados."); return; }
      const reg = await navigator.serviceWorker.ready;
      let key = CFG.vapidPublicKey;
      if (!key) { const r = await fetch("/api/push-key", { headers: { Authorization: "Bearer " + (await token()) } }); const j = await r.json().catch(() => ({})); key = j.publicKey; }
      if (!key) { toast(L() === "en" ? "Alerts will be available shortly. Email alerts are on." : "Pronto. Los avisos por correo están activos."); return; }
      const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((key.length + 3) % 4));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
      const j = sub.toJSON();
      const r = await sb.from("push_subscriptions").upsert({ endpoint: j.endpoint, email: S.email, keys: j.keys, user_agent: navigator.userAgent.slice(0, 200) }); if (r.error) throw r.error;
      toast("✓ " + (L() === "en" ? "Alerts on for this phone" : "Avisos activados"));
    } catch (e) { toast(t("not_saved")); }
  }

  /* ------------------------------------------------------------------ events */
  function bind() {
    const ep = $app.querySelector("#estPdf"); if (ep) ep.onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) estReadPdf(f); };
    $app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { S.page = null; S.tab = b.dataset.tab; go(b.dataset.tab === "chat" ? "chat" : b.dataset.tab); }));
    $app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); go(b.dataset.go); }));
    $app.querySelectorAll("[data-sched]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); S.schedView = b.dataset.sched; LS.set("ra-sched-view", S.schedView); go("schedule"); }));
    $app.querySelectorAll("[data-act]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); act(b.dataset.act, b); }));
    const rq = document.getElementById("rcQ"); // Receipts search filters the list in place (keeps the keyboard up)
    if (rq) { const run = () => { const q = rq.value.trim().toLowerCase(); S.rcQ = rq.value; document.querySelectorAll("#rcList .rcrow").forEach((r) => (r.hidden = !!q && !(r.dataset.text || "").includes(q))); }; rq.oninput = run; run(); }
    const inp = document.getElementById("msg"); if (inp) inp.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendText(); } }; // the keyboard's Send key sends; Shift+Enter makes a new line
    const pick = document.getElementById("pick"); if (pick) pick.onchange = () => { const f = [...pick.files]; pick.value = ""; if (f.length) pickAndSend(f.slice(0, 10)); };
  }
  async function act(a, el) {
    const id = el.dataset.id;
    switch (a) {
      case "back": history.length > 1 ? history.back() : go(S.tab); break;
      case "settings": modalSettings(); break;
      case "all-jobs": location.hash = "jobs"; break;
      case "est-line": { const l = id ? (S.D.estLines || []).find((x) => x.id === id) : null; modalEstLine(l, !!el.dataset.addon); break; }
      case "est-line-view": { const l = estLinesAll().find((x) => x.id === id); if (l) openModal(esc(l.title), `<span class="small">${esc(estSeesPrices() ? priceTxt(l) : qtyTxt(l.est_qty, l.unit))}</span>${l.details ? `<p>${esc(l.details)}</p>` : ""}<span class="small">${qtyTxt(lineUsed(l), l.unit)} ${L() === "en" ? "used" : "usados"}</span>${estStatus() === "accepted" && l.section === "base" ? `<span class="small">${L() === "en" ? "Signed. A change is a change order." : "Firmado. Un cambio es una orden de cambio."}</span>` : ""}`); break; }
      case "ct-make": modalMakeContract(); break;
      case "ct-pdf": { const a = jobContract(); if (a) openAgreementPdf(a); } break;
      case "ct-record": modalRecordCancel(); break;
      case "ct-details": modalContractDetails(); break;
      case "est-send": try { await estSend(); } catch (e) { console.warn(e); toast(e.message || t("not_saved")); } break;
      case "est-notes": modalEstNotes(); break;
      case "est-log": modalEstLog(); break;
      case "est-logged": modalEstLogged(); break;
      case "agreement-void": modalDraftAside(el.dataset.id); break;
      case "day-sel": S.planDay = el.dataset.d; render(); break;
      case "day-tog": dayToggle(el.dataset.id); break;
      case "day-plan": modalDayPlan(el.dataset.d); break;
      case "day-ask": modalDayAsk(el.dataset.d, false); break;
      case "day-askday": modalDayAsk(null, true); break;
      case "day-req": dayReq(el.dataset.id, el.dataset.to); break;
      case "day-unask": { const r = await sb.from("day_items").update({ archived_at: new Date().toISOString() }).eq("id", el.dataset.id); toast(r.error ? t("not_saved") : "✓ " + t("saved"), !!r.error); loadAll(); break; }
      case "est-bill": modalEstBill(); break;
      case "est-link": modalEstLinkCosts(); break;
      case "est-ack": await estAck(id); break;
      case "est-ask": { const l = estLinesAll().find((x) => x.id === id); const th = (S.D.threads || []).find((x) => x.kind === "general");
        if (th) { S.chatThread = th.id; LS.set("ra-draft-" + th.id, (L() === "en" ? "Question about " : "Pregunta sobre ") + (l ? l.title : "") + ": "); go("chat/" + th.id); } else go("chat"); break; }
      case "est-sched": modalEstSched(); break;
      case "est-want": { const r = await sb.rpc("request_addon", { p_line: id }); if (r.error || !["ok", "already"].includes(r.data)) { toast(t("not_saved")); break; }
        const l = (S.D.estLines || []).find((x) => x.id === id), th = (S.D.threads || []).find((x) => x.kind === "general");
        if (l && th && r.data === "ok") { const body = (L() === "en" ? "I'm interested in this add-on from the estimate: " : "Me interesa este extra del presupuesto: ") + l.title; await queueMessage({ thread_id: th.id, kind: "text", body, meta: { estimate_line: l.id } }); }
        toast(L() === "en" ? "✓ Sent. You'll get a price to sign." : "✓ Enviado. Te llega un precio para firmar."); loadAll(); break; }
      case "est-addon": { const l = (S.D.estLines || []).find((x) => x.id === id); if (!l) { go("estimate"); break; } if (!seesProfit()) { go("estimate"); break; }
        try { await estAddonToChange(l); } catch (e) { console.warn(e); toast(e.message || t("not_saved")); } break; }
      case "job-details": closeModal(true); modalJob(jobRow(S.project.id)); break;
      case "print": window.print(); break;
      case "add-sel": modalAddSelection(id); break;
      case "sel": modalSelection(S.D.selections.find((x) => x.id === id)); break;
      case "add-punch": modalPunch(); break;
      case "punch": modalPunch(S.D.punch.find((x) => x.id === id)); break;
      case "add-cost": {
        const en = L() === "en";
        openModal(en ? "Add a cost" : "Agregar un gasto", `<label class="btn ghost" style="position:relative">${ic("cam", 20, 2)} ${en ? "Receipt photo (optional)" : "Foto del recibo (opcional)"}<input type="file" id="cF" accept="image/*,application/pdf" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
          <div class="small" id="cMsg">${en ? "No receipt? Just type who it was paid to and the total. With a photo, the app reads them for you." : "¿Sin recibo? Escribe a quién y el total. Con foto, la app los lee."}</div>
          <div id="cPrev"></div>
          <div class="grid2"><label class="f">${en ? "Store / vendor" : "Tienda"}<input class="in" id="cV" placeholder="Home Depot"></label><label class="f">${en ? "Total ($)" : "Total ($)"}<input class="in" id="cT" inputmode="decimal"></label></div>
          <div class="grid2"><label class="f">${t("date")}<input class="in" type="date" id="cD" value="${today()}"></label><label class="f">${t("trade")}<select class="in" id="cTr">${TRADES.map((x) => `<option value="${x}">${esc(workLabel(x))}</option>`).join("")}</select></label></div>
          <label class="f">${t("room")}<select class="in" id="cR"><option value="">—</option>${S.D.rooms.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select></label>
          <label class="f">${en ? "Change order (optional)" : "Cambio (opcional)"}<select class="in" id="cC"><option value="">—</option>${S.D.changes.map((c) => `<option value="${c.id}">#${c.number} ${esc(c.title)}</option>`).join("")}</select></label>
          ${estReady() && estBase().length ? `<label class="f">${en ? "Which estimate line is this for?" : "¿Para qué línea del presupuesto?"}<select class="in" id="cEL"><option value="">${en ? "Not on the estimate (overhead)" : "No está en el presupuesto"}</option>${estBase().map((l) => `<option value="${l.id}">${esc(l.title)}</option>`).join("")}</select><span class="small" id="cELs"></span></label>` : ""}
          ${moneyReady() ? `<label class="f">${en ? "For which work" : "Para qué trabajo"}<select class="in" id="cW">${workOptions(el.dataset.work || "")}</select></label>
          <div class="grid2"><label class="f">${en ? "Kind" : "Tipo"}<select class="in" id="cK"><option value="materials">${catName("materials")}</option><option value="other">${catName("other")}</option><optgroup label="${en ? "Job expense (never billed to the family)" : "Gasto de la obra (no se cobra)"}">${expOptions("")}</optgroup></select></label><label class="check" style="border:0">${en ? "This is a return (money back)" : "Es devolución (reembolso)"}<input type="checkbox" id="cRet"></label></div>
          <label class="f" id="cPctW" hidden>${en ? "How much of this tool counts against this job?" : "¿Cuánto de esta herramienta va a esta obra?"}<div class="chips" id="cPctC">${[100, 50, 25].map((v) => `<button type="button" class="pill" data-pc="${v}" aria-pressed="${v === 100}">${v}%</button>`).join("")}</div><input class="in" id="cPct" inputmode="numeric" value="100" aria-label="${en ? "Percent to this job" : "Porcentaje a esta obra"}"><span class="small">${en ? "The rest is company overhead, outside this job's profit." : "El resto es gasto general de la empresa."}</span></label>
          <div id="cMats"></div>` : ""}
          ${linesReady() ? `<div id="cLines"></div>` : ""}
          <label class="f">${linesReady() ? (en ? "Note (optional)" : "Nota (opcional)") : (en ? "Items / note" : "Artículos / nota")}<textarea class="in" id="cN" rows="${linesReady() ? 2 : 3}"></textarea></label>
          <button class="btn primary" id="save">${t("save")}</button><div class="small">${t("private_team")}</div>`, (m) => {
          let att = null, reading = null;
          const showMats = () => { const box = m.querySelector("#cMats"); if (!box) return; const w = val(m, "cW");
            const list = MX().mats.filter((x) => !x.archived_at && x.status !== "picked_up" && (!w || x.activity_id === w));
            box.innerHTML = list.length ? `<div class="f" style="font-size:13px;font-weight:600">${en ? "Which listed items did you buy?" : "¿Qué compraste de la lista?"}</div>` + list.slice(0, 20).map((x) => `<label class="check">${x.qty ? esc(String(x.qty)) + " × " : ""}${esc(x.name)}${x.est_cents ? " · " + fMoney(x.est_cents) : ""}<input type="checkbox" class="cMat" value="${x.id}"></label>`).join("") : ""; };
          // Receipt lines: each starts as "same as the receipt"; change trade or work only where it differs.
          let rows = [], tax = null;
          const lineAmounts = () => { const T = toCents(val(m, "cT")); const items = rows.filter((r) => r.name.trim() && r.amount > 0); const sum = items.reduce((a, r) => a + r.amount, 0);
            const rest = tax != null && T - sum - tax > 50 ? T - sum - tax : 0;
            const all = items.concat(rest ? [{ name: en ? "Rest of receipt (couldn't read)" : "Resto del recibo (no se leyó)", amount: rest, trade: "", work: "", is_rest: true }] : []);
            const base = all.reduce((a, r) => a + r.amount, 0); let left = T;
            all.forEach((r, i) => { r.share = i === all.length - 1 ? left : Math.round((T * r.amount) / (base || 1)); left -= r.share; });
            return { all, T, base }; };
          const tradeOf = (r) => r.trade || val(m, "cTr") || "other";
          const showLines = () => { const box = m.querySelector("#cLines"); if (!box) return;
            const recTr = workLabel(val(m, "cTr") || "other"); const recW = (S.D.activities.find((a) => a.id === val(m, "cW")) || {}).title || (en ? "no work" : "sin trabajo");
            const { all, T, base } = lineAmounts(); const sums = {}; all.forEach((r) => (sums[tradeOf(r)] = (sums[tradeOf(r)] || 0) + r.share));
            box.innerHTML = `<div class="rowh"><b>${en ? "Items" : "Artículos"}</b><span class="small">${en ? `Each follows the receipt (${esc(recTr)} · ${esc(recW)}) unless you change it` : `Cada uno sigue el recibo (${esc(recTr)} · ${esc(recW)}) si no lo cambias`}</span></div>
              ${rows.map((r, i) => `<div class="card" style="padding:10px;gap:6px"><div class="grid2" style="grid-template-columns:minmax(0,1fr) 96px"><input class="in lnN" data-i="${i}" value="${esc(r.name)}" placeholder="${en ? "Item" : "Artículo"}"><input class="in lnA" data-i="${i}" inputmode="decimal" value="${r.amount ? (r.amount / 100).toFixed(2) : ""}" placeholder="$"></div>
                <div class="grid2"><select class="in lnT" data-i="${i}"><option value="">${en ? "Same trade" : "Mismo oficio"} (${esc(recTr)})</option>${TRADES.map((x) => `<option value="${x}" ${r.trade === x ? "selected" : ""}>${esc(workLabel(x))}</option>`).join("")}</select>
                ${moneyReady() ? `<select class="in lnW" data-i="${i}"><option value="">${en ? "Same work" : "Mismo trabajo"}</option>${S.D.activities.map((a) => `<option value="${a.id}" ${r.work === a.id ? "selected" : ""}>${esc(a.title)}</option>`).join("")}</select>` : ""}</div>
                ${r.material ? `<span class="small">✓ ${en ? "On the shopping list" : "En la lista de compras"}: ${esc((MX().mats.find((x) => x.id === r.material) || {}).name || "")}</span>` : ""}</div>`).join("")}
              <button type="button" class="btn small ghost" id="lnAdd">+ ${en ? "Add item" : "Agregar artículo"}</button>
              ${all.length ? `<div class="card" style="gap:4px">${all.filter((r) => r.is_rest).map((r) => `<div class="rowh small"><span>${esc(r.name)}</span><span>${fMoney(r.share)}</span></div>`).join("")}
                ${Object.entries(sums).map(([k, v]) => `<div class="rowh small"><span>${esc(workLabel(k))}</span><b>${fMoney(v)}</b></div>`).join("")}
                <div class="rowh"><b>${en ? "Total" : "Total"}${tax != null ? ` <span class="small" style="font-weight:400">(${en ? "includes tax" : "incluye impuesto"} ${fMoney(tax)}, ${en ? "shared by price" : "repartido por precio"})</span>` : ""}</b><b>${T ? fMoney(T) + " ✓" : "—"}</b></div></div>` : ""}`;
            box.querySelectorAll(".lnN").forEach((el) => (el.oninput = () => { rows[el.dataset.i].name = el.value; }));
            box.querySelectorAll(".lnA").forEach((el) => (el.onchange = () => { rows[el.dataset.i].amount = toCents(el.value); showLines(); }));
            box.querySelectorAll(".lnT").forEach((el) => (el.onchange = () => { rows[el.dataset.i].trade = el.value; modalDirty = true; showLines(); }));
            box.querySelectorAll(".lnW").forEach((el) => (el.onchange = () => { rows[el.dataset.i].work = el.value; modalDirty = true; showLines(); }));
            box.querySelector("#lnAdd").onclick = () => { rows.push({ name: "", amount: 0, trade: "", work: "" }); showLines(); const ns = box.querySelectorAll(".lnN"); ns[ns.length - 1].focus(); };
          };
          // Match a receipt line to an open shopping-list item by shared words ("Exterior paint 5 gal" ~ "BEHR exterior paint 5gal").
          const words = (x) => new Set(String(x || "").toLowerCase().replace(/[^a-z0-9áéíóúñ ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !["gal", "the", "and", "for", "con", "pkg", "each"].includes(w)));
          const matchMat = (name) => { const a = words(name); let best = null, bestN = 0;
            MX().mats.filter((x) => !x.archived_at && x.status !== "picked_up").forEach((x) => { const b = words(x.name); const n = [...b].filter((w) => a.has(w)).length; if (n > bestN && (n >= 2 || (b.size === 1 && n === 1))) { best = x; bestN = n; } });
            return best; };
          const cw = m.querySelector("#cW"); if (cw) { cw.onchange = () => { showMats(); showLines(); }; showMats(); }
          const ctr = m.querySelector("#cTr"); if (ctr) ctr.addEventListener("change", showLines);
          const ct = m.querySelector("#cT"); if (ct) ct.addEventListener("change", showLines);
          showLines();
          const msg = (h, warn) => { const d = m.querySelector("#cMsg"); d.innerHTML = h; d.style.color = warn ? "var(--warn)" : ""; d.style.fontWeight = warn ? "600" : ""; };
          // Suggest the estimate line from the store name (landfill -> haul-off, restroom rental -> restroom, stores -> at cost). Never overrides a pick.
          const cel = m.querySelector("#cEL"); let celPicked = false;
          const suggestEL = () => { if (!cel || celPicked) return; const sg = suggestLine(val(m, "cV")); cel.value = sg ? sg.id : ""; const h = m.querySelector("#cELs"); if (h) h.textContent = sg ? (en ? "Suggested from the store name" : "Sugerido por la tienda") : ""; };
          if (cel) { cel.onchange = () => { celPicked = true; const h = m.querySelector("#cELs"); if (h) h.textContent = ""; }; const cv = m.querySelector("#cV"); if (cv) cv.addEventListener("input", suggestEL); }
          // Job expense: no estimate line; tools can count only partly against the job.
          const ck = m.querySelector("#cK"); let ckPicked = false;
          const showKind = () => { if (!ck) return; const ex = !!EXP[ck.value]; const elw = cel && cel.closest("label"); if (elw) elw.hidden = ex; if (ex && cel) cel.value = "";
            const pw = m.querySelector("#cPctW"); if (pw) pw.hidden = ck.value !== "exp_tools"; };
          if (ck) { ck.onchange = () => { ckPicked = true; showKind(); };
            const cv2 = m.querySelector("#cV"); if (cv2) cv2.addEventListener("input", () => { if (ckPicked) return; const k = expSuggest(val(m, "cV")); if (k && !(cel && cel.value)) { ck.value = k; showKind(); } });
            m.querySelectorAll("[data-pc]").forEach((b) => (b.onclick = () => { m.querySelector("#cPct").value = b.dataset.pc; m.querySelectorAll("[data-pc]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); })); }
          m.querySelector("#cF").onchange = () => {
            const f = m.querySelector("#cF").files[0]; if (!f) return;
            modalDirty = true; att = null;
            reading = (async () => {
              msg(en ? "Saving photo…" : "Guardando foto…");
              const blob = /pdf/.test(f.type) ? f : await shrink(f);
              if (!/pdf/.test(f.type)) m.querySelector("#cPrev").innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="" style="max-width:100%;max-height:220px;border-radius:10px">`;
              att = await uploadBlob(blob, { name: f.name || "receipt.jpg", kind: /pdf/.test(f.type) ? "pdf" : "photo", client_id: uid(), parent_kind: "cost", private_to_team: true });
              msg(en ? "Reading receipt…" : "Leyendo recibo…");
              try {
                const r = await api("receipt", { project_id: S.project.id, attachment_id: att.id });
                const set = (id, v) => { const el = m.querySelector("#" + id); if (el && v != null && v !== "") el.value = v; };
                set("cV", r.vendor); setTimeout(suggestEL, 0); setTimeout(() => { const ck2 = m.querySelector("#cK"); if (ck2 && !ckPicked && !(cel && cel.value)) { const k = expSuggest(r.vendor); if (k) { ck2.value = k; showKind(); } } }, 0); set("cT", r.total != null ? r.total.toFixed(2) : null); set("cD", r.date); set("cTr", r.trade);
                if (linesReady()) {
                  tax = r.tax != null ? Math.round(r.tax * 100) : null;
                  rows = (r.items || []).filter((i) => i.amount != null).map((i) => ({ name: `${i.qty && i.qty !== 1 ? i.qty + "× " : ""}${i.name}`, qty: i.qty, amount: Math.round(i.amount * 100), trade: "", work: "", material: (matchMat(i.name) || {}).id || "" }));
                  showLines();
                  rows.forEach((x) => { if (x.material) { const cb = m.querySelector(`.cMat[value="${x.material}"]`); if (cb) cb.checked = true; } });
                } else {
                  const items = (r.items || []).map((i) => `${i.qty && i.qty !== 1 ? i.qty + "× " : ""}${i.name}${i.amount != null ? " $" + i.amount.toFixed(2) : ""}`).join("\n");
                  set("cN", [items, r.tax != null ? (en ? "Tax $" : "Impuesto $") + r.tax.toFixed(2) : ""].filter(Boolean).join("\n"));
                }
                if (r.readable) msg("✓ " + (en ? "Filled in from the receipt. Check the total before saving." : "Llenado del recibo. Revisa el total antes de guardar."));
                else msg("! " + (en ? "Couldn't read everything" : "No se pudo leer todo") + (r.note ? ": " + esc(r.note) : "") + ". " + (en ? "Fill in what's missing." : "Llena lo que falta."), true);
              } catch (e) { msg("! " + esc(e.message || (en ? "Couldn't read it. Fill in by hand." : "No se pudo leer. Llénalo a mano.")) + (e.detail ? `<br><span class="small" style="font-weight:400">${en ? "Reason" : "Motivo"}: ${esc(e.detail)}</span>` : ""), true); }
            })().catch((e) => { msg("! " + (en ? "Photo didn't save. Try again." : "La foto no se guardó. Intenta otra vez."), true); att = null; });
          };
          m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
            if (reading) await reading;
            if (!(toCents(val(m, "cT")) > 0)) throw new Error(en ? "Enter the total." : "Escribe el total.");
            const kind = val(m, "cK") || "materials", ex = !!EXP[kind], pct = kind === "exp_tools" ? Number(val(m, "cPct")) : 100;
            if (ex && !(pct >= 0 && pct <= 100)) throw new Error(en ? "The percent goes from 0 to 100." : "El porcentaje va de 0 a 100.");
            const r = await sb.from("costs").insert({ project_id: S.project.id, vendor: val(m, "cV") || null, total_cents: toCents(val(m, "cT")), spent_on: val(m, "cD") || null, trade: val(m, "cTr"), room_id: val(m, "cR") || null, change_id: val(m, "cC") || null, attachment_id: att ? att.id : null, note: val(m, "cN") || null, ...(val(m, "cEL") && !ex ? { estimate_line_id: val(m, "cEL") } : {}),
              ...(moneyReady() ? { activity_id: val(m, "cW") || null, category: kind, is_return: !!(m.querySelector("#cRet") || {}).checked } : {}), ...(ex && pct !== 100 ? { job_pct: pct } : {}) }).select().single();
            if (r.error) throw r.error;
            if (linesReady()) {
              const { all } = lineAmounts(); const recW = val(m, "cW") || null;
              if (all.length) { const lr = await sb.from("cost_lines").insert(all.map((x, i) => ({ project_id: S.project.id, cost_id: r.data.id, n: i, name: x.name.trim(), qty: x.qty == null ? null : Number(x.qty) || null, amount_cents: x.amount, share_cents: x.share,
                trade: x.trade || null, activity_id: x.work && x.work !== recW ? x.work : null, material_id: x.material || null, is_rest: !!x.is_rest }))); if (lr.error) throw lr.error; }
            }
            const bought = [...m.querySelectorAll(".cMat:checked")].map((c) => c.value);
            if (bought.length) { const u = await sb.from("materials").update({ status: "picked_up", cost_id: r.data.id, updated_at: new Date().toISOString() }).in("id", bought); if (u.error) throw u.error; }
            if (r.error) throw r.error;
          });
        });
        break;
      }
      case "confirm": confirmAccess(id, el.dataset.ver); break;
      case "suggest": modalSuggest(id, el.dataset.ver); break;
      case "quick": quick(el.dataset.k, id); break;
      case "flag-ok": { const r = await sb.from("flag_reviews").insert({ project_id: S.project.id, flag_key: el.dataset.k, decision: "ok" }); if (r.error) toast(t("not_saved")); else loadAll(); break; }
      case "add-task": modalTask(); break;
      case "work-money": { const a = S.D.activities.find((x) => x.id === id); if (a) modalWorkMoney(a); break; }
      case "material": modalMaterial(MX().mats.find((x) => x.id === id)); break;
      case "add-material": modalMaterial(null); break;
      case "mat-next": { const mt = MX().mats.find((x) => x.id === id); if (!mt) break; const nx = { to_buy: "ordered", ordered: "picked_up", backordered: "picked_up" }[mt.status] || "to_buy";
        const r = await sb.from("materials").update({ status: nx, updated_at: new Date().toISOString() }).eq("id", id); if (r.error) toast(t("not_saved")); else loadAll(); break; }
      case "chg-cost": modalCostFor("chg", id); break;
      case "opt-cost": modalCostFor("opt", id); break;
      case "crew-rates": modalCrew(); break;
      case "office-hours": { const h = hoursTarget(); if (h.id) modalLaborDay(h.id); else if (h.miss) modalHours({ day: h.miss.day, actId: h.miss.act.id }); else toast(h.label || "—"); break; }
      case "office-price": modalOfficePrice(); break;
      case "fam-send": modalFamSend(el.dataset.k); break;
      case "store-find": modalStoreFind(null); break;
      case "find-edit": { const f = (S.D.finds || []).find((x) => x.id === id); if (f) modalStoreFind(f); break; }
      case "find-ask": { const f = (S.D.finds || []).find((x) => x.id === id); if (f) { const r = await sb.from("store_finds").update({ status: "requested" }).eq("id", f.id); if (r.error) toast(t("not_saved")); else { toast(L() === "en" ? "Sent to the shopping list" : "Va a la lista de compras"); loadAll(); } } break; }
      case "wish-filter": S.wishFilter = el.dataset.k || ""; render(); break;
      case "find-accept": { const f = (S.D.finds || []).find((x) => x.id === id); if (f) { el.disabled = true; try { await findAccept(f); toast(L() === "en" ? "Added to your shopping list" : "Agregado a tu lista"); } catch (e) { toast(t("not_saved")); el.disabled = false; } loadAll(); } break; }
      case "find-price": { const f = (S.D.finds || []).find((x) => x.id === id); if (f) modalFindReply(f, "needs_price"); break; }
      case "find-decline": { const f = (S.D.finds || []).find((x) => x.id === id); if (f) modalFindReply(f, "declined"); break; }
      case "find-change": { const f = (S.D.finds || []).find((x) => x.id === id); if (f) modalChange({ body: `${f.name}${f.store ? " (" + f.store + ")" : ""}${f.note ? ". " + f.note : ""}`, translations: {}, lang: L() }); break; }
      case "sub-agree": { const g = MX().agrees.find((x) => x.id === id); if (g) modalAgreement(g, S.D.activities.find((x) => x.id === g.activity_id)); break; }
      case "labor-day": modalLaborDay(id); break;
      case "hrs-week": S.hrsWeek = el.dataset.w; render(); window.scrollTo(0, 0); break;
      case "hrs-view": S.hrsView = el.dataset.v; render(); break;
      case "hrs-phase": S.hrsPhase = el.dataset.n; render(); break;
      case "hrs-insphase": S.hrsInsPhase = Number(el.dataset.n); render(); break;
      case "hrs-who": S.hrsWho = el.dataset.k; render(); break;
      case "hrs-open": S.hrsOpen = Object.assign({}, S.hrsOpen, { [el.dataset.n]: true }); render(); break;
      case "hrs-add": modalHours({}); break;
      case "hrs-edit": modalHours({ logId: id }); break;
      case "hrs-day": modalHoursDay(el.dataset.d); break;
      case "hrs-person": modalHrsPerson(el.dataset.k); break;
      case "hrs-miss": { const x = hrsMissing()[0]; if (x) modalHours({ day: x.day, actId: x.act.id }); break; }
      case "crew-pay": modalCrewPay(); break;
      case "rc-view": S.rcView = el.dataset.v; if (S.rcView === "budgets" && (S.rcPhase == null || S.rcPhase === "all")) S.rcPhase = String(curPhaseN()); render(); break;
      case "rc-phase": S.rcPhase = el.dataset.n; render(); break;
      case "rc-f": S.rcF = el.dataset.f; S.rcKey = null; S.rcView = "list"; render(); window.scrollTo(0, 0); break;
      case "rc-open-f": S.rcF = el.dataset.f; S.rcKey = el.dataset.k; S.rcView = "list"; render(); window.scrollTo(0, 0); break;
      case "rc-open": modalReceipt(id); break;
      case "rc-selon": S.rcSelOn = !S.rcSelOn; S.rcSel = new Set(); render(); break;
      case "rc-sel": { const st = S.rcSel || (S.rcSel = new Set()); st.has(id) ? st.delete(id) : st.add(id); render(); break; }
      case "rc-bulk": rcBulk(); break;
      case "rc-sharemode": modalReceiptShare(); break;
      case "q-work": { const tw = todayWork(); openModal(L() === "en" ? "Which work is the crew on today?" : "¿En qué trabajo está el equipo hoy?", `<div class="list">${tw.map((a) => `<button class="item" data-qw="${a.id}"><span class="grow ttl">${esc(actLabel(a))}</span></button>`).join("")}</div>`, (m) => m.querySelectorAll("[data-qw]").forEach((b) => (b.onclick = () => { S.qWork = b.dataset.qw; closeModal(true); render(); }))); break; }
      case "rc-shareall": rcShareAll(); break;
      case "fam-rc": modalFamReceipt(id); break;
      case "hrs-csv": payrollCsv(el.dataset.from, el.dataset.to); break;
      case "hrs-range": modalPayrollRange(); break;
      case "final-bill": modalFinalBill(Number(el.dataset.n) || undefined); break;
      case "phase-copy": await phaseCopy(); break;
      case "phase-co": modalPhaseCO(); break;
      case "extra-labor": modalExtraLabor(); break;
      case "bill-ph": S.billPh = Number(el.dataset.n); render(); break;
      case "ask-menu": modalAskMenu(); break;
      case "bin-tab": S.binTab = el.dataset.k; render(); window.scrollTo(0, 0); break;
      case "bill-open": modalBill(id); break;
      case "bill-pdf": { const a2 = (S.D.agreements || []).find((x) => x.id === id); if (a2) openAgreementPdf(a2); } break;
      case "phase-rename": modalPhaseRename(); break;
      case "phase-close": modalPhaseClose(); break;
      case "phase-start": modalPhaseStart(); break;
      case "job-close": jobCloseOrReopen(false); break;
      case "job-reopen": jobCloseOrReopen(true); break;
      case "link-costs": modalLinkCosts(); break;
      case "export-csv": exportCsv(); break;
      case "task": modalTask(S.D.tasks.find((x) => x.id === id)); break;
      case "wk": S.weekStart = addDays(weekDays()[0], Number(el.dataset.d)); render(); break;
      case "sv": S.schedView = el.dataset.v; LS.set("ra-sched-view", S.schedView); render(); break;
      case "add-activity": modalActivity(); break;
      case "prefs-open": if (prefsOn()) modalPrefs(); else toast(L() === "en" ? "This isn't turned on yet." : "Todavía no está activo."); break;
      case "prefs-send": prefsSend(el); break;
      case "prefs-csv": prefsCsv(); break;
      case "prefs-copy": { const txt = (S.prefs || []).filter((r) => r.status !== "not_started").map((r) => `${r.respondent_name || r.respondent_email}\n` + prefsSummary(r.answers || {}).join("\n")).join("\n\n"); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast(L() === "en" ? "Copied" : "Copiado")).catch(() => toast(t("not_saved"))); break; }
      case "prefs-hours": sb.rpc("set_job_hours", { p: S.project.id, p_start: el.dataset.a, p_end: el.dataset.b }).then((r) => { if (r.data === "ok") { S.project.settings = Object.assign({}, S.project.settings || {}, { day_start: el.dataset.a, day_end: el.dataset.b }); toast(L() === "en" ? "Standard hours saved for this job" : "Horario normal guardado"); } else toast(t("not_saved"), true); }); break;
      case "sched-sel": S.schedSel = !S.schedSel; S.schedPick = []; render(); break;
      case "sched-pick": { const id = el.dataset.id; S.schedPick = S.schedPick || []; S.schedPick = S.schedPick.includes(id) ? S.schedPick.filter((x) => x !== id) : S.schedPick.concat(id); render(); break; }
      case "sched-showrm": S.showRemoved = !S.showRemoved; render(); break;
      case "sched-remove": {
        const ids = (S.schedPick || []).slice(); if (!ids.length) break;
        if (!el.dataset.sure) { el.dataset.sure = "1"; el.textContent = L() === "en" ? `Tap again to remove ${ids.length} ${ids.length === 1 ? "day" : "days"}` : `Toca otra vez para quitar ${ids.length}`; break; }
        el.disabled = true;
        removeDays(ids).then(() => { S.schedSel = false; S.schedPick = []; toast(L() === "en" ? "Removed from the schedule" : "Quitado de la agenda"); return loadAll(); }).then(() => { loadJobCrew().catch(() => {}); render(); }).catch((e) => { el.disabled = false; toast(e.message || t("not_saved"), true); });
        break;
      }
      case "activity": if (id) modalActivity(S.D.activities.find((x) => x.id === id)); break;
      case "block": modalBlock(); break;
      case "edit-visit": modalEditVisit(S.D.visits.find((x) => x.id === id)); break;
      case "add-room": modalRoom(); break;
      case "add-room-item": modalRoomItem(id); break;
      case "quote-request": modalQuoteRequest(id); break;
      case "agreement": { const a = (S.D.agreements || []).find((x) => x.id === id); if (a && isFamily() && a.kind === "final_signoff" && (a.body || {}).final_bill && (a.id === (payBill() || {}).id) && familyBill()) modalPayAll(); else if (a) modalAgreementView(a); break; }
      case "agreement-send": { const a = (S.D.agreements || []).find((x) => x.id === id); if (a) modalSendAgreement(a); break; }
      case "agr-filter": S.agrFilter = el.dataset.k; render(); break;
      case "react": toggleReaction(id, el.dataset.e); break;
      case "react-pick": { const p = document.getElementById("rp-" + id); if (p) { p.hidden = !p.hidden; el.setAttribute("aria-expanded", String(!p.hidden)); } break; }
      case "to-agree": modalSaveAgreement({ msg: S.D.messages.find((x) => x.id === id) }); break;
      case "agr-new": modalSaveAgreement({ kind: el.dataset.k }); break;
      case "agree-make": { const ch = S.D.changes.find((c) => c.id === id); const cv = ch && S.D.changeVersions.find((v) => v.change_id === id && v.version === ch.current_version); if (cv) afterChangeCreated(id, cv, { number: ch.number, title: ch.title }); break; }
      case "post-update": modalUpdate(id || null); break;
      case "room-item": modalRoomItem(null, (S.D.roomItems || []).find((x) => x.id === id)); break;
      case "edit-room": modalRoom(S.D.rooms.find((x) => x.id === id)); break;
      case "room-photo": { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*,video/*"; i.multiple = true; i.onchange = () => pickAndSend([...i.files].slice(0, 10), { room: id }); i.click(); break; }
      case "view-photo": { try { const { data } = await sb.auth.getSession(); if (data && data.session) S.session = data.session; } catch (e) {} openViewer(el); break; }
      case "add-photo": {
        const files = await pickFiles("image/*,video/*", true); if (!files.length) break;
        el.disabled = true; const old = el.textContent; el.textContent = "…";
        try { await uploadPhotos(files, el.dataset.pk, id); toast("✓ " + t("saved")); await loadAll(); }
        catch (e) { toast(e.message && e.message.length < 120 ? e.message : t("not_saved")); el.disabled = false; el.textContent = old; }
        break;
      }
      case "open-thread": { const th = await threadFor(el.dataset.kind, el.dataset.ref); if (th) { if (document.getElementById("modal")) closeModal(true); go("chat/" + th.id); } else toast(t("not_saved")); break; }
      case "thread": S.chatThread = id; go(id === "all" ? "chat" : "chat/" + id); break;
      case "attach": document.getElementById("pick").click(); break;
      case "send": sendText(); break;
      case "mic": toggleMic(el); break;
      case "retry": OUT.forEach((o) => delete o.error); flushOutbox(); break;
      case "ask": {
        const people = S.D.members.filter((m) => m.email !== S.email && m.status !== "removed");
        openModal(t("needs_answer"), `<div class="list">${people.map((p) => `<button class="item" data-who="${esc(p.email)}"><div class="grow"><span class="ttl">${esc(p.name || p.email)}</span><span class="small">${esc(t(p.role))}</span></div></button>`).join("")}</div>`, (m) => {
          m.querySelectorAll("[data-who]").forEach((b) => (b.onclick = () => { S.askFrom = b.dataset.who; closeModal(true); toast(t("needs_answer") + ": " + first(S.askFrom)); const ab = document.querySelector(".askbtn"); if (ab) { ab.classList.add("on"); ab.setAttribute("aria-pressed", "true"); } const i = document.getElementById("msg"); if (i) i.focus(); }));
        });
        break;
      }
      case "answered": { const r = await sb.from("messages").update({ answered_at: new Date().toISOString() }).eq("id", id); if (r.error) toast(t("not_saved")); else loadAll(); break; }
      case "orig": { const m = S.D.messages.find((x) => x.id === id); if (m) openModal(t("see_original"), `<div class="card"><span>${esc(msgText(m, true))}</span></div>`); break; }
      case "edit-msg": {
        const m = S.D.messages.find((x) => x.id === id); if (!m) break;
        openModal(L() === "en" ? "Edit message" : "Editar mensaje", `<textarea class="in" id="eBody">${esc(m.body || "")}</textarea><div class="small">${L() === "en" ? "The original stays visible in the edit history." : "El original queda guardado."}</div><button class="btn primary" id="save">${t("save")}</button>`, (mm) => {
          mm.querySelector("#save").onclick = (e) => saving(e.target, async () => { const r = await sb.from("messages").update({ body: val(mm, "eBody"), translations: {} }).eq("id", id); if (r.error) throw r.error; api("translate", { message_id: id }).catch(() => {}); });
        });
        break;
      }
      case "to-change": modalChange(S.D.messages.find((x) => x.id === id)); break;
      case "approve-change": approveChange(id, el.dataset.ver); break;
      case "reply-to": { S.askFrom = null; const i = document.getElementById("msg"); if (i) i.focus(); break; }
      case "approve-schedule": approveSchedule(); break;
      case "money-setup": modalMoneySetup(); break;
      case "request-pay": { const s = S.D.schedule.find((x) => x.id === id); const r = await sb.rpc("request_payment", { p_schedule: id, p_amount: s.amount_cents, p_note: null }); if (r.error) toast(t("not_saved")); else { notify("payment_requested", r.data); loadAll(); } break; }
      case "pay-sent": modalPaySent(S.D.payments.find((x) => x.id === id)); break;
      case "pay-all": case "bill-pay": modalPayAll(); break;
      case "pay-bill": { const fb = payBill(); if (fb) openAgreementPdf(fb); } break;
      case "pay-copy": try { await navigator.clipboard.writeText(el.dataset.v); toast(L() === "en" ? "Copied" : "Copiado"); } catch (e) { toast(el.dataset.v); } break;
      case "pay-received": modalPayReceived(S.D.payments.find((x) => x.id === id)); break;
      case "add-doc": {
        openModal(t("upload_doc"), `<label class="f">${t("title")}<textarea class="in grow oneline" id="dTitle" rows="1"></textarea></label><label class="f">${L() === "en" ? "Type" : "Tipo"}<select class="in" id="dKind">${["contract", "permit", "invoice", "change_order", "warranty", "other"].map((k) => `<option value="${k}">${k}</option>`).join("")}</select></label>
          <label class="check">${t("private_team")}<input type="checkbox" id="dPriv"></label><input type="file" id="dFile" accept="application/pdf,image/*"><button class="btn primary" id="save">${t("save")}</button>`, (m) => {
          m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
            const f = m.querySelector("#dFile").files[0]; if (!f) throw new Error(L() === "en" ? "Choose a file." : "Elige un archivo.");
            const priv = m.querySelector("#dPriv").checked;
            const att = await uploadBlob(f, { name: f.name, kind: /pdf/.test(f.type) ? "pdf" : "photo", client_id: uid(), parent_kind: "document", private_to_team: priv });
            const r = await sb.from("documents").insert({ project_id: S.project.id, title: val(m, "dTitle") || f.name, kind: val(m, "dKind"), attachment_id: att.id, published: !priv }); if (r.error) throw r.error;
            if (!priv) notify("document_published", att.id);
          });
        });
        break;
      }
      case "plang": S.inviteLang = el.dataset.l; el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === el)); break;
      case "invite": {
        const name = document.getElementById("pName").value.trim();
        let email = document.getElementById("pEmail").value.trim().toLowerCase();
        const lang = S.inviteLang || (S.role === "lead" ? "es-MX-SON" : "en"), role = document.getElementById("pRole").value, money = document.getElementById("pMoney").checked, en = L() === "en";
        if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) { toast(en ? "Enter a valid email." : "Correo no válido."); break; }
        if (S.D.members.some((x) => x.email === email)) { toast(en ? "That email is already on the list." : "Ese correo ya está en la lista."); break; }
        const sug = emailSuggest(email);
        const body = () => `<div class="card" style="gap:6px"><span class="ttl">${esc(name || email)}</span><span>${esc(t(role))} · ${lang === "en" ? "English" : "Español"}${money ? "" : " · no $"}</span><span style="font-size:17px;font-weight:600;word-break:break-all" id="cEmail">${esc(email)}</span></div>
          ${sug ? `<div class="card" style="background:var(--warnbg);border-color:var(--warn);gap:8px" id="cSug"><b style="color:var(--warn)">! ${en ? "Did you mean" : "¿Quisiste decir"} ${esc(sug)}?</b><button class="btn ghost" id="useSug">${en ? "Use" : "Usar"} ${esc(sug)}</button></div>` : ""}
          <div class="small">${en ? "Check the email letter by letter. The invite only reaches a correct address." : "Revisa el correo letra por letra."}</div>
          <button class="btn primary" id="cSend">${en ? "Send invite" : "Enviar invitación"}</button>`;
        openModal(en ? "Check before sending" : "Revisa antes de enviar", body(), (m) => {
          const us = m.querySelector("#useSug");
          if (us) us.onclick = () => { email = sug; document.getElementById("pEmail").value = sug; m.querySelector("#cEmail").textContent = sug; m.querySelector("#cSug").remove(); };
          m.querySelector("#cSend").onclick = (e) => saving(e.target, async () => {
            if (S.D.members.some((x) => x.email === email)) throw new Error(en ? "That email is already on the list." : "Ese correo ya está en la lista.");
            const r = await api("people", { action: "invite", project_id: S.project.id, name, email, role, language: lang, sees_money: money });
            if (r.emailed === false) toast(r.message || "Email not sent");
            ["pName", "pEmail"].forEach((i) => { const f = document.getElementById(i); if (f) f.value = ""; }); S.inviteLang = undefined;
          });
        });
        break;
      }
      case "resend": try { await api("people", { action: "resend", project_id: S.project.id, email: el.dataset.email }); toast("✓ " + t("resend")); loadAll(); } catch (e) { toast(e.message || t("not_saved")); } break;
      case "edit-person": {
        const p = S.D.members.find((x) => x.email === el.dataset.email); if (!p) break;
        const canFix = p.status !== "active";
        openModal(p.name || p.email, `${canFix ? `<label class="f">${t("email")}<input class="in" id="eEmail" type="email" value="${esc(p.email)}" autocomplete="off"></label><div class="small">${L() === "en" ? "Fix a typo here. Saving sends a new invite to the corrected address." : "Corrige el correo aquí. Al guardar se manda otra invitación."}</div>` : ""}<label class="f">${t("role")}<select class="in" id="eRole">${(isOwner() ? ["decision", "lead", "admin", "sub", "viewer"] : ["sub"]).map((r) => `<option value="${r}" ${p.role === r ? "selected" : ""}>${esc(t(r))}</option>`).join("")}</select></label>
          ${p.role === "sub" ? `<input type="checkbox" id="eMoney" hidden>` : `<label class="check">${t("sees_money")}<input type="checkbox" id="eMoney" ${p.sees_money ? "checked" : ""}></label>`}
          <button class="btn primary" id="save">${t("save")}</button><button class="btn ghost" id="rm" style="color:var(--err);border-color:var(--err)">${t("remove")}</button>
          <div class="small">${L() === "en" ? "Removing ends access right away. Their messages and approvals stay on record." : "Quitar termina el acceso de inmediato. Sus mensajes quedan guardados."}</div>`, (m) => {
          m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
            const ne = canFix ? val(m, "eEmail").trim().toLowerCase() : p.email;
            if (ne !== p.email) {
              if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(ne)) throw new Error(L() === "en" ? "That email doesn't look right." : "Correo no válido.");
              const sg = emailSuggest(ne);
              if (sg && m.dataset.sugOk !== ne) { m.dataset.sugOk = ne; throw new Error((L() === "en" ? "Did you mean " : "¿Quisiste decir ") + sg + "? " + (L() === "en" ? "Tap Save again to keep it." : "Toca Guardar otra vez.")); }
              await api("people", { action: "change_email", project_id: S.project.id, email: p.email, new_email: ne });
            }
            await api("people", { action: "update", project_id: S.project.id, email: ne, role: val(m, "eRole"), sees_money: m.querySelector("#eMoney").checked });
          });
          m.querySelector("#rm").onclick = (e) => saving(e.target, () => api("people", { action: "remove", project_id: S.project.id, email: p.email }));
        });
        break;
      }
    }
  }

  /* ------------------------------------------------------------------ Phases (a job can run in phases: demo, then landscaping …) */
  // job_phase_list(): n, name, status (open | closed), started_on, closed_on. No rows = Phase 1 in progress.
  // The phase in progress is the open one; between phases (all closed) it's the last closed one until the next is started.
  const phaseList = () => (Array.isArray(S.D.phaseList) ? S.D.phaseList : []).slice().sort((a, b) => a.n - b.n);
  const openPhase = () => phaseList().find((x) => x.status === "open") || null;
  const curPhaseN = () => { const o = openPhase(); if (o) return o.n; const l = phaseList(); return l.length ? l[l.length - 1].n : 1; };
  const phaseRow = (n) => phaseList().find((x) => x.n === n) || null;
  const phaseClosed = (n) => (phaseRow(n) || {}).status === "closed";
  const phaseName = (n) => { const r = phaseRow(n), en = L() === "en"; const base = `${en ? "Phase" : "Fase"} ${n}`; return r && r.name && !/^phase \d+$/i.test(r.name) ? `${base}: ${r.name}` : base; };
  const hasPhases = () => phaseList().length > 0;
  // Which days belong to phase n: from its start (or the day after the one before closed) to its close (or today).
  function phaseRange(n) {
    const r = phaseRow(n), prev = phaseRow(n - 1);
    const from = (r && r.started_on) || (prev && prev.closed_on ? addDays(prev.closed_on, 1) : null);
    return { from, to: (r && r.closed_on) || null };
  }
  const inPhase = (d, n = curPhaseN()) => { const { from, to } = phaseRange(n); if (!d) return !phaseClosed(n); return (!from || d >= from) && (!to || d <= to); };
  const costDay = (c) => c.spent_on || (c.created_at || "").slice(0, 10) || null;
  const jobClosed = () => !!(S.project && (S.project.closed_at || S.project.status === "done"));

  /* ------------------------------------------------------------------ Estimate: the proposal as line items */
  // Base lines are what the family signs for; add-ons are offered later ("I'm interested" -> a signed change order).
  // Usage (days worked, loads hauled) is logged by the team, shown to the family and billed with one tap.
  // Prices: team with full money rights writes; the family sees them once sent. Your cost per line: owners/admin only.
  // A lead without money sees scope and quantities only (estimate_scope()).
  const EST_UNITS = { day: ["per day", "por día", "day", "days", "día", "días"], load: ["per load", "por viaje", "load", "loads", "viaje", "viajes"], each: ["each", "c/u", "", "", "", ""],
    hour: ["per hour", "por hora", "hour", "hours", "hora", "horas"], sqft: ["per sq ft", "por pie²", "sq ft", "sq ft", "pie²", "pies²"], lump: ["flat price", "precio fijo", "", "", "", ""],
    at_cost: ["at cost", "al costo", "", "", "", ""], included: ["included", "incluido", "", "", "", ""] };
  const estReady = () => Array.isArray(S.D.estLines) || Array.isArray(S.D.estScope);
  const estSeesPrices = () => Array.isArray(S.D.estLines);
  const estLinesAll = () => (estSeesPrices() ? S.D.estLines : (S.D.estScope || [])).filter((l) => !l.archived_at && (Number(l.phase) || 1) === curPhaseN()).slice().sort((a, b) => (a.section === b.section ? a.n - b.n : a.section === "base" ? -1 : 1));
  const estBase = () => estLinesAll().filter((l) => l.section === "base" && l.status !== "declined");
  const estAddons = () => estLinesAll().filter((l) => l.section === "addon" && l.status !== "declined");
  // A signed or sent estimate counts only for the phase it was signed for. Phase 1's contract never locks Phase 2.
  const estStale = () => { const e = S.D.estimate; if (!e || !["accepted", "sent"].includes(e.status) || !e.agreement_id) return false; const a = (S.D.agreements || []).find((x) => x.id === e.agreement_id); if (!a) return false; const ph = /^\d+$/.test(String((a.body || {}).phase || "")) ? Number(a.body.phase) : 1; return ph < curPhaseN(); };
  const estStatus = () => (estStale() ? "draft" : (S.D.estimate && S.D.estimate.status) || "draft");
  function estOpenPhase() {
    if (!estStale() || S.estOpening || !seesProfit()) return;
    S.estOpening = true;
    sb.rpc("estimate_open_phase", { p_project: S.project.id }).then((r) => { S.estOpening = false; if (r && r.data === "reset") loadAll(); }, () => { S.estOpening = false; });
  }
  const estCounts = (u) => ["day", "load", "each", "hour", "sqft"].includes(u); // units that are used up and billed by quantity
  const estFree = (u) => u === "at_cost" || u === "included";
  // Flat price for a set number of labor days (2026-12-19): a "lump" line with est_days. The days show on the estimate,
  // contract and schedule and are logged in Log today, but the price never changes. Day logs on a flat line are never billed;
  // the one billed row on a flat line is the "Flat price, billed" marker.
  const flatDays = (l) => (l && l.unit === "lump" ? Number(l.est_days || 0) : 0);
  const dayLike = (l) => l.unit === "day" || flatDays(l) > 0;
  const lineDays = (l) => (l.unit === "day" ? Number(l.est_qty || 0) : flatDays(l));
  // Progress billing (2026-12-19): each billed row on a flat line holds the share billed (0.5 = half; legacy rows are 1 = all).
  const flatFrac = (l) => Math.min(1, (S.D.estUsage || []).filter((u) => u.line_id === l.id && !u.archived_at && u.billed_schedule_id).reduce((s2, u) => s2 + Number(u.qty || 0), 0));
  const flatBilled = (l) => flatFrac(l) >= 0.999;
  const flatLeft = (l) => Math.max(0, Number(l.unit_price_cents || 0) - Math.round(Number(l.unit_price_cents || 0) * flatFrac(l)));
  // What the days worked so far would justify billing on a flat line with days (never more than what's left).
  // Ready to bill on a flat line: with days, the share of the days logged (1 of 4 days = 1/4 of the price); without, all of it.
  const flatReady = (l) => (flatDays(l) ? flatProgressDue(l) : flatLeft(l));
  const flatProgressDue = (l) => { const d = flatDays(l); if (!d) return flatLeft(l); const P = Number(l.unit_price_cents || 0); return Math.max(0, Math.min(flatLeft(l), Math.round(P * Math.min(1, lineUsed(l) / d)) - (P - flatLeft(l)))); };
  const lineTotal = (l) => (estFree(l.unit) ? 0 : l.unit === "lump" ? Number(l.unit_price_cents || 0) : Math.round(Number(l.unit_price_cents || 0) * Number(l.est_qty || 0)));
  const estUsageOf = (l) => (S.D.estUsage || []).filter((u) => u.line_id === l.id && !u.archived_at);
  const lineUsed = (l) => (l.used != null && !estSeesPrices() ? Number(l.used) : estUsageOf(l).filter((u) => !((l.unit === "lump" || l._flat) && u.billed_schedule_id)).reduce((s, u) => s + Number(u.qty || 0), 0));
  const qtyTxt = (n, unit) => { const u = EST_UNITS[unit] || EST_UNITS.each, en = L() === "en", v = Math.round(Number(n || 0) * 100) / 100; if (!u[2]) return String(v); return `${v} ${en ? (v === 1 ? u[2] : u[3]) : (v === 1 ? u[4] : u[5])}`; };
  // "As needed": a per-load (per-day, each…) line with no estimated count. Billed for however many are done; never "over".
  const asNeeded = (l) => estCounts(l.unit) && !(Number(l.est_qty) > 0);
  const ofTxt = (used, est, unit) => !(Number(est) > 0) ? qtyTxt(used, unit) : `${Math.round(Number(used || 0) * 100) / 100} ${L() === "en" ? "of" : "de"} ${qtyTxt(est, unit)}`; // "3 of 2 loads" ("3 loads" when as needed)
  const unitTxt = (u) => (EST_UNITS[u] || EST_UNITS.each)[L() === "en" ? 0 : 1];
  const priceTxt = (l) => estFree(l.unit) ? unitTxt(l.unit) : asNeeded(l) ? `${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)}, ${L() === "en" ? "as needed" : "según se necesite"}` : l.unit === "lump" ? fMoney(l.unit_price_cents) + (flatDays(l) ? (L() === "en" ? ` flat · about ${qtyTxt(flatDays(l), "day")}` : ` fijo · unos ${qtyTxt(flatDays(l), "day")}`) : "") : l.unit === "each" ? `${fMoney(l.unit_price_cents)} ${unitTxt("each")} × ${qtyTxt(l.est_qty, "each")}` : `${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)} × ${qtyTxt(l.est_qty, l.unit)}`;
  function estTotals() {
    const base = estBase(), days = base.filter(dayLike).reduce((s, l) => s + lineDays(l), 0);
    const total = base.reduce((s, l) => s + lineTotal(l), 0);
    const usedCents = base.filter((l) => estCounts(l.unit)).reduce((s, l) => s + Math.round(Number(l.unit_price_cents || 0) * lineUsed(l)), 0) + base.filter((l) => flatDays(l) > 0).reduce((s, l) => s + Math.round(Number(l.unit_price_cents || 0) * Math.min(1, lineUsed(l) / flatDays(l))), 0);
    const daysUsed = base.filter(dayLike).reduce((s, l) => s + lineUsed(l), 0);
    const approvedAdd = estAddons().filter((l) => addonState(l) === "approved").reduce((s, l) => s + lineTotal(l), 0);
    const atCost = base.some((l) => l.unit === "at_cost");
    const cost = estSeesPrices() && Array.isArray(S.D.estCosts) ? base.reduce((s, l) => { const c = S.D.estCosts.find((x) => x.line_id === l.id); return s + (c ? (l.unit === "lump" ? Number(c.unit_cost_cents) : Math.round(Number(c.unit_cost_cents) * Number(l.est_qty || 0))) : 0); }, 0) : null;
    return { total, days: Math.round(days * 10) / 10, usedCents, daysUsed, approvedAdd, atCost, cost, hasCost: !!(estSeesPrices() && (S.D.estCosts || []).length) };
  }
  function addonState(l) {
    if (l.change_id) { const c = (S.D.changes || []).find((x) => x.id === l.change_id); if (c && c.status === "approved") return "approved"; if (c && ["declined", "withdrawn"].includes(c.status)) return "declined"; return "sent"; }
    return l.requested_at ? "requested" : "offered";
  }
  const unbilled = () => (S.D.estUsage || []).filter((u) => !u.archived_at && !u.billed_schedule_id).map((u) => ({ u, l: (estSeesPrices() ? estLinesAll() : []).find((x) => x.id === u.line_id) })).filter((x) => x.l && estCounts(x.l.unit));
  // ---- Estimate vs actual
  // Your real cost per line: receipts tagged to the line, plus crew-day cost on the line's scheduled work (per-day lines only).
  const lineReceipts = (l) => (S.D.costs || []).filter((c) => !c.archived_at && c.estimate_line_id === l.id);
  function lineCost(l) {
    let c = lineReceipts(l).reduce((s2, x) => s2 + costAmt(x), 0);
    if (dayLike(l) && l.activity_id) { const firstDay = estBase().find((x) => dayLike(x) && x.activity_id === l.activity_id); if (firstDay && firstDay.id === l.id) c += (S.D.crewLogs || []).filter((g) => g.activity_id === l.activity_id).reduce((s2, g) => s2 + Number(g.cost_cents || 0), 0); }
    return c;
  }
  // What the line has earned so far: used x price (days, loads…); flat once billed; at-cost = its receipts.
  function lineEarned(l) {
    if (estCounts(l.unit)) return Math.round(Number(l.unit_price_cents || 0) * lineUsed(l));
    if (l.unit === "lump") return Number(l.unit_price_cents || 0) - flatLeft(l);
    if (l.unit === "at_cost") return lineReceipts(l).reduce((s2, x) => s2 + costAmt(x), 0);
    return 0;
  }
  const lineOver = (l) => estCounts(l.unit) && !asNeeded(l) && lineUsed(l) > Number(l.est_qty || 0) + 1e-9;
  const overQty = (l) => Math.round((lineUsed(l) - Number(l.est_qty || 0)) * 100) / 100;
  const overCents = () => estBase().filter(lineOver).reduce((s2, l) => s2 + Math.round(overQty(l) * Number(l.unit_price_cents || 0)), 0);
  const flatUnbilled = () => estBase().filter((l) => l.unit === "lump" && !flatBilled(l));
  // One count of what's ready to bill (2026-12-27 billing review): logged days, loads and items not billed, flat-price days done
  // not billed (a flat line without days counts in full), and at-cost receipts not billed. Office, Estimate, scorecard, close-out
  // and Billing all show this number. flatRestCents = the rest of flat prices; only the final bill adds it.
  const readyCents = () => (estSeesPrices() ? unbilled().reduce((s2, x) => s2 + Math.round(Number(x.l.unit_price_cents) * Number(x.u.qty)), 0) + flatUnbilled().reduce((s2, l) => s2 + flatReady(l), 0) + atCostUnbilled().reduce((s2, c) => s2 + costAmt(c), 0) : 0);
  const flatRestCents = () => (estSeesPrices() ? flatUnbilled().reduce((s2, l) => s2 + Math.max(0, flatLeft(l) - flatReady(l)), 0) : 0);
  const atCostUnbilled = () => (S.D.costs || []).filter((c) => !c.archived_at && !c.billed_schedule_id && c.estimate_line_id && (estBase().find((l) => l.id === c.estimate_line_id) || {}).unit === "at_cost");
  const looseReceipts = () => (S.D.costs || []).filter((c) => !c.archived_at && !c.estimate_line_id && !c.agreement_id && !isExp(c) && c.category !== "subs" && phaseOfCost(c) === curPhaseN());
  const usageTime = (u) => { const d = u.logged_at ? new Date(u.logged_at) : null; return `${fDate(u.day)}${d ? " · " + d.toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" }) : ""}`; };
  const openNotices = () => (S.D.estNotices || []).filter((n) => { if (n.archived_at || n.acknowledged_at) return false; const l = estLinesAll().find((x) => x.id === n.line_id); return !!l && !asNeeded(l); }); // only this phase's lines
  // Guess the estimate line from the store name: dump/landfill -> the per-load line, restroom rental -> the restroom line, stores -> at cost.
  function suggestLine(vendor) {
    const v = String(vendor || "").toLowerCase(), base = estBase();
    const find = (re, unit) => base.find((l) => (!unit || l.unit === unit) && re.test(l.title.toLowerCase()));
    if (/landfill|dump|transfer|recycl|waste|disposal|haul/.test(v)) return find(/haul|load|debris|dump/) || base.find((l) => l.unit === "load");
    if (/restroom|porta|sanitation|toilet|potty|jmb/.test(v)) return find(/restroom|porta|toilet/);
    if (/rental|sunbelt|united rentals|equipment/.test(v)) return find(/rent|equip/);
    if (/home depot|lowe|ace|supply|lumber|floor|tile|paint/.test(v)) return base.find((l) => l.unit === "at_cost");
    return null;
  }
  const famName = () => { const fam = (S.D.members || []).filter((m) => m.role === "decision" && m.status !== "removed"); return fam.length ? fam.map((m) => first(m.email)).join(L() === "en" ? " and " : " y ") : (L() === "en" ? "the family" : "la familia"); };

  // If the family signed but their phone lost signal before the estimate was marked signed, finish it here (safe to repeat).
  function estRepair() {
    estOpenPhase();
    const e = S.D.estimate; if (!e || e.status !== "sent" || !e.agreement_id || S.estRepairing || estStale()) return;
    const a = (S.D.agreements || []).find((x) => x.id === e.agreement_id);
    if (a && a.status === "complete") { S.estRepairing = true; sb.rpc("accept_estimate", { p_agreement: a.id }).then(() => { S.estRepairing = false; loadAll(); }, () => { S.estRepairing = false; }); }
  }
  // ---- Team page (#estimate)
  function pageEstimate() {
    const en = L() === "en"; estRepair();
    if (!estReady()) return `<section class="card"><b>${en ? "The estimate isn't turned on yet." : "El presupuesto aún no está activo."}</b><span class="small">${en ? "It turns on after Marc runs the estimate SQL." : "Se activa con el SQL del presupuesto."}</span></section>`;
    const prices = estSeesPrices(), edit = prices && seesProfit(), st = estStatus(), locked = st === "accepted", T = estTotals();
    const stChip = st === "accepted" ? `<span class="chip c-ok">✓ ${en ? "Signed" : "Firmado"}</span>` : st === "sent" ? `<span class="chip c-warn">⏳ ${en ? "Waiting to be signed" : "Falta firma"}</span>` : `<span class="chip c-mute">${en ? "Draft · team only" : "Borrador · solo equipo"}</span>`;
    const margin = T.hasCost && T.total ? Math.round(((T.total - T.cost) / T.total) * 100) : null;
    const lineRow = (l) => {
      const used = lineUsed(l), c = prices && (S.D.estCosts || []).find((x) => x.line_id === l.id);
      const usedTxt = estCounts(l.unit) && (used || (l.section === "base" && estStatus() === "accepted")) ? `${ofTxt(used, l.est_qty, l.unit)} ${en ? "used" : "usados"}` : flatDays(l) && used ? `${ofTxt(used, flatDays(l), "day")} ${en ? "worked" : "trabajados"}` : "";
      const st2 = l.section === "addon" ? addonState(l) : null;
      // Flat job check (owners): what the flat price works out to per day so far, against the plan, and what's been billed.
      const flatChk = prices && seesProfit() && flatDays(l) ? (() => { const P = Number(l.unit_price_cents || 0), d = flatDays(l), plan = Math.round(P / d), eff = Math.round(P / Math.max(used, d)), cst = lineCost(l), fr = flatFrac(l);
        return `<span class="small${used > d ? " warnline" : ""}">${en ? `Works out to ${fMoney(eff)}/day (planned ${fMoney(plan)}/day)` : `Sale a ${fMoney(eff)}/día (plan ${fMoney(plan)}/día)`}${used > d ? (en ? ` · ${qtyTxt(Math.round((used - d) * 100) / 100, "day")} past the plan` : ` · ${qtyTxt(Math.round((used - d) * 100) / 100, "day")} de más`) : ""}${cst ? ` · ${en ? "cost so far" : "costo"} ${fMoney(cst)} · ${en ? "margin" : "margen"} ${Math.round(((P - cst) / P) * 100)}%` : ""}${fr > 0 ? ` · ${Math.round(fr * 100)}% ${en ? "billed" : "cobrado"}` : ""}</span>`; })() : "";
      const overChip = lineOver(l) ? ` <span class="chip c-warn">! ${qtyTxt(overQty(l), l.unit)} ${en ? "over" : "de más"}</span>` : "";
      const act = prices && seesProfit() && l.section === "base" && (lineCost(l) || lineEarned(l)) ? `<span class="small">${en ? "Actual" : "Real"}: ${en ? "earned" : "ganado"} ${fMoney(lineEarned(l))} · ${en ? "your cost" : "tu costo"} ${fMoney(lineCost(l))}${lineEarned(l) && l.unit !== "at_cost" ? ` · ${en ? "margin" : "margen"} ${Math.round(((lineEarned(l) - lineCost(l)) / lineEarned(l)) * 100)}%` : ""}</span>` : "";
      const chip = st2 === "requested" ? `<span class="chip c-warn">! ${en ? "Requested" : "Lo pidieron"}</span>` : st2 === "sent" ? `<span class="chip c-info">${en ? "Sent to sign" : "Para firmar"}</span>` : st2 === "approved" ? `<span class="chip c-ok">✓ ${en ? "Approved" : "Aprobado"}</span>` : "";
      return `<button class="item" ${edit && !(locked && l.section === "base") ? `data-act="est-line" data-id="${l.id}"` : `data-act="est-line-view" data-id="${l.id}"`}><div class="grow"><span class="ttl">${esc(l.title)} ${chip}${overChip}</span>
        <span class="small">${prices ? esc(priceTxt(l)) : esc(estFree(l.unit) ? unitTxt(l.unit) : l.unit === "lump" ? (en ? "Flat price" : "Precio fijo") + (flatDays(l) ? (en ? ` · about ${qtyTxt(flatDays(l), "day")}` : ` · unos ${qtyTxt(flatDays(l), "day")}`) : "") : qtyTxt(l.est_qty, l.unit))}${usedTxt ? " · " + esc(usedTxt) : ""}${l.activity_id ? " · 📅 " + (en ? "on the schedule" : "en la agenda") : ""}</span>
        ${flatChk}${c && l.unit !== "at_cost" && l.unit !== "included" ? `<span class="small">${en ? "Your cost" : "Tu costo"} ${fMoney(c.unit_cost_cents)}${l.unit === "lump" ? "" : " " + esc(unitTxt(l.unit))}${lineTotal(l) ? ` · ${en ? "margin" : "margen"} ${Math.round(((lineTotal(l) - (l.unit === "lump" ? Number(c.unit_cost_cents) : Number(c.unit_cost_cents) * Number(l.est_qty))) / lineTotal(l)) * 100)}% ${en ? "estimated" : "estimado"}` : ""}</span>` : ""}${act}</div>
        ${prices && !estFree(l.unit) ? `<b class="num">${asNeeded(l) ? `${fMoney(lineEarned(l))} <span class="small" style="font-weight:400">${en ? "so far" : "hasta ahora"}</span>` : fMoney(lineTotal(l))}</b>` : `<span class="small">${esc(estFree(l.unit) ? unitTxt(l.unit) : "")}</span>`}</button>`;
    };
    const base = estBase(), adds = estAddons(), ub = prices ? unbilled() : [];
    const ubCents = ub.reduce((s, x) => s + Math.round(Number(x.l.unit_price_cents) * Number(x.u.qty)), 0);
    const dayLinesOff = base.filter((l) => dayLike(l) && !l.activity_id);
    const notInc = ((S.D.estimate || {}).notes || "").trim();
    return `<section class="card focal"><div class="rowh"><h2>${en ? "Estimate" : "Presupuesto"}</h2>${stChip}</div>
        ${prices ? `<div class="rowh"><span>${en ? "Base work" : "Trabajo base"}</span><b class="kbig sm">${fMoney(T.total)}</b></div>` : ""}
        <span class="small">${[T.days ? `${en ? "About" : "Aprox."} ${qtyTxt(T.days, "day")}` : "", T.daysUsed ? `${qtyTxt(T.daysUsed, "day")} ${en ? "worked so far" : "trabajados"}` : "", prices && T.usedCents ? `${fMoney(T.usedCents)} ${en ? "used so far" : "usado hasta hoy"}` : "", T.atCost ? (en ? "materials at cost, with receipts" : "materiales al costo con recibos") : ""].filter(Boolean).join(" · ")}</span>
        ${margin != null && isOwner() ? `<span class="small">${en ? "Your cost" : "Tu costo"} ${fMoney(T.cost)} · ${en ? "margin" : "margen"} <b>${margin}%</b> · ${en ? "only owners see this" : "solo dueños"}</span>` : ""}
        ${edit && !locked ? `<div class="row"><label class="btn ghost" style="position:relative">${ic("file", 18, 2)} ${en ? "Read proposal" : "Leer propuesta"}<input type="file" id="estPdf" accept="application/pdf,image/*" style="position:absolute;inset:0;opacity:0"></label><button class="btn ghost" data-act="est-line" data-id="">+ ${en ? "Line" : "Línea"}</button></div>` : ""}
        ${edit && !locked && base.length ? (S.D.contractDetails !== undefined ? `<div class="card" style="gap:6px;border:2px solid var(--primary)"><b>${st === "sent" ? (en ? "Contract sent" : "Contrato enviado") : (en ? "Next: the contract" : "Siguiente: el contrato")}</b><span class="small" style="color:var(--ink)">${en ? `The app turns this estimate into a California home improvement contract with every state-required notice. You sign first, then ${famName()} signs on their phone.` : `La app hace el contrato de California con este presupuesto. Firmas tú y luego ${famName()}.`}</span>
          <button class="btn primary" data-act="ct-make">${st === "sent" ? (en ? "Make an updated contract" : "Hacer contrato actualizado") : (en ? "Make the contract" : "Hacer el contrato")}</button><span class="small">${en ? "Schedule the start at least 3 business days after they sign." : "Agenda el inicio al menos 3 días hábiles después de que firmen."}</span></div>`
          : `<button class="btn primary" data-act="est-send">${st === "sent" ? (en ? "Send the updated estimate to sign" : "Mandar presupuesto actualizado") : (en ? `Send to ${famName()} to sign` : `Mandar a ${famName()} para firmar`)}</button>`) : ""}
        ${locked ? `<span class="small">${en ? "Signed: base lines are part of the contract. A change to them is a change order." : "Firmado: las líneas base son parte del contrato. Un cambio es una orden de cambio."}</span>` : ""}</section>
      ${isTeam() && base.some((l) => estCounts(l.unit)) ? `<section class="card"><div class="rowh"><div style="display:flex;flex-direction:column;gap:2px"><b>${en ? "Log the work done" : "Registrar lo trabajado"}</b><span class="small">${en ? "Days worked, loads hauled. The family sees it; you bill from it." : "Días trabajados, viajes. La familia lo ve; con eso cobras."}</span></div><button class="btn primary small" data-act="est-log" style="white-space:nowrap">${en ? "Log today" : "Registrar hoy"}</button></div>
        ${prices && seesProfit() && readyCents() ? `<div class="rowh"><span>${en ? "Ready to bill" : "Listo para cobrar"}: <b>${fMoney(readyCents())}</b></span><button class="btn small ghost" data-go="billing">${en ? "Billing ›" : "Cobros ›"}</button></div>` : ""}
        ${loggedRows().length ? `<div class="rowh"><span class="small">${en ? `${loggedRows().length} logged ${loggedRows().length === 1 ? "entry" : "entries"} this phase` : `${loggedRows().length} registros en esta fase`}</span><button class="btn small ghost" data-act="est-logged">${en ? "See and fix" : "Ver y corregir"}</button></div>` : ""}
        ${openNotices().length ? `<span class="small">⏳ ${en ? `Waiting for ${famName()}'s OK on going past the estimate` : `Esperando el OK de ${famName()}`}: ${openNotices().map((n) => esc((estLinesAll().find((l) => l.id === n.line_id) || {}).title || "")).join(", ")}</span>` : ""}</section>` : ""}
      ${prices && seesProfit() && looseReceipts().length && base.length ? `<section class="card"><div class="rowh"><div style="display:flex;flex-direction:column;gap:2px"><b>${en ? "Receipts not on a line" : "Recibos sin línea"}</b><span class="small">${looseReceipts().length} · ${fMoney(looseReceipts().reduce((s2, c) => s2 + costAmt(c), 0))}</span></div><button class="btn small ghost" data-act="est-link">${en ? "Pick lines" : "Escoger"}</button></div></section>` : ""}
      ${edit && dayLinesOff.length ? `<section class="card"><div class="rowh"><div style="display:flex;flex-direction:column;gap:2px"><b>${en ? "Put it on the schedule" : "Ponerlo en la agenda"}</b><span class="small">${dayLinesOff.map((l) => `${esc(l.title)} · ${qtyTxt(l.est_qty, "day")}`).join(" · ")}</span></div><button class="btn small ghost" data-act="est-sched">${en ? "Schedule" : "Agendar"}</button></div></section>` : ""}
      <h2 class="sh">${en ? "Base work" : "Trabajo base"}</h2><section class="card">${base.length ? `<div class="list">${base.map(lineRow).join("")}</div>` : `<span class="muted">${edit ? (en ? "No lines yet. Read a proposal PDF or add a line." : "Sin líneas. Lee una propuesta o agrega una línea.") : (en ? "No estimate yet." : "Aún no hay presupuesto.")}</span>`}
        ${prices && base.length ? `<div class="kvrow"><b>${en ? "Estimated total" : "Total estimado"}</b><b class="num">${fMoney(T.total)}</b></div>` : ""}</section>
      ${notInc || edit ? `<section class="card"><div class="rowh"><b>${en ? "Not included / notes for the family" : "No incluye / notas"}</b>${edit && !locked ? `<button class="btn small ghost" data-act="est-notes">${en ? "Edit" : "Editar"}</button>` : ""}</div><span class="small" style="white-space:pre-line">${esc(notInc || (en ? "Nothing written yet." : "Nada todavía."))}</span></section>` : ""}
      <h2 class="sh">${en ? "Add-ons to offer" : "Extras para ofrecer"}</h2><div class="small sub2">${en ? "The family sees these under the estimate and can tap I'm interested." : "La familia los ve y puede tocar Me interesa."}</div>
      <section class="card">${adds.length ? `<div class="list">${adds.map(lineRow).join("")}</div>` : `<span class="muted">${en ? "No add-ons yet." : "Sin extras."}</span>`}${edit ? `<button class="btn ghost" data-act="est-line" data-id="" data-addon="1">+ ${en ? "Add-on" : "Extra"}</button>` : ""}</section>`;
  }

  // ---- Family card (Binder): the budget they agreed to, what's used, add-ons to pick
  function familyEstimateCard() {
    if (!estSeesPrices() || isTeam() || !["sent", "accepted"].includes(estStatus())) return "";
    estRepair();
    const en = L() === "en", T = estTotals(), base = estBase(), adds = estAddons(), st = estStatus();
    const neededSoFar = estBase().filter(asNeeded).reduce((s2, l) => s2 + lineEarned(l), 0); // as-needed work isn't in the estimate, so it's not "budget used"
    const pct = T.total ? Math.min(100, Math.round(((T.usedCents - neededSoFar) / T.total) * 100)) : 0;
    const notInc = ((S.D.estimate || {}).notes || "").trim();
    const addRow = (l) => { const s = addonState(l);
      return `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(l.title)}</span>${l.details ? `<span class="small">${esc(l.details)}</span>` : ""}<span class="small">${esc(priceTxt(l))}${!estFree(l.unit) && l.unit !== "lump" ? " · " + fMoney(lineTotal(l)) : ""}</span></div>
        ${s === "offered" && canDecide() ? `<button class="btn small primary" data-act="est-want" data-id="${l.id}">${en ? "I'm interested" : "Me interesa"}</button>` : s === "requested" ? `<span class="chip c-warn">⏳ ${en ? "Asked" : "Pedido"}</span>` : s === "sent" ? `<span class="chip c-info">${en ? "Ready to sign" : "Para firmar"}</span>` : s === "approved" ? `<span class="chip c-ok">✓ ${en ? "Added" : "Agregado"}</span>` : ""}</div>`; };
    return `<section class="card focal"><div class="rowh"><h2>${en ? "Your budget" : "Tu presupuesto"}</h2>${st === "accepted" ? `<span class="chip c-ok">✓ ${en ? "Signed" : "Firmado"}</span>` : `<span class="chip c-warn">${en ? "Waiting for your signature" : "Falta tu firma"}</span>`}</div>
        <div class="rowh"><span>${en ? "Estimated total" : "Total estimado"}</span><b class="kbig sm">${fMoney(T.total)}</b></div>
        ${overCents() ? `<div class="rowh small"><span>${en ? "With what went past the estimate" : "Con lo que pasó del estimado"}</span><b>${fMoney(T.total + overCents())}</b></div>` : ""}
        <span class="small">${T.days ? `${en ? "About" : "Aprox."} ${qtyTxt(T.days, "day")} ${en ? "of work" : "de trabajo"}` : ""}${T.atCost ? (T.days ? " · " : "") + (en ? "materials at cost, with receipts" : "materiales al costo, con recibos") : ""}${T.approvedAdd ? ` · +${fMoney(T.approvedAdd)} ${en ? "in add-ons you approved" : "en extras aprobados"}` : ""}</span>
        ${estBase().filter(asNeeded).map((l) => `<div class="rowh small"><span>+ ${esc(l.title)}: ${esc(priceTxt(l))}</span><b>${qtyTxt(lineUsed(l), l.unit)} · ${fMoney(lineEarned(l))}</b></div>`).join("")}
        ${st === "accepted" ? `<div class="rowh small"><span>${en ? "Used so far" : "Usado hasta hoy"}: <b>${fMoney(T.usedCents - neededSoFar)}</b>${T.days ? ` · ${ofTxt(T.daysUsed, T.days, "day")}` : ""}</span><b>${pct}%</b></div>${bar(pct, en ? "Budget used" : "Presupuesto usado")}` : ""}
        ${(() => { const ns = openNotices(); if (!ns.length) return ""; const over = overCents();
          return ns.map((n) => { const l = estLinesAll().find((x) => x.id === n.line_id) || { title: "", unit: "each", unit_price_cents: 0 }; const extra = Math.round((Number(n.used_qty) - Number(n.est_qty)) * 100) / 100;
            return `<div class="overnote"><b>${en ? "Heads-up" : "Aviso"}:</b> ${esc(l.title)}: ${qtyTxt(extra, l.unit)} ${en ? "more than estimated" : "más de lo estimado"} (${ofTxt(n.used_qty, n.est_qty, l.unit)}). ${en ? `Billed at ${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)}, as agreed.` : `Se cobra a ${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)}, como se acordó.`} ${en ? "Your new estimate" : "Tu nuevo estimado"}: <b>${fMoney(T.total + over)}</b>.
              ${canDecide() ? `<div class="row" style="margin-top:8px"><button class="btn small primary" data-act="est-ack" data-id="${n.id}">${en ? "OK, got it" : "Entendido"}</button><button class="btn small ghost" data-act="est-ask" data-id="${l.id}">${en ? "Ask a question" : "Preguntar"}</button></div>` : ""}</div>`; }).join(""); })()}
        <div class="list">${base.map((l) => { const used = lineUsed(l), over = lineOver(l), uses = estUsageOf(l).filter((u) => !(l.unit === "lump"));
          return `<div class="item" style="cursor:default;flex-wrap:wrap"><div class="grow"><span class="ttl">${esc(l.title)}</span>${l.details ? `<span class="small">${esc(l.details)}</span>` : ""}<span class="small">${over ? `${fMoney(l.unit_price_cents)} ${esc(unitTxt(l.unit))} · <b>${qtyTxt(used, l.unit)} ${en ? "used" : "usados"}</b> (${en ? "estimated" : "estimado"} ${qtyTxt(l.est_qty, l.unit)})` : `${esc(priceTxt(l))}${estCounts(l.unit) && st === "accepted" ? ` · ${qtyTxt(used, l.unit)} ${en ? "used" : "usados"}` : ""}`}</span></div>
            <b class="num" style="text-align:right">${estFree(l.unit) ? "" : asNeeded(l) ? `${fMoney(lineEarned(l))}<br><span class="small" style="font-weight:400">${en ? "so far" : "hasta ahora"}</span>` : over ? `${fMoney(lineEarned(l))}<br><span class="small" style="font-weight:400">${en ? "est." : "est."} ${fMoney(lineTotal(l))}</span>` : fMoney(lineTotal(l))}</b>
            ${flatDays(l) && st === "accepted" ? `<div style="flex-basis:100%;display:flex;flex-direction:column;gap:4px">${bar(Math.min(100, Math.round((used / flatDays(l)) * 100)), l.title)}<span class="small">${ofTxt(used, flatDays(l), "day")} ${en ? "done · flat price, never more" : "hechos · precio fijo, nunca más"}</span></div>` : ""}
            ${uses.length ? `<details class="small" style="flex-basis:100%"><summary>${en ? "When" : "Cuándo"} (${uses.length})</summary><div style="line-height:1.7;margin-top:4px">${uses.map((u, i) => `${estCounts(l.unit) && l.unit !== "day" ? (unitTxt(l.unit).replace(/^per /, "").replace(/^por /, "")).replace(/^./, (c) => c.toUpperCase()) + " " + (i + 1) + " · " : ""}${esc(usageTime(u))}${Number(u.qty) !== 1 ? " · " + qtyTxt(u.qty, l.unit) : ""}`).join("<br>")}</div></details>` : ""}</div>`; }).join("")}</div>
        ${notInc ? `<details class="small"><summary>${en ? "Not included" : "No incluye"}</summary><div style="white-space:pre-line;margin-top:6px;color:var(--ink)">${esc(notInc)}</div></details>` : ""}
        <span class="small">${en ? "You're billed for work done: days worked and loads hauled as they happen, never ahead." : "Se cobra lo trabajado, nunca por adelantado."}</span></section>
      ${adds.length ? `<section class="card"><h2>${en ? "Add-ons you might want" : "Extras que te pueden interesar"}</h2><span class="small">${en ? "Tap I'm interested and you'll get a price to sign. Nothing changes until you sign." : "Toca Me interesa y te llega un precio para firmar. Nada cambia hasta que firmes."}</span><div class="list">${adds.map(addRow).join("")}</div></section>` : ""}`;
  }

  // ---- Line editor (team with money)
  // What's logged (2026-12-18): every Log today entry for this phase's lines, newest first. Fix = the old entry is archived and
  // a corrected one takes its place (history kept). Billed entries are locked.
  const loggedRows = () => { const ids = new Set(estLinesAll().map((l) => l.id)); const lump = new Set(estLinesAll().filter((l) => l.unit === "lump").map((l) => l.id)); return (S.D.estUsage || []).filter((u) => !u.archived_at && ids.has(u.line_id) && !(lump.has(u.line_id) && u.billed_schedule_id)).sort((a, b) => (String(b.day) + (b.logged_at || b.created_at || "")).localeCompare(String(a.day) + (a.logged_at || a.created_at || ""))); };
  function modalEstLogged() {
    const en = L() === "en", rows = loggedRows();
    const lineOf = (u) => { const l = estLinesAll().find((x) => x.id === u.line_id) || { title: "", unit: "each" }; return l.unit === "lump" ? Object.assign({}, l, { unit: "day" }) : l; };
    openModal(en ? "What's logged" : "Lo registrado", `<div class="list">${rows.map((u) => { const l = lineOf(u), billed = !!u.billed_schedule_id; return `<div class="item"><span class="grow"><span class="ttl">${fDate(u.day)} · ${esc(l.title)}</span><span class="small">${esc(qtyTxt(u.qty, l.unit))}${u.note ? " · " + esc(u.note) : ""} · ${billed ? "✓ " + (en ? "Billed" : "Cobrado") : (en ? "Not billed yet" : "Sin cobrar")}</span></span>${billed ? "" : `<button class="btn small ghost" data-fix="${u.id}">${en ? "Fix" : "Corregir"}</button>`}</div>`; }).join("") || `<span class="muted">${en ? "Nothing logged yet." : "Nada registrado."}</span>`}</div>
      <div class="small">${en ? "Billed entries are locked. Fix those on the next bill." : "Lo cobrado no se cambia. Corrígelo en el próximo cobro."}</div>`);
    document.querySelectorAll("#modal [data-fix]").forEach((b) => (b.onclick = () => modalEstUseFix(rows.find((u) => u.id === b.dataset.fix))));
  }
  function modalEstUseFix(u) {
    const en = L() === "en", l0 = estLinesAll().find((x) => x.id === u.line_id) || { title: "", unit: "each" }, l = l0.unit === "lump" ? Object.assign({}, l0, { unit: "day" }) : l0;
    const m = openModal(en ? "Fix this entry" : "Corregir", `<div class="small">${fDate(u.day)} · ${esc(l.title)} · ${en ? "logged" : "registrado"} ${esc(qtyTxt(u.qty, l.unit))}</div>
      <label class="f">${en ? "How many" : "Cuántos"}<input class="in" id="ufQ" type="number" inputmode="decimal" step="${l.unit === "day" ? 0.5 : 1}" min="0" value="${Number(u.qty)}"></label>
      <div class="small">${en ? "Set 0 to take it off. The old entry stays in the history." : "Pon 0 para quitarlo. Lo anterior queda en el historial."}</div>
      <button class="btn primary" id="ufS">${en ? "Save" : "Guardar"}</button>`) || document.getElementById("modal");
    const mm = document.getElementById("modal");
    mm.querySelector("#ufQ").oninput = () => (modalDirty = true);
    mm.querySelector("#ufS").onclick = (e) => saving(e.target, async () => {
      const q = Math.round(Number(val(mm, "ufQ")) * 100) / 100;
      if (!(q >= 0 && q <= 1000)) throw new Error(en ? "Enter a number." : "Escribe un número.");
      if (q === Number(u.qty)) { closeModal(true); return; }
      if (u.billed_schedule_id) throw new Error(en ? "Already billed. Fix it on the next bill." : "Ya cobrado.");
      let nid = null;
      if (q > 0) { const r = await sb.from("estimate_usage").insert({ project_id: S.project.id, line_id: u.line_id, day: u.day, qty: q, note: u.note || null, logged_at: u.logged_at || null, attachment_id: u.attachment_id || null }).select("id").single(); if (r.error) throw r.error; nid = r.data && r.data.id; }
      const a = await sb.from("estimate_usage").update({ archived_at: new Date().toISOString() }).eq("id", u.id);
      if (a.error) { if (nid) await sb.from("estimate_usage").update({ archived_at: new Date().toISOString() }).eq("id", nid); throw a.error; }
      closeModal(true); toast("✓ " + (q > 0 ? (en ? `Now ${qtyTxt(q, l.unit)}` : `Ahora ${qtyTxt(q, l.unit)}`) : (en ? "Taken off" : "Quitado"))); loadAll();
    });
  }
  function modalEstLine(l, addon) {
    const en = L() === "en", isNew = !l; l = l || { section: addon ? "addon" : "base", unit: "day", unit_price_cents: 0, est_qty: 1 };
    const c = l.id && (S.D.estCosts || []).find((x) => x.line_id === l.id);
    openModal(isNew ? (addon ? (en ? "New add-on" : "Nuevo extra") : (en ? "New line" : "Nueva línea")) : (en ? "Edit line" : "Editar línea"), `
      <label class="f">${en ? "What it is (short title)" : "Qué es (título corto)"}<textarea class="in grow oneline" id="elT" rows="1" maxlength="300" placeholder="${en ? "Demolition and removal" : "Demolición y retiro"}">${esc(l.title || "")}</textarea></label>
      <label class="f">${en ? "Details the family sees (optional)" : "Detalles (opcional)"}<textarea class="in grow" id="elD" rows="4" placeholder="${en ? "What's included, materials, notes for the homeowner…" : "Qué incluye, materiales, notas…"}">${esc(l.details || "")}</textarea></label>
      <label class="f">${en ? "Priced" : "Precio"}<select class="in" id="elU">${Object.keys(EST_UNITS).map((k) => `<option value="${k}" ${l.unit === k ? "selected" : ""}>${esc(unitTxt(k))}</option>`).join("")}</select></label>
      <div class="grid2"><label class="f">${en ? "Price ($)" : "Precio ($)"}<input class="in" id="elP" inputmode="decimal" value="${l.unit_price_cents ? (l.unit_price_cents / 100).toString() : ""}"></label><label class="f" id="elDw">${en ? "Days of labor (optional)" : "Días de trabajo (opcional)"}<input class="in" id="elDy" inputmode="decimal" placeholder="${en ? "e.g. 4" : "p. ej. 4"}" value="${l.est_days ? esc(String(l.est_days)) : ""}"></label><label class="f" id="elQw">${en ? "Estimated how many (blank = as needed)" : "Cuántos (vacío = según se necesite)"}<input class="in" id="elQ" placeholder="${en ? "As needed" : "Según se necesite"}" inputmode="decimal" value="${esc(String(l.est_qty ?? 1))}"></label></div>
      <label class="f">${en ? "Your cost per unit ($) · owners only, never shown to the family" : "Tu costo por unidad ($) · solo dueños"}<input class="in" id="elC" inputmode="decimal" value="${c ? (c.unit_cost_cents / 100).toString() : ""}"></label>
      <div class="seg" role="group" aria-label="${en ? "Section" : "Sección"}"><button data-s="base" aria-pressed="${l.section === "base"}">${en ? "Base work" : "Base"}</button><button data-s="addon" aria-pressed="${l.section === "addon"}">${en ? "Add-on to offer" : "Extra"}</button></div>
      <div class="small" id="elTot"></div>
      ${l.id && l.unit === "day" && Number(l.est_qty) > 0 && !(S.D.estUsage || []).some((u) => u.line_id === l.id && !u.archived_at && u.billed_schedule_id) ? `<button class="btn ghost" id="elFlat">${en ? `Make it a flat price: ${fMoney(lineTotal(l))} for ${qtyTxt(l.est_qty, "day")}` : `Hacerlo precio fijo: ${fMoney(lineTotal(l))} por ${qtyTxt(l.est_qty, "day")}`}</button>` : ""}
      <button class="btn primary" id="elSave">${t("save")}</button>
      ${!isNew ? `<button class="btn ghost" id="elArch">${en ? "Remove from the estimate" : "Quitar del presupuesto"}</button><span class="small">${en ? "Removed lines are archived, never deleted." : "Se archiva, nunca se borra."}</span>` : ""}`, (m) => {
      let sec = l.section;
      const upd = () => { const u = val(m, "elU"), free = estFree(u); m.querySelector("#elP").disabled = free; m.querySelector("#elQw").style.display = free || u === "lump" ? "none" : ""; m.querySelector("#elDw").style.display = u === "lump" ? "" : "none";
        const tot = free ? 0 : u === "lump" ? toCents(val(m, "elP") || "0") : Math.round(toCents(val(m, "elP") || "0") * Number(val(m, "elQ") || 0));
        m.querySelector("#elTot").textContent = free ? unitTxt(u) : u !== "lump" && !(Number(val(m, "elQ")) > 0) ? (en ? `As needed: billed ${unitTxt(u)} for however many are done. Not in the estimated total.` : "Según se necesite: se cobra por cada uno que se haga.") : (en ? "Line total: " : "Total de la línea: ") + fMoney(tot) + (u === "lump" && Number(val(m, "elDy")) > 0 ? (en ? ` flat · about ${qtyTxt(Number(val(m, "elDy")), "day")} of labor. Logging more days never changes the price.` : ` fijo · unos ${qtyTxt(Number(val(m, "elDy")), "day")}. Más días no cambian el precio.`) : ""); };
      const fb = m.querySelector("#elFlat");
      if (fb) fb.onclick = (e) => { e.preventDefault(); const P = toCents(val(m, "elP") || "0"), q = Number(val(m, "elQ") || 0); m.querySelector("#elU").value = "lump"; m.querySelector("#elP").value = String(Math.round(P * q) / 100); m.querySelector("#elDy").value = String(q); modalDirty = true; fb.hidden = true; upd(); };
      ["elU", "elP", "elQ", "elDy"].forEach((k) => (m.querySelector("#" + k).oninput = m.querySelector("#" + k).onchange = upd)); upd();
      m.querySelectorAll("[data-s]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); sec = b.dataset.s; m.querySelectorAll("[data-s]").forEach((x) => x.setAttribute("aria-pressed", x === b)); }));
      if (estStatus() === "accepted") m.querySelectorAll("[data-s]").forEach((b) => (b.disabled = b.dataset.s === "base" && l.section !== "base"));
      m.querySelector("#elSave").onclick = (e) => saving(e.target, async () => {
        const title = (val(m, "elT") || "").replace(/\s*\n+\s*/g, " ").trim(); if (!title) throw new Error(en ? "Say what it is." : "Escribe qué es.");
        if (estStatus() === "accepted" && sec === "base" && isNew) throw new Error(en ? "The estimate is signed. Add new work as an add-on or a change order." : "Ya está firmado. Agrégalo como extra o cambio.");
        const u = val(m, "elU"), row = { title, details: val(m, "elD") || null, unit: u, unit_price_cents: estFree(u) ? 0 : toCents(val(m, "elP") || "0"), est_qty: estFree(u) || u === "lump" ? 1 : Math.max(0, Number(val(m, "elQ") || 0)), section: sec, updated_at: new Date().toISOString() };
        const dy = Number(val(m, "elDy") || 0);
        if (u === "lump" && dy > 0) { if (!(dy <= 365)) throw new Error(en ? "Days of labor: up to 365." : "Hasta 365 días."); row.est_days = dy; } else if (l.est_days) row.est_days = null;
        await ensureEstimate();
        let id = l.id;
        if (isNew) { row.project_id = S.project.id; if (curPhaseN() > 1) row.phase = curPhaseN(); row.n = estLinesAll().filter((x) => x.section === sec).reduce((mx, x) => Math.max(mx, x.n), 0) + 1; const r = await sb.from("estimate_lines").insert(row).select().single(); if (r.error) throw r.error; id = r.data.id; }
        else { const r = await sb.from("estimate_lines").update(row).eq("id", id); if (r.error) throw r.error; }
        const cost = val(m, "elC");
        if (cost !== "" && seesProfit()) { const r = await sb.from("estimate_line_costs").upsert({ line_id: id, project_id: S.project.id, unit_cost_cents: toCents(cost), updated_at: new Date().toISOString() }); if (r.error) throw r.error; }
        await loadAll();
      });
      const ar = m.querySelector("#elArch"); if (ar) ar.onclick = (e) => saving(e.target, async () => { const r = await sb.from("estimate_lines").update({ archived_at: new Date().toISOString() }).eq("id", l.id); if (r.error) throw r.error; await loadAll(); });
    });
  }
  async function ensureEstimate() {
    if (S.D.estimate) return;
    const r = await sb.from("estimates").upsert({ project_id: S.project.id }, { onConflict: "project_id", ignoreDuplicates: true }).select().maybeSingle();
    if (r.error && !/duplicate/i.test(r.error.message || "")) throw r.error;
    S.D.estimate = r.data || { project_id: S.project.id, status: "draft" };
  }
  function modalEstNotes() {
    const en = L() === "en";
    openModal(en ? "Not included / notes" : "No incluye / notas", `<label class="f">${en ? "One per line. The family sees this under the estimate." : "Uno por línea."}<textarea class="in" id="enN" rows="7">${esc((S.D.estimate || {}).notes || "")}</textarea></label><button class="btn primary" id="enS">${t("save")}</button>`, (m) => {
      m.querySelector("#enS").onclick = (e) => saving(e.target, async () => { await ensureEstimate(); const r = await sb.from("estimates").update({ notes: val(m, "enN") || null, updated_at: new Date().toISOString() }).eq("project_id", S.project.id); if (r.error) throw r.error; await loadAll(); });
    });
  }
  // Read a proposal PDF (or photo): upload privately, the server reads it with Claude, you check each line, then save.
  async function estReadPdf(file) {
    const en = L() === "en";
    toast(en ? "Reading the proposal… (about 20 seconds)" : "Leyendo la propuesta…");
    try {
      const up = await uploadBlob(file, { name: file.name || "proposal.pdf", kind: file.type === "application/pdf" ? "pdf" : "photo", client_id: uid(), private_to_team: true });
      const r = await api("estimate-read", { project_id: S.project.id, attachment_id: up.id });
      if (!r.lines || !r.lines.length) throw new Error(r.note || (en ? "No priced lines found. Add them by hand." : "No se encontraron líneas."));
      modalEstImport(r);
    } catch (e) { toast(e.message || (en ? "Couldn't read it. Add the lines by hand." : "No se pudo leer.")); }
  }
  function modalEstImport(r) {
    const en = L() === "en", lines = r.lines.map((l, i) => Object.assign({ keep: true, i }, l));
    openModal(en ? "Check the lines" : "Revisa las líneas", `<span class="small">${en ? "Read from your proposal. Uncheck anything you don't want; you can edit each line after saving." : "Leído de tu propuesta. Quita lo que no quieras."}${r.note ? " · " + esc(r.note) : ""}</span>
      <div class="list">${lines.map((l) => `<label class="item check" style="align-items:flex-start;gap:10px"><input type="checkbox" data-i="${l.i}" checked><span class="grow"><span class="ttl">${esc(l.title)} ${l.section === "addon" ? `<span class="chip c-info">${en ? "Add-on" : "Extra"}</span>` : ""}</span><span class="small">${esc(priceTxt({ unit: l.unit, unit_price_cents: Math.round((l.unit_price || 0) * 100), est_qty: l.est_qty }))}${l.unit_price == null && !estFree(l.unit) ? " · " + (en ? "! price not read, fill it in" : "! sin precio") : ""}</span>${l.details ? `<span class="small">${esc(l.details)}</span>` : ""}</span></label>`).join("")}</div>
      ${(r.not_included || []).length ? `<section class="card quiet"><b>${en ? "Not included (goes in the family's notes)" : "No incluye"}</b><span class="small">${r.not_included.map(esc).join("<br>")}</span></section>` : ""}
      <button class="btn primary" id="eiSave">${en ? "Add these lines" : "Agregar estas líneas"}</button>`, (m) => {
      m.querySelector("#eiSave").onclick = (e) => saving(e.target, async () => {
        await ensureEstimate();
        const keep = lines.filter((l) => m.querySelector(`[data-i="${l.i}"]`).checked);
        let nB = estLinesAll().filter((x) => x.section === "base").reduce((mx, x) => Math.max(mx, x.n), 0), nA = estLinesAll().filter((x) => x.section === "addon").reduce((mx, x) => Math.max(mx, x.n), 0);
        const locked = estStatus() === "accepted";
        const rows = keep.map((l) => { const sec = locked ? "addon" : l.section; return { project_id: S.project.id, section: sec, n: sec === "base" ? ++nB : ++nA, title: l.title, details: l.details || null, unit: l.unit, unit_price_cents: Math.round((l.unit_price || 0) * 100), est_qty: l.est_qty || 1 }; });
        if (rows.length) { if (curPhaseN() > 1) rows.forEach((x) => (x.phase = curPhaseN())); const ins = await sb.from("estimate_lines").insert(rows); if (ins.error) throw ins.error; }
        if ((r.not_included || []).length && !((S.D.estimate || {}).notes || "").trim()) await sb.from("estimates").update({ notes: (en ? "Not included:\n" : "No incluye:\n") + r.not_included.map((x) => "• " + x).join("\n") }).eq("project_id", S.project.id);
        await loadAll();
      });
    });
  }
  // Send for signature: a signed agreement (kind contract) listing every base line. Signing sets the contract total.
  async function estSend() {
    const en = L() === "en", base = estBase(), T = estTotals();
    if (!agrReady()) { toast(en ? "Agreements aren't set up yet." : "Los acuerdos no están activos."); return; }
    const includes = base.map((l) => `${l.title}: ${priceTxt(l)}${estFree(l.unit) ? "" : " = " + fMoney(lineTotal(l))}${l.details ? " · " + l.details : ""}`);
    const counted = base.filter((l) => estCounts(l.unit) && l.unit !== "each");
    const billing = (counted.length ? "Billed for work done: " + counted.map((l) => `${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)} (${l.title.toLowerCase()})`).join(", ") : "Billed for work done") + (T.atCost ? "; materials at cost with receipts" : "") + ". Each invoice is due when sent; nothing is billed ahead of the work.";
    const notes = ((S.D.estimate || {}).notes || "").split(/\n+/).map((x) => x.replace(/^[•\-\s]+/, "").trim()).filter((x) => x && !/^not included:?$/i.test(x) && !/^no incluye:?$/i.test(x));
    const nextN = ((S.D.agreements || []).reduce((mx, a) => Math.max(mx, a.number), 0) || 0) + 1;
    const row = { project_id: S.project.id, number: nextN, level: 2, kind: "contract", audience: "money", title: `${S.project.name}: estimate`, summary: `Estimate for ${S.project.name}${T.days ? `, about ${T.days} working days` : ""}. Quantities are estimates; the final price follows the work actually done at the prices below.`,
      body: { estimate: true, includes, excludes: notes, est_days: T.days || null, new_total_cents: T.total, payment_effect: billing },
      amount_cents: T.total, days_impact: 0, owner_signers: Math.abs(T.total) >= SIGN_LIMIT ? 2 : 1, rules: ((S.project.settings || {}).agreement_rules) || "california" };
    const old = (S.D.agreements || []).find((a) => a.id === (S.D.estimate || {}).agreement_id && ["draft", "sent", "partly_signed"].includes(a.status));
    if (old) row.supersedes = old.id;
    const r = await sb.from("agreements").insert(row).select().single(); if (r.error) throw r.error;
    if (old) await sb.from("agreements").update({ status: "void" }).eq("id", old.id); // the older unsigned estimate can't be signed any more
    await sb.from("estimates").update({ status: "sent", sent_at: new Date().toISOString(), agreement_id: r.data.id, updated_at: new Date().toISOString() }).eq("project_id", S.project.id);
    await loadAll(); modalSendAgreement(r.data);
  }
  /* --------------------------- Contracts: a California home improvement contract made from the Estimate.
     The content is copied into the agreement (body.contract) when it's made, so it's locked and fingerprinted when sent.
     The database sets the cancel window when the family signs. Cancelling happens outside the app (the notice in the PDF); the team records it. */
  const CA_HOL = (y) => { const nth = (m, wd, n) => { const d = new Date(Date.UTC(y, m, 1)); d.setUTCDate(1 + ((wd - d.getUTCDay() + 7) % 7) + (n - 1) * 7); return d.toISOString().slice(0, 10); };
    const last = (m, wd) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - wd + 7) % 7)); return d.toISOString().slice(0, 10); };
    return [`${y}-01-01`, nth(1, 1, 3), last(4, 1), `${y}-07-04`, nth(8, 1, 1), nth(9, 1, 2), `${y}-11-11`, nth(10, 4, 4), `${y}-12-25`]; };
  const caBiz = (s) => { const d = new Date(s + "T12:00:00Z"); return d.getUTCDay() !== 0 && !CA_HOL(d.getUTCFullYear()).includes(s); };
  const addDay = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const caAfter = (s, n) => { let x = s; while (n > 0) { x = addDay(x, 1); if (caBiz(x)) n--; } return x; };
  const caNext = (s) => { let x = addDay(s, 1); while (!caBiz(x)) x = addDay(x, 1); return x; };
  const laToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const fLong = (s) => (s ? new Date(s + "T12:00:00Z").toLocaleDateString(L() === "en" ? "en-US" : "es-MX", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) : "");
  const DEFAULT_TERMS = [
    ["Permits, plans and drawings.", "Owner is responsible for obtaining and paying for all permits, plans, drawings, engineering, surveys and approvals required for this project, including any required by the city or county, the California Coastal Commission, or any homeowners association. Contractor will not begin work until Owner confirms in writing that all required permits are in hand or that none are required. Contractor is not responsible for delays, stop-work orders, fines or added costs caused by missing, late or incorrect permits, plans or drawings."],
    ["Underground utilities.", "Contractor will contact Underground Service Alert (DigAlert, 811) before any excavation. DigAlert marks public utility lines only. Owner must disclose the location of all private underground lines, including irrigation, landscape lighting, private electrical, gas, drainage and sewer lines. Contractor is not responsible for damage to private lines that were not disclosed or marked."],
    ["Concealed or unforeseen conditions.", "The price is based on visible conditions at the time of the walkthrough. If Contractor uncovers conditions that could not reasonably be seen, Contractor will notify Owner before proceeding, and any added work will be handled by written change order."],
    ["Hazardous materials.", "This contract does not include testing, handling or removal of asbestos, lead, contaminated soil or other hazardous materials. If any are suspected, Contractor will stop work in the affected area and notify Owner. Testing and abatement, if required, are Owner's responsibility."],
    ["Trees and existing landscape.", "Contractor will use reasonable care around existing trees, plantings, fences and structures to remain. Contractor is not responsible for the future health of existing trees or for settlement of areas that were not part of the scope."],
    ["Change orders.", "Any change to the scope, price or schedule must be agreed in a written change order signed by Owner and Contractor before the changed work begins, stating the work, the change in price and any change in schedule."],
    ["Unit-price billing.", "Items priced per day, per load or per unit are billed for the quantities actually done. Quantities shown are estimates. Owner will receive a written record of the days, loads or units with each invoice."],
    ["Payment.", "Payment is due on each invoice for work performed and materials delivered, as set out in the Schedule of Progress Payments."],
    ["Site access and conditions.", "Owner will provide clear access to the work area, a place to stage equipment, and access to water and power. Owner will move furniture and personal items from the work area before work begins. Contractor will leave the site broom-clean at the end of the job."],
    ["Delays.", "Contractor is not responsible for delays caused by weather, permit or inspection timing, Owner-requested changes, unforeseen conditions, or other causes beyond Contractor's reasonable control."],
    ["License and insurance.", "Contractor is licensed by the Contractors State License Board and carries workers' compensation and commercial general liability insurance. Certificates of insurance are available on request."],
    ["Proposal validity.", "This proposal is valid for 30 days from the proposal date. It becomes a contract when signed and dated by both the Owner and the Contractor."],
  ];
  const FIXED_TERMS = (word) => [
    ["Electronic signatures and copies.", "The parties agree that this contract, change orders and notices may be signed and delivered electronically, and that an electronic signature has the same effect as a handwritten one. The Owner may ask for a paper copy at any time at no charge. Signing electronically is optional; the Owner may sign on paper instead."],
  ];
  const coDetails = () => Object.assign({}, (S.D.contractDetails && S.D.contractDetails.value) || {});
  const DETAIL_KEYS = [["legal_name", "Legal name", "Nombre legal"], ["address", "Business address", "Dirección"], ["phone", "Phone", "Teléfono"], ["email", "Email for cancellations", "Correo para cancelaciones"], ["license", "CSLB license #", "Licencia CSLB #"], ["cgl_carrier", "Liability insurer", "Aseguradora"], ["cgl_phone", "Insurer phone", "Teléfono de la aseguradora"], ["signer_title", "Your title when you sign", "Tu puesto al firmar"], ["zelle", "Zelle (email or phone for payments)", "Zelle (correo o teléfono para pagos)"], ["venmo", "Venmo handle (optional, like @MasonPacific)", "Usuario de Venmo (opcional)"]];
  const missingDetails = (c) => DETAIL_KEYS.filter(([k]) => !["signer_title", "cgl_phone", "zelle", "venmo"].includes(k) && !String(c[k] || "").trim()).map(([, en, es]) => (L() === "en" ? en : es));
  // The contract agreement for this job's estimate (newest that isn't void), its cancellation, and its window.
  const jobContract = () => (S.D.agreements || []).filter((a) => a.kind === "contract" && (a.body || {}).contract && !(a.body || {}).change_order && a.status !== "void").sort((x, y) => y.number - x.number)[0] || null;
  const contractCancel = (a) => a && (S.D.cancellations || []).find((x) => x.agreement_id === a.id);
  const signedContract = () => { const a = jobContract(); return a && a.status === "complete" && a.cancel_by ? a : null; };

  // Company owners: the contract details every new contract uses.
  async function modalContractDetails(after) {
    const en = L() === "en";
    const r = await sb.from("company_settings").select("value").eq("key", "contract").maybeSingle();
    if (r.error) { toast(en ? "Contract details aren't set up yet (run the contracts SQL)." : "Falta activar los contratos."); return; }
    const c = (r.data && r.data.value) || {}, terms = (c.terms && c.terms.length ? c.terms : DEFAULT_TERMS);
    openModal(en ? "Contract details" : "Datos del contrato", `<span class="small">${en ? "Company-wide. Every new contract uses these. A contract already sent keeps the details it was sent with." : "Para toda la empresa. Un contrato ya enviado no cambia."}</span>
      ${DETAIL_KEYS.map(([k, e1, e2]) => `<label class="f">${en ? e1 : e2}<input class="in" id="cd_${k}" value="${esc(c[k] || "")}"${k === "cgl_phone" ? ` placeholder="${en ? "Optional for now" : "Opcional por ahora"}"` : ""}></label>`).join("")}
      <label class="f">${en ? "Workers' comp" : "Compensación laboral"}<select class="in" id="cd_wc"><option value="yes">${en ? "Carries it for all employees" : "Tiene para todos los empleados"}</option><option value="exempt" ${/exempt/i.test(c.workers_comp || "") ? "selected" : ""}>${en ? "Exempt: no employees" : "Exento: sin empleados"}</option></select></label>
      <label class="f">${en ? "Standard terms (one per paragraph; the first sentence is the heading)" : "Términos (uno por párrafo)"}<textarea class="in" id="cd_terms" rows="10">${esc(terms.map((t2) => t2[0] + " " + t2[1]).join("\n\n"))}</textarea></label>
      <span class="small">${en ? "An electronic-signatures term is always added. The state-required notices are built in at the back." : "Siempre se agrega el término de firmas electrónicas."}</span>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        const v = {}; DETAIL_KEYS.forEach(([k]) => (v[k] = val(m, "cd_" + k)));
        v.workers_comp = val(m, "cd_wc") === "exempt" ? "This contractor is exempt from workers' compensation insurance because it has no employees." : "This contractor carries workers' compensation insurance for all employees.";
        v.terms = val(m, "cd_terms").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).map((p) => { const i = p.search(/\.\s/); return i > 0 && i < 80 ? [p.slice(0, i + 1), p.slice(i + 2)] : ["", p]; });
        const w = await sb.from("company_settings").upsert({ key: "contract", value: Object.assign({}, c, v), updated_at: new Date().toISOString() }); if (w.error) throw w.error;
        if (after) setTimeout(after, 400);
      });
    });
  }

  // Make the contract: job answers on top of the estimate and the company details. Preview (draft PDF) or go on to sign.
  function modalMakeContract() {
    const en = L() === "en", T = estTotals(), base = estBase(), det = coDetails();
    const prev = (jobContract() && jobContract().status === "draft" ? jobContract().body.contract : null) || {};
    const owners = (S.D.members || []).filter((m) => m.role === "decision" && m.status !== "removed" && m.sees_money !== false);
    const signedToday = laToday(), soon = caNext(caAfter(signedToday, 3)), soon5 = caNext(caAfter(signedToday, 5));
    const dpCap = Math.min(100000, Math.floor(T.total / 10));
    const miss = missingDetails(det);
    openModal(en ? "Make the contract" : "Hacer el contrato", `
      ${miss.length ? `<div class="overnote"><b>${en ? "Contract details missing" : "Faltan datos del contrato"}:</b> ${esc(miss.join(", "))}. ${coOwner() ? `<button class="btn small ghost" id="ctDet" style="margin-top:6px">${en ? "Fill in contract details" : "Llenar datos"}</button>` : (en ? "Ask a company owner to fill them in." : "Pídele a un dueño que los llene.")}</div>` : ""}
      ${docNoField("ctNo")}
      <label class="f">${en ? "What the job is (contract title)" : "Título del contrato"}<textarea class="in grow oneline" id="ctTitle" rows="1">${esc(prev.title || S.project.name)}</textarea></label>
      <label class="f">${en ? "Owner name(s) on the contract" : "Nombre(s) del dueño"}<input class="in" id="ctOwn" value="${esc(prev.owner_names || owners.map((m) => m.name || m.email).join(" and "))}"></label>
      <label class="f">${en ? "Project address" : "Dirección de la obra"}<input class="in" id="ctAddr" value="${esc(prev.project_address || S.project.address || "")}"></label>
      <div class="f" style="font-size:13px;font-weight:600">${en ? "Is any owner 65 or older?" : "¿Algún dueño tiene 65 años o más?"}</div>
      <div class="chips" id="ctAge"><button type="button" class="pill" data-age="3" aria-pressed="${prev.cancel_days === 3}">${en ? "No · 3 days to cancel" : "No · 3 días"}</button><button type="button" class="pill" data-age="5" aria-pressed="${prev.cancel_days === 5}">${en ? "Yes · 5 days to cancel" : "Sí · 5 días"}</button></div>
      <div class="grid2"><label class="f">${en ? "Approximate start" : "Inicio aproximado"}<input class="in" type="date" id="ctStart" value="${esc(prev.approx_start || soon)}" min="${signedToday}"></label>
        <label class="f">${en ? "Approximate finish" : "Fin aproximado"}<input class="in" id="ctFin" value="${esc(prev.approx_finish || (T.days ? `About ${T.days} working days after the start` : ""))}"></label></div>
      <span class="small" id="ctSoon" style="margin-top:-6px"></span>
      <div class="grid2"><label class="f">${en ? "Downpayment ($, blank for none)" : "Anticipo ($, vacío = ninguno)"}<input class="in" id="ctDp" inputmode="decimal" value="${prev.downpayment_cents ? prev.downpayment_cents / 100 : ""}"></label>
        <label class="f">${en ? "Subcontractors" : "Subcontratistas"}<select class="in" id="ctSubs"><option value="no">${en ? "No" : "No"}</option><option value="yes" ${prev.subcontractors ? "selected" : ""}>${en ? "Yes" : "Sí"}</option></select></label></div>
      <span class="small" style="margin-top:-6px">${en ? `Most it can be on this job: ${fMoney(dpCap)} ($1,000 or 10%, whichever is less).` : `Máximo en esta obra: ${fMoney(dpCap)}.`}</span>
      <label class="f">${en ? "Scope of work" : "Alcance del trabajo"}<textarea class="in" id="ctScope" rows="4">${esc(prev.scope || "")}</textarea></label>
      <div class="f" style="font-size:13px;font-weight:600">${en ? "Pictures in the contract (optional)" : "Fotos en el contrato (opcional)"}</div>
      <span class="small" id="ctPhN" style="margin-top:-6px"></span>
      <div id="ctPh" class="ctph"></div>
      <div class="grid2"><button type="button" class="btn ghost" id="ctUp">${ic("cam", 18, 2)} ${en ? "Upload pictures" : "Subir fotos"}</button><button type="button" class="btn ghost" id="ctPick">${en ? "From job photos" : "De la obra"}</button></div>
      <div id="ctGrid" class="ctgrid" hidden></div>
      <span class="small" style="margin-top:-6px">${en ? `Up to 6. Mark AI pictures as "Concept" and the contract adds: for illustration only; actual conditions may vary.` : `Hasta 6. Marca las fotos de IA como "Concepto".`}</span>
      <span class="small">${en ? "Prices, what's not included and billing come from the estimate. License, insurance and terms come from Contract details. The contract is in English." : "Precios y notas vienen del presupuesto. El contrato es en inglés."}</span>
      <div class="grid2"><button class="btn ghost" id="ctPrev">${ic("file", 18, 2)} ${en ? "Preview" : "Vista previa"}</button><button class="btn primary" id="ctNext">${en ? "Next: sign" : "Siguiente: firmar"}</button></div>`, (m) => {
      let age = prev.cancel_days || null;
      const soonNote = () => { const s = m.querySelector("#ctSoon"), st = val(m, "ctStart"), e1 = age === 5 ? soon5 : soon;
        s.innerHTML = !age ? (en ? "Pick whether any owner is 65 or older." : "Escoge si algún dueño tiene 65+.") : st && st < e1 ? `<b style="color:var(--warn)">! ${en ? `If ${famName()} signs today, the earliest start is ${fLong(e1)}.` : `Si firman hoy, lo más pronto es ${fLong(e1)}.`}</b>` : `${en ? `If ${famName()} signs today, the earliest start is` : "Si firman hoy, lo más pronto es"} <b>${fLong(e1)}</b>.`; };
      m.querySelectorAll("[data-age]").forEach((b) => (b.onclick = () => { age = Number(b.dataset.age); m.querySelectorAll("[data-age]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); soonNote(); }));
      m.querySelector("#ctStart").addEventListener("input", soonNote); soonNote();
      const det2 = m.querySelector("#ctDet"); if (det2) det2.onclick = () => { closeModal(true); modalContractDetails(() => modalMakeContract()); };
      let photos = (prev.photos || []).map((p2) => Object.assign({}, p2));
      const keepCaps = () => photos.forEach((p2, i) => { const c = m.querySelector("#phc_" + i); if (c) p2.caption = c.value.trim(); });
      const drawPh = () => { const box = m.querySelector("#ctPh");
        const cnt = m.querySelector("#ctPhN"); if (cnt) cnt.textContent = photos.length ? (en ? `${photos.length} of 6 in the contract. Tap ✕ Remove to take one out.` : `${photos.length} de 6 en el contrato. Toca ✕ Quitar para sacar una.`) : (en ? "No pictures in the contract." : "Sin fotos en el contrato.");
        const g0 = m.querySelector("#ctGrid"); if (g0) g0.querySelectorAll("[data-pk]").forEach((b) => b.setAttribute("aria-pressed", String(photos.some((p2) => p2.attachment_id === b.dataset.pk))));
        box.innerHTML = photos.map((p2, i) => `<div class="ctphrow"><img src="${fileUrl(p2.attachment_id)}" alt="" width="96" height="72"><div class="grow" style="display:flex;flex-direction:column;gap:6px;min-width:0">
          <input class="in" id="phc_${i}" placeholder="${en ? "Caption, e.g. Current condition" : "Descripción"}" value="${esc(p2.caption || "")}" aria-label="${en ? "Caption" : "Descripción"}">
          <div class="row" style="gap:6px"><button type="button" class="pill" data-phc="${i}" aria-pressed="${!!p2.concept}">${en ? "Concept (AI)" : "Concepto (IA)"}</button><button type="button" class="btn small ghost ctphx" data-phx="${i}" aria-label="${en ? `Remove picture ${i + 1} from the contract` : `Quitar la foto ${i + 1} del contrato`}">✕ ${en ? "Remove" : "Quitar"}</button></div></div></div>`).join("");
        box.querySelectorAll("[data-phc]").forEach((b) => (b.onclick = () => { keepCaps(); const p2 = photos[+b.dataset.phc]; p2.concept = !p2.concept; drawPh(); modalDirty = true; }));
        box.querySelectorAll("[data-phx]").forEach((b) => (b.onclick = () => { keepCaps(); photos.splice(+b.dataset.phx, 1); drawPh(); modalDirty = true; toast(en ? "Removed from the contract. The photo stays in the job." : "Quitada del contrato. La foto sigue en la obra."); })); };
      const addPh = (ids) => { keepCaps(); ids.forEach((id2) => { if (photos.length < 6 && !photos.some((p2) => p2.attachment_id === id2)) photos.push({ attachment_id: id2, caption: "", concept: false }); }); drawPh(); modalDirty = true; };
      drawPh();
      m.querySelector("#ctUp").onclick = async (e) => { const b2 = e.currentTarget; const files = await pickFiles("image/*", true); if (!files.length) return; const old = b2.innerHTML; b2.disabled = true; b2.textContent = "…";
        try { addPh(await uploadPhotos(files.slice(0, 6 - photos.length))); } catch (err) { console.warn(err); toast(t("not_saved")); } b2.disabled = false; b2.innerHTML = old; };
      m.querySelector("#ctPick").onclick = () => { const g = m.querySelector("#ctGrid"); if (!g.hidden) { g.hidden = true; return; }
        const ph = (S.D.attachments || []).filter((x) => x.kind === "photo" && !x.private_to_team).slice().sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).slice(0, 18);
        g.innerHTML = ph.length ? `<span class="small" style="grid-column:1/-1">${en ? "Tap to add. Tap again to take it out." : "Toca para agregar. Toca otra vez para quitar."}</span>` + ph.map((x) => `<button type="button" data-pk="${x.id}" aria-label="${en ? "Add or remove this picture" : "Agregar o quitar esta foto"}"><img src="${fileUrl(x.id)}" alt="" loading="lazy"><span class="ctpk" aria-hidden="true">✓</span></button>`).join("") : `<span class="small">${en ? "No job photos yet." : "Aún no hay fotos."}</span>`;
        g.hidden = false; g.querySelectorAll("[data-pk]").forEach((b) => (b.onclick = () => { const i2 = photos.findIndex((p2) => p2.attachment_id === b.dataset.pk);
          if (i2 >= 0) { keepCaps(); photos.splice(i2, 1); drawPh(); modalDirty = true; } else if (photos.length >= 6) toast(en ? "6 pictures max. Remove one first." : "Máximo 6. Quita una primero."); else addPh([b.dataset.pk]); })); drawPh(); };
      const build = () => {
        if (missingDetails(coDetails()).length) throw new Error(en ? "Fill in the contract details first." : "Primero llena los datos del contrato.");
        if (!age) throw new Error(en ? "Pick whether any owner is 65 or older." : "Escoge si algún dueño tiene 65+.");
        if (val(m, "ctOwn").length < 2 || val(m, "ctAddr").length < 5) throw new Error(en ? "Add the owner name and project address." : "Agrega el nombre y la dirección.");
        if (val(m, "ctScope").length < 10) throw new Error(en ? "Write the scope of work." : "Escribe el alcance.");
        const dpTxt = val(m, "ctDp").replace(/[$,\s]/g, ""), dp = dpTxt ? Math.round(Number(dpTxt) * 100) : null;
        if (dpTxt && !(dp >= 0)) throw new Error(en ? "The downpayment isn't a number." : "El anticipo no es número.");
        if (dp && dp > dpCap) throw new Error(en ? `The downpayment can be at most ${fMoney(dpCap)} on this job.` : `El anticipo máximo es ${fMoney(dpCap)}.`);
        keepCaps();
        return contractRow({ photos: photos.map((p2) => ({ attachment_id: p2.attachment_id, caption: p2.caption || "", concept: !!p2.concept })), title: val(m, "ctTitle") || S.project.name, owner_names: val(m, "ctOwn"), project_address: val(m, "ctAddr"), cancel_days: age, approx_start: val(m, "ctStart") || null, approx_finish: val(m, "ctFin"), downpayment_cents: dp || null, subcontractors: val(m, "ctSubs") === "yes", scope: val(m, "ctScope") });
      };
      const go2 = async (btn, next) => { const old = btn.textContent; btn.disabled = true; btn.textContent = "…";
        try { const no = readDocNo(m, "ctNo"); const a = await saveContractDraft(build()); if (next) { closeModal(true); await sendContract(a, no); } else { await loadAll(); openAgreementPdf(a); btn.disabled = false; btn.textContent = old; } }
        catch (e) { console.warn(e); btn.disabled = false; btn.textContent = old; toast(e.message && e.message.length < 140 ? e.message : t("not_saved")); } };
      m.querySelector("#ctPrev").onclick = (e) => go2(e.currentTarget, false);
      m.querySelector("#ctNext").onclick = (e) => go2(e.currentTarget, true);
    });
  }
  // The agreement row: the summary shown in the app, and body.contract (everything the PDF needs, copied in now).
  function contractRow(ans) {
    const T = estTotals(), base = estBase(), co = coDetails(), word = ans.cancel_days === 5 ? "five" : "three";
    const owners = (S.D.members || []).filter((m) => m.role === "decision" && m.status !== "removed" && m.sees_money !== false);
    const counted = base.filter((l) => estCounts(l.unit) && l.unit !== "each");
    const billing = (counted.length ? "Billed for work done: " + counted.map((l) => `${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)} (${l.title.toLowerCase()})`).join(", ") : "Billed for work done") + (base.some((l) => l.unit === "lump") ? "; flat items " + base.filter((l) => l.unit === "lump").map((l) => `${l.title.toLowerCase()} ${fMoney(l.unit_price_cents)}`).join(", ") : "") + (T.atCost ? "; materials at cost with receipts" : "") + ". Each payment is due on invoice for work completed and materials delivered. No payment is due for work not yet done.";
    const notes = ((S.D.estimate || {}).notes || "").split(/\n+/).map((x) => x.replace(/^[•\-\s]+/, "").trim()).filter((x) => x && !/^not included:?$/i.test(x) && !/^no incluye:?$/i.test(x));
    const terms = ((co.terms && co.terms.length ? co.terms : DEFAULT_TERMS).filter((t2) => !/right to cancel|electronic signatures/i.test(t2[0]))).concat(FIXED_TERMS(word));
    const contract = Object.assign({ company: { legal_name: co.legal_name, address: co.address, phone: co.phone, email: co.email, license: co.license, cgl_carrier: co.cgl_carrier, cgl_phone: co.cgl_phone, workers_comp: co.workers_comp || "This contractor carries workers' compensation insurance for all employees.", signer_title: co.signer_title || "" },
      owner_email: owners[0] ? owners[0].email : "", proposal_date: laToday(), substantial_commencement: "Delivery of equipment or materials to the site and the start of work.",
      lines: base.map((l) => ({ title: l.title, details: l.details || "", unit: l.unit, price_cents: Number(l.unit_price_cents || 0), est_qty: Number(l.est_qty == null ? 1 : l.est_qty), est_days: flatDays(l) || null, section: "base" })),
      est_total_cents: T.total, not_included: notes, progress_payments: billing, terms,
      price_note: counted.length ? "Some items are priced per day, per load or per unit (see Itemized pricing); the final price is the actual quantities at those prices. Any change in scope needs a signed change order." : "Any change in scope needs a signed change order.",
      pricing_notes: [counted.length ? "Items billed per day, per load or per unit use the quantities actually done. The quantities above are estimates; the Owner gets a written record with each invoice." : "", T.atCost ? "Materials are billed at cost, with receipts provided." : "", "Any work outside the scope above will be priced in a written change order before it starts."].filter(Boolean) }, ans);
    const includes = base.map((l) => `${l.title}: ${priceTxt(l)}${estFree(l.unit) ? "" : " = " + fMoney(lineTotal(l))}${l.details ? " · " + l.details : ""}`);
    return { project_id: S.project.id, level: 2, kind: "contract", audience: "money", title: `Contract: ${ans.title}`,
      summary: `Home improvement contract with ${co.legal_name}: ${ans.title}. Estimated ${fMoney(T.total)}${T.atCost ? " plus materials at cost" : ""}${T.days ? `, about ${T.days} working days` : ""}.`,
      body: { estimate: true, contract, includes, excludes: notes, est_days: T.days || null, new_total_cents: T.total, payment_effect: billing },
      amount_cents: T.total, days_impact: 0, owner_signers: Math.max(1, Math.min(owners.length, Math.abs(T.total) >= SIGN_LIMIT ? 2 : 1)), rules: "california" };
  }
  // Reuse this job's unsent draft; otherwise make a new one (a sent, unsigned one is voided when the new one is sent).
  async function saveContractDraft(row) {
    const cur = jobContract();
    if (cur && cur.status === "draft") { const u = await sb.from("agreements").update(row).eq("id", cur.id).select().single(); if (u.error) throw u.error; return u.data; }
    const nextN = ((S.D.agreements || []).reduce((mx, a) => Math.max(mx, a.number), 0) || 0) + 1;
    const r = await sb.from("agreements").insert(Object.assign({ number: nextN, status: "draft" }, row)).select().single(); if (r.error) throw r.error; return r.data;
  }
  // Drafts (previews) never sent: "Set aside" voids one; it stays in the history, the family never saw it.
  function modalDraftAside(id) {
    const en = L() === "en", a = (S.D.agreements || []).find((x) => x.id === id); if (!a || a.status !== "draft") return;
    openModal(en ? "Set this draft aside?" : "¿Hacer a un lado este borrador?", `<span>${esc(a.title || "")}</span><span class="small">${en ? `It was never sent, so ${esc(famName())} never saw it. It stays in the history marked void, and it no longer waits on you.` : "Nunca se mandó. Queda en el historial como anulado."}</span>
      <button class="btn primary" id="daY">${en ? "Set it aside" : "Hacer a un lado"}</button>`, (m) => {
      m.querySelector("#daY").onclick = (e) => saving(e.target, async () => { const r = await sb.from("agreements").update({ status: "void" }).eq("id", id).eq("status", "draft"); if (r.error) throw r.error; closeModal(true); toast("✓ " + (en ? "Set aside" : "Listo")); loadAll(); });
    });
  }
  // Numbers count only what was actually sent: a document going out takes the next number after the last one sent
  // (previews that were never sent don't use numbers up). A never-sent draft holding that number is moved out of the way.
  // Numbers 1000 and up are where never-sent drafts are parked (and one final bill that got 1013 by mistake, 2026-12-27): skipped here.
  const nextSentNo = (exceptId) => (S.D.agreements || []).filter((x) => x.sent_at && x.id !== exceptId && x.number < 1000).reduce((mx, x) => Math.max(mx, x.number), 0) + 1;
  // The document number box: filled in automatically (next after the last one sent), can be changed by hand.
  const docNoField = (id) => { const en = L() === "en"; return `<label class="f">${en ? "Document number (fills in by itself; change it if you need to)" : "Número del documento (se llena solo; puedes cambiarlo)"}<div class="row" style="gap:6px;align-items:center"><b style="font-size:18px">A-</b><input class="in" id="${id}" inputmode="numeric" style="max-width:110px" value="${nextSentNo()}"></div></label>`; };
  function readDocNo(m, id) { const en = L() === "en", v = String(val(m, id) || "").replace(/^a-?/i, "").trim(); if (!v) return null; const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 999) throw new Error(en ? "The document number is a whole number, like 3." : "El número es entero, como 3.");
    const used = (S.D.agreements || []).find((x) => x.number === n && x.sent_at); if (used) throw new Error(en ? `A-${n} is already used by "${used.title}". Pick another number.` : `A-${n} ya se usó. Escoge otro.`);
    return n; }
  async function numberForSend(a, wanted) {
    const all = S.D.agreements || [], next = wanted || nextSentNo(a.id);
    if (a.sent_at || a.number === next) return a;
    let top = Math.max(1000, all.reduce((mx, x) => Math.max(mx, x.number), 0));
    for (const o of all.filter((x) => x.id !== a.id && x.number === next && !x.sent_at)) { top += 1; const r = await sb.from("agreements").update({ number: top }).eq("id", o.id); if (r.error) return a; }
    const u = await sb.from("agreements").update({ number: next }).eq("id", a.id).select().single();
    return u.error ? a : u.data;
  }
  async function sendContract(a, wantedNo) {
    // An older contract that was sent but not signed can't be signed any more once this one goes out.
    const olds = (S.D.agreements || []).filter((x) => x.id !== a.id && x.kind === "contract" && ["draft", "sent", "partly_signed"].includes(x.status));
    if (olds.length) { const sup = olds.find((x) => x.status !== "draft") || olds[0]; await sb.from("agreements").update({ supersedes: sup.id }).eq("id", a.id); for (const o of olds) await sb.from("agreements").update({ status: "void" }).eq("id", o.id); }
    a = await numberForSend(a, wantedNo);
    await sb.from("estimates").update({ status: "sent", sent_at: new Date().toISOString(), agreement_id: a.id, updated_at: new Date().toISOString() }).eq("project_id", S.project.id);
    await loadAll(); modalSendAgreement((S.D.agreements || []).find((x) => x.id === a.id) || a);
  }

  // After it's signed: the window, for the family (with Cancel) and for the team (with record an outside cancellation).
  function contractWindowCard() {
    const a = signedContract(); if (!a) return "";
    const en = L() === "en", x = contractCancel(a), fam = !isTeam();
    if (x || a.cancelled_at) return `<section class="card warnc" style="gap:6px"><div class="rowh"><h2>${en ? "Contract cancelled" : "Contrato cancelado"}</h2><span class="chip c-err">✕ ${en ? "Cancelled" : "Cancelado"}</span></div>
      <span class="small" style="color:var(--ink)">${x ? (x.method === "app" ? (en ? `Cancelled in the app on ${fLong(x.sent_on)}.` : `Cancelado en la app el ${fLong(x.sent_on)}.`) : (en ? `Cancellation sent by ${x.method} on ${fLong(x.sent_on)}${x.on_time ? "" : " (after the deadline)"}.` : `Cancelación por ${x.method} el ${fLong(x.sent_on)}.`)) : ""} ${en ? "Any payment made under it is returned within 10 days." : "Cualquier pago se regresa en 10 días."}</span>
      <button class="btn small ghost" data-act="ct-pdf">${ic("file", 18, 2)} ${en ? "Open the cancelled copy" : "Abrir copia cancelada"}</button></section>`;
    if (fam) return `<section class="card" style="gap:6px"><div class="rowh"><h2>${en ? "Your contract" : "Tu contrato"}</h2><span class="chip c-ok">✓ ${en ? "Signed by both" : "Firmado"}</span></div>
      <button class="btn small ghost" data-act="ct-pdf">${ic("file", 18, 2)} ${en ? "Open your signed copy" : "Abrir tu copia firmada"}</button></section>`;
    return `<section class="card" style="gap:6px"><div class="rowh"><h2>${en ? "Contract" : "Contrato"}</h2><span class="chip c-ok">✓ ${en ? "Signed" : "Firmado"}</span></div>
      <div class="rowh small"><span>${en ? "Signed by the owner" : "Firmado por el dueño"}</span><b style="color:var(--ink)">${fLong(a.signed_on)}</b></div>
      <div class="rowh small"><span>${en ? "Cancel window ends" : "Termina el plazo para cancelar"}</span><b style="color:var(--ink)">${(en ? "Midnight, " : "Medianoche, ") + fLong(a.cancel_by)}</b></div>
      <div class="rowh small"><span>${en ? "Earliest start" : "Lo más pronto para empezar"}</span><b style="color:var(--ink);font-size:15px">${fLong(a.earliest_start)}</b></div>
      <div class="grid2"><button class="btn small ghost" data-act="ct-pdf">${ic("file", 18, 2)} ${en ? "Open PDF" : "Abrir PDF"}</button>${seesProfit() ? `<button class="btn small ghost" data-act="ct-record">${en ? "Owner cancelled by email or mail" : "El dueño canceló por correo"}</button>` : ""}</div></section>`;
  }
  function modalRecordCancel() {
    const a = signedContract(), en = L() === "en"; if (!a) return;
    openModal(en ? "Owner cancelled by email or mail" : "El dueño canceló por correo", `<span class="small">${en ? "Record a cancellation the owner sent outside the app. It's permanent, the price goes to $0 if it was on time, and everyone gets an email with the cancelled copy." : "Registra una cancelación hecha fuera de la app. Es permanente."}</span>
      <label class="f">${en ? "How it came" : "Cómo llegó"}<select class="in" id="rxM"><option value="email">${en ? "Email" : "Correo electrónico"}</option><option value="mail">${en ? "Mail (use the postmark date)" : "Correo postal"}</option><option value="delivered">${en ? "Delivered by hand" : "En mano"}</option><option value="fax">Fax</option></select></label>
      <label class="f">${en ? "Day the owner sent it" : "Día que lo mandó"}<input class="in" type="date" id="rxD" value="${laToday()}" min="${a.signed_on}" max="${laToday()}"></label>
      <span class="small">${en ? `On time if sent by midnight ${fLong(a.cancel_by)}.` : `A tiempo si lo mandó antes de medianoche ${fLong(a.cancel_by)}.`}</span>
      <label class="f">${en ? "Note (optional)" : "Nota (opcional)"}<textarea class="in grow" id="rxN" rows="3"></textarea></label>
      <button class="btn red" id="rxS">${en ? "Record the cancellation" : "Registrar la cancelación"}</button>`, (m) => {
      m.querySelector("#rxS").onclick = (e) => saving(e.target, async () => {
        const r = await sb.rpc("record_contract_cancellation", { p_id: a.id, p_method: val(m, "rxM"), p_sent: val(m, "rxD"), p_note: val(m, "rxN") }); if (r.error) throw r.error;
        if (!(r.data || {}).ok) throw new Error(t("not_saved"));
        api("agreement-pdf", { agreement_id: a.id, email: "cancel" }).catch(() => {});
      });
    });
  }

  // Log today: days worked / loads hauled per line. Permanent records (archive a mistake, add the right one).
  function modalEstLog() {
    const en = L() === "en", lines = estBase().concat(estAddons().filter((l) => addonState(l) === "approved")).filter((l) => estCounts(l.unit) || flatDays(l) > 0).map((l) => (estCounts(l.unit) ? l : Object.assign({}, l, { unit: "day", est_qty: flatDays(l), _flat: true })));
    const now = new Date(), hm = pad(now.getHours()) + ":" + pad(now.getMinutes());
    openModal(en ? "Log the work done" : "Registrar lo trabajado", `<div class="grid2"><label class="f">${en ? "Day" : "Día"}<input class="in" type="date" id="eLd" value="${today()}" max="${today()}"></label><label class="f">${en ? "Time" : "Hora"}<input class="in" type="time" id="eLt" value="${hm}"></label></div>
      <span class="small" style="margin-top:-6px">${en ? "Date and time fill in as now; change them if you're logging later." : "Fecha y hora son ahora; cámbialas si registras después."}</span>
      <div class="list">${lines.map((l) => `<div class="item" style="cursor:default;flex-wrap:wrap"><div class="grow"><span class="ttl">${esc(l.title)}</span><span class="small">${ofTxt(lineUsed(l), l.est_qty, l.unit)} ${en ? "so far" : "hasta hoy"}${l._flat ? (en ? " · flat price" : " · precio fijo") : ""}</span></div>
        <div class="stepper"><button class="btn small ghost" data-dec="${l.id}" aria-label="${en ? "less" : "menos"}">−</button><input class="in" id="q_${l.id}" inputmode="decimal" value="0" style="width:64px;text-align:center" aria-label="${esc(l.title)}"><button class="btn small ghost" data-inc="${l.id}" aria-label="${en ? "more" : "más"}">+</button></div>
        <div class="overnote" id="ov_${l.id}" hidden style="flex-basis:100%"></div></div>`).join("")}</div>
      <label class="btn ghost" style="position:relative">${ic("cam", 18, 2)} <span id="eLwl">${en ? `Photos of the work (${famName()} sees them)` : `Fotos del trabajo (${famName()} las ve)`}</span><input type="file" id="eLw" accept="image/*" multiple style="position:absolute;inset:0;opacity:0"></label>
      <label class="btn ghost" style="position:relative">${ic("cam", 18, 2)} <span id="eLpl">${en ? "Add the dump ticket or receipt photo (optional, team only)" : "Agregar foto del ticket (opcional, solo equipo)"}</span><input type="file" id="eLp" accept="image/*,application/pdf" style="position:absolute;inset:0;opacity:0"></label>
      <label class="f">${en ? "Note (optional)" : "Nota (opcional)"}<textarea class="in grow" id="eLn" rows="3"></textarea></label>
      <button class="btn primary" id="eLs">${t("save")}</button><span class="small">${en ? "If one is wrong later, use See and fix." : "Son registros permanentes."}</span>`, (m) => {
      let photo = null, workPh = [];
      const fam = famName();
      m.querySelector("#eLw").onchange = (e) => { workPh = [...(e.target.files || [])].slice(0, 10); m.querySelector("#eLwl").textContent = workPh.length ? `✓ ${workPh.length} ${en ? (workPh.length === 1 ? "photo" : "photos") : "fotos"}` : (en ? "Photos of the work" : "Fotos del trabajo"); modalDirty = true; };
      const check = (id) => { const l = lines.find((x) => x.id === id), add = Number(val(m, "q_" + id) || 0), after = lineUsed(l) + add, box = m.querySelector("#ov_" + id);
        if (add > 0 && l._flat && after <= Number(l.est_qty || 0) + 1e-9) { box.hidden = !estSeesPrices(); if (estSeesPrices()) box.innerHTML = en ? `Adds <b>${fMoney(Math.round((Number(l.unit_price_cents || 0) * add) / Number(l.est_qty)))}</b> to Ready to bill (${qtyTxt(add, "day")} of ${qtyTxt(l.est_qty, "day")} at the flat price).` : `Suma <b>${fMoney(Math.round((Number(l.unit_price_cents || 0) * add) / Number(l.est_qty)))}</b> a Listo para cobrar.`; }
        else if (add > 0 && l._flat && after > Number(l.est_qty || 0)) { box.hidden = false; box.innerHTML = `<b>${en ? `This makes ${ofTxt(after, l.est_qty, "day")}.` : `Quedan ${ofTxt(after, l.est_qty, "day")}.`}</b> ${estSeesPrices() ? (en ? `Flat price stays ${fMoney(l.unit_price_cents)}. ` : `El precio fijo sigue en ${fMoney(l.unit_price_cents)}. `) : ""}${en ? `${fam} isn't asked to OK anything.` : `No se le pide nada a ${fam}.`}`; }
        else if (add > 0 && !asNeeded(l) && after > Number(l.est_qty || 0)) { const n = Math.round((after - Number(l.est_qty)) * 100) / 100; box.hidden = false;
          box.innerHTML = `<b>${en ? `This makes ${ofTxt(after, l.est_qty, l.unit)} estimated.` : `Quedan ${ofTxt(after, l.est_qty, l.unit)} estimados.`}</b> ${estSeesPrices() ? (en ? `Billed at ${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)}, as agreed. ` : `Se cobra a ${fMoney(l.unit_price_cents)} ${unitTxt(l.unit)}, como se acordó. `) : ""}${en ? `When you save, ${fam} gets a heads-up: "${qtyTxt(n, l.unit)} more than estimated."` : `Al guardar, ${fam} recibe un aviso.`}`; }
        else box.hidden = true; };
      const step = (id, d) => { const i = m.querySelector("#q_" + id); i.value = String(Math.max(0, Math.round((Number(i.value || 0) + d) * 100) / 100)); modalDirty = true; check(id); };
      m.querySelectorAll("[data-inc]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); const l = lines.find((x) => x.id === b.dataset.inc); step(b.dataset.inc, l.unit === "day" ? 0.5 : 1); }));
      m.querySelectorAll("[data-dec]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); const l = lines.find((x) => x.id === b.dataset.dec); step(b.dataset.dec, l.unit === "day" ? -0.5 : -1); }));
      lines.forEach((l) => { const i = m.querySelector("#q_" + l.id); i.oninput = () => check(l.id); });
      const pre = dpOn() ? dayPrefill(today()) : {}; let preN = 0;
      lines.forEach((l) => { if (pre[l.id] > 0) { m.querySelector("#q_" + l.id).value = String(Math.max(0, Math.round((pre[l.id] - (S.D.estUsage || []).filter((u) => !u.archived_at && u.line_id === l.id && u.day === today()).reduce((a, u) => a + Number(u.qty || 0), 0)) * 100) / 100)); check(l.id); preN++; } });
      if (preN) { const h = document.createElement("div"); h.className = "small"; h.textContent = en ? "Filled in from today's checked-off plan. Check the numbers before saving." : "Lleno con lo marcado hoy en el plan. Revisa antes de guardar."; m.querySelector(".list").before(h); }
      m.querySelector("#eLp").onchange = (e) => { photo = e.target.files[0] || null; if (photo) { m.querySelector("#eLpl").textContent = "✓ " + (photo.name || (en ? "Photo added" : "Foto agregada")); modalDirty = true; } };
      m.querySelector("#eLs").onclick = (e) => saving(e.target, async () => {
        const day = val(m, "eLd") || today(), tm = val(m, "eLt") || hm, note = val(m, "eLn") || null;
        let at = null; try { at = new Date(`${day}T${tm}`).toISOString(); } catch (er) {}
        let att = null;
        if (photo) att = await uploadBlob(photo, { name: photo.name || "ticket.jpg", kind: photo.type === "application/pdf" ? "pdf" : "photo", client_id: uid(), private_to_team: true });
        const rows = lines.map((l) => ({ project_id: S.project.id, line_id: l.id, day, qty: Number(val(m, "q_" + l.id) || 0), note, logged_at: at, attachment_id: att ? att.id : null })).filter((x) => x.qty > 0);
        if (!rows.length) throw new Error(en ? "Add at least one." : "Agrega al menos uno.");
        const r = await sb.from("estimate_usage").insert(rows); if (r.error) throw r.error;
        // Past the estimate: a heads-up for the family (once per new high).
        const notes = rows.map((x) => { const l = lines.find((y) => y.id === x.line_id); if (asNeeded(l) || l._flat) return null; const after = lineUsed(l) + x.qty, prevMax = (S.D.estNotices || []).filter((n) => n.line_id === l.id).reduce((mx, n) => Math.max(mx, Number(n.used_qty)), Number(l.est_qty || 0));
          return after > prevMax + 1e-9 ? { project_id: S.project.id, line_id: l.id, used_qty: after, est_qty: Number(l.est_qty || 0) } : null; }).filter(Boolean);
        if (notes.length) { const nr = await sb.from("estimate_notices").insert(notes); if (nr.error) console.warn(nr.error); }
        // Keep the family posted: an update in the chat with the counts (no prices) and the photos. Nothing for them to do.
        try {
          const say = rows.map((x) => { const l = lines.find((y) => y.id === x.line_id), after = lineUsed(l) + x.qty; return `${l.title}: ${qtyTxt(x.qty, l.unit)}${day === today() ? (en ? " today" : " hoy") : ` (${fDate(day)})`} · ${ofTxt(after, l.est_qty, l.unit)} ${en ? "so far" : "hasta ahora"}.`; }).join("\n") + (note ? "\n" + note : "");
          const th = await threadFor("general");
          if (th) { const mr = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, author_email: S.email, kind: "text", body: say, lang: L(), meta: { update: true, work_log: true }, client_id: uid() }).select().single();
            if (!mr.error) { if (workPh.length) await uploadPhotos(workPh, "message", mr.data.id); await translateNow({ message_id: mr.data.id }); notify("update_posted", mr.data.id); } }
        } catch (er) { console.warn(er); }
        if (att && photo) toast(en ? "Saved. Add the ticket as a receipt in Office > Receipts when you have the amount." : "Guardado. Agrega el ticket como recibo.");
      });
    });
  }
  // Bill the work done: one invoice line in the payment plan + a payment request, for everything logged and not billed yet.
  // Everything done but not billed yet, as invoice rows (also used by the final bill).
  function billableRows() {
    const en = L() === "en", ub = unbilled(), flats = flatUnbilled(), ac = atCostUnbilled();
    const groups = {}; ub.forEach(({ u, l }) => { const g = (groups[l.id] = groups[l.id] || { l, qty: 0, ids: [] }); g.qty += Number(u.qty); g.ids.push(u.id); });
    const rows = Object.values(groups).map((g) => ({ key: "u" + g.l.id, kind: "use", ...g, cents: Math.round(Number(g.l.unit_price_cents) * g.qty), label: `${g.l.title} · ${qtyTxt(g.qty, g.l.unit)} × ${fMoney(g.l.unit_price_cents)}`, short: `${qtyTxt(g.qty, g.l.unit)} ${g.l.title.toLowerCase()}` }))
      .concat(flats.map((l) => { const fr = flatFrac(l), left = flatLeft(l);
        return { key: "f" + l.id, kind: "flat", l, cents: left, left, label: `${l.title} · ${en ? "flat price" : "precio fijo"}${fr > 0 ? (en ? `, the rest (${Math.round(fr * 100)}% billed before)` : `, lo que falta (${Math.round(fr * 100)}% ya cobrado)`) : ""}`, short: l.title.toLowerCase() }; }))
      .concat(ac.map((c) => ({ key: "c" + c.id, kind: "cost", c, cents: costAmt(c), label: `${en ? "At cost" : "Al costo"}: ${c.vendor || "—"} · ${c.spent_on ? fDate(c.spent_on) : ""}`, short: `${c.vendor || (en ? "receipt" : "recibo")} ${en ? "at cost" : "al costo"}` })));
    const days = [...new Set(ub.map((x) => x.u.day))].sort();
    return { rows, days };
  }
  // One payment-plan line for the picked rows, each marked billed (never twice), and a payment request to the family.
  async function billRows(pk, days) {
    const en = L() === "en";
    const total = pk.reduce((s2, r) => s2 + r.cents, 0); if (!total) throw new Error(en ? "Pick at least one." : "Escoge al menos uno.");
    const when = days.length ? ` ${fDate(days[0])}${days.length > 1 ? "–" + fDate(days[days.length - 1]) : ""}` : "";
    const label = `${en ? "Work done" : "Trabajo hecho"}${when}: ${pk.map((r) => r.short).join(", ")}`;
    const n = ((S.D.schedule || []).reduce((mx, x) => Math.max(mx, x.n || 0), 0) || 0) + 1;
    const ins = await sb.from("payment_schedule").insert({ project_id: S.project.id, n, label: label.slice(0, 140), amount_cents: total, trigger_note: en ? "Billed for work done" : "Trabajo hecho" }).select().single();
    if (ins.error) throw ins.error; const sid = ins.data.id;
    const useIds = pk.filter((r) => r.kind === "use").flatMap((r) => r.ids);
    if (useIds.length) { const up = await sb.from("estimate_usage").update({ billed_schedule_id: sid }).in("id", useIds); if (up.error) throw up.error; }
    const fl = pk.filter((r) => r.kind === "flat");
    if (fl.length) { const fi = await sb.from("estimate_usage").insert(fl.map((r) => { const P = Number(r.l.unit_price_cents || 0), share = P ? Math.min(1, Math.round((r.cents / P) * 10000) / 10000) : 1, all = r.cents >= (r.left != null ? r.left : P);
      return { project_id: S.project.id, line_id: r.l.id, day: today(), qty: all ? Math.max(0.0001, Math.round((1 - flatFrac(r.l)) * 10000) / 10000) : share, logged_at: new Date().toISOString(), billed_schedule_id: sid, note: all ? (en ? "Flat price, billed" : "Precio fijo, cobrado") : (en ? `Flat price, ${Math.round(share * 100)}% billed` : `Precio fijo, ${Math.round(share * 100)}% cobrado`) }; })); if (fi.error) throw fi.error; }
    const cs = pk.filter((r) => r.kind === "cost").map((r) => r.c.id);
    if (cs.length) { const cu = await sb.from("costs").update({ billed_schedule_id: sid }).in("id", cs); if (cu.error) throw cu.error; }
    const rq = await sb.rpc("request_payment", { p_schedule: sid, p_amount: total, p_note: null }); if (rq.error) throw rq.error;
    notify("payment_requested", rq.data);
    return total;
  }
  function modalEstBill() {
    const en = L() === "en", { rows, days } = billableRows();
    if (!rows.length) { toast(en ? "Nothing to bill yet." : "Nada que cobrar todavía."); return; }
    openModal(en ? "Bill the work done" : "Cobrar lo trabajado", `<span class="small">${en ? "Untick anything you don't want on this invoice." : "Quita lo que no quieras en esta factura."}</span>
      <div class="list">${rows.map((r) => r.kind === "flat" && (flatDays(r.l) || r.left < Number(r.l.unit_price_cents || 0)) ? (() => { const d = flatDays(r.l), due = flatProgressDue(r.l), part = d && due < r.left;
          return `<div class="item check" style="flex-wrap:wrap;cursor:default"><label style="display:flex;gap:10px;align-items:center;flex:1;cursor:pointer"><input type="checkbox" data-k="${r.key}" ${part && !due ? "" : "checked"}><span class="grow"><span class="ttl">${esc(r.l.title)}</span><span class="small">${en ? "Flat price" : "Precio fijo"} ${fMoney(r.l.unit_price_cents)}${d ? ` · ${ofTxt(lineUsed(r.l), d, "day")} ${en ? "done" : "hechos"}` : ""}${r.left < Number(r.l.unit_price_cents) ? ` · ${fMoney(r.left)} ${en ? "left to bill" : "por cobrar"}` : ""}</span></span></label>
            <div class="billamt"><label class="f" style="margin:0">${en ? "Bill now ($)" : "Cobrar ahora ($)"}<input class="in" data-amt="${r.key}" inputmode="decimal" value="${((part ? due : r.left) / 100).toFixed(2).replace(/\.00$/, "")}"></label>
            <div class="seg" role="group" style="flex:none"><button data-fill="${r.key}" data-v="${due}" ${d ? "" : "hidden"}>${en ? "For days done" : "Por días"}</button><button data-fill="${r.key}" data-v="${r.left}">${en ? "All" : "Todo"}</button></div></div>
            <span class="small" style="flex-basis:100%">${en ? "Bill in parts as the work gets done; it never goes over the flat price." : "Cobra por partes según avance; nunca pasa del precio fijo."}</span></div>`; })() : `<label class="item check" style="cursor:pointer"><input type="checkbox" data-k="${r.key}" checked><span class="grow"><span class="ttl">${esc(r.label)}</span></span><b class="num">${fMoney(r.cents)}</b></label>`).join("")}</div>
      <div class="kvrow"><b>${en ? "Total" : "Total"}</b><b class="num" id="ebT"></b></div>
      <span class="small">${en ? "Adds one line to the payment plan and asks the family to pay it. Each item is marked billed so it can't be billed twice." : "Se agrega al plan de pagos y se pide el pago. Nada se cobra dos veces."}</span>
      <button class="btn primary" id="ebS"></button>`, (m) => {
      const amt = (r) => { const i = m.querySelector(`[data-amt="${r.key}"]`); if (!i) return r.cents; const c = toCents(i.value || "0"); return Math.max(0, Math.min(r.left, c)); };
      const picked = () => rows.filter((r) => m.querySelector(`[data-k="${r.key}"]`).checked).map((r) => (r.kind === "flat" ? Object.assign({}, r, { cents: amt(r) }) : r)).filter((r) => r.cents > 0);
      m.querySelectorAll("[data-amt]").forEach((i) => (i.oninput = () => { modalDirty = true; const c = toCents(i.value || "0"), r = rows.find((x) => x.key === i.dataset.amt); i.setCustomValidity(c > r.left ? (en ? "More than what's left" : "Más de lo que falta") : ""); m.querySelector(`[data-k="${r.key}"]`).checked = c > 0; upd(); }));
      m.querySelectorAll("[data-fill]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); const i = m.querySelector(`[data-amt="${b.dataset.fill}"]`); i.value = (Number(b.dataset.v) / 100).toFixed(2).replace(/\.00$/, ""); i.oninput(); }));
      const upd = () => { const tot = picked().reduce((s2, r) => s2 + r.cents, 0); m.querySelector("#ebT").textContent = fMoney(tot); m.querySelector("#ebS").textContent = (en ? "Request " : "Pedir ") + fMoney(tot); m.querySelector("#ebS").disabled = !tot; };
      m.querySelectorAll("[data-k]").forEach((x) => (x.onchange = upd)); upd();
      m.querySelector("#ebS").onclick = (e) => saving(e.target, async () => { await billRows(picked(), days); });
    });
  }
  // Receipts not on an estimate line: pick their line (or "overhead").
  function modalEstLinkCosts() {
    const en = L() === "en", list = looseReceipts(), base = estBase();
    openModal(en ? "Sort receipts" : "Ordenar recibos", `<span class="small">${en ? "Pick the estimate line each receipt is for, or mark it a job expense (gas, food, tools …). Job expenses count against profit and are never billed to the family." : "Escoge la línea de cada recibo, o márcalo como gasto de la obra."}</span>
      <div class="list">${list.map((c) => { const sg = suggestLine(c.vendor), ex = !sg ? expSuggest(c.vendor) : ""; return `<div class="item" style="cursor:default;flex-wrap:wrap"><div class="grow"><span class="ttl">${esc(c.vendor || "—")} · ${fMoney(costAmt(c))}</span><span class="small">${c.spent_on ? fDate(c.spent_on) : ""}</span></div>
        <select class="in lk2" data-id="${c.id}" style="flex-basis:100%"><option value="">${en ? "Leave as is" : "Dejar así"}</option>${base.length ? `<optgroup label="${en ? "Estimate line" : "Línea del presupuesto"}">${base.map((l) => `<option value="${l.id}" ${sg && sg.id === l.id ? "selected" : ""}>${esc(l.title)}${sg && sg.id === l.id ? (en ? " (suggested)" : " (sugerido)") : ""}</option>`).join("")}</optgroup>` : ""}<optgroup label="${en ? "Job expense" : "Gasto de la obra"}">${expOptions(ex)}</optgroup></select>
        <label class="f lk2p" data-id="${c.id}" hidden style="flex-basis:100%">${en ? "Percent to this job" : "Porcentaje a esta obra"}<input class="in" inputmode="numeric" value="100"></label></div>`; }).join("")}</div>
      <button class="btn primary" id="save">${t("save")}</button>`, (m) => {
      const pctBox = (id) => m.querySelector(`.lk2p[data-id="${id}"]`);
      m.querySelectorAll(".lk2").forEach((el) => { const upd = () => { pctBox(el.dataset.id).hidden = el.value !== "exp_tools"; }; el.onchange = upd; upd(); });
      m.querySelector("#save").onclick = (e) => saving(e.target, async () => {
        for (const el of m.querySelectorAll(".lk2")) {
          if (!el.value) continue;
          let row;
          if (EXP[el.value]) { const pct = el.value === "exp_tools" ? Number(pctBox(el.dataset.id).querySelector("input").value) : 100;
            if (!(pct >= 0 && pct <= 100)) throw new Error(en ? "The percent goes from 0 to 100." : "El porcentaje va de 0 a 100.");
            row = { category: el.value, ...(pct !== 100 ? { job_pct: pct } : {}) }; }
          else row = { estimate_line_id: el.value };
          const r = await sb.from("costs").update(row).eq("id", el.dataset.id); if (r.error) throw r.error;
        }
      });
    });
  }
  // The family's "OK, got it" on a heads-up.
  async function estAck(id) {
    const r = await sb.rpc("ack_estimate_notice", { p_notice: id });
    if (r.error || !["ok", "already"].includes(r.data)) { toast(t("not_saved")); return; }
    toast(L() === "en" ? "✓ Thanks. The team sees you're OK with it." : "✓ Gracias. El equipo ve que estás de acuerdo."); loadAll();
  }
  // Put per-day lines on the schedule as one block of that many work days (Mon–Fri), linked to the line.
  function modalEstSched() {
    const en = L() === "en", lines = estBase().filter((l) => dayLike(l) && !l.activity_id);
    const nextMon = () => { let d = addDays(today(), 1); while ([0, 6].includes(parseD(d).getDay())) d = addDays(d, 1); return d; };
    openModal(en ? "Put it on the schedule" : "Ponerlo en la agenda", `<label class="f">${en ? "First work day" : "Primer día"}<input class="in" type="date" id="esD" value="${nextMon()}"></label>
      <div class="list">${lines.map((l) => `<div class="item" style="cursor:default"><span class="grow"><span class="ttl">${esc(l.title)}</span><span class="small">${qtyTxt(Math.ceil(lineDays(l)), "day")} · ${en ? "weekdays" : "entre semana"}</span></span></div>`).join("")}</div>
      <span class="small">${en ? "Adds each as work on the schedule, back to back. Move or change it there like any other work." : "Se agrega a la agenda, uno tras otro."}</span>
      <button class="btn primary" id="esS">${en ? "Add to the schedule" : "Agregar a la agenda"}</button>`, (m) => {
      m.querySelector("#esS").onclick = (e) => saving(e.target, async () => {
        let d = val(m, "esD") || nextMon();
        for (const l of lines) {
          while ([0, 6].includes(parseD(d).getDay())) d = addDays(d, 1);
          let end = d, left = Math.max(1, Math.ceil(lineDays(l) || 1)) - 1;
          while (left > 0) { end = addDays(end, 1); if (![0, 6].includes(parseD(end).getDay())) left--; }
          const a = await sb.from("activities").insert({ project_id: S.project.id, title: l.title, trade: /demo/i.test(l.title) ? "demo" : "other", done_by: "crew", room_ids: [], start_date: d, end_date: end, status: "not_started", progress: 0 }).select().single();
          if (a.error) throw a.error;
          const u = await sb.from("estimate_lines").update({ activity_id: a.data.id }).eq("id", l.id); if (u.error) throw u.error;
          d = addDays(end, 1);
        }
        await loadAll();
      });
    });
  }
  // An add-on the family wants: becomes a change order with its price, then the usual Sign and send.
  async function estAddonToChange(l) {
    const en = L() === "en";
    const n = ((S.D.changes || []).reduce((mx, c) => Math.max(mx, c.number), 0) || 0) + 1;
    const c = await sb.from("changes").insert({ project_id: S.project.id, number: n, title: l.title, current_version: 1, status: "sent" }).select().single(); if (c.error) throw c.error;
    const scope = `${l.title}${l.details ? ": " + l.details : ""} (${priceTxt(l)})`;
    const cv = await sb.from("change_versions").insert({ change_id: c.data.id, project_id: S.project.id, version: 1, scope, price_cents: lineTotal(l), days_impact: l.unit === "day" ? Math.ceil(Number(l.est_qty || 0)) : 0, room_ids: [] }).select().single(); if (cv.error) throw cv.error;
    const u = await sb.from("estimate_lines").update({ change_id: c.data.id, updated_at: new Date().toISOString() }).eq("id", l.id); if (u.error) throw u.error;
    await loadAll();
    await afterChangeCreated(c.data.id, cv.data, { title: l.title, number: n });
  }
  // Office to-dos from the estimate.
  function estTodos(en) {
    const out = []; if (!estReady() || !isTeam()) return out;
    estAddons().filter((l) => addonState(l) === "requested").forEach((l) => out.push({ chip: ["c-warn", en ? "Add-on" : "Extra"], title: `${first(l.requested_by || "")} ${en ? "is interested in" : "quiere"}: ${l.title}`, sub: `${fAgo(l.requested_at)}${estSeesPrices() ? " · " + fMoney(lineTotal(l)) : ""}`, act: "est-addon", id: l.id, btn: seesProfit() ? (en ? "Send it to sign" : "Mandar para firmar") : (en ? "Open" : "Abrir") }));
    if (estSeesPrices() && seesProfit()) { const rc = readyCents(); if (rc) out.push({ chip: ["c-info", en ? "Bill" : "Cobrar"], title: `${en ? "Ready to bill" : "Listo para cobrar"}: ${fMoney(rc)}`, sub: en ? "Work done and receipts at cost, not billed yet" : "Trabajo hecho y recibos al costo, sin cobrar", go: "billing", btn: en ? "Billing" : "Cobros" }); }
    // A crew day finished on work that's tied to a per-day line, with nothing logged that day.
    const dayLines = estBase().filter((l) => l.unit === "day" && l.activity_id);
    const miss = (S.D.crewLogs || []).filter((cl) => dayLines.some((l) => l.activity_id === cl.activity_id) && !(S.D.estUsage || (S.D.estScope ? [] : [])).some((u) => !u.archived_at && u.day === cl.work_day && dayLines.some((l) => l.id === u.line_id && l.activity_id === cl.activity_id)));
    if (estSeesPrices() && seesProfit() && estBase().length && looseReceipts().length) out.push({ chip: ["c-mute", en ? "Receipts" : "Recibos"], title: `${looseReceipts().length} ${en ? (looseReceipts().length === 1 ? "receipt isn't" : "receipts aren't") + " on an estimate line" : "recibos sin línea del presupuesto"}`, sub: fMoney(looseReceipts().reduce((s2, c) => s2 + costAmt(c), 0)), act: "est-link", btn: en ? "Pick lines" : "Escoger" });
    openNotices().forEach((n) => { const l = estLinesAll().find((x) => x.id === n.line_id); if (l) out.push({ chip: ["c-info", en ? "Heads-up" : "Aviso"], title: `${en ? "Waiting for" : "Esperando a"} ${famName()}: ${l.title} ${en ? "went past the estimate" : "pasó lo estimado"} (${ofTxt(n.used_qty, n.est_qty, l.unit)})`, sub: fAgo(n.created_at), go: "estimate" }); });
    if (miss.length && Array.isArray(S.D.estUsage)) out.push({ chip: ["c-mute", en ? "Log" : "Registrar"], title: en ? "A crew day isn't logged on the estimate" : "Un día del equipo sin registrar", sub: fDate(miss[0].work_day), act: "est-log" });
    return out;
  }

  /* ------------------------------------------------------------------ Master layer: more than one job in one app */
  // Company owners (Marc, John) see every job and the company totals. The office team runs the day on every Mason Pacific
  // job, with no money. A lead on 2+ jobs picks a job. Everyone else goes straight into their one job, as before.
  // The database decides all of it (my_jobs, my_role, sees_money); these screens only draw what came back.
  // Jamison is the pilot: it shows here with a PILOT mark and is left out of every company total and rate.
  S.jobs = []; S.co = null; S.view = "job"; S.coTab = "home"; S.sum = LS.get("ra-co-sum", {}); S.sumLoading = false;
  const multi = () => !!S.co || (S.jobs || []).length > 1;
  const coOwner = () => S.co === "owner";
  const jobRow = (id) => (S.jobs || []).find((j) => j.project_id === id);
  const jobLogo = (j) => (j && j.logo) || (j && j.name === "Jamison Remodel" ? "/brand/logo.png" : "");
  const initials = (n) => String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "MP";
  const logoTile = (j, cls) => jobLogo(j) ? `<span class="jlogo ${cls || ""}"><img src="${esc(jobLogo(j))}" alt=""></span>` : `<span class="jlogo ji ${cls || ""}" aria-hidden="true">${esc(initials(j.name))}</span>`;
  const dayDiff = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
  const pctTxt = (n) => (n == null ? "—" : n + "%");
  const fK = (c) => { const v = Math.abs(Number(c || 0)) / 100; const sgn = c < 0 ? "−" : ""; return sgn + "$" + (v >= 1e6 ? (v / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M" : v >= 1e4 ? (v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "k" : Math.round(v).toLocaleString("en-US")); };
  const realJobs = () => (S.jobs || []).filter((j) => !j.is_pilot && (j.status || "active") !== "done");

  // Run fn as if this job were open, with its own data. Used to reuse the app's job math for the company screens.
  function withJob(row, D, fn) {
    const keep = { project: S.project, role: S.role, seesMoney: S.seesMoney, D: S.D, officeOnly: S.officeOnly };
    S.project = { id: row.project_id, name: row.name, settings: row.settings || {}, is_pilot: !!row.is_pilot };
    S.role = row.role; S.seesMoney = !!row.sees_money; S.officeOnly = row.company_role === "office" && !row.job_role;
    S.D = Object.assign(emptyData(), D);
    try { return fn(); } catch (e) { console.warn("summary", row.name, e); return null; }
    finally { S.project = keep.project; S.role = keep.role; S.seesMoney = keep.seesMoney; S.D = keep.D; S.officeOnly = keep.officeOnly; }
  }

  // Crew arrivals, from the "Arrived" taps. Rule: the first Arrived tap of a visit counts. On time = at or before the end of
  // the arrival window that day. Late = after it. A visit with no tap, or no arrival window, is "not known" (never a zero).
  function arrivals(fromDay, toDay, onlySubs) {
    const out = { ontime: 0, late: 0, unknown: 0, byDay: {} };
    const td = today();
    visitRows().forEach((r) => {
      const d = r.cur.visit_date; if (d < fromDay || d > toDay || d > td) return;
      if (r.v.crew_status === "canceled") return;
      if (onlySubs && !(r.act && (r.act.sub_emails || []).length)) return;
      if (d === td && !["arrived", "done", "late"].includes(r.v.crew_status)) return; // today, not there yet
      const th = (S.D.threads || []).find((x) => x.kind === "visit" && x.ref_id === r.v.id);
      const taps = th ? (S.D.messages || []).filter((m) => m.thread_id === th.id && m.kind === "quick" && (m.meta || {}).key === "arrived").sort((a, b) => a.created_at.localeCompare(b.created_at)) : [];
      let st = "unknown";
      if (taps.length && r.cur.arrive_to) {
        const t0 = new Date(taps[0].created_at), day = ymd(t0), hm = pad(t0.getHours()) + ":" + pad(t0.getMinutes());
        st = day < d ? "ontime" : day > d || hm > String(r.cur.arrive_to).slice(0, 5) ? "late" : "ontime";
      }
      out[st]++;
      const prev = out.byDay[d]; const rank = { late: 3, ontime: 2, unknown: 1 };
      if (!prev || rank[st] > rank[prev]) out.byDay[d] = st;
    });
    out.known = out.ontime + out.late;
    out.rate = out.known ? Math.round((out.ontime / out.known) * 100) : null;
    return out;
  }
  // Completion and schedule health. Completion = average progress of the pieces of work (complete = 100%).
  // Health compares it with how far through the planned dates we are, and with the target finish if one is set.
  function jobProgress(target) {
    const acts = S.D.activities || [];
    if (!acts.length) return { pct: null, health: null, finish: null, expected: null };
    // Work inside a closed phase counts as done even if nobody marked it complete on the schedule.
    const closedTo = (S.D.phaseRows || []).filter((r) => r.status === "closed" && r.closed_on).map((r) => String(r.closed_on).slice(0, 10)).sort().pop() || null;
    const isDone = (a) => a.status === "complete" || (closedTo && a.end_date && a.end_date <= closedTo);
    const pct = Math.round(acts.reduce((s, a) => s + (isDone(a) ? 100 : Math.max(0, Math.min(100, Number(a.progress || 0)))), 0) / acts.length);
    const starts = acts.map((a) => a.start_date).sort(), ends = acts.map((a) => a.end_date).sort();
    const st = starts[0], fin = ends[ends.length - 1], td = today();
    const span = Math.max(1, dayDiff(st, fin)), el = Math.max(0, Math.min(span, dayDiff(st, td)));
    const expected = Math.round((el / span) * 100), gap = pct - expected;
    let health = pct >= 100 ? "on" : gap < -20 ? "behind" : gap < -8 ? "watch" : "on";
    let late = null;
    if (target && pct < 100) { late = dayDiff(target, fin); if (late > 3) health = "behind"; else if (late > 0 && health === "on") health = "watch"; }
    return { pct, health, finish: fin, expected, late };
  }
  // Team reply time and unanswered messages from the family (last 30 days).
  function replyStats() {
    const fam = new Set((S.D.members || []).filter((m) => m.role === "decision").map((m) => m.email));
    const team = new Set((S.D.members || []).filter((m) => ["owner", "admin", "lead"].includes(m.role)).map((m) => m.email));
    const since = Date.now() - 30 * 864e5; const waits = []; let unanswered = 0;
    const byTh = {}; (S.D.messages || []).forEach((m) => { (byTh[m.thread_id] = byTh[m.thread_id] || []).push(m); });
    Object.values(byTh).forEach((list) => {
      list.sort((a, b) => a.created_at.localeCompare(b.created_at));
      list.forEach((m, i) => {
        if (!fam.has(m.author_email) || new Date(m.created_at) < since) return;
        if (i > 0 && fam.has(list[i - 1].author_email)) return; // count once per run of family messages
        const rep = list.slice(i + 1).find((x) => team.has(x.author_email));
        if (rep) waits.push((new Date(rep.created_at) - new Date(m.created_at)) / 36e5);
        else if (Date.now() - new Date(m.created_at) > 864e5) unanswered++;
      });
    });
    return { avgHrs: waits.length ? Math.round((waits.reduce((a, b) => a + b, 0) / waits.length) * 10) / 10 : null, unanswered, n: waits.length };
  }
  function decisionsWaiting() {
    const td = today();
    return (S.D.selections || []).filter((x) => !x.chosen_option && !x.archived_at).map((x) => ({ x, age: x.created_at ? Math.max(0, dayDiff(ymd(new Date(x.created_at)), td)) : null, blocks: x.need_by && x.need_by <= addDays(td, 7) }))
      .sort((a, b) => (b.blocks - a.blocks) || ((b.age || 0) - (a.age || 0)));
  }
  // Weekly running totals for the last 8 weeks (owner sparklines). Only dated records: payments received, receipts, crew days.
  function weekly(points) {
    const ends = []; for (let i = 7; i >= 0; i--) ends.push(addDays(today(), -7 * i)); // 8 points, one week apart, ending today
    return ends.map((e) => points.filter((p) => p.day && p.day <= e).reduce((s, p) => s + p.cents, 0));
  }
  function summarize(row) {
    const prog = jobProgress(row.target_finish);
    const td = today(), wkFrom = addDays(td, -55);
    const out = { at: Date.now(), name: row.name, pct: prog.pct, health: prog.health, finish: prog.finish, late: prog.late, arr: arrivals(wkFrom, td) };
    if (isTeam()) {
      try { out.todo = officeTodo().slice(0, 6).map((x) => ({ title: x.title, chip: x.chip })); out.todoN = officeTodo().length; } catch (e) { out.todoN = 0; out.todo = []; }
      const loose = (S.D.costs || []).filter((c) => !c.archived_at && !c.activity_id && !(S.D.costLines || []).some((l) => l.cost_id === c.id && l.activity_id));
      out.receipts = loose.length;
      out.toBuy = (S.D.materials || []).filter((m) => !m.archived_at && m.status === "to_buy").length;
      out.today = visitRows().filter((r) => r.cur.visit_date === td && r.v.crew_status !== "canceled").map((r) => ({ title: r.act ? actLabel(r.act) : "", from: r.cur.arrive_from, to: r.cur.work_until || r.cur.arrive_to, crew: r.act && r.act.done_by && r.act.done_by !== "crew" ? r.act.done_by : (L() === "en" ? "Crew" : "Equipo"), access: accessState(r).state, sub: !!(r.act && (r.act.sub_emails || []).length) }));
      out.week = visitRows().filter((r) => r.cur.visit_date >= td && r.cur.visit_date <= addDays(td, 6) && r.v.crew_status !== "canceled").map((r) => ({ day: r.cur.visit_date, title: r.act ? actLabel(r.act) : "", win: crewHrs(r.cur), access: accessState(r).state }));
    }
    if (S.role === "owner" && S.seesMoney && !S.officeOnly) {
      const rev = revenueParts(); const J = moneyReady() ? jobTotals() : null;
      out.money = { contracted: rev.revenue, collected: rev.received, spent: J ? J.spent : (S.D.costs || []).reduce((s, c) => s + costAmt(c), 0), profit: J ? J.profit : null, hasContract: !!(S.D.contract && S.D.contract.total_cents) };
      out.money.collectedWk = weekly((S.D.payments || []).filter((p) => p.status === "received").map((p) => ({ day: p.received_at ? ymd(new Date(p.received_at)) : null, cents: Number(p.received_amount_cents || 0) })));
      out.money.spentWk = weekly((S.D.costs || []).map((c) => ({ day: c.spent_on, cents: costAmt(c) })).concat((S.D.crewLogs || []).map((l) => ({ day: l.work_day, cents: Number(l.cost_cents || 0) }))));
    }
    return out;
  }
  async function loadSummaries(force) {
    if (S.sumLoading || !navigator.onLine) return;
    if (!force && S.sumAt && Date.now() - S.sumAt < 60e3) return;
    S.sumLoading = true;
    try {
      const rows = S.jobs.slice();
      for (let i = 0; i < rows.length; i += 2) {
        await Promise.all(rows.slice(i, i + 2).map(async (row) => {
          const leadFlag = row.role === "lead" && !!(row.settings || {}).lead_full_money;
          const { D } = await fetchJobData(row.project_id, row.role, row.sees_money, leadFlag);
          const sm = withJob(row, D, () => summarize(row));
          if (sm) S.sum[row.project_id] = sm;
        }));
        if (S.view === "company") renderCompany();
      }
      S.sumAt = Date.now();
      // Keep the counts, never the money, on the phone between visits; money is recalculated each time.
      const slim = {}; Object.keys(S.sum).forEach((k) => { const x = Object.assign({}, S.sum[k]); delete x.money; slim[k] = x; });
      LS.set("ra-co-sum", slim);
      const snap = LS.get("ra-co-snap", {}); const td = today();
      if (!snap[td]) { snap[td] = coWorkload(); Object.keys(snap).sort().slice(0, -8).forEach((k) => delete snap[k]); LS.set("ra-co-snap", snap); }
    } finally { S.sumLoading = false; if (S.view === "company") renderCompany(); }
  }

  function openCompany(h) {
    S.view = "company"; S.page = null;
    try { if (chan) { sb.removeChannel(chan); chan = null; } } catch (e) {}
    const want = String(h || "").split("/")[1];
    const tabs = coTabs().map((x) => x[0]);
    S.coTab = tabs.includes(want) || (want === "crew" && crewBoss()) ? want : tabs[0];
    if (!location.hash.startsWith("#jobs")) history.replaceState(null, "", "#jobs" + (S.coTab !== tabs[0] ? "/" + S.coTab : ""));
    renderCompany(); window.scrollTo(0, 0);
    loadSummaries();
    if (crewBoss() && (!S.cr || Date.now() - (S.cr.at || 0) > 60000)) loadCrewAdmin().catch(() => {});
  }
  function coTabs() {
    const en = L() === "en";
    if (S.co === "owner") return [["home", "home", en ? "Home" : "Inicio"], ["schedule", "cal", en ? "Schedule" : "Agenda"], ["office", "file", en ? "Office" : "Oficina"], ["people", "user", en ? "People" : "Personas"], ["backups", "archive", en ? "Backups" : "Respaldos"]];
    if (S.co === "office") return [["today", "home", en ? "Today" : "Hoy"], ["schedule", "cal", en ? "Schedule" : "Agenda"], ["office", "file", en ? "Office" : "Oficina"], ["jobs", "grid", en ? "Jobs" : "Obras"]];
    return [["mine", "grid", en ? "My Jobs" : "Mis obras"]];
  }
  setInterval(() => { if (document.visibilityState === "visible" && S.view === "company") loadSummaries(); }, 120000);

  function renderCompany() {
    const en = L() === "en";
    const tabs = coTabs();
    const titles = { home: [en ? "All jobs" : "Todas las obras", en ? "Owners only" : "Solo dueños"], today: [en ? "Today across jobs" : "Hoy en todas las obras", en ? "Office team · Daily operations" : "Equipo de oficina · Operación diaria"],
      schedule: [en ? "Schedule" : "Agenda", en ? "Next 7 days, every job" : "Próximos 7 días, todas las obras"], office: [en ? "Office" : "Oficina", en ? "What's waiting, every job" : "Pendientes de todas las obras"],
      people: [en ? "People" : "Personas", en ? "Owners only" : "Solo dueños"], backups: [en ? "Backups" : "Respaldos", en ? "Owners only · Automatic backups" : "Solo dueños · Respaldos automáticos"],
      jobs: [en ? "Jobs" : "Obras", en ? "Mason Pacific jobs" : "Obras de Mason Pacific"], mine: [en ? "My Jobs" : "Mis obras", (en ? "Hi " : "Hola ") + (S.jobs[0] && S.jobs[0].member_name ? String(S.jobs[0].member_name).split(" ")[0] : "") + (en ? ". Pick a job to open it." : ". Escoge una obra para abrirla.")] };
    titles.crew = [en ? "Crew" : "Equipo", en ? "Shifts, clock-ins and requests · every job" : "Turnos, entradas y pedidos · todas las obras"];
    const [title, sub] = titles[S.coTab] || titles.home;
    let body = "";
    try { body = ({ home: coHome, today: coToday, schedule: coSchedule, office: coOffice, people: coPeople, backups: coBackups, jobs: coJobsPage, mine: coMine, crew: coCrew }[S.coTab] || coHome)(); }
    catch (e) { console.error(e); body = `<section class="card"><b>${en ? "Something went wrong showing this screen." : "Algo salió mal."}</b><span class="muted">${esc(e.message)}</span> <button class="btn ghost" data-act="co-retry">${en ? "Retry" : "Reintentar"}</button></section>`; }
    $app.innerHTML = `<div class="shell co">
      ${S.coTab === "crew" ? `<header class="top"><div style="display:flex;align-items:center;gap:2px;min-width:0;flex:1"><button class="iconbtn" data-act="co-back" aria-label="${en ? "Back" : "Atrás"}">${ic("back", 22, 2)}</button><div class="t"><h1>${esc(title)}</h1></div></div>
        <button class="iconbtn" data-act="settings" aria-label="${esc(t("settings"))}">${ic("gear")}</button></header>` : `<header class="top band"><div class="bandrow"><span class="mpbrand"><img src="/brand/mp-remodeling-reverse.png" alt="" width="52" height="35"><span>Mason Pacific<br>Remodeling</span></span>
        <button class="iconbtn" data-act="settings" aria-label="${esc(t("settings"))}">${ic("gear")}</button></div>
        <h1 class="ptitle">${esc(title)}</h1><div class="psub">${esc(sub)}</div></header>`}
      <main>${!S.online ? `<div class="banner">${esc(t("offline"))}</div>` : ""}${body}</main>
      ${tabs.length > 1 ? `<nav class="tabs" aria-label="${en ? "Company" : "Empresa"}">${tabs.map(([k, i, lbl]) => `<button data-cotab="${k}" ${S.coTab === k ? 'aria-current="page"' : ""}>${ic(i, 22, S.coTab === k ? 2 : 1.8)}${esc(lbl)}</button>`).join("")}</nav>` : ""}
    </div>`;
    $app.querySelectorAll("[data-cotab]").forEach((b) => (b.onclick = () => { const first = coTabs()[0][0]; location.hash = "jobs" + (b.dataset.cotab === first ? "" : "/" + b.dataset.cotab); }));
    $app.querySelectorAll("[data-job]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); const go2 = b.dataset.to; openJob(b.dataset.job).then(() => { if (go2) go(go2); }); }));
    $app.querySelectorAll("[data-act]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); coAct(b.dataset.act, b); }));
    if (S.coTab === "backups" && !S.bk && !S.bkLoading) loadBackupHealth();
  }

  // ---- pieces
  const HEALTH = { on: ["c-ok", "On track", "Al día"], watch: ["c-warn", "Watch", "Ojo"], behind: ["c-err", "Behind", "Atrasada"] };
  const healthChip = (h) => { if (!h) return `<span class="chip c-mute">${L() === "en" ? "Not scheduled" : "Sin agenda"}</span>`; const x = HEALTH[h]; return `<span class="chip ${x[0]}"><span class="dotc" aria-hidden="true"></span>${L() === "en" ? x[1] : x[2]}</span>`; };
  const bar = (pct, label) => `<div class="pbar" role="img" aria-label="${esc(label || "")} ${pct == null ? "—" : pct + "%"}"><i style="width:${Math.max(0, Math.min(100, pct || 0))}%"></i></div>`;
  function ring(pct, size, label) {
    const r = size / 2 - size * 0.09, c = 2 * Math.PI * r, w = size * 0.09;
    return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(label || "")} ${pct == null ? (L() === "en" ? "not known yet" : "sin datos") : pct + "%"}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track,#E4E9EE)" stroke-width="${w}"/>
      ${pct == null ? "" : `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${(c * Math.max(0, Math.min(100, pct))) / 100} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`}
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" font-size="${size * (pct == null ? 0.2 : pct >= 100 ? 0.21 : 0.25)}" font-weight="700" fill="var(--ink)">${pct == null ? "—" : pct + "%"}</text></svg>`;
  }
  function spark(vals) {
    if (!vals || vals.length < 2) return "";
    const W = 120, H = 28, max = Math.max(...vals), min = Math.min(...vals), rg = max - min || 1;
    const pts = vals.map((v, i) => [(i / (vals.length - 1)) * (W - 6) + 3, H - 4 - ((v - min) / rg) * (H - 8)]);
    const last = pts[pts.length - 1];
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true"><line x1="3" y1="${H - 3}" x2="${W - 3}" y2="${H - 3}" stroke="var(--track,#E4E9EE)"/><polyline fill="none" stroke="var(--series2,#526C88)" stroke-width="2" points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")}"/><circle cx="${last[0]}" cy="${last[1]}" r="3" fill="var(--ink)"/></svg>`;
  }
  function jobCard(j, opts) {
    const en = L() === "en", sm = S.sum[j.project_id] || {};
    const pilot = j.is_pilot;
    const lead = j.lead_name ? (en ? "Lead: " : "Encargado: ") + j.lead_name : "";
    const line = pilot ? `${esc(j.lead_name ? String(j.lead_name).split(" ")[0] : "")}${en ? "'s own job · Excluded from totals" : ": obra propia · Fuera de los totales"}` : [j.address, lead].filter(Boolean).map(esc).join(" · ");
    return `<button class="jobcard${pilot ? " pilot" : ""}" data-job="${j.project_id}" aria-label="${esc(j.name)}${pilot ? " (pilot)" : ""}">
      <span class="jrow">${logoTile(j)}<span class="jt"><span class="ttl">${esc(j.name)}</span><span class="small">${line || "&nbsp;"}</span></span>${pilot ? `<span class="chip c-mute pilottag">PILOT</span>` : j.status === "done" ? `<span class="chip c-ok">✓ ${en ? "Closed" : "Cerrada"}</span>` : healthChip(sm.health)}</span>
      ${opts && opts.ring ? "" : `<span class="jbar">${bar(sm.pct, en ? "Schedule completion" : "Avance")}<span class="small">${sm.pct == null ? (en ? "No work scheduled yet" : "Sin trabajo agendado") : `${sm.pct}% ${en ? "done" : "hecho"}`}${pilot && sm.health ? " · " + (L() === "en" ? HEALTH[sm.health][1] : HEALTH[sm.health][2]) : ""}</span></span>`}
    </button>`;
  }
  const loadingNote = () => (S.sumLoading && !Object.keys(S.sum).length ? `<section class="card skel" aria-busy="true"><span class="sk"></span><span class="sk"></span><span class="sk short"></span></section>` : "");

  function coWorkload() {
    let todo = 0, receipts = 0, toBuy = 0, crew = 0;
    realJobs().forEach((j) => { const sm = S.sum[j.project_id]; if (!sm) return; todo += sm.todoN || 0; receipts += sm.receipts || 0; toBuy += sm.toBuy || 0; crew += (sm.today || []).length; });
    return { todo, receipts, toBuy, crew };
  }
  function workloadCards() {
    const en = L() === "en", w = coWorkload(), snap = LS.get("ra-co-snap", {}), y = snap[addDays(today(), -1)];
    const delta = (k) => { if (!y || y[k] == null) return ""; const d = w[k] - y[k]; return `<span class="delta" aria-label="${en ? "change from yesterday" : "cambio desde ayer"} ${d > 0 ? "+" : ""}${d}">${d > 0 ? "↑" : d < 0 ? "↓" : "→"} ${Math.abs(d)}</span>`; };
    const c = (k, lbl, n, to) => `<button class="kpi" data-act="co-go" data-to="${to}"><span class="lbl">${lbl}</span><span class="kv"><b>${n}</b>${delta(k)}</span></button>`;
    return `<h2 class="sh">${en ? "Office workload" : "Trabajo de oficina"}</h2><div class="small sub2">${y ? (en ? "Change from yesterday" : "Cambio desde ayer") : (en ? "Arrows start tomorrow, once there's a day to compare" : "Las flechas empiezan mañana")}</div>
      <div class="kgrid">${c("todo", en ? "Waiting on office" : "Pendientes", w.todo, "office")}${c("receipts", en ? "Receipts to link" : "Recibos sin ligar", w.receipts, "office")}${c("toBuy", en ? "Shopping list" : "Por comprar", w.toBuy, "office")}${c("crew", en ? "Crew & subs today" : "Equipo y subs hoy", w.crew, "schedule")}</div>`;
  }
  // Shared 6am–6pm day line for every job's visits today. Times outside the window still show, pinned to the edge.
  function dayTimeline() {
    const en = L() === "en"; const jobs = realJobs().filter((j) => (S.sum[j.project_id] || {}).today && S.sum[j.project_id].today.length);
    if (!jobs.length) return `<section class="card"><span class="muted">${en ? "No crew or subs scheduled today on any Mason Pacific job." : "Hoy no hay equipo ni subs agendados."}</span></section>`;
    const pos = (t0) => { if (!t0) return null; const [h, m] = String(t0).split(":").map(Number); return Math.max(0, Math.min(100, ((h + m / 60 - 6) / 12) * 100)); };
    const rows = jobs.map((j) => (S.sum[j.project_id].today || []).map((v) => {
      const a = pos(v.from), b = pos(v.to) ?? (a != null ? Math.min(100, a + 8) : null);
      const acc = v.access === "confirmed" ? (en ? "Family confirmed access" : "Familia confirmó acceso") : v.access === "needed" ? (en ? "! Access not confirmed" : "! Falta confirmar acceso") : "";
      return `<div class="cotl"><div class="tlname">${esc(j.name)}</div>${a == null ? "" : `<div class="tltrack"><span class="tlblk" style="left:${a}%;width:${Math.max(6, (b || a) - a)}%">${esc(v.sub ? v.crew : (en ? "Crew" : "Equipo"))}</span></div>`}
        <div class="small">${esc(v.title)} · ${esc(v.crew)} · ${esc(fWin(v.from, v.to) || (en ? "no time set" : "sin hora"))}${acc ? " · " + esc(acc) : ""}</div></div>`;
    }).join("")).join("");
    return `<section class="card focal"><div class="tlscale" aria-hidden="true"><span>6am</span><span>9am</span><span>12pm</span><span>3pm</span><span>6pm</span></div>${rows}<div class="small">■ ${en ? "Crew or sub block" : "Bloque de equipo o sub"}</div></section>`;
  }
  function waitingList(limit) {
    const en = L() === "en"; const items = [];
    (S.co ? S.jobs.filter((j) => !j.is_pilot) : S.jobs).forEach((j) => { const sm = S.sum[j.project_id]; (sm && sm.todo || []).forEach((x) => items.push({ j, x })); }); // the pilot's to-dos are the pilot lead's, in that job
    if (!items.length) return `<section class="card"><span class="muted">${Object.keys(S.sum).length ? (en ? "Nothing waiting right now." : "Nada pendiente ahorita.") : (en ? "Loading…" : "Cargando…")}</span></section>`;
    return `<section class="card"><div class="list">${items.slice(0, limit || 50).map(({ j, x }) => `<button class="item" data-job="${j.project_id}" data-to="files"><span class="chip ${x.chip ? x.chip[0] : "c-warn"}">${esc(x.chip ? x.chip[1] : "!")}</span><span class="grow"><span class="ttl">${esc(x.title)}</span><span class="small jtag">${esc(j.name)}</span></span>${ic("chev", 18, 2)}</button>`).join("")}</div></section>`;
  }

  // ---- 01 Owner: All jobs
  function coHome() {
    const en = L() === "en"; const real = realJobs();
    const sums = real.map((j) => S.sum[j.project_id]).filter(Boolean);
    const money = sums.map((x) => x.money).filter(Boolean);
    const tot = (k) => money.reduce((s, m) => s + Number(m[k] || 0), 0);
    const contracted = tot("contracted"), collected = tot("collected"), profit = money.some((m) => m.profit != null) ? tot("profit") : null;
    const addWk = (k) => money.length ? money[0][k].map((_, i) => money.reduce((s, m) => s + (m[k][i] || 0), 0)) : null;
    const arr = sums.reduce((a, x) => ({ on: a.on + (x.arr ? x.arr.ontime : 0), k: a.k + (x.arr ? x.arr.known : 0), u: a.u + (x.arr ? x.arr.unknown : 0) }), { on: 0, k: 0, u: 0 });
    const rate = arr.k ? Math.round((arr.on / arr.k) * 100) : null;
    const ready = real.length && sums.length === real.length;
    const kpi = (lbl, v, sp, note) => `<div class="kpi"><span class="lbl">${lbl}</span><b class="kbig">${v}</b>${sp || `<span class="small">${note || ""}</span>`}</div>`;
    const cvc = contracted ? Math.round((collected / contracted) * 100) : null;
    const pilot = S.jobs.filter((j) => j.is_pilot);
    return `${loadingNote()}${crewCard()}
      <section class="card ringcard">${ring(rate, 96, en ? "Crew on-time rate" : "Llegadas a tiempo")}<div><h2>${en ? "Crew on-time rate" : "Llegadas a tiempo"}</h2><span class="small">${en ? "Company-wide · Last 8 weeks" : "Toda la empresa · Últimas 8 semanas"}</span>
        <span class="small">${rate == null ? (en ? "Not known yet: no Arrived taps with an arrival window on Mason Pacific jobs." : "Aún no se sabe: no hay toques de Ya llegamos.") : `${arr.on} ${en ? "of" : "de"} ${arr.k} ${en ? "arrivals on time" : "a tiempo"}${arr.u ? ` · ${arr.u} ${en ? "not known" : "sin dato"}` : ""}`}</span></div></section>
      <h2 class="sh">${en ? "Company totals" : "Totales de la empresa"}</h2><div class="small sub2">${en ? "Pilot excluded" : "Sin el piloto"}${ready ? "" : " · " + (en ? "updating…" : "actualizando…")}</div>
      ${real.length ? `<div class="kgrid">${kpi(en ? "Active jobs" : "Obras activas", real.length, "", en ? "Not counting the pilot" : "Sin el piloto")}${kpi(en ? "Contracted" : "Contratado", fK(contracted), "", en ? "Contracts + approved changes" : "Contratos + cambios")}${kpi(en ? "Collected" : "Cobrado", fK(collected), spark(addWk("collectedWk")))}${kpi(en ? "Projected profit" : "Ganancia proyectada", profit == null ? "—" : fK(profit), "", profit == null ? (en ? "Needs job budgets" : "Faltan presupuestos") : (en ? "Contract − projected cost" : "Contrato − costo proyectado"))}</div>
      <section class="card"><div class="rowh"><b>${en ? "Collected vs contracted" : "Cobrado vs contratado"}</b><b>${pctTxt(cvc)}</b></div>${bar(cvc, en ? "Collected vs contracted" : "Cobrado")}<span class="small">${fK(collected)} ${en ? "collected of" : "cobrado de"} ${fK(contracted)}</span></section>`
      : `<section class="card"><span class="muted">${en ? "No Mason Pacific jobs yet. Totals start with your first job (the Jamison pilot is never counted)." : "Aún no hay obras de Mason Pacific."}</span></section>`}
      <h2 class="sh">${en ? "Waiting on you" : "Te toca"}</h2>${waitingList(6)}
      <div class="rowh sh"><h2>${en ? "Jobs" : "Obras"}</h2><button class="btn primary small" data-act="new-job">+ ${en ? "New job" : "Nueva obra"}</button></div>
      <div class="small sub2">${real.length} ${en ? (real.length === 1 ? "active job" : "active jobs") : "obras activas"} · ${en ? "Bars show schedule completion" : "Las barras muestran el avance"}</div>
      <div class="jobs">${real.map((j) => jobCard(j)).join("")}${pilot.map((j) => jobCard(j)).join("")}${S.jobs.filter((j) => !j.is_pilot && j.status === "done").map((j) => jobCard(j)).join("")}</div>
      ${backupCard()}`;
  }
  function backupCard() {
    const en = L() === "en", b = S.bk;
    if (!b) { if (!S.bkLoading) setTimeout(loadBackupHealth, 50); return `<section class="card"><div class="rowh"><span class="muted">${en ? "Checking backups…" : "Revisando respaldos…"}</span><button class="btn ghost small" data-act="co-go" data-to="backups">${en ? "View" : "Ver"}</button></div></section>`; }
    const okN = b.last_night === "ok";
    return `<section class="card"><div class="rowh"><div style="display:flex;flex-direction:column;gap:2px"><b>${okN ? "✓ " + (en ? "Backups OK" : "Respaldos bien") : "! " + (en ? "Last night's backup didn't finish" : "El respaldo de anoche no terminó")}</b><span class="small">${b.nightly && b.nightly.at ? (en ? "Last copy " : "Última copia ") + esc(fAgo(b.nightly.at)) : (en ? "No nightly copy yet" : "Aún no hay copia nocturna")}</span></div><button class="btn ghost small" data-act="co-go" data-to="backups">${en ? "View" : "Ver"}</button></div></section>`;
  }
  // ---- 02 Office team: Today across jobs
  function coToday() {
    const en = L() === "en";
    return `${loadingNote()}${crewCard()}<h2 class="sh">${en ? "Schedule today" : "Agenda de hoy"}</h2>${dayTimeline()}${workloadCards()}
      <h2 class="sh">${en ? "Jobs" : "Obras"}</h2><div class="jobs">${realJobs().map((j) => jobCard(j)).join("") || `<section class="card"><span class="muted">${en ? "No jobs yet." : "Aún no hay obras."}</span></section>`}</div>
      <section class="card quiet"><b>${en ? "Owners only" : "Solo dueños"}</b><span class="small">${en ? "Company totals, money, adding people and backups. Ask an owner to grant job access." : "Totales, dinero, agregar personas y respaldos. Pide acceso a un dueño."}</span></section>`;
  }
  function coJobsPage() { const en = L() === "en"; return `${loadingNote()}<div class="jobs">${realJobs().map((j) => jobCard(j)).join("") || `<section class="card"><span class="muted">${en ? "No jobs yet." : "Aún no hay obras."}</span></section>`}</div>`; }
  // ---- 03 Lead with 2+ jobs: My Jobs
  function coMine() {
    const en = L() === "en";
    return `${loadingNote()}<div class="jobs">${S.jobs.map((j) => { const sm = S.sum[j.project_id] || {};
      return `<button class="jobcard mine" data-job="${j.project_id}" aria-label="${esc(j.name)}"><span class="jrow">${logoTile(j)}<span class="jt"><span class="ttl">${esc(j.name)}</span><span class="small">${esc(j.address || "")}</span></span>
        <span class="mring">${ring(sm.pct == null ? null : sm.pct, 66, en ? "Complete" : "Avance")}<span class="small">${en ? "Complete" : "Avance"}</span></span><span class="chevr" aria-hidden="true">›</span></span></button>`; }).join("")}</div>`;
  }
  // ---- Company schedule: next 7 days, every job
  function coSchedule() {
    const en = L() === "en"; const days = {};
    const list = S.co ? realJobs() : S.jobs;
    list.forEach((j) => ((S.sum[j.project_id] || {}).week || []).forEach((v) => (days[v.day] = days[v.day] || []).push({ j, v })));
    const keys = Object.keys(days).sort();
    return `${crewCard()}${S.co ? `<h2 class="sh">${en ? "Today" : "Hoy"}</h2>${dayTimeline()}` : ""}${loadingNote()}
      ${keys.map((d) => `<section class="card"><h2>${esc(fDate(d, { weekday: "long", month: "short", day: "numeric" }))}</h2><div class="list">${days[d].map(({ j, v }) => `<button class="item" data-job="${j.project_id}" data-to="schedule"><span class="grow"><span class="ttl">${esc(v.title)}</span><span class="small jtag">${esc(j.name)}</span><span class="small">${esc(v.win || (en ? "No time set" : "Sin hora"))}${v.access === "needed" ? " · " + (en ? "! Access not confirmed" : "! Falta acceso") : v.access === "confirmed" ? " · ✓ " + (en ? "Access confirmed" : "Acceso confirmado") : ""}</span></span>${ic("chev", 18, 2)}</button>`).join("")}</div></section>`).join("")
      || `<section class="card"><span class="muted">${Object.keys(S.sum).length ? (en ? "Nothing scheduled in the next 7 days." : "Nada agendado en 7 días.") : (en ? "Loading…" : "Cargando…")}</span></section>`}`;
  }
  function coOffice() { const en = L() === "en"; return `${workloadCards()}<h2 class="sh">${en ? (S.co === "owner" ? "Waiting on you" : "Waiting on the office") : "Pendientes"}</h2>${waitingList()}`; }

  // ---- People (owners): company people, and adding a person to a job (screen 04)
  function coPeople() {
    const en = L() === "en";
    if (!coOwner()) return `<section class="card"><span class="muted">${t("owner_only")}</span></section>`;
    if (!S.coPeople) { if (!S.coPeopleLoading) loadCoPeople(); return `<section class="card skel" aria-busy="true"><span class="sk"></span><span class="sk short"></span></section>`; }
    const rows = S.coPeople.filter((p) => p.status === "active");
    return `<section class="card"><div class="rowh"><h2>${en ? "Add a person to a job" : "Agregar persona a una obra"}</h2></div><span class="small">${en ? "Homeowners, designers, leads, job admins, subcontractors and viewers belong to one job." : "Cada persona se agrega a una obra."}</span><button class="btn primary" data-act="job-person">+ ${en ? "Add person to a job" : "Agregar a una obra"}</button></section>
      <section class="card"><div class="rowh"><h2>${en ? "Company" : "Empresa"}</h2><button class="btn small ghost" data-act="co-person">+ ${en ? "Add" : "Agregar"}</button></div>
      <span class="small">${en ? "Owners see every job, all money, company totals and backups. The office team runs every Mason Pacific job's day: no money, no totals, no backups, can't add people." : "Dueños: todo. Oficina: el día a día, sin dinero."}</span>
      <div class="list">${rows.map((p) => `<div class="item"><span class="grow"><span class="ttl">${esc(p.name || p.email)}</span><span class="small">${esc(p.email)} · ${p.language === "es-MX-SON" ? "Español" : "English"}</span></span><span class="chip ${p.role === "owner" ? "c-ok" : "c-mute"}">${p.role === "owner" ? (en ? "Owner" : "Dueño") : (en ? "Office team" : "Oficina")}</span>${p.email === S.email ? "" : `<button class="btn small ghost" data-act="co-person" data-email="${esc(p.email)}" aria-label="${esc(p.name || p.email)}">…</button>`}</div>`).join("")}</div></section>
      <section class="card"><div class="rowh"><h2>${en ? "Contract details" : "Datos del contrato"}</h2><button class="btn small ghost" data-act="ct-details">${en ? "Edit" : "Editar"}</button></div><span class="small">${en ? "Legal name, license, insurance and standard terms. Every new contract uses them." : "Nombre legal, licencia, seguro y términos para cada contrato nuevo."}</span></section>
      <section class="card"><h2>${en ? "People on each job" : "Personas en cada obra"}</h2><div class="list">${S.jobs.map((j) => `<button class="item" data-job="${j.project_id}" data-to="people">${logoTile(j, "sm")}<span class="grow"><span class="ttl">${esc(j.name)}</span></span><span class="small">${en ? "People" : "Personas"} ›</span></button>`).join("")}</div></section>`;
  }
  async function loadCoPeople() {
    S.coPeopleLoading = true;
    try { const r = await sb.from("company_people").select("*").order("created_at"); S.coPeople = r.error ? [] : r.data || []; }
    finally { S.coPeopleLoading = false; if (S.view === "company") renderCompany(); }
  }
  // The six job roles, described from what each can really do in this app.
  const JOB_ROLES = [
    ["lead", "brief", ["Lead", "Encargado"], ["Runs the job, crew & scorecard", "Lleva la obra, el equipo y el reporte"]],
    ["admin", "file", ["Job admin", "Admin. de obra"], ["Job operations and money", "Operación y dinero de la obra"]],
    ["decision", "home", ["Homeowner", "Dueño de casa"], ["Updates, choices, approvals & payments", "Avances, elecciones, aprobaciones y pagos"]],
    ["designer", "pencil", ["Designer", "Diseñador"], ["Files & finish choices, no money", "Archivos y acabados, sin dinero"]],
    ["sub", "tool", ["Subcontractor", "Subcontratista"], ["Only their assigned work", "Solo su trabajo asignado"]],
    ["viewer", "eye", ["Viewer", "Solo ver"], ["Read-only updates", "Solo ver avances"]],
  ];
  function modalJobPerson(jobId, role0) {
    const en = L() === "en"; const jobs = S.co === "owner" ? S.jobs : S.jobs.filter((j) => j.role === "owner");
    let role = role0 || "lead", lang = "en";
    openModal(en ? "Add person to a job" : "Agregar persona a una obra", `<span class="small">${en ? "Owners only" : "Solo dueños"}</span>
      <label class="f">${t("name")}<input class="in" id="jpN" autocomplete="off"></label>
      <label class="f">${t("email")}<input class="in" id="jpE" type="email" autocomplete="off" inputmode="email"></label>
      <label class="f">${en ? "Job" : "Obra"}<select class="in" id="jpJ">${jobs.map((j) => `<option value="${j.project_id}" ${j.project_id === jobId ? "selected" : ""}>${esc(j.name)}${j.is_pilot ? " (pilot)" : ""}</option>`).join("")}</select></label>
      <div class="f">${en ? "Role on this job" : "Papel en esta obra"}<div class="rolegrid" role="radiogroup">${JOB_ROLES.map(([k, i, n, d]) => `<button class="rolecard" role="radio" data-r="${k}" aria-checked="${k === role}">${ic(i, 20, 2)}<b>${n[en ? 0 : 1]}</b><span>${d[en ? 0 : 1]}</span></button>`).join("")}</div></div>
      <div class="seg" role="group" aria-label="${esc(t("language"))}"><button data-l="en" aria-pressed="true">English</button><button data-l="es-MX-SON" aria-pressed="false">Español</button></div>
      <section class="card quiet"><b>${en ? "This role applies to this job only." : "Este papel es solo para esta obra."}</b><span class="small">${en ? "Add office team members and owners in People > Company." : "El equipo de oficina se agrega en Personas > Empresa."}</span></section>
      <button class="btn primary" id="jpSend">${en ? "Send invite by email" : "Mandar invitación por correo"}</button>`, (m) => {
      m.querySelectorAll(".rolecard").forEach((b) => (b.onclick = (e) => { e.preventDefault(); role = b.dataset.r; m.querySelectorAll(".rolecard").forEach((x) => x.setAttribute("aria-checked", x === b)); }));
      m.querySelectorAll("[data-l]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); lang = b.dataset.l; m.querySelectorAll("[data-l]").forEach((x) => x.setAttribute("aria-pressed", x === b)); }));
      m.querySelector("#jpSend").onclick = (e) => {
        const email = val(m, "jpE").toLowerCase(), name = val(m, "jpN"), P = val(m, "jpJ");
        if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) { toast(en ? "Enter a valid email." : "Correo no válido."); return; }
        const sug = emailSuggest(email);
        if (sug && m.dataset.sugOk !== email) { m.dataset.sugOk = email; toast((en ? "Did you mean " : "¿Quisiste decir ") + sug + "? " + (en ? "Tap Send again to keep it." : "Toca Mandar otra vez.")); return; }
        // Designer = a homeowner-side person who doesn't see money (the database role stays "decision").
        const dbRole = role === "designer" ? "decision" : role;
        const btn = e.target; btn.disabled = true; btn.textContent = "…";
        api("people", { action: "invite", project_id: P, name, email, role: dbRole, language: lang, sees_money: role === "decision" || ["lead", "admin"].includes(role) })
          .then((r) => { closeModal(true); toast(r.emailed === false ? (r.message || "Email not sent") : "✓ " + (en ? "Invite sent to " : "Invitación enviada a ") + email); })
          .catch((er) => { btn.disabled = false; btn.textContent = en ? "Send invite by email" : "Mandar invitación por correo"; toast(er.message || t("not_saved")); });
      };
    });
  }
  function modalCoPerson(email) {
    const en = L() === "en"; const p = email ? (S.coPeople || []).find((x) => x.email === email) : null;
    let role = p ? p.role : "office", lang = p ? p.language : "en";
    openModal(p ? (p.name || p.email) : (en ? "Add to the company" : "Agregar a la empresa"), `
      ${p ? `<div class="small">${esc(p.email)}</div>` : `<label class="f">${t("name")}<input class="in" id="cpN" autocomplete="off"></label><label class="f">${t("email")}<input class="in" id="cpE" type="email" autocomplete="off" inputmode="email"></label>`}
      <div class="f">${t("role")}<div class="rolegrid two" role="radiogroup">
        <button class="rolecard" role="radio" data-r="office" aria-checked="${role === "office"}">${ic("file", 20, 2)}<b>${en ? "Office team" : "Oficina"}</b><span>${en ? "Every Mason Pacific job's day. No money, totals or backups." : "El día a día. Sin dinero."}</span></button>
        <button class="rolecard" role="radio" data-r="owner" aria-checked="${role === "owner"}">${ic("shield", 20, 2)}<b>${en ? "Owner" : "Dueño"}</b><span>${en ? "Everything: every job, money, totals, backups, people." : "Todo: obras, dinero, respaldos."}</span></button></div></div>
      <div class="seg" role="group" aria-label="${esc(t("language"))}"><button data-l="en" aria-pressed="${lang === "en"}">English</button><button data-l="es-MX-SON" aria-pressed="${lang === "es-MX-SON"}">Español</button></div>
      <button class="btn primary" id="cpSave">${p ? t("save") : (en ? "Send invite by email" : "Mandar invitación")}</button>
      ${p ? `<button class="btn ghost" id="cpRm" style="color:var(--err);border-color:var(--err)">${t("remove")}</button><div class="small">${en ? "Removing ends their company access right away. Anything they did stays on record." : "Quitar termina su acceso. Lo que hicieron queda guardado."}</div>` : ""}`, (m) => {
      m.querySelectorAll(".rolecard").forEach((b) => (b.onclick = (e) => { e.preventDefault(); role = b.dataset.r; m.querySelectorAll(".rolecard").forEach((x) => x.setAttribute("aria-checked", x === b)); }));
      m.querySelectorAll("[data-l]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); lang = b.dataset.l; m.querySelectorAll("[data-l]").forEach((x) => x.setAttribute("aria-pressed", x === b)); }));
      m.querySelector("#cpSave").onclick = async (e) => {
        const em = p ? p.email : val(m, "cpE").toLowerCase(), nm = p ? p.name : val(m, "cpN");
        if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(em)) { toast(en ? "Enter a valid email." : "Correo no válido."); return; }
        const btn = e.target; btn.disabled = true;
        try { const r = await api("people", { action: "company_invite", email: em, name: nm, role, language: lang }); closeModal(true); toast(r.emailed === false && !p ? (r.message || "Email not sent") : "✓ " + t("saved")); S.coPeople = null; renderCompany(); }
        catch (er) { btn.disabled = false; toast(er.message || t("not_saved")); }
      };
      const rm = m.querySelector("#cpRm"); if (rm) rm.onclick = async (e) => { e.target.disabled = true; try { await api("people", { action: "company_remove", email: p.email }); closeModal(true); toast("✓ " + t("saved")); S.coPeople = null; renderCompany(); } catch (er) { e.target.disabled = false; toast(er.message || t("not_saved")); } };
    });
  }
  // New job (owners). A logo picture is shrunk on the phone and kept with the job.
  function shrinkLogo(file) {
    return new Promise((res, rej) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => { const k = Math.min(1, 600 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); let d = c.toDataURL("image/png"); if (d.length > 300000) d = c.toDataURL("image/jpeg", 0.85); res(d); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error(L() === "en" ? "That picture couldn't be read." : "No se pudo leer la imagen.")); };
      img.src = url;
    });
  }
  function modalJob(row) {
    const en = L() === "en"; let logo = null;
    openModal(row ? (en ? "Job details" : "Datos de la obra") : (en ? "New job" : "Nueva obra"), `
      <label class="f">${en ? "Job name (the family's name works well)" : "Nombre de la obra"}<input class="in" id="njN" value="${esc(row ? row.name : "")}" placeholder="${en ? "Smith Kitchen" : "Cocina Smith"}" autocomplete="off"></label>
      <label class="f">${en ? "Address" : "Dirección"}<input class="in" id="njA" value="${esc(row ? row.address || "" : "")}" placeholder="123 Main St, Oceanside" autocomplete="off"></label>
      <label class="f">${en ? "Target finish (optional)" : "Fecha meta (opcional)"}<input class="in" id="njT" type="date" value="${esc(row && row.target_finish ? row.target_finish : "")}"></label>
      ${row ? `<label class="f">${en ? "Status" : "Estado"}<select class="in" id="njS">${[["upcoming", "Upcoming", "Por empezar"], ["active", "Active", "Activa"], ["done", "Done", "Terminada"]].map(([k, a, b]) => `<option value="${k}" ${(row.status || "active") === k ? "selected" : ""}>${en ? a : b}</option>`).join("")}</select></label>` : ""}
      <div class="f">${en ? "Job logo (shows in the app header and on your jobs list)" : "Logo de la obra"}<div class="rowh" style="justify-content:flex-start;gap:12px"><span id="njPrev">${row ? logoTile(row, "lg") : `<span class="jlogo ji lg">MP</span>`}</span><label class="btn ghost small" style="position:relative">${en ? "Choose picture" : "Escoger imagen"}<input type="file" id="njL" accept="image/*" style="position:absolute;inset:0;opacity:0"></label></div><span class="small">${en ? "Emails, PDFs and the phone icon always use the Mason Pacific logo." : "Correos, PDF e ícono siempre usan el logo de Mason Pacific."}</span></div>
      <button class="btn primary" id="njSave">${row ? t("save") : (en ? "Create job" : "Crear obra")}</button>`, (m) => {
      m.querySelector("#njL").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { logo = await shrinkLogo(f); m.querySelector("#njPrev").innerHTML = `<span class="jlogo lg"><img src="${logo}" alt=""></span>`; modalDirty = true; } catch (er) { toast(er.message); } };
      m.querySelector("#njSave").onclick = async (e) => {
        const name = val(m, "njN"); if (!name) { toast(en ? "Give the job a name." : "Ponle nombre."); return; }
        const btn = e.target; btn.disabled = true; btn.textContent = "…";
        try {
          let id = row && row.project_id;
          if (row) { const r = await sb.rpc("update_job", { p: id, p_name: name, p_address: val(m, "njA"), p_target: val(m, "njT") || null, p_status: val(m, "njS") || null, p_logo: logo }); if (r.error || r.data !== "ok") throw new Error(t("not_saved")); }
          else { const r = await sb.rpc("create_job", { p_name: name, p_address: val(m, "njA"), p_target: val(m, "njT") || null, p_logo: logo }); if (r.error) throw new Error(r.error.message === "owners only" ? (en ? "Only company owners can add jobs." : "Solo los dueños agregan obras.") : t("not_saved")); id = r.data; }
          closeModal(true); toast("✓ " + t("saved"));
          await refreshJobs();
          if (!row) { S.sum = Object.assign({}, S.sum); renderCompany(); modalJobPerson(id, "lead"); }
          else if (S.view === "job" && S.project && S.project.id === id) { const j = jobRow(id); S.project.name = j.name; S.project.address = j.address; S.project.logo_url = jobLogo(j); render(); }
          else renderCompany();
        } catch (er) { btn.disabled = false; btn.textContent = row ? t("save") : (en ? "Create job" : "Crear obra"); toast(er.message || t("not_saved")); }
      };
    });
  }
  async function refreshJobs() { const r = await sb.rpc("my_jobs"); if (!r.error && Array.isArray(r.data)) { S.jobs = r.data; S.projects = S.jobs; LS.set("ra-jobs", S.jobs); } }

  // ---- 05 Backups (owners)
  async function loadBackupHealth() {
    if (S.bkLoading || !coOwner()) return; S.bkLoading = true;
    try { const P = (S.jobs[0] || {}).project_id; const r = await fetch(`/api/backup?status=1&project_id=${P}`, { headers: { Authorization: "Bearer " + (await token()) } }); const j = await r.json().catch(() => null); S.bk = j && j.ok ? j : { ok: false, err: (j && j.message) || "HTTP " + r.status }; }
    catch (e) { S.bk = { ok: false, err: e.message }; }
    finally { S.bkLoading = false; if (S.view === "company") renderCompany(); }
  }
  function coBackups() {
    const en = L() === "en", b = S.bk;
    if (!coOwner()) return `<section class="card"><span class="muted">${t("owner_only")}</span></section>`;
    if (!b) return `<section class="card skel" aria-busy="true"><span class="sk"></span><span class="sk short"></span></section>`;
    if (!b.ok) return `<section class="card"><b>! ${en ? "Couldn't check the backups" : "No se pudieron revisar los respaldos"}</b><span class="small">${esc(b.err || "")}</span><button class="btn ghost" data-act="bk-retry">${en ? "Retry" : "Reintentar"}</button></section>`;
    const bad = b.nights.filter((n) => n.state === "failed").length, last = b.last_night;
    const healthy = last === "ok" && !(b.mirror && b.mirror.failures_in_a_row > 1);
    const dot = (n) => `<span class="nd ${n.state}" title="${esc(n.day)}" aria-label="${esc(fDate(n.day))}: ${n.state === "ok" ? "OK" : n.state === "failed" ? (en ? "failed" : "falló") : (en ? "no record" : "sin registro")}">${n.state === "ok" ? "✓" : n.state === "failed" ? "×" : "–"}</span>`;
    const layer = (name, note, on, label) => `<div class="item"><span class="grow"><span class="ttl">${name}</span><span class="small">${note}</span></span><span class="chip ${on === true ? "c-ok" : on === false ? "c-mute" : "c-warn"}">${label}</span></div>`;
    return `<section class="card ${healthy ? "" : "warnc"}"><div class="rowh" style="justify-content:flex-start;gap:12px"><span class="bigck ${healthy ? "" : "bad"}" aria-hidden="true">${healthy ? "✓" : "!"}</span><div><h2>${healthy ? (en ? "All backups healthy" : "Respaldos al día") : (en ? "A backup needs a look" : "Un respaldo necesita revisión")}</h2><span class="small">${en ? "Last checked" : "Revisado"} ${esc(fAgo(b.checked_at))}</span></div></div></section>
      <h2 class="sh">${en ? "Last 14 nights" : "Últimas 14 noches"}</h2><section class="card"><div class="nights">${b.nights.map(dot).join("")}</div><div class="rowh small"><span>${en ? "14 nights ago" : "Hace 14 noches"}</span><span>${en ? "Last night" : "Anoche"}</span></div><span class="small">✓ OK · × ${en ? "Failed" : "Falló"} · – ${en ? "No record (before automatic backups started)" : "Sin registro"}${bad ? ` · ${bad} ${en ? "failed" : "fallaron"}` : ""}</span></section>
      <h2 class="sh">${en ? "Backup layers" : "Capas de respaldo"}</h2><section class="card"><div class="list">
        ${layer(en ? "Archive only" : "Solo archivar", en ? "Nothing is ever deleted (blocked in the database)" : "Nunca se borra nada", true, "✓ ON")}
        ${layer(en ? "Supabase daily backup" : "Respaldo diario de Supabase", en ? "Part of the Supabase plan · last 7 days kept" : "Parte del plan de Supabase", null, en ? "Plan" : "Plan")}
        ${layer(en ? "Nightly copy to R2" : "Copia nocturna en R2", `${en ? "90 nights + 1 per month forever" : "90 noches + 1 por mes"}${b.nightly && b.nightly.at ? ` · ${en ? "Last" : "Última"} ${esc(fAgo(b.nightly.at))}` : ""}${b.monthly && b.monthly.count ? ` · ${b.monthly.count} ${en ? "monthly" : "mensuales"}` : ""}`, last === "ok", last === "ok" ? "✓ ON" : "! " + (en ? "Check" : "Revisar"))}
        ${layer(en ? "Photos & files copy" : "Copia de fotos y archivos", `${en ? "Second bucket" : "Segundo bucket"}${b.copies != null ? ` · ${b.copies.toLocaleString("en-US")} ${en ? "files" : "archivos"}` : ""}${b.mirror && b.mirror.last_run_at ? ` · ${en ? "Last" : "Última"} ${esc(fAgo(b.mirror.last_run_at))}` : ""}`, b.second_bucket && !(b.mirror && b.mirror.failures_in_a_row > 1), b.second_bucket ? "✓ ON" : (en ? "Not connected" : "Sin conectar"))}
        ${layer(en ? "Point-in-time recovery" : "Recuperación a cualquier segundo", en ? "Restore to any second · a paid Supabase add-on · turn on with the first big Mason Pacific contract" : "Opción de pago de Supabase", false, "OFF")}
        ${layer(en ? "Monthly restore test" : "Prueba mensual", en ? "Follow the checklist (RESTORE-TEST) once a month; the app doesn't record it yet" : "Seguir la lista una vez al mes", null, en ? "Manual" : "Manual")}
      </div></section>
      <div class="small">${en ? "Owners get an email the next morning if a backup misses a night." : "Los dueños reciben un correo si falla un respaldo."}</div>
      <button class="btn primary" data-act="bk-now">${en ? "Back up now and download" : "Respaldar y descargar"}</button>`;
  }
  async function backupNow(btn) {
    const en = L() === "en"; const P = (S.jobs[0] || {}).project_id; btn.disabled = true; btn.textContent = en ? "Saving… (about a minute)" : "Guardando…";
    try {
      const r = await api("backup", { project_id: P });
      const res = await fetch(`/api/backup?project_id=${P}&key=${encodeURIComponent(r.key)}`, { headers: { Authorization: "Bearer " + (await token()) } });
      if (!res.ok) throw new Error(en ? "Saved, but the download didn't start." : "Guardado, pero no se descargó.");
      const blob = await res.blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "remodel-app-" + r.key.split("/").pop(); document.body.appendChild(a); a.click(); a.remove();
      toast(`✓ ${r.tables} ${en ? "tables saved" : "tablas guardadas"}`); S.bk = null; loadBackupHealth();
    } catch (e) { toast(e.message || t("not_saved")); }
    finally { btn.disabled = false; btn.textContent = en ? "Back up now and download" : "Respaldar y descargar"; }
  }
  function coAct(a, el) {
    if (crAct2(a, el)) return;
    switch (a) {
      case "settings": modalCoSettings(); break;
      case "new-job": modalJob(null); break;
      case "job-person": modalJobPerson(null, "lead"); break;
      case "co-person": modalCoPerson(el.dataset.email); break;
      case "ct-details": modalContractDetails(); break;
      case "co-go": location.hash = "jobs/" + el.dataset.to; break;
      case "co-retry": S.sumAt = 0; loadSummaries(true); break;
      case "bk-retry": S.bk = null; loadBackupHealth(); break;
      case "bk-now": backupNow(el); break;
    }
  }
  function modalCoSettings() {
    const en = L() === "en";
    openModal(t("settings"), `<div class="f" style="font-size:13px;font-weight:600">${t("language")}</div>
      <div class="seg" role="group" aria-label="${esc(t("language"))}" style="align-self:flex-start"><button data-l="en" aria-pressed="${L() === "en"}">English</button><button data-l="es-MX-SON" aria-pressed="${L() !== "en"}">Español</button></div>
      <div class="small">${en ? "Alerts, phone number and quiet hours are set inside each job (open a job, then the gear)." : "Avisos y teléfono se ajustan dentro de cada obra."}</div>
      ${S.worker ? `<button class="btn ghost" id="myShifts">${ic("clock", 20)} ${en ? "My crew shifts and clock-in" : "Mis turnos y entrada"}</button>` : ""}
      <div class="small">${esc(S.email)} · ${S.co === "owner" ? (en ? "Company owner" : "Dueño") : S.co === "office" ? (en ? "Office team" : "Oficina") : t("lead")}</div>
      <button class="btn ghost" id="out" style="color:var(--err);border-color:var(--err)">${t("sign_out")}</button>`, (m) => {
      m.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { S.lang = b.dataset.l; LS.set("ra-lang", S.lang); LS.set("ra-lang-set", true); document.documentElement.lang = L() === "en" ? "en" : "es"; m.querySelectorAll("[data-l]").forEach((x) => x.setAttribute("aria-pressed", x === b)); closeModal(true); renderCompany(); }));
      m.querySelector("#out").onclick = async () => { if (OUT.length && !confirm(L() === "en" ? "Some messages haven't sent yet. Sign out anyway?" : "Hay mensajes sin enviar. ¿Salir de todos modos?")) return; await sb.auth.signOut(); localStorage.clear(); location.reload(); };
      const ms = m.querySelector("#myShifts"); if (ms) ms.onclick = () => { closeModal(true); openCrew(); };
    });
  }

  /* ------------------------------------------------------------------ Job scorecards */
  // 06 Lead (and anyone on the job team): no dollars anywhere. Budget = three status lights from the database.
  // 07 Owner: the same operations plus the job's money. "See exactly what the lead sees" opens 06.
  const LIGHT = { ok: ["c-ok", "On track", "Al día"], watch: ["c-warn", "Watch", "Ojo"], over: ["c-err", "Over", "Pasado"], none: ["c-mute", "No budget yet", "Sin presupuesto"] };
  const light = (k) => { const x = LIGHT[k] || LIGHT.none; return `<span class="chip ${x[0]}"><span class="dotc" aria-hidden="true"></span>${L() === "en" ? x[1] : x[2]}</span>`; };
  async function loadLights() {
    if (S.lightsFor === S.project.id && S.lights && Date.now() - S.lightsAt < 60e3) return;
    const P = S.project.id; S.lightsFor = P;
    const r = await sb.rpc("budget_lights", { p: P });
    if (S.project && S.project.id === P) { S.lights = !r.error && r.data && r.data.ok ? r.data : { ok: false, missing: !!r.error }; S.lightsAt = Date.now(); if (S.page && S.page.type === "scorecard") render(); }
  }
  const monWeek = () => { const td = today(), mon = addDays(td, -((parseD(td).getDay() + 6) % 7)); return [...Array(7)].map((_, i) => addDays(mon, i)); };
  function scoreOps(en) {
    const td = today(), wk = monWeek(), arrW = arrivals(wk[0], wk[6]), arrSub = arrivals(addDays(td, -55), td, true);
    const prog = jobProgress(S.project.target_finish || (jobRow(S.project.id) || {}).target_finish);
    const logs = S.D.crewLogs || []; const hrs = logs.reduce((s, l) => s + Number(l.total_hours || 0), 0), hrsWk = logs.filter((l) => l.work_day >= wk[0] && l.work_day <= wk[6]).reduce((s, l) => s + Number(l.total_hours || 0), 0);
    const canceled = S.D.visits.filter((v) => v.crew_status === "canceled").map((v) => ({ v, cur: curVersion(v) }));
    const reason = canceled.length ? (recText("visit_version", canceled[canceled.length - 1].cur && canceled[canceled.length - 1].cur.id, "change_note", canceled[canceled.length - 1].cur && canceled[canceled.length - 1].cur.change_note) || "") : "";
    const up = visitRows().filter((r) => r.cur.visit_date >= td && r.v.crew_status !== "canceled" && r.cur.needs_access);
    const conf = up.filter((r) => accessState(r).state === "confirmed").length;
    const dec = decisionsWaiting(); const punch = (S.D.punch || []).filter((p) => p.status !== "done" && !p.archived_at);
    const punchAge = punch.length ? Math.round(punch.reduce((s, p) => s + Math.max(0, dayDiff(ymd(new Date(p.created_at)), td)), 0) / punch.length) : null;
    const rep = replyStats();
    return { arrW, arrSub, prog, hrs, hrsWk, canceled, reason, up, conf, dec, punch, punchAge, rep };
  }
  // Estimate vs actual on the scorecard. Owners: used, earned, your cost, margin per line. Leads/office: quantities only.
  function scoreEstimate(owner) {
    if (!estReady() || !estBase().length) return "";
    const en = L() === "en", base = estBase();
    const overN = base.filter(lineOver).length;
    if (!owner) return `<h2 class="sh">${en ? "Estimate vs used" : "Estimado vs usado"}</h2><section class="card">${base.filter((l) => estCounts(l.unit)).map((l) => {
      const used = lineUsed(l), pct = Number(l.est_qty) ? Math.min(100, (used / Math.max(used, Number(l.est_qty))) * 100) : 0, mk = Number(l.est_qty) ? (Number(l.est_qty) / Math.max(used, Number(l.est_qty))) * 100 : 0;
      return `<div class="eva"><div class="rowh"><b>${esc(l.title)}</b>${lineOver(l) ? `<span class="chip c-warn">! ${qtyTxt(overQty(l), l.unit)} ${en ? "over" : "de más"}</span>` : `<span class="chip c-ok">✓ ${en ? "On estimate" : "En lo estimado"}</span>`}</div>
        <div class="btrack" role="img" aria-label="${esc(l.title)}: ${ofTxt(used, l.est_qty, l.unit)}"><i class="${lineOver(l) ? "over" : ""}" style="width:${pct}%"></i><span class="bmark" style="left:${mk}%"></span></div>
        <span class="small">${ofTxt(used, l.est_qty, l.unit)} ${en ? "used" : "usados"}</span></div>`; }).join("") || `<span class="small">${en ? "Nothing counted by day or load." : "Nada por día o viaje."}</span>`}</section>`;
    const T = estTotals(), earned = base.reduce((s2, l) => s2 + lineEarned(l), 0), cost = base.reduce((s2, l) => s2 + lineCost(l), 0);
    const mNow = earned ? Math.round(((earned - cost) / earned) * 100) : null, mEst = T.hasCost && T.total ? Math.round(((T.total - T.cost) / T.total) * 100) : null;
    const toBill = unbilled().reduce((s2, x) => s2 + Math.round(Number(x.l.unit_price_cents) * Number(x.u.qty)), 0) + flatUnbilled().reduce((s2, l) => s2 + flatReady(l), 0) + atCostUnbilled().reduce((s2, c) => s2 + costAmt(c), 0);
    const row = (l) => {
      if (l.unit === "included") return `<div class="eva"><div class="rowh"><b>${esc(l.title)}</b><span class="chip c-mute">${en ? "Included" : "Incluido"}</span></div><span class="small">${en ? "No charge; part of another line" : "Sin cargo"}${lineCost(l) ? ` · ${en ? "your cost" : "tu costo"} ${fMoney(lineCost(l))}` : ""}</span></div>`;
      const used = lineUsed(l), est = flatDays(l) || Number(l.est_qty || 0), over = lineOver(l);
      const tag = l.unit === "lump" ? `<span class="chip c-mute">${en ? "Flat" : "Fijo"}</span>` : l.unit === "at_cost" ? `<span class="chip c-mute">${en ? "At cost" : "Al costo"}</span>` : l.unit === "included" ? `<span class="chip c-mute">${en ? "Included" : "Incluido"}</span>` : over ? `<span class="chip c-warn">! ${qtyTxt(overQty(l), l.unit)} ${en ? "over" : "de más"}</span>` : `<span class="chip c-ok">✓ ${en ? "On estimate" : "En lo estimado"}</span>`;
      const bar = (estCounts(l.unit) || flatDays(l)) && est ? `<div class="btrack" role="img" aria-label="${esc(l.title)}: ${ofTxt(used, est, flatDays(l) ? "day" : l.unit)}"><i class="${over ? "over" : ""}" style="width:${Math.min(100, (used / Math.max(used, est)) * 100)}%"></i><span class="bmark" style="left:${(est / Math.max(used, est)) * 100}%"></span></div>` : "";
      const nRec = lineReceipts(l).length, labor = l.unit === "day" && l.activity_id;
      const ack = (S.D.estNotices || []).filter((n) => n.line_id === l.id).slice(-1)[0];
      const c1 = estCounts(l.unit) ? [en ? "Used" : "Usado", `${ofTxt(used, est, l.unit)}`] : l.unit === "at_cost" ? [en ? "Receipts" : "Recibos", fMoney(lineEarned(l))] : [en ? "Price" : "Precio", fMoney(l.unit_price_cents)];
      const c2 = l.unit === "at_cost" ? [en ? "To bill" : "Por cobrar", fMoney(atCostUnbilled().filter((c) => c.estimate_line_id === l.id).reduce((s2, c) => s2 + costAmt(c), 0))] : [en ? "Earned" : "Ganado", fMoney(lineEarned(l))];
      const c3 = [en ? "Your cost" : "Tu costo", fMoney(lineCost(l)), [nRec ? `${nRec} ${en ? (nRec === 1 ? "receipt" : "receipts") : "recibos"}` : "", labor ? (en ? "crew days" : "días de equipo") : ""].filter(Boolean).join(" + ") || (en ? "nothing tagged yet" : "nada ligado")];
      return `<div class="eva"><div class="rowh"><b>${esc(l.title)}</b>${tag}</div>${bar}
        <div class="evagrid"><div>${c1[0]}<b>${c1[1]}</b></div><div>${c2[0]}<b>${c2[1]}</b></div><div>${c3[0]}<b>${c3[1]}</b><span>${c3[2]}</span></div></div>
        ${over && ack ? `<span class="small">${en ? "Went over" : "Se pasó"} ${esc(fAgo(ack.created_at))} · ${ack.acknowledged_at ? `✓ ${esc(first(ack.acknowledged_by || ""))} ${en ? "OK'd it" : "dio OK"} ${esc(fAgo(ack.acknowledged_at))}` : `⏳ ${en ? "waiting for their OK" : "esperando su OK"}`}</span>` : ""}</div>`;
    };
    return `<h2 class="sh">${en ? "Estimate vs actual" : "Estimado vs real"}</h2>
      <div class="kgrid"><div class="kpi"><span class="lbl">${en ? "Earned so far" : "Ganado"}</span><b class="kbig">${fMoney(earned)}</b><span class="small">${en ? "of" : "de"} ${fMoney(T.total)} ${en ? "estimated" : "estimado"}</span></div>
        <div class="kpi"><span class="lbl">${en ? "Margin so far" : "Margen"}</span><b class="kbig">${mNow == null ? "—" : mNow + "%"}</b><span class="small">${mEst == null ? (en ? "add your cost per line to compare" : "agrega tu costo") : (en ? "estimated " : "estimado ") + mEst + "%"}</span></div></div>
      <section class="card focal"><div class="rowh"><h2>${en ? "By line" : "Por línea"}</h2>${overN ? `<span class="chip c-warn">! ${overN} ${en ? (overN === 1 ? "line over" : "lines over") : "pasadas"}</span>` : `<span class="chip c-ok">✓ ${en ? "All on estimate" : "Todo en lo estimado"}</span>`}</div>
        <span class="small">${en ? "Bar = used · line = estimate" : "Barra = usado · línea = estimado"}</span>${base.map(row).join("")}</section>
      ${looseReceipts().length ? `<section class="card"><div class="rowh"><div style="display:flex;flex-direction:column;gap:2px"><b>${en ? "Receipts not on a line" : "Recibos sin línea"}</b><span class="small">${looseReceipts().length} · ${en ? "also on your Office to-dos" : "también en pendientes"}</span></div><b class="num">${fMoney(looseReceipts().reduce((s2, c) => s2 + costAmt(c), 0))}</b></div><button class="btn small ghost" data-act="est-link">${en ? "Pick their lines" : "Escoger líneas"}</button></section>` : ""}
      ${toBill ? `<button class="btn ghost" data-go="billing">${fMoney(toBill)} ${en ? "ready to bill · Billing ›" : "listo para cobrar · Cobros ›"}</button>` : ""}`;
  }
  function pageScorecard(asLead) {
    const en = L() === "en"; loadLights();
    const owner = isOwner() && S.seesMoney && !asLead && !S.officeOnly;
    const o = scoreOps(en), lt = S.lights || {};
    const wk = monWeek(); const dn = en ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
    const dayMark = (d) => { const st = o.arrW.byDay[d]; return st === "ontime" ? `<span class="dm ok" aria-label="${en ? "on time" : "a tiempo"}">✓</span>` : st === "late" ? `<span class="dm late" aria-label="${en ? "late" : "tarde"}">!</span>` : st === "unknown" ? `<span class="dm unk" aria-label="${en ? "no Arrived tap" : "sin dato"}">?</span>` : `<span class="dm none" aria-label="${en ? "no crew scheduled" : "sin equipo"}">–</span>`; };
    const row = (k, v) => `<div class="kvrow"><span>${k}</span><b>${v}</b></div>`;
    const varMarker = () => {
      const late = o.prog.late; if (late == null) return `<span class="small">${en ? "No target finish set. Owners can add one in the gear > Job details." : "Sin fecha meta."}</span>`;
      const x = Math.max(0, Math.min(100, 50 + (late / 5) * 50));
      return `<div class="vartrack" role="img" aria-label="${late === 0 ? (en ? "on target" : "en la meta") : Math.abs(late) + (en ? (late > 0 ? " days behind target" : " days ahead of target") : " días")}"><span class="vt"></span><span class="vmark" aria-hidden="true"></span><span class="vdot ${late > 0 ? "late" : ""}" style="left:${x}%"></span></div>
        <div class="rowh small"><span>${en ? "5 days early" : "5 días antes"}</span><span>${en ? "Target" : "Meta"}</span><span>${en ? "5 days late" : "5 días tarde"}${Math.abs(late) > 5 ? " +" : ""}</span></div>`;
    };
    const lateTxt = o.prog.late == null ? "" : o.prog.late > 0 ? `<span class="chip c-warn">! ${o.prog.late} ${en ? (o.prog.late === 1 ? "day behind" : "days behind") : "días tarde"}</span>` : o.prog.late < 0 ? `<span class="chip c-ok">✓ ${-o.prog.late} ${en ? "days early" : "días antes"}</span>` : `<span class="chip c-ok">✓ ${en ? "On target" : "En la meta"}</span>`;
    const ops = `
      <h2 class="sh">${en ? "Crew" : "Equipo"}</h2>
      <section class="card"><div class="rowh" style="align-items:flex-start"><div><h2>${en ? "Crew on time" : "Llegadas a tiempo"}</h2><span class="small">${o.arrW.known ? `${o.arrW.ontime} ${en ? "of" : "de"} ${o.arrW.known} ${en ? "arrivals this week" : "llegadas esta semana"}` : (en ? "No arrivals with a time window this week" : "Sin llegadas con horario esta semana")}</span>
        <span class="small"><b>${o.arrW.late}</b> ${en ? "late" : "tarde"} · <b>${o.arrW.unknown}</b> ${en ? "no Arrived tap" : "sin toque"}</span></div>${ring(o.arrW.rate, 96, en ? "Crew on time" : "A tiempo")}</div>
        <div class="week">${wk.map((d, i) => `<span class="wd"><span class="small">${dn[i]}</span>${dayMark(d)}</span>`).join("")}</div>
        <span class="small">✓ ${en ? "On time" : "A tiempo"} · ! ${en ? "Late" : "Tarde"} · ? ${en ? "No Arrived tap" : "Sin toque"} · – ${en ? "No crew" : "Sin equipo"}</span></section>
      <section class="card"><div class="rowh"><b>${en ? "Crew hours logged" : "Horas del equipo"}</b><b>${Math.round(o.hrs * 10) / 10} ${en ? "hrs" : "h"}</b></div><span class="small">${Math.round(o.hrsWk * 10) / 10} ${en ? "hrs this week · from Done for today" : "h esta semana"} · ${en ? "an hours plan isn't set in the app yet" : "aún no hay plan de horas"}</span><button class="btn small ghost" data-go="crewhours">${en ? "See every day and download payroll" : "Ver cada día y descargar nómina"}</button></section>
      <h2 class="sh">${en ? "Schedule" : "Agenda"}</h2>
      <section class="card"><div class="rowh"><b>${en ? "Finish vs target" : "Fin vs meta"}</b>${lateTxt}</div>${varMarker()}
        ${row(en ? "Planned finish" : "Fin planeado", o.prog.finish ? esc(fDate(o.prog.finish)) : "—")}
        ${row(en ? "Work days lost" : "Días perdidos", o.canceled.length ? `${o.canceled.length}${o.reason ? " · " + esc(o.reason) : ""}` : "0")}
        ${row(en ? "Upcoming visits confirmed" : "Visitas confirmadas", o.up.length ? Math.round((o.conf / o.up.length) * 100) + "% (" + o.conf + "/" + o.up.length + ")" : "—")}</section>
      <h2 class="sh">${en ? "Homeowner" : "Familia"}</h2>
      <section class="card"><div class="rowh"><b>${en ? "Decisions waiting" : "Decisiones pendientes"}</b><b class="kbig sm">${o.dec.length}</b></div>
        ${o.dec.length ? `<div class="chips">${o.dec.slice(0, 6).map((d) => `<span class="chip ${d.blocks ? "c-warn" : "c-mute"}">${d.blocks ? "! " : ""}${esc(d.x.title)}${d.age != null ? " · " + d.age + (en ? (d.age === 1 ? " day" : " days") : " d") : ""}</span>`).join("")}</div>` : `<span class="small">${en ? "Nothing waiting on the family." : "Nada pendiente de la familia."}</span>`}
        ${o.dec.find((d) => d.blocks) ? `<span class="small"><b>${en ? "Needed this week" : "Se necesita esta semana"}</b> · ${esc(o.dec.find((d) => d.blocks).x.title)}</span>` : ""}</section>
      <h2 class="sh">${en ? "Quality & messages" : "Calidad y mensajes"}</h2>
      <section class="card">${row(en ? "Punch items open" : "Detalles abiertos", o.punch.length + (o.punchAge != null ? ` · ${o.punchAge} ${en ? "days avg" : "días prom."}` : ""))}
        ${row(en ? "Subs on time (8 weeks)" : "Subs a tiempo (8 sem.)", o.arrSub.rate == null ? (en ? "Not known yet" : "Sin dato") : o.arrSub.rate + "%")}
        ${row(en ? "Team reply time to the family" : "Tiempo de respuesta", o.rep.avgHrs == null ? "—" : o.rep.avgHrs + (en ? " hrs avg" : " h prom."))}
        ${row(en ? "Unanswered over 24 hrs" : "Sin respuesta > 24 h", o.rep.unanswered)}</section>`;
    const leadMoney = `
      <h2 class="sh">${en ? "Payments" : "Pagos"}</h2>
      <section class="card">${row(en ? "Next payment step" : "Siguiente pago", lt.ok ? esc(lt.pay_next || (en ? "All paid" : "Todo pagado")) : "—")}${row(en ? "Late payment requests (7+ days)" : "Pagos atrasados (7+ días)", lt.ok ? lt.pay_late : "—")}</section>
      <h2 class="sh">${en ? "Budget lights" : "Semáforo del presupuesto"}</h2><div class="small sub2">${lt.ok ? (en ? "Updated weekly · through " : "Semanal · hasta ") + esc(fDate(lt.asof)) : ""}</div>
      <section class="card">${lt.ok ? `<div class="kvrow"><span>${en ? "Materials" : "Materiales"}</span>${light(lt.materials)}</div><div class="kvrow"><span>${en ? "Labor hours" : "Horas de mano de obra"}</span>${light(lt.labor)}</div><div class="kvrow"><span>${en ? "Subcontractors" : "Subcontratistas"}</span>${light(lt.subs)}</div>`
        : `<span class="small">${lt.missing ? (en ? "Budget lights turn on after Marc runs the master-layer SQL." : "El semáforo se activa con el SQL.") : (en ? "Loading…" : "Cargando…")}</span>`}</section>
      <section class="card"><div class="kvrow"><span>${en ? "Sub invoice check" : "Revisión de facturas de subs"}</span><b>${!lt.ok ? "—" : lt.sub_invoices === "match" ? "✓ " + (en ? "Match confirmed" : "Coinciden") : lt.sub_invoices === "check" ? "! " + (en ? "Paid over agreed price" : "Pagado de más") : (en ? "No sub agreements" : "Sin acuerdos")}</b></div></section>`;
    if (!owner) return `<div class="small sub2">${en ? "This job only · no dollar amounts" : "Solo esta obra · sin montos"} · ${en ? "Updated" : "Actualizado"} ${esc(fAgo(new Date(S.loadedAt || Date.now()).toISOString()))}</div>${scoreEstimate(false)}${ops}${leadMoney}`;
    // ---- owner money (07)
    const J = moneyReady() ? jobTotals() : null; const rev = revenueParts();
    if (!J) return `${scoreEstimate(true)}<section class="card"><span class="muted">${en ? "Job money isn't turned on for this job yet." : "Dinero de la obra no está activo."}</span></section>${ops}`;
    const revenue = rev.revenue, owed = revenue - rev.received;
    const sc = Math.max(revenue, J.spent, rev.received, 1);
    const pctOf = (v) => Math.max(0, Math.min(100, (v / sc) * 100));
    const marginA = revenue ? Math.round(((revenue - J.projected) / revenue) * 100) : null;
    const marginE = revenue && J.budget ? Math.round(((revenue - J.budget) / revenue) * 100) : null;
    const mMax = Math.max(40, (marginA || 0) + 10, (marginE || 0) + 10);
    const bud = { materials: 0, labor: 0, subs: 0 }; J.works.forEach((r) => { bud.materials += r.w.budget.materials; bud.labor += r.w.budget.labor; bud.subs += r.w.budget.subs; });
    const act = { materials: 0, labor: 0, subs: 0 }; J.works.forEach((r) => { act.materials += r.w.actual.materials; act.labor += r.w.actual.labor; act.subs += r.w.actual.subs; });
    act.materials += J.unlinkedCents;
    const bullet = (k, label) => {
      const b = bud[k], a = act[k];
      const w = b ? Math.min(100, (a / b) * 80) : a ? 100 : 0; const over = b && a > b;
      return `<div class="bul"><div class="rowh"><b>${label}</b><span class="small"><b>${fM(a)}</b> / ${b ? fM(b) : (en ? "no budget" : "sin presupuesto")}${over ? ` · <b style="color:var(--err)">! ${en ? "Over" : "Pasado"} ${fM(a - b)}</b>` : ""}</span></div>
        <div class="btrack" role="img" aria-label="${esc(label)}: ${fM(a)} ${en ? "of" : "de"} ${b ? fM(b) : "—"}"><i class="${over ? "over" : ""}" style="width:${w}%"></i>${b ? `<span class="bmark" style="left:80%"></span>` : ""}</div></div>`;
    };
    const subsOver = (S.D.subAgreements || []).filter((g) => !g.archived_at).reduce((s, g) => { const paid = (S.D.costs || []).filter((c) => c.agreement_id === g.id).reduce((t2, c) => t2 + costAmt(c), 0); return s + Math.max(0, paid - Number(g.agreed_cents || 0)); }, 0);
    const nextSch = (S.D.schedule || []).find((ps) => !(S.D.payments || []).some((p) => p.schedule_id === ps.id && p.status === "received"));
    const latePays = (S.D.payments || []).filter((p) => p.status === "requested" && Date.now() - new Date(p.requested_at || p.created_at) > 7 * 864e5).length;
    return `<div class="small sub2">${en ? "Owners only" : "Solo dueños"} · ${en ? "Updated" : "Actualizado"} ${esc(fAgo(new Date(S.loadedAt || Date.now()).toISOString()))}</div>
      ${scoreEstimate(true)}
      <h2 class="sh">${en ? "Job financials" : "Finanzas de la obra"}</h2>
      <section class="card"><span class="small">${en ? "Contract includes approved changes and upgrades" : "El contrato incluye cambios aprobados"}</span>
        <div class="fintrack" role="img" aria-label="${en ? "Cost to date" : "Costo"} ${fM(J.spent)}, ${en ? "collected" : "cobrado"} ${fM(rev.received)}, ${en ? "contract" : "contrato"} ${fM(revenue)}"><i class="cost" style="width:${pctOf(J.spent)}%"></i><span class="coll" style="left:${pctOf(rev.received)}%"></span></div>
        <div class="rowh small"><span>$0</span><span>${en ? "Contract total" : "Total del contrato"}</span></div>
        ${row(en ? "Contract" : "Contrato", fM(revenue))}${row(`<span class="key cost"></span>${en ? "Cost to date" : "Costo a la fecha"}`, fM(J.spent))}${row(`<span class="key coll"></span>${en ? "Collected" : "Cobrado"}`, fM(rev.received))}${row(en ? "Still owed" : "Por cobrar", fM(owed))}</section>
      <section class="card focal"><div class="rowh"><b>${en ? "Margin" : "Margen"}</b><b class="kbig">${pctTxt(marginA)}</b></div>
        ${marginA == null ? `<span class="small">${en ? "Needs a contract amount." : "Falta el monto del contrato."}</span>` : `<div class="mtrack" role="img" aria-label="${en ? "Projected margin" : "Margen proyectado"} ${marginA}%${marginE != null ? (en ? ", budgeted " : ", presupuestado ") + marginE + "%" : ""}"><i style="width:${Math.max(0, Math.min(100, (marginA / mMax) * 100))}%"></i>${marginE != null ? `<span class="bmark" style="left:${Math.max(0, Math.min(100, (marginE / mMax) * 100))}%"></span>` : ""}</div>
        <div class="rowh small"><span>0%</span><span>${mMax}%</span></div><span class="small"><b>${marginA}% ${en ? "projected" : "proyectado"}</b>${marginE != null ? ` · ${marginE}% ${en ? "if every budget holds" : "si se cumplen los presupuestos"}` : ` · ${en ? "budgets not set" : "sin presupuestos"}`}</span>`}</section>
      <h2 class="sh">${en ? "Budget by category" : "Presupuesto por categoría"}</h2>
      <section class="card"><span class="small">${en ? "Spent / Budget · the line marks the budget" : "Gastado / Presupuesto"}</span>${bullet("materials", catName("materials"))}${bullet("labor", catName("labor"))}${bullet("subs", catName("subs"))}</section>
      <h2 class="sh">${en ? "Watch list" : "Para vigilar"}</h2>
      <section class="card">${row(en ? "Change orders vs contract" : "Cambios vs contrato", rev.total ? Math.round(((rev.changes + rev.extras) / rev.total) * 100) + "%" : "—")}${row(en ? "Receipts with no work linked" : "Recibos sin trabajo", fM(J.unlinkedCents))}${row(en ? "Subs paid over agreed price" : "Subs pagados de más", fM(subsOver))}${row(en ? "Labor cost vs plan" : "Mano de obra vs plan", !bud.labor ? "—" : act.labor > bud.labor ? "! " + fM(act.labor - bud.labor) + (en ? " over" : " de más") : fM(bud.labor - act.labor) + (en ? " under" : " abajo"))}</section>
      <h2 class="sh">${en ? "Job operations" : "Operación de la obra"}</h2>
      <section class="card">${row(en ? "Crew on time (this week)" : "A tiempo (semana)", pctTxt(o.arrW.rate))}${row(en ? "Finish vs target" : "Fin vs meta", o.prog.late == null ? "—" : o.prog.late > 0 ? o.prog.late + (en ? " days behind" : " días tarde") : o.prog.late < 0 ? -o.prog.late + (en ? " days early" : " días antes") : (en ? "On target" : "En la meta"))}${row(en ? "Decisions waiting" : "Decisiones pendientes", o.dec.length)}${row(en ? "Punch items open" : "Detalles abiertos", o.punch.length)}${row(en ? "Team reply time" : "Respuesta del equipo", o.rep.avgHrs == null ? "—" : o.rep.avgHrs + (en ? " hrs avg" : " h"))}${row(en ? "Crew hours this week" : "Horas del equipo (semana)", Math.round(o.hrsWk * 10) / 10)}<button class="btn small ghost" data-go="crewhours">${en ? "Crew hours and payroll" : "Horas y nómina"}</button></section>
      <button class="btn ghost" data-go="scorecard/lead">${en ? "See exactly what the lead sees" : "Ver lo que ve el encargado"} ›</button>
      <h2 class="sh">${en ? "Payment detail" : "Detalle de pagos"}</h2>
      <section class="card">${row(en ? "Next payment" : "Siguiente pago", nextSch ? esc(nextSch.label) + " · " + fM(nextSch.amount_cents) : (en ? "All paid" : "Todo pagado"))}${row(en ? "Still owed" : "Por cobrar", fM(owed))}${row(en ? "Late payment requests (7+ days)" : "Pagos atrasados", latePays)}</section>`;
  }

  /* ------------------------------------------------------------------ boot */
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  /* ------------------------------------------------------------------ Crew portal (2026-12-28, supabase/changes/2026-12-28-crew-portal.sql)
     Workers sign in to their own screens (S.view = "crew"): today's shift, clock in and out with location, the day plan,
     their hours, offered and open shifts, and asks. They're never on a job, so they read nothing from one: every number
     on these screens comes from worker_home(). Marc, John and the office run the crew from All jobs > Crew (#jobs/crew). */
  const wl = (en, es) => (L() === "en" ? en : es);
  const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" }) : "");
  const hrs1 = (h) => (Math.round((Number(h) || 0) * 10) / 10).toString();
  const mapsQ = (q) => "https://maps.google.com/?q=" + encodeURIComponent(q);
  const WORKING = ["assigned", "accepted", "claimed"];
  // Hours from in/out pairs; an "in" with no "out" yet counts up to now.
  function punchHours(punches, nowMs) {
    let ms = 0, open = null;
    (punches || []).forEach((p) => { if (p.kind === "in") open = open || new Date(p.at).getTime(); else if (open != null) { ms += Math.max(0, new Date(p.at).getTime() - open); open = null; } });
    if (open != null && nowMs) ms += Math.max(0, nowMs - open);
    return ms / 3600e3;
  }
  const lastPunch = (punches) => (punches || []).slice(-1)[0] || null;
  const isIn = (punches) => { const l = lastPunch(punches); return !!(l && l.kind === "in"); };
  const shWork = (s) => { const tr = s.work_tr || {}; return (L() === "en" ? (tr.of === s.work ? tr.en : null) : (tr.of === s.work ? tr.es : null)) || s.work || ""; };
  const planTitle = (i) => { const tr = i.tr || {}; return (L() === "en" ? tr.en : tr.es) || i.title; };

  // ---- the worker's side
  async function openCrew() {
    S.view = "crew"; S.project = null; S.wkTab = S.wkTab || "day";
    try { if (chan) { sb.removeChannel(chan); chan = null; } } catch (e) {}
    if (S.worker && S.worker.language && !LS.get("ra-lang-set", false)) { S.lang = S.worker.language; LS.set("ra-lang", S.lang); }
    document.documentElement.lang = L() === "en" ? "en" : "es";
    S.wk = LS.get("ra-wk", null); S.wkAv = LS.get("ra-wkav", null);
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    renderCrew();
    await loadWorker();
  }
  async function loadWorker() {
    const av = sb.rpc("worker_avail").then((x) => { if (!x.error && Array.isArray(x.data)) { S.wkAv = x.data; LS.set("ra-wkav", x.data); } else if (x.error) S.wkAvMissing = true; }).catch(() => {});
    const r = await sb.rpc("worker_home"); await av;
    if (!r.error && r.data) { S.wk = r.data; S.wkAt = Date.now(); LS.set("ra-wk", r.data); }
    else if (r.error) S.wkErr = r.error.message;
    if (S.view === "crew") renderCrew();
  }
  setInterval(() => { if (document.visibilityState === "visible" && S.view === "crew" && !document.getElementById("modal")) loadWorker(); }, 120000);
  setInterval(() => { if (S.view !== "crew") return; document.querySelectorAll("[data-since]").forEach((el) => { el.textContent = fDur(punchHours(JSON.parse(el.dataset.since), Date.now())); }); }, 30000);
  const fDur = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${pad(m % 60)} min`; };

  function renderCrew() {
    const W = S.wk || {}, td = W.today || today();
    const tabs = [["day", "home", wl("My day", "Mi día")], ["week", "clock", wl("Week", "Semana")], ["shifts", "people", wl("Shifts", "Turnos")], ["avail", "cal", wl("Availability", "Disponible")]];
    const offers = (W.shifts || []).filter((s) => s.status === "offered" && !s.canceled && s.day >= td).length;
    const title = S.wkTab === "week" ? wl("My week", "Mi semana") : S.wkTab === "shifts" ? wl("Shifts", "Turnos") : S.wkTab === "avail" ? wl("My availability", "Mi disponibilidad") : `${wl("My day", "Mi día")} · ${fDate(td, { weekday: "short", day: "numeric", month: "short" })}`;
    let body = "";
    try { body = !S.wk ? `<section class="card skel" aria-busy="true"><span class="sk"></span><span class="sk"></span><span class="sk short"></span></section>${S.wkErr ? `<div class="small">${esc(S.wkErr)}</div>` : ""}` : ({ day: wkDay, week: wkWeek, shifts: wkShifts, avail: wkAvail }[S.wkTab] || wkDay)(); }
    catch (e) { console.error(e); body = `<section class="card"><b>${wl("Something went wrong showing this screen.", "Algo salió mal.")}</b><span class="muted">${esc(e.message)}</span></section>`; }
    $app.innerHTML = `<div class="shell co crewp">
      <header class="top band"><div class="bandrow"><span class="mpbrand"><img src="/brand/mp-remodeling-reverse.png" alt="" width="52" height="35"><span>Mason Pacific<br>${wl("Crew", "Equipo")}</span></span>
        <button class="iconbtn" data-wk="settings" aria-label="${esc(t("settings"))}">${ic("gear")}</button></div>
        <h1 class="ptitle">${esc(title)}</h1><div class="psub">${esc(W.me ? W.me.name : "")}</div></header>
      <main>${!S.online ? `<div class="banner">${esc(t("offline"))}</div>` : ""}${body}</main>
      <nav class="tabs" aria-label="${wl("Crew", "Equipo")}">${tabs.map(([k, i, lbl]) => `<button data-wktab="${k}" ${S.wkTab === k ? 'aria-current="page"' : ""}>${ic(i, 22, S.wkTab === k ? 2 : 1.8)}${esc(lbl)}${k === "shifts" && offers ? `<span class="dot" aria-label="${offers} ${wl("waiting on you", "te tocan")}">${offers}</span>` : ""}</button>`).join("")}</nav>
    </div>`;
    $app.querySelectorAll("[data-wktab]").forEach((b) => (b.onclick = () => { S.wkTab = b.dataset.wktab; renderCrew(); window.scrollTo(0, 0); }));
    $app.querySelectorAll("[data-wk]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); wkAct(b.dataset.wk, b); }));
  }

  // Tasks John gave this worker (or everyone) for this job and day; on today's card, unfinished ones from earlier days too.
  const shiftTasks = (s, td) => ((S.wk && S.wk.tasks) || []).filter((x) => x.project_id === s.project_id && (x.day === s.day || (s.day === td && x.day < td && x.status !== "done")));
  function taskRows(list, td, canMark) {
    return list.map((x) => `<div class="tk${x.status === "done" ? " done" : ""}${x.status === "stuck" ? " stuck" : ""}">
      ${canMark ? `<button class="box" data-wk="task" data-id="${x.id}" data-to="${x.status === "done" ? "open" : "done"}" aria-pressed="${x.status === "done"}" aria-label="${esc(planTitle(x))}: ${x.status === "done" ? wl("done, tap to undo", "hecho, toca para deshacer") : wl("tap when done", "toca al terminar")}">${x.status === "done" ? "✓" : ""}</button>` : `<span class="box" aria-hidden="true">${x.status === "done" ? "✓" : ""}</span>`}
      <div class="grow"><span class="ttl">${esc(planTitle(x))}</span>${x.day < td && x.status !== "done" ? `<span class="small">${wl("From", "Desde")} ${esc(fDate(x.day))}</span>` : ""}${x.note ? `<span class="small">${esc(((x.tr || {})[L() === "en" ? "note_en" : "note_es"]) || x.note)}</span>` : ""}${x.status === "stuck" ? `<span class="small"><span class="chip c-warn">${wl("Stuck", "Atorado")}</span> ${esc(x.worker_note || "")}</span>` : ""}${x.everyone ? `<span class="small">${wl("For everyone on the job", "Para todos en la obra")}</span>` : ""}</div>
      ${canMark && x.status !== "done" ? `<button class="btn small ghost" data-wk="stuck" data-id="${x.id}">${x.status === "stuck" ? wl("Edit", "Cambiar") : wl("Stuck?", "¿Atorado?")}</button>` : ""}</div>`).join("");
  }
  function shiftCard(s, td) {
    const ps = s.punches || [], inNow = isIn(ps), last = lastPunch(ps), firstIn = ps.find((p) => p.kind === "in");
    const tasks = s.status === "offered" || s.status === "declined" ? [] : shiftTasks(s, td);
    const plan = (s.plan || []), work = plan.filter((i) => i.kind === "work"), need = plan.filter((i) => i.kind === "need");
    const start = s.start_time ? fTime(s.start_time) : "";
    const early = s.day === td && !ps.length && S.wk && S.wk.now && s.start_time && (() => { const [h, m] = s.start_time.split(":").map(Number); const st = parseD(s.day); st.setHours(h, m - 60, 0, 0); return Date.now() < st.getTime() ? st : null; })();
    let state = "";
    if (s.canceled) state = `<div class="chip c-err">${wl("Canceled", "Cancelado")}</div>`;
    else if (s.status === "declined" && s.day === td) state = `<div class="chip c-err" style="align-self:flex-start">✕ ${wl("You said you can't work today", "Dijiste que hoy no puedes")}</div><button class="btn ghost" data-wk="ans" data-yes="1" data-id="${s.id}">${wl("Change: I can work", "Cambiar: sí puedo")}</button>`;
    else if (s.status === "offered") state = `<div class="small">${wl("Can you work this day?", "¿Puedes trabajar este día?")}</div><div class="row" style="gap:8px"><button class="btn primary grow" data-wk="ans" data-yes="1" data-id="${s.id}">${wl("Yes, I'll be there", "Sí, ahí estaré")}</button><button class="btn ghost grow" data-wk="ans" data-yes="0" data-id="${s.id}">${wl("Can't work", "No puedo")}</button></div>`;
    else if (s.status === "declined") state = `<div class="chip c-err" style="align-self:flex-start">✕ ${wl("You said you can't work this day", "Dijiste que no puedes este día")}</div><button class="btn ghost" data-wk="ans" data-yes="1" data-id="${s.id}">${wl("Change: I can work", "Cambiar: sí puedo")}</button>`;
    else if (s.day > td && ["accepted", "assigned", "claimed"].includes(s.status) && !(s.punches || []).length) state = `<div class="row" style="justify-content:space-between;gap:8px"><span class="chip c-ok">✓ ${wl("Confirmed", "Confirmado")}</span><button class="linkbtn small" data-wk="ans" data-yes="0" data-id="${s.id}">${wl("Can't work this day", "No puedo este día")}</button></div>`;
    else if (s.day !== td) state = "";
    else if (inNow) state = `<div class="kv2"><span>${wl("Clocked in", "Entrada")}</span><b>${esc(hm(firstIn && firstIn.at))}</b></div>
        ${last && last.distance_ft != null ? `<div class="kv2"><span>${wl("Place", "Lugar")}</span><span class="small">${last.away ? `<span class="chip c-warn">${wl("Away from the job", "Lejos de la obra")}</span>` : `${wl("at the job", "en la obra")} · ${last.distance_ft} ${wl("ft", "pies")}`}</span></div>` : ""}
        <div class="kv2"><span>${wl("Hours today", "Horas hoy")}</span><b data-since="${esc(JSON.stringify(ps))}">${fDur(punchHours(ps, Date.now()))}</b></div>
        <button class="btn red big" data-wk="punch" data-kind="out" data-id="${s.id}">${wl("Clock out", "Registrar salida")}</button>`;
    else if (ps.length) state = `<div class="chip c-ok">✓ ${wl("Clocked out", "Salida")} ${esc(hm(last.at))} · ${hrs1(punchHours(ps))} h</div>
        <button class="btn ghost" data-wk="punch" data-kind="in" data-id="${s.id}">${wl("Clock in again", "Registrar entrada otra vez")}</button>`;
    else state = `<button class="btn big clockin" data-wk="punch" data-kind="in" data-id="${s.id}" ${early ? "disabled" : ""}>${wl("Clock in", "Registrar entrada")}</button>
        <div class="small" style="text-align:center">${early ? wl(`You can clock in from ${hm(early.toISOString())}.`, `Puedes registrar tu entrada desde las ${hm(early.toISOString())}.`) : wl("Saves the time and where you are. Only when you clock in and out.", "Se guarda la hora y dónde estás. Solo al entrar y al salir.")}</div>`;
    return `<section class="card${s.day === td && !s.canceled && s.status !== "offered" ? " focal" : ""}">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:8px"><h2 style="margin:0">${esc(s.job)}</h2>${start ? `<span class="chip c-mute">${esc(start)}${s.end_time ? "–" + esc(fTime(s.end_time)) : ""}</span>` : ""}</div>
      ${s.day !== td ? `<div class="small"><b>${esc(fDate(s.day, { weekday: "long", month: "short", day: "numeric" }))}</b></div>` : ""}
      ${shWork(s) ? `<div class="small">${esc(shWork(s))}</div>` : ""}
      ${s.address ? `<a class="small maplink" href="${esc(mapsQ(s.address))}" target="_blank" rel="noopener">${ic("pin", 16)} ${esc(s.address)}</a>` : ""}
      ${s.note ? `<div class="note">${esc(s.note)}</div>` : ""}
      ${state}
      ${tasks.length ? `<div class="plan"><b>${wl("My tasks", "Mis tareas")} · ${tasks.filter((x) => x.status === "done").length}/${tasks.length}</b>${taskRows(tasks, td, s.day <= td && !s.canceled)}</div>` : ""}
      ${work.length || need.length ? `<div class="plan"><b>${s.day === td ? wl("Today's plan", "Plan de hoy") : wl("Plan", "Plan")}</b>${work.map((i) => `<div class="pli${i.done ? " done" : ""}"><span class="box" aria-hidden="true">${i.done ? "✓" : ""}</span>${esc(planTitle(i))}${i.done ? `<span class="sr">${wl("done", "hecho")}</span>` : ""}</div>`).join("")}${need.length ? `<div class="small">${wl("Bring", "Traer")}: ${need.map((i) => esc(planTitle(i))).join(", ")}</div>` : ""}</div>` : ""}
    </section>`;
  }
  function wkDay() {
    const W = S.wk, td = W.today;
    const mine = (W.shifts || []).filter((s) => s.day === td && (WORKING.includes(s.status) || s.status === "offered" || s.status === "declined"));
    const next = (W.shifts || []).filter((s) => s.day > td && WORKING.includes(s.status) && !s.canceled)[0];
    // Still clocked in from yesterday (forgot to clock out): show it first so they can close it.
    const open = (W.shifts || []).filter((s) => s.day < td && isIn(s.punches));
    // Tasks still open that no card today shows (a job they're not on today).
    const shown = new Set(mine.flatMap((s) => shiftTasks(s, td).map((x) => x.id)));
    const loose = (W.tasks || []).filter((x) => !shown.has(x.id) && x.day <= td && x.status !== "done");
    return `${wkConfirmCards(true)}${open.map((s) => shiftCardOpen(s)).join("")}${loose.length ? `<section class="card crewp-tasks"><h2>${wl("Still open", "Pendientes")}</h2>${loose.map((x) => `<div class="small jtag">${esc(x.job)}</div>${taskRows([x], td, true)}`).join("")}</section>` : ""}${mine.length ? mine.map((s) => shiftCard(s, td)).join("") : `<section class="card"><b>${wl("No shift today", "Hoy no tienes turno")}</b>
        <span class="small">${next ? wl(`Next: ${fDate(next.day, { weekday: "long", month: "short", day: "numeric" })} · ${next.job} · ${fTime(next.start_time)}`, `Siguiente: ${fDate(next.day, { weekday: "long", month: "short", day: "numeric" })} · ${next.job} · ${fTime(next.start_time)}`) : wl("Nothing scheduled yet. Open shifts are on the Shifts tab.", "Nada agendado todavía. Los turnos abiertos están en Turnos.")}</span>
        <span class="small">${wl("You can clock in only on a day you're scheduled.", "Solo puedes registrar entrada en un día que tengas turno.")}</span></section>`}
      <button class="btn gold big" data-wk="ask">+ ${wl("Ask for something", "Pedir algo")}</button>`;
  }
  function shiftCardOpen(s) {
    return `<section class="card" style="border-color:var(--warn)"><b>${wl("Still clocked in", "Sigues registrado")} · ${esc(s.job)}</b><span class="small">${esc(fDate(s.day))} · ${wl("since", "desde")} ${esc(hm((s.punches.find((p) => p.kind === "in") || {}).at))}</span>
      <button class="btn red" data-wk="punch" data-kind="out" data-id="${s.id}">${wl("Clock out now", "Registrar salida ahora")}</button><span class="small">${wl("If you left earlier, clock out and ask for a fix with the real time.", "Si saliste antes, registra la salida y pide un arreglo con la hora real.")}</span></section>`;
  }
  function wkWeek() {
    const W = S.wk, td = W.today;
    const up = (W.shifts || []).filter((s) => s.day > td && (WORKING.includes(s.status) || s.status === "declined"));
    const wk0 = addDays(td, -((parseD(td).getDay() + 6) % 7)); // Monday
    const done = (W.shifts || []).filter((s) => s.day >= wk0 && s.day <= td && (s.punches || []).length);
    const tot = done.reduce((a, s) => a + punchHours(s.punches, s.day === td ? Date.now() : 0), 0);
    return `<h2 class="sh">${wl("Coming up", "Próximos turnos")}</h2>${up.length ? up.map((s) => shiftCard(s, td)).join("") : `<section class="card"><span class="muted">${wl("No shifts scheduled after today.", "No tienes turnos después de hoy.")}</span></section>`}
      <section class="card"><h2>${wl("My hours · this week", "Mis horas · esta semana")}</h2><div class="list">${done.map((s) => `<div class="kv2"><span>${esc(fDate(s.day))} · ${esc(s.job)}</span><span>${hrs1(punchHours(s.punches, s.day === td ? Date.now() : 0))} h${isIn(s.punches) ? ` (${wl("still in", "en curso")})` : ""}${(s.punches || []).some((p) => p.manual) ? ` · ${wl("fixed", "arreglado")}` : ""}</span></div>`).join("") || `<span class="muted">${wl("No hours yet this week.", "Sin horas esta semana.")}</span>`}
        ${done.length ? `<div class="kv2"><b>${wl("Total", "Total")}</b><b>${hrs1(tot)} h</b></div>` : ""}</div>
        <span class="small">${wl("Hours only, no pay rates. If something's wrong, ask for a fix.", "Solo horas, sin tarifas. Si algo está mal, pide un arreglo.")}</span>
        <button class="btn ghost" data-wk="ask" data-kind="question" data-pre="${esc(wl("Fix my hours: ", "Arreglar mis horas: "))}">${wl("Ask for a fix", "Pedir un arreglo")}</button></section>`;
  }
  function wkShifts() {
    const W = S.wk, td = W.today;
    const offered = (W.shifts || []).filter((s) => s.status === "offered" && !s.canceled && s.day >= td);
    const reqs = W.requests || [];
    const RS = { asked: ["c-mute", wl("Asked", "Pedido")], seen: ["c-info", wl("Seen", "Visto")], done: ["c-ok", "✓ " + wl("Done", "Listo")], no: ["c-err", wl("Not this time", "Esta vez no")] };
    const KIND = { material: wl("Material", "Material"), day_off: wl("Day off", "Día libre"), question: wl("Question", "Pregunta"), other: wl("Other", "Otro") };
    return `${offered.length ? `<h2 class="sh">${wl("Waiting for your answer", "Esperan tu respuesta")}</h2>${wkConfirmCards(false)}` : ""}
      <section class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${wl("Open shifts", "Turnos abiertos")}</h2><span class="chip c-mute">${(W.open || []).length}</span></div>
        <div class="list">${(W.open || []).map((s) => `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(fDate(s.day, { weekday: "short", month: "short", day: "numeric" }))} · ${esc(fTime(s.start_time))}${s.end_time ? "–" + esc(fTime(s.end_time)) : ""}</span><span class="small">${esc(s.job)}${shWork(s) ? " · " + esc(shWork(s)) : ""} · ${wl(`${s.left} left`, s.left === 1 ? "falta 1" : `faltan ${s.left}`)}</span>${s.note ? `<span class="small">${esc(s.note)}</span>` : ""}</div><button class="btn small primary" data-wk="claim" data-id="${s.id}">${wl("Take it", "Tomarlo")}</button></div>`).join("") || `<div class="empty">${wl("No open shifts right now.", "No hay turnos abiertos ahorita.")}</div>`}</div></section>
      <section class="card"><h2>${wl("I asked", "Pedí")}</h2><div class="list">${reqs.map((r) => `<div class="item" style="cursor:default;flex-direction:column;align-items:stretch;gap:2px"><div class="row" style="justify-content:space-between;gap:8px"><span class="ttl">${esc(KIND[r.kind] || r.kind)}${r.day ? " · " + esc(fDate(r.day)) : ""}</span><span class="chip ${RS[r.status][0]}">${esc(RS[r.status][1])}</span></div><span class="small">${esc(r.body)}</span>${r.reply ? `<span class="small"><b>${wl("Answer", "Respuesta")}:</b> ${esc(r.reply)}</span>` : ""}${r.status === "asked" ? `<button class="btn small ghost" style="align-self:flex-start" data-wk="takeback" data-id="${r.id}">${wl("Take it back", "Retirar")}</button>` : ""}</div>`).join("") || `<div class="empty">${wl("Nothing asked yet.", "Nada pedido todavía.")}</div>`}</div>
        <button class="btn gold" data-wk="ask">+ ${wl("Ask for something", "Pedir algo")}</button></section>`;
  }
  // Location only at the tap, never in the background.
  function hereNow() {
    return new Promise((res) => {
      if (!navigator.geolocation) return res(null);
      let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
      setTimeout(() => fin(null), 15000);
      navigator.geolocation.getCurrentPosition((p) => fin({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }), () => fin(null), { enableHighAccuracy: true, timeout: 14000, maximumAge: 30000 });
    });
  }
  const PUNCH_ERR = () => ({ not_scheduled: wl("You're not scheduled on this shift.", "No estás agendado en este turno."), not_today: wl("You can clock in only on the shift's day.", "Solo puedes registrar entrada el día del turno."), too_early: wl("It's too early to clock in.", "Todavía es temprano para registrar entrada."), already_in: wl("You're already clocked in.", "Ya registraste tu entrada."), not_in: wl("You're not clocked in.", "No has registrado entrada."), canceled: wl("This shift was canceled.", "Este turno se canceló."), too_late: wl("Too long since you clocked in. Ask for a fix.", "Pasó mucho tiempo desde tu entrada. Pide un arreglo."), no_shift: wl("That shift isn't there anymore.", "Ese turno ya no está."), not_worker: wl("You're not on the crew list.", "No estás en la lista del equipo.") });
  async function wkPunch(btn) {
    if (!navigator.onLine) { toast(wl("No internet. Try again when you have signal.", "Sin internet. Intenta otra vez cuando tengas señal.")); return; }
    const kind = btn.dataset.kind, old = btn.textContent; btn.disabled = true; btn.textContent = wl("Getting your location…", "Buscando tu ubicación…");
    const g = await hereNow();
    btn.textContent = "…";
    const r = await sb.rpc("worker_punch", { p_shift: btn.dataset.id, p_kind: kind, p_lat: g ? g.lat : null, p_lng: g ? g.lng : null, p_acc: g ? g.acc : null });
    if (r.error || !r.data || !r.data.ok) { btn.disabled = false; btn.textContent = old; toast((r.data && PUNCH_ERR()[r.data.code]) || (r.error && r.error.message) || t("not_saved")); return; }
    const at = hm(new Date().toISOString());
    toast(kind === "in" ? (r.data.no_location ? wl(`Clocked in ${at}, without location.`, `Entrada ${at}, sin ubicación.`) : r.data.away ? wl(`Clocked in ${at}. You look away from the job; the office will see it.`, `Entrada ${at}. Parece que estás lejos de la obra; la oficina lo verá.`) : wl(`Clocked in ${at}`, `Entrada registrada ${at}`))
      : wl(`Clocked out ${at} · ${hrs1(r.data.hours)} h`, `Salida registrada ${at} · ${hrs1(r.data.hours)} h`));
    await loadWorker();
  }
  function wkAct(a, el) {
    switch (a) {
      case "settings": modalWkSettings(); break;
      case "punch": wkPunch(el); break;
      case "claim": (async () => { el.disabled = true; const r = await sb.rpc("worker_claim", { p_shift: el.dataset.id }); toast(r.data === "ok" ? wl("It's yours. It's on your schedule.", "Es tuyo. Ya está en tu agenda.") : r.data === "full" ? wl("Someone already took it.", "Alguien ya lo tomó.") : t("not_saved")); await loadWorker(); })(); break;
      case "decline": (async () => { el.disabled = true; const r = await sb.rpc("worker_decline", { p_shift: el.dataset.id }); toast(r.data === "ok" ? wl("Got it. The office will see you can't make it.", "Entendido. La oficina verá que no puedes.") : t("not_saved")); await loadWorker(); })(); break;
      case "takeback": (async () => { const r = await sb.rpc("worker_take_back", { p_req: el.dataset.id }); toast(r.data === "ok" ? wl("Taken back", "Retirado") : t("not_saved")); await loadWorker(); })(); break;
      case "ask": modalWkAsk(el.dataset.kind, el.dataset.pre); break;
      case "ans": (async () => { el.disabled = true; const yes = el.dataset.yes === "1"; const r = await sb.rpc("worker_answer", { p_shift: el.dataset.id, p_yes: yes }); if (r.error && /worker_answer/.test(r.error.message || "")) { const r2 = await sb.rpc(yes ? "worker_claim" : "worker_decline", { p_shift: el.dataset.id }); if (r2.data !== "ok") toast(t("not_saved")); } else if (r.data !== "ok") toast(r.data === "clocked_in" ? wl("You already clocked in that day.", "Ya registraste entrada ese día.") : t("not_saved")); else toast(yes ? wl("Confirmed ✓", "Confirmado ✓") : wl("Got it. The office will see you can't work that day.", "Entendido. La oficina verá que no puedes ese día.")); await loadWorker(); })(); break;
      case "ansall": (async () => { el.disabled = true; const ids = el.dataset.ids.split(","); let bad = 0; for (const id of ids) { const r = await sb.rpc("worker_answer", { p_shift: id, p_yes: true }); if (r.data !== "ok") bad++; } toast(bad ? t("not_saved") : wl("Confirmed ✓ The office sees it.", "Confirmado ✓ La oficina ya lo ve.")); await loadWorker(); })(); break;
      case "anssome": modalWkSomeDays(el.dataset.ids.split(",")); break;
      case "task": (async () => { el.disabled = true; const r = await sb.rpc("worker_task_mark", { p_task: el.dataset.id, p_status: el.dataset.to, p_note: null }); if (r.data !== "ok") toast(t("not_saved")); else if (el.dataset.to === "done") toast(wl("Done ✓", "Hecho ✓")); await loadWorker(); })(); break;
      case "stuck": modalWkStuck(el.dataset.id); break;
      case "avday": { const d = el.dataset.d, sel = S.avSel || {}; S.avSel = !sel.a || sel.b ? { a: d, b: null } : d < sel.a ? { a: d, b: sel.a } : { a: sel.a, b: d }; renderCrew(); break; }
      case "avmonth": S.avMonth = el.dataset.m; renderCrew(); break;
      case "avclear": S.avSel = null; renderCrew(); break;
      case "avset": wkSetDays(el); break;
      case "avrange": S.avSel = { a: el.dataset.a, b: el.dataset.b === el.dataset.a ? null : el.dataset.b }; S.avMonth = el.dataset.a.slice(0, 8) + "01"; renderCrew(); window.scrollTo(0, 0); break;
    }
  }
  // ---- Availability (2026-12-28, Marc: "block off time… an easy tap style like hotel bookings")
  const avMap = () => Object.fromEntries((S.wkAv || []).map((x) => [x.day, x]));
  // Consecutive days with the same mark and note, as ranges.
  function avRanges(list) {
    const out = [];
    (list || []).slice().sort((a, b) => a.day.localeCompare(b.day)).forEach((x) => { const l = out[out.length - 1]; if (l && l.mark === x.mark && (l.note || "") === (x.note || "") && addDays(l.b, 1) === x.day) l.b = x.day; else out.push({ a: x.day, b: x.day, mark: x.mark, note: x.note }); });
    return out;
  }
  const fRange = (a, b) => a === b ? fDate(a, { weekday: "short", month: "short", day: "numeric" }) : `${fDate(a, { month: "short", day: "numeric" })} – ${fDate(b, { month: "short", day: "numeric" })}`;
  const nDays = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5) + 1;
  function wkAvail() {
    const W = S.wk || {}, td = W.today || today();
    if (S.wkAvMissing && !S.wkAv) return `<section class="card"><span class="muted">${wl("Availability isn't turned on yet. Ask the office.", "La disponibilidad todavía no está activada. Avísale a la oficina.")}</span></section>`;
    const m0 = S.avMonth || td.slice(0, 8) + "01", first = parseD(m0), mk = avMap();
    const shiftDays = new Set((W.shifts || []).filter((x) => WORKING.includes(x.status) && !x.canceled).map((x) => x.day));
    const sel = S.avSel || {}, a = sel.a, b = sel.b || sel.a;
    const prev = new Date(first); prev.setMonth(prev.getMonth() - 1); const next = new Date(first); next.setMonth(next.getMonth() + 1);
    const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const canPrev = iso(prev) >= td.slice(0, 8) + "01";
    const start = new Date(first); start.setDate(1 - first.getDay());
    const cells = []; for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d); }
    const weeks = cells[35].getMonth() !== first.getMonth() ? 5 : 6;
    const dows = [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = new Date(2026, 0, 4 + i); return d.toLocaleDateString(locale(), { weekday: "narrow" }); });
    const grid = cells.slice(0, weeks * 7).map((d) => {
      const k = iso(d), inM = d.getMonth() === first.getMonth(), past = k < td, x = mk[k], insel = a && k >= a && k <= b;
      const lbl = [fDate(k, { weekday: "long", month: "long", day: "numeric" }), x ? (x.mark === "off" ? wl("can't work", "no puedo") : wl("available", "disponible")) : "", shiftDays.has(k) ? wl("you have a shift", "tienes turno") : ""].filter(Boolean).join(", ");
      return `<button class="avd${inM ? "" : " out"}${x ? " " + x.mark : ""}${k === td ? " today" : ""}${insel ? " sel" : ""}${k === a ? " sa" : ""}${k === b ? " sb" : ""}" data-wk="avday" data-d="${k}" ${past ? "disabled" : ""} aria-label="${esc(lbl)}" aria-pressed="${!!insel}"><span>${d.getDate()}</span><i aria-hidden="true">${x ? (x.mark === "off" ? "✕" : "✓") : shiftDays.has(k) ? "•" : ""}</i></button>`;
    }).join("");
    const clash = a ? [...shiftDays].filter((k) => k >= a && k <= b).sort() : [];
    const ranges = avRanges(S.wkAv);
    return `<section class="card">
      <div class="row avhead" style="justify-content:space-between;align-items:center"><button class="iconbtn" data-wk="avmonth" data-m="${iso(prev)}" ${canPrev ? "" : "disabled"} aria-label="${wl("Previous month", "Mes anterior")}">${ic("back", 22, 2)}</button>
        <h2 style="margin:0;text-align:center">${esc((() => { const x = first.toLocaleDateString(locale(), { month: "long", year: "numeric" }); return x.charAt(0).toUpperCase() + x.slice(1); })())}</h2>
        <button class="iconbtn" data-wk="avmonth" data-m="${iso(next)}" aria-label="${wl("Next month", "Mes siguiente")}">${ic("chev", 22, 2)}</button></div>
      <div class="avgrid" role="group" aria-label="${wl("Calendar", "Calendario")}">${dows.map((x) => `<span class="dow">${esc(x)}</span>`).join("")}${grid}</div>
      <div class="avkey small"><span><i class="k off">✕</i> ${wl("Can't work", "No puedo")}</span><span><i class="k open">✓</i> ${wl("Available", "Disponible")}</span><span><i class="k">•</i> ${wl("Shift", "Turno")}</span></div>
    </section>
    ${a ? `<section class="card focal avbar"><b>${esc(fRange(a, b))} · ${nDays(a, b)} ${nDays(a, b) === 1 ? wl("day", "día") : wl("days", "días")}</b>
      ${!sel.b ? `<span class="small">${wl("Tap another day to pick a range, or mark just this day.", "Toca otro día para escoger varios, o marca solo este día.")}</span>` : ""}
      ${clash.length ? `<div class="note">${wl(`You have a shift on ${clash.map((k) => fDate(k)).join(", ")}. Marking it doesn't cancel the shift; ask the office.`, `Tienes turno el ${clash.map((k) => fDate(k)).join(", ")}. Marcarlo no cancela el turno; avísale a la oficina.`)}</div>` : ""}
      <input class="in" id="avNote" maxlength="200" placeholder="${esc(wl("Why (optional): family trip", "Por qué (opcional): viaje familiar"))}">
      <div class="row" style="gap:8px"><button class="btn red grow" data-wk="avset" data-mark="off">✕ ${wl("Can't work", "No puedo")}</button><button class="btn primary grow" data-wk="avset" data-mark="open">✓ ${wl("Available", "Disponible")}</button></div>
      <div class="row" style="gap:8px"><button class="btn ghost grow" data-wk="avset" data-mark="none">${wl("Clear these days", "Borrar estos días")}</button><button class="btn ghost grow" data-wk="avclear">${wl("Cancel", "Cancelar")}</button></div></section>`
      : `<div class="small" style="text-align:center">${wl("Tap the first day, then the last day. Days you don't mark are normal work days.", "Toca el primer día y luego el último. Los días sin marcar son días normales.")}</div>`}
    <section class="card"><h2>${wl("Coming up", "Próximos")}</h2><div class="list">${ranges.map((r) => `<button class="item" data-wk="avrange" data-a="${r.a}" data-b="${r.b}"><div class="grow"><span class="ttl">${esc(fRange(r.a, r.b))}</span>${r.note ? `<span class="small">${esc(r.note)}</span>` : ""}</div><span class="chip ${r.mark === "off" ? "c-err" : "c-ok"}">${r.mark === "off" ? "✕ " + wl("Can't work", "No puedo") : "✓ " + wl("Available", "Disponible")}</span></button>`).join("") || `<div class="empty">${wl("Nothing marked. The office plans you on normal work days.", "Nada marcado. La oficina te agenda en días normales.")}</div>`}</div>
      <span class="small">${wl("The office sees this when they schedule shifts.", "La oficina lo ve cuando agenda turnos.")}</span></section>`;
  }
  async function wkSetDays(btn) {
    const sel = S.avSel || {}; if (!sel.a) return;
    const note = (document.getElementById("avNote") || {}).value || "";
    btn.disabled = true;
    const r = await sb.rpc("worker_set_days", { p_from: sel.a, p_to: sel.b || sel.a, p_mark: btn.dataset.mark, p_note: note.trim() || null });
    if (r.data !== "ok") { btn.disabled = false; toast(r.data === "too_long" ? wl("Pick up to a year at a time.", "Escoge hasta un año a la vez.") : t("not_saved")); return; }
    toast(btn.dataset.mark === "off" ? wl("Marked: can't work", "Marcado: no puedo") : btn.dataset.mark === "open" ? wl("Marked: available", "Marcado: disponible") : wl("Cleared", "Borrado"));
    S.avSel = null; await loadWorker();
  }
  // New work to confirm: a work's days grouped into one card. "Confirmo los N días" or pick the days they can't work.
  function wkConfirmCards(compact) {
    const W = S.wk || {}, td = W.today || today();
    const off = (W.shifts || []).filter((s) => s.status === "offered" && !s.canceled && s.day >= td);
    if (!off.length) return "";
    const groups = {};
    off.forEach((s) => { const k = s.activity_id || s.project_id + "|" + (s.work || ""); (groups[k] = groups[k] || []).push(s); });
    return Object.values(groups).map((g) => {
      const all = (W.shifts || []).filter((s) => (s.activity_id ? s.activity_id === g[0].activity_id : s.project_id === g[0].project_id && s.work === g[0].work) && s.day >= td && !s.canceled).sort((a, b) => a.day.localeCompare(b.day));
      const ids = g.map((s) => s.id).join(","), n = g.length;
      const st = (s) => s.status === "offered" ? `<span class="chip c-mute">${wl("Waiting", "Esperando")}</span>` : s.status === "declined" ? `<span class="chip c-err">✕ ${wl("Can't", "No puedo")}</span>` : `<span class="chip c-ok">✓</span>`;
      return `<section class="card confirmcard"><div class="lab">${wl("New work · please confirm", "Trabajo nuevo · confirma")}</div><h2 style="margin:0">${esc(shWork(g[0]) || g[0].job)}</h2>
        <span class="small">${esc(g[0].job)}${g[0].address ? " · " + esc(g[0].address) : ""}</span>
        <div class="list">${all.map((s) => `<div class="kv2"><span><b>${esc(fDate(s.day, { weekday: "short", month: "short", day: "numeric" }))}</b> · ${esc(fTime(s.start_time))}${s.end_time ? "–" + esc(fTime(s.end_time)) : ""}</span>${st(s)}</div>`).join("")}</div>
        <button class="btn grn big" data-wk="ansall" data-ids="${ids}">${n === 1 ? wl("I'll be there", "Ahí estaré") : wl(`I can work all ${n} days`, `Confirmo los ${n} días`)}</button>
        <button class="btn ghost" data-wk="anssome" data-ids="${all.map((s) => s.id).join(",")}">${n === 1 ? wl("I can't work this day", "No puedo ese día") : wl("I can't work some days", "No puedo algunos días")}</button>
        ${compact ? "" : `<span class="small">${wl("If something changes, come back and change your answer. The office sees it right away.", "Si cambias de idea, regresa y cambia tu respuesta. La oficina lo ve al instante.")}</span>`}</section>`;
    }).join("");
  }
  function modalWkSomeDays(ids) {
    const W = S.wk || {}, list = ids.map((id) => (W.shifts || []).find((s) => s.id === id)).filter(Boolean);
    const pick = {}; list.forEach((s) => (pick[s.id] = s.status === "declined" ? "0" : "1"));
    openModal(wl("Which days can you work?", "¿Qué días puedes trabajar?"), `<div class="list">${list.map((s) => `<div class="item" style="cursor:default;gap:8px"><div class="grow"><span class="ttl">${esc(fDate(s.day, { weekday: "long", month: "short", day: "numeric" }))}</span><span class="small">${esc(fTime(s.start_time))}${s.end_time ? "–" + esc(fTime(s.end_time)) : ""}</span></div>
        <div class="seg" role="group" data-s="${s.id}"><button data-v="1" aria-pressed="${pick[s.id] === "1"}">${wl("Yes", "Sí")}</button><button data-v="0" aria-pressed="${pick[s.id] === "0"}">${wl("Can't", "No puedo")}</button></div></div>`).join("")}</div>
      <button class="btn primary" id="sdSave">${wl("Send my answers", "Mandar mis respuestas")}</button>`, (m) => {
      m.querySelectorAll(".seg[data-s]").forEach((g) => g.querySelectorAll("button").forEach((b) => (b.onclick = () => { pick[g.dataset.s] = b.dataset.v; g.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); })));
      m.querySelector("#sdSave").onclick = async (e) => {
        e.target.disabled = true; let bad = 0;
        for (const s of list) { const want = pick[s.id] === "1"; if ((want && ["accepted", "assigned", "claimed"].includes(s.status)) || (!want && s.status === "declined")) continue; const r = await sb.rpc("worker_answer", { p_shift: s.id, p_yes: want }); if (r.data !== "ok") bad++; }
        closeModal(true); toast(bad ? t("not_saved") : wl("Sent. The office sees your answers.", "Enviado. La oficina ve tus respuestas.")); await loadWorker();
      };
    });
  }
  function modalWkStuck(id) {
    const x = ((S.wk && S.wk.tasks) || []).find((y) => y.id === id) || {};
    openModal(wl("Stuck on a task", "Atorado en una tarea"), `<b>${esc(planTitle(x))}</b>
      <label class="f">${wl("What's in the way?", "¿Qué te detiene?")}<textarea class="in grow" id="stN" rows="2" maxlength="300" placeholder="${esc(wl("Ran out of screws", "Se acabaron los tornillos"))}">${esc(x.worker_note || "")}</textarea></label>
      <div class="small">${wl("The office sees it right away.", "La oficina lo ve de inmediato.")}</div>
      <button class="btn primary" id="stSave">${wl("Send", "Mandar")}</button>${x.status === "stuck" ? `<button class="btn ghost" id="stOpen">${wl("Not stuck anymore", "Ya no estoy atorado")}</button>` : ""}`, (m) => {
      const go2 = async (btn, st, note) => { btn.disabled = true; const r = await sb.rpc("worker_task_mark", { p_task: id, p_status: st, p_note: note }); if (r.data !== "ok") { btn.disabled = false; toast(t("not_saved")); return; } closeModal(true); await loadWorker(); };
      m.querySelector("#stSave").onclick = (e) => { if (!val(m, "stN")) { toast(wl("Write what's in the way.", "Escribe qué te detiene.")); return; } go2(e.target, "stuck", val(m, "stN")); };
      const o = m.querySelector("#stOpen"); if (o) o.onclick = (e) => go2(e.target, "open", null);
    });
  }
  function modalWkAsk(kind0, pre) {
    const W = S.wk || {}, td = W.today || today();
    const jobs = W.jobs || [];
    const todayJob = ((W.shifts || []).find((s) => s.day === td && WORKING.includes(s.status)) || {}).project_id;
    const K = [["material", wl("Material or tool", "Material o herramienta")], ["day_off", wl("Day off", "Día libre")], ["question", wl("Question", "Pregunta")], ["other", wl("Other", "Otro")]];
    openModal(wl("Ask for something", "Pedir algo"), `<div class="seg wrap" role="group" aria-label="${wl("What kind", "Qué tipo")}">${K.map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === (kind0 || "material")}">${esc(l)}</button>`).join("")}</div>
      <label class="f">${wl("What do you need?", "¿Qué necesitas?")}<textarea class="in grow" id="wkBody" rows="3" maxlength="500" placeholder="${esc(wl("2 boxes of deck screws for Thursday", "2 cajas de tornillos para terraza para el jueves"))}">${esc(pre || "")}</textarea></label>
      <label class="f">${wl("For a day (optional)", "Para un día (opcional)")}<input class="in" id="wkDay" type="date" min="${esc(td)}"></label>
      ${jobs.length ? `<label class="f">${wl("Job", "Obra")}<select class="in" id="wkJob"><option value="">${wl("Not about one job", "No es de una obra")}</option>${jobs.map((j) => `<option value="${esc(j.id)}" ${j.id === todayJob ? "selected" : ""}>${esc(j.name)}</option>`).join("")}</select></label>` : ""}
      <div class="small">${wl("The office sees it right away. Their answer shows on the Shifts tab.", "La oficina lo ve de inmediato. La respuesta sale en Turnos.")}</div>
      <button class="btn primary" id="wkSend">${wl("Send", "Mandar")}</button>`, (m) => {
      let kind = kind0 || "material";
      m.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { kind = b.dataset.k; m.querySelectorAll("[data-k]").forEach((x) => x.setAttribute("aria-pressed", x === b)); }));
      m.querySelector("#wkSend").onclick = async (e) => {
        const body = val(m, "wkBody"); if (!body) { toast(wl("Write what you need.", "Escribe lo que necesitas.")); return; }
        e.target.disabled = true;
        const r = await sb.rpc("worker_ask", { p_kind: kind, p_body: body, p_day: val(m, "wkDay") || null, p_project: (m.querySelector("#wkJob") || {}).value || null });
        if (r.data !== "ok") { e.target.disabled = false; toast(t("not_saved")); return; }
        closeModal(true); toast(wl("Sent to the office", "Enviado a la oficina")); S.wkTab = "shifts"; await loadWorker();
      };
    });
  }
  function modalWkSettings() {
    openModal(t("settings"), `<div class="f" style="font-size:13px;font-weight:600">${t("language")}</div>
      <div class="seg" role="group" aria-label="${esc(t("language"))}" style="align-self:flex-start"><button data-l="en" aria-pressed="${L() === "en"}">English</button><button data-l="es-MX-SON" aria-pressed="${L() !== "en"}">Español</button></div>
      <div class="small">${wl("Your location is saved only when you tap Clock in or Clock out. Never in the background.", "Tu ubicación se guarda solo cuando tocas Registrar entrada o Registrar salida. Nunca en segundo plano.")}</div>
      <a class="btn ghost" href="/guides/add-to-home-screen-${L() === "en" ? "en" : "es"}.pdf" target="_blank" rel="noopener" style="text-decoration:none;display:flex;align-items:center;justify-content:center">${wl("Home screen guide", "Guía para la pantalla de inicio")}</a>
      ${(S.jobs || []).length ? `<button class="btn ghost" id="toJobs">${wl("Back to my jobs", "Volver a mis obras")}</button>` : ""}
      <div class="small">${esc(S.email)} · ${wl("Crew", "Equipo")}</div>
      <button class="btn ghost" id="out" style="color:var(--err);border-color:var(--err)">${t("sign_out")}</button>`, (m) => {
      m.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { S.lang = b.dataset.l; LS.set("ra-lang", S.lang); LS.set("ra-lang-set", true); document.documentElement.lang = L() === "en" ? "en" : "es"; closeModal(true); renderCrew(); }));
      const tj = m.querySelector("#toJobs"); if (tj) tj.onclick = () => { closeModal(true); S.view = "job"; if (multi()) openCompany(""); else openJob(S.jobs[0].project_id); };
      m.querySelector("#out").onclick = async () => { await sb.auth.signOut(); localStorage.clear(); location.reload(); };
    });
  }

  // ---- Marc, John and the office: All jobs > Crew
  S.cr = null; S.crDay = null;
  const crewBoss = () => S.co === "owner" || S.co === "office";
  const crJobs = () => (S.jobs || []).filter((j) => (S.co === "owner" || !j.is_pilot) && (j.status || "active") !== "done");
  async function loadCrewAdmin() {
    if (!crewBoss()) return;
    const from = addDays(today(), -14), to = addDays(today(), 30);
    const [w, sh, rq] = await Promise.all([
      sb.from("workers").select("*").order("name"),
      sb.from("shifts").select("*").gte("day", from).lte("day", to).is("archived_at", null),
      sb.from("worker_requests").select("*").is("archived_at", null).order("created_at", { ascending: false }).limit(200),
    ]);
    if (w.error && /relation|does not exist|schema cache/i.test(w.error.message || "")) { S.cr = { missing: true }; if (S.view === "company") renderCompany(); return; }
    const ids = (sh.data || []).map((s) => s.id);
    const [pp, pu, acts, geo, tk, wd, di] = await Promise.all([
      ids.length ? sb.from("shift_people").select("*").in("shift_id", ids) : Promise.resolve({ data: [] }),
      ids.length ? sb.from("time_punches").select("*").in("shift_id", ids).order("at") : Promise.resolve({ data: [] }),
      sb.from("activities").select("id,project_id,title,start_date,end_date,status,archived_at").in("project_id", crJobs().map((j) => j.project_id)),
      sb.from("projects").select("id,geo").in("id", crJobs().map((j) => j.project_id)),
      sb.from("worker_tasks").select("*").gte("day", from).is("archived_at", null),
      sb.from("worker_days").select("worker_id,day,mark,note").gte("day", addDays(today(), -1)).neq("mark", "none"),
      sb.from("day_items").select("id,project_id,day,kind,title,status,archived_at").in("project_id", crJobs().map((j) => j.project_id)).gte("day", addDays(today(), -1)).eq("kind", "work"),
    ]);
    S.cr = { workers: w.data || [], shifts: sh.data || [], people: pp.data || [], punches: (pu.data || []).slice().sort((a, b) => String(a.at).localeCompare(String(b.at))), requests: rq.data || [], acts: (acts.data || []).filter((a) => !a.archived_at), geo: Object.fromEntries((geo.data || []).map((g) => [g.id, g.geo])), tasks: tk.error ? [] : tk.data || [], plan: (di.data || []).filter((x) => !x.archived_at), days: wd.error ? [] : wd.data || [], at: Date.now() };
    if (S.view === "company") renderCompany();
  }
  const crWorker = (id) => ((S.cr && S.cr.workers) || []).find((w) => w.id === id) || { name: "?" };
  const crJob = (pid) => (S.jobs || []).find((j) => j.project_id === pid) || { name: "" };
  const crAct = (id) => ((S.cr && S.cr.acts) || []).find((a) => a.id === id);
  const crMark = (wid, day) => ((S.cr && S.cr.days) || []).find((x) => x.worker_id === wid && x.day === day);
  function crNextOff(wid) {
    const list = ((S.cr && S.cr.days) || []).filter((x) => x.worker_id === wid && x.mark === "off" && x.day >= today()).map((x) => x.day).sort();
    if (!list.length) return ""; let b = list[0]; for (const d of list.slice(1)) { if (d === addDays(b, 1)) b = d; else break; }
    return list[0] === b ? fDate(b) : `${fDate(list[0])} – ${fDate(b)}`;
  }
  const crAvChip = (wid, day) => { const m = crMark(wid, day), en = L() === "en"; return !m ? "" : m.mark === "off" ? `<span class="chip c-err">✕ ${en ? "Can't work" : "No puede"}${m.note ? " · " + esc(m.note) : ""}</span>` : `<span class="chip c-ok">✓ ${en ? "Available" : "Disponible"}</span>`; };
  const crPunches = (sid, wid) => S.cr.punches.filter((p) => p.shift_id === sid && p.worker_id === wid);
  function crPersonState(sp, s) {
    const ps = crPunches(s.id, sp.worker_id), l = lastPunch(ps), en = L() === "en";
    if (sp.status === "offered") return ["c-info", en ? "Offered · waiting" : "Ofrecido · esperando"];
    if (sp.status === "declined") return ["c-err", en ? "Can't make it" : "No puede"];
    if (sp.status === "removed") return ["c-mute", en ? "Taken off" : "Quitado"];
    if (!l) return s.day < today() ? ["c-warn", en ? "No clock-in" : "Sin entrada"] : ["c-mute", en ? "Not in yet" : "No ha llegado"];
    const away = ps.some((p) => p.away);
    if (l.kind === "in") return [away ? "c-warn" : "c-ok", (away ? (en ? "Away from the job · " : "Lejos de la obra · ") : "✓ ") + hm((ps.find((p) => p.kind === "in") || l).at)];
    return [away ? "c-warn" : "c-ok", `${en ? "Out" : "Salió"} ${hm(l.at)} · ${hrs1(punchHours(ps))} h${away ? (en ? " · was away" : " · estuvo lejos") : ""}`];
  }
  function crewCard() {
    if (!crewBoss() || !S.cr) return "";
    if (S.cr.missing) return S.co === "owner" ? `<button class="card crewcard" data-act="co-go" data-to="crew" style="text-align:left"><span class="row" style="justify-content:space-between;width:100%"><b>${L() === "en" ? "Crew portal" : "Portal del equipo"}</b>${ic("chev", 18, 2)}</span><span class="small">${L() === "en" ? "Ready once its database change runs" : "Listo cuando se corra su cambio en la base de datos"}</span></button>` : "";
    const en = L() === "en", td = today();
    const sh = S.cr.shifts.filter((s) => s.day === td && s.status === "open");
    const on = sh.flatMap((s) => S.cr.people.filter((p) => p.shift_id === s.id && WORKING.includes(p.status)).map((p) => ({ p, s })));
    const inN = on.filter(({ p, s }) => isIn(crPunches(s.id, p.worker_id))).length;
    const away = on.filter(({ p, s }) => crPunches(s.id, p.worker_id).some((x) => x.away)).length;
    const rq = S.cr.requests.filter((r) => r.status === "asked").length;
    return `<button class="card crewcard" data-act="co-go" data-to="crew" style="text-align:left"><span class="row" style="justify-content:space-between;width:100%"><b>${en ? "Crew today" : "Equipo hoy"}</b>${ic("chev", 18, 2)}</span>
      <span class="small">${on.length ? (en ? `${inN} of ${on.length} clocked in` : `${inN} de ${on.length} registrados`) : (en ? "No shifts today" : "Sin turnos hoy")}${away ? ` · <span class="chip c-warn">${away} ${en ? "away from the job" : "lejos de la obra"}</span>` : ""}${rq ? ` · ${rq} ${en ? (rq === 1 ? "request" : "requests") : (rq === 1 ? "pedido" : "pedidos")}` : ""}</span></button>`;
  }
  function coCrew() {
    const en = L() === "en";
    if (!S.cr) { loadCrewAdmin(); return `<section class="card skel" aria-busy="true"><span class="sk"></span><span class="sk"></span></section>`; }
    if (S.cr.missing) return `<section class="card"><b>${en ? "The crew portal needs one database change first" : "Falta un cambio en la base de datos"}</b><span class="small">${en ? "Back up, then run supabase/changes/2026-12-28-crew-portal.sql in Supabase > SQL Editor." : "Respalda y luego corre el cambio del portal del equipo."}</span></section>`;
    const td = today(), d = S.crDay || td;
    const days = [-1, 0, 1, 2, 3, 4, 5, 6].map((n) => addDays(td, n));
    const sh = S.cr.shifts.filter((s) => s.day === d).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
    const rows = sh.filter((s) => s.status === "open").flatMap((s) => S.cr.people.filter((p) => p.shift_id === s.id && p.status !== "removed").map((p) => ({ p, s })));
    const reqs = S.cr.requests.filter((r) => r.status === "asked" || r.status === "seen");
    const KIND = { material: en ? "Material" : "Material", day_off: en ? "Day off" : "Día libre", question: en ? "Question" : "Pregunta", other: en ? "Other" : "Otro" };
    const noSpot = crJobs().filter((j) => !S.cr.geo[j.project_id]);
    const active = S.cr.workers.filter((w) => w.status === "active");
    return `<div class="daystrip" role="group" aria-label="${en ? "Pick a day" : "Escoge un día"}">${days.map((x) => { const n = S.cr.shifts.filter((s) => s.day === x && s.status === "open").length; return `<button class="dsd${x === d ? " on" : ""}" data-act="cr-day" data-d="${x}" aria-pressed="${x === d}"><span>${esc(fDate(x, { weekday: "short" }))}</span><b>${esc(fDate(x, { day: "numeric" }))}</b><span class="small">${n ? n + (en ? (n === 1 ? " shift" : " shifts") : (n === 1 ? " turno" : " turnos")) : "—"}</span></button>`; }).join("")}</div>
      <section class="card focal"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${d === td ? (en ? "Who's on site" : "Quién está en la obra") : (en ? "Who's working" : "Quién trabaja")} · ${esc(fDate(d))}</h2><span class="chip c-mute">${rows.filter(({ p }) => WORKING.includes(p.status)).length}</span></div>
        <div class="list">${rows.map(({ p, s }) => { const st = crPersonState(p, s); return `<button class="item" data-act="cr-person" data-s="${s.id}" data-w="${p.worker_id}"><div class="grow"><span class="ttl">${esc(crWorker(p.worker_id).name)}</span><span class="small">${esc(crJob(s.project_id).name)} · ${esc(fTime(s.start_time))}${(crMark(p.worker_id, s.day) || {}).mark === "off" ? ` · ⚠ ${en ? "marked this day off" : "marcó este día libre"}` : ""}</span></div><span class="chip ${st[0]}">${esc(st[1])}</span></button>`; }).join("") || `<div class="empty">${en ? "Nobody scheduled this day." : "Nadie agendado este día."}</div>`}</div></section>
      ${reqs.length ? `<section class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${en ? "Requests" : "Pedidos"}</h2><span class="chip c-warn">${reqs.length}</span></div><div class="list">${reqs.map((r) => `<button class="item" data-act="cr-req" data-id="${r.id}"><div class="grow"><span class="ttl">${esc(crWorker(r.worker_id).name)} · ${esc(KIND[r.kind])}${r.day ? " · " + esc(fDate(r.day)) : ""}</span><span class="small">${esc(r.body)}</span>${r.project_id ? `<span class="small jtag">${esc(crJob(r.project_id).name)}</span>` : ""}</div><span class="chip ${r.status === "seen" ? "c-info" : "c-warn"}">${r.status === "seen" ? (en ? "Seen" : "Visto") : (en ? "Answer" : "Responder")}</span></button>`).join("")}</div></section>` : ""}
      ${crTasksCard(d)}
      <section class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${en ? "Shifts" : "Turnos"} · ${esc(fDate(d))}</h2></div>
        <div class="list">${sh.map((s) => { const ppl = S.cr.people.filter((p) => p.shift_id === s.id && WORKING.includes(p.status)); const off = S.cr.people.filter((p) => p.shift_id === s.id && p.status === "offered").length; const a = crAct(s.activity_id);
          return `<button class="item" data-act="cr-shift" data-id="${s.id}"><div class="grow"><span class="ttl">${esc(crJob(s.project_id).name)} · ${esc(fTime(s.start_time))}${s.end_time ? "–" + esc(fTime(s.end_time)) : ""}</span><span class="small">${a ? esc(a.title) + " · " : ""}${ppl.map((p) => esc(crWorker(p.worker_id).name.split(" ")[0])).join(", ") || (en ? "Nobody yet" : "Nadie todavía")} · ${ppl.length}/${s.spots}${off ? ` · ${off} ${en ? "offered" : "ofrecido"}` : ""}${(() => { const tk = S.cr.tasks.filter((x) => x.project_id === s.project_id && x.day === s.day); return tk.length ? ` · ${en ? "tasks" : "tareas"} ${tk.filter((x) => x.status === "done").length}/${tk.length}` : ""; })()}${ppl.filter((p) => (crMark(p.worker_id, s.day) || {}).mark === "off").map((p) => `<span class="small warnline">⚠ ${esc(crWorker(p.worker_id).name.split(" ")[0])} ${en ? "marked this day off" : "marcó este día libre"}</span>`).join("")}</span></div>${s.status === "canceled" ? `<span class="chip c-err">${en ? "Canceled" : "Cancelado"}</span>` : s.open_to_all && ppl.length < s.spots ? `<span class="chip c-info">${en ? "Open" : "Abierto"}</span>` : ""}</button>`; }).join("") || `<div class="empty">${en ? "No shifts this day." : "Sin turnos este día."}</div>`}</div>
        <div class="row" style="gap:8px"><button class="btn primary grow" data-act="cr-shift" data-d="${d}">+ ${en ? "Post a shift" : "Publicar turno"}</button><button class="btn ghost grow" data-act="cr-worker">${en ? "Add a person" : "Agregar persona"}</button></div></section>
      <section class="card"><h2>${en ? "Crew" : "Equipo"} · ${active.length}</h2><div class="list">${active.map((w) => `<button class="item" data-act="cr-worker" data-id="${w.id}"><div class="grow"><span class="ttl">${esc(w.name)}</span><span class="small">${esc(w.email)}${w.phone ? " · " + esc(w.phone) : ""} · ${w.language === "en" ? "English" : "Español"}</span>${crNextOff(w.id) ? `<span class="small">✕ ${en ? "Can't work" : "No puede"} ${esc(crNextOff(w.id))}</span>` : ""}</div>${ic("chev", 18)}</button>`).join("") || `<div class="empty">${en ? "Add your crew to schedule them." : "Agrega a tu equipo para agendarlos."}</div>`}</div>
        <span class="small">${en ? "They sign in with their email (a 6-digit code, no password) and see only their shifts, the job address and the day plan. Never prices, money or the family's contact info." : "Entran con su correo (código de 6 dígitos) y ven solo sus turnos, la dirección y el plan del día. Nunca precios, dinero ni los datos de la familia."}</span></section>
      <section class="card"><h2>${en ? "Job spots for clock-in" : "Ubicación de cada obra"}</h2><span class="small">${en ? "Clock-ins farther than the spot's distance are flagged here, never blocked." : "Las entradas más lejos de la distancia se marcan aquí, nunca se bloquean."}</span>
        <div class="list">${crJobs().map((j) => { const g = S.cr.geo[j.project_id]; return `<button class="item" data-act="cr-geo" data-id="${j.project_id}"><div class="grow"><span class="ttl">${esc(j.name)}</span><span class="small">${g ? `✓ ${en ? "Set" : "Lista"} · ${g.radius_ft || 300} ${en ? "ft" : "pies"}` : (en ? "! Not set: distance can't be checked" : "! Sin ubicación: no se revisa la distancia")}</span></div>${ic("chev", 18)}</button>`; }).join("")}</div>${noSpot.length ? "" : ""}</section>`;
  }
  function crAct2(a, el) {
    switch (a) {
      case "cr-day": S.crDay = el.dataset.d; renderCompany(); return true;
      case "cr-person": modalCrPerson(el.dataset.s, el.dataset.w); return true;
      case "cr-req": modalCrReq(el.dataset.id); return true;
      case "cr-shift": modalShift(el.dataset.id || null, el.dataset.d); return true;
      case "cr-worker": modalWorker(el.dataset.id || null); return true;
      case "cr-geo": modalJobGeo(el.dataset.id); return true;
      case "cr-task": modalTask(el.dataset.id || null, { day: el.dataset.d, worker_id: el.dataset.w, project_id: el.dataset.p }); return true;
      case "co-back": location.hash = "jobs"; return true;
    }
    return false;
  }
  async function crSave(btn, fn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = "…";
    try { await fn(); closeModal(true); toast(t("saved")); await loadCrewAdmin(); }
    catch (e) { console.warn(e); btn.disabled = false; btn.textContent = old; toast(e.message && e.message.length < 140 ? e.message : t("not_saved")); }
  }
  function modalShift(id, day) {
    const en = L() === "en", s = id ? S.cr.shifts.find((x) => x.id === id) : null;
    const jobs = crJobs();
    const pid0 = s ? s.project_id : (jobs[0] || {}).project_id;
    const cur = Object.fromEntries((s ? S.cr.people.filter((p) => p.shift_id === s.id) : []).map((p) => [p.worker_id, p.status]));
    const workers = S.cr.workers.filter((w) => w.status === "active");
    const pick = (wid) => { const c = cur[wid]; return WORKING.includes(c) ? "on" : c === "offered" ? "offer" : ""; };
    const actOpts = (pid) => `<option value="">${en ? "General (no scheduled work)" : "General (sin trabajo agendado)"}</option>` + S.cr.acts.filter((a) => a.project_id === pid && a.status !== "complete").map((a) => `<option value="${a.id}" ${s && s.activity_id === a.id ? "selected" : ""}>${esc(a.title)}</option>`).join("");
    const STL = { assigned: en ? "on it" : "asignado", accepted: en ? "said yes" : "aceptó", claimed: en ? "took it" : "lo tomó", offered: en ? "offered" : "ofrecido", declined: en ? "can't make it" : "no puede", removed: en ? "taken off" : "quitado" };
    openModal(s ? (en ? "Shift" : "Turno") : (en ? "Post a shift" : "Publicar turno"), `
      <label class="f">${en ? "Job" : "Obra"}<select class="in" id="shJob">${jobs.map((j) => `<option value="${j.project_id}" ${j.project_id === pid0 ? "selected" : ""}>${esc(j.name)}</option>`).join("")}</select></label>
      <label class="f">${en ? "Work" : "Trabajo"}<select class="in" id="shAct">${actOpts(pid0)}</select></label>
      <div class="row" style="gap:8px"><label class="f grow">${en ? "Day" : "Día"}<input class="in" id="shDay" type="date" value="${esc(s ? s.day : day || today())}"></label></div>
      <div class="row" style="gap:8px"><label class="f grow">${en ? "Start" : "Entrada"}<input class="in" id="shStart" type="time" value="${esc(s ? s.start_time.padStart(5, "0") : "07:00")}"></label><label class="f grow">${en ? "End (optional)" : "Salida (opcional)"}<input class="in" id="shEnd" type="time" value="${esc(s && s.end_time ? s.end_time.padStart(5, "0") : "")}"></label></div>
      <label class="f">${en ? "Note for the crew (gate code, what to bring)" : "Nota para el equipo (código, qué traer)"}<textarea class="in grow" id="shNote" rows="2" maxlength="600">${esc(s ? s.note || "" : "")}</textarea></label>
      <div class="f" style="font-size:13px;font-weight:600">${en ? "Who" : "Quién"}</div>
      <div class="list">${workers.map((w) => `<div class="item" style="cursor:default;flex-wrap:wrap;gap:6px"><div class="grow"><span class="ttl">${esc(w.name)}</span>${cur[w.id] ? `<span class="small">${esc(STL[cur[w.id]] || cur[w.id])}</span>` : ""}<span class="small" data-avw="${w.id}">${crAvChip(w.id, s ? s.day : day || today())}</span></div>
        <div class="seg" role="group" aria-label="${esc(w.name)}" data-w="${w.id}"><button data-v="" aria-pressed="${pick(w.id) === ""}">—</button><button data-v="on" aria-pressed="${pick(w.id) === "on"}">${en ? "Put on it" : "Asignar"}</button><button data-v="offer" aria-pressed="${pick(w.id) === "offer"}">${en ? "Offer" : "Ofrecer"}</button></div></div>`).join("") || `<div class="empty">${en ? "Add your crew first." : "Primero agrega a tu equipo."}</div>`}</div>
      <div class="small">${en ? "Put on it: it's on their schedule. Offer: they tap Accept or Can't make it." : "Asignar: queda en su agenda. Ofrecer: ellos aceptan o no."}</div>
      <label class="f">${en ? "People needed" : "Personas necesarias"}<input class="in" id="shSpots" type="number" min="1" max="20" value="${s ? s.spots : 1}" inputmode="numeric"></label>
      <label class="check">${en ? "Open shift: anyone on the crew can take it while spots are left" : "Turno abierto: cualquiera del equipo lo puede tomar mientras haya lugar"}<input type="checkbox" id="shOpen" ${s && s.open_to_all ? "checked" : ""}></label>
      <button class="btn primary" id="shSave">${en ? "Save shift" : "Guardar turno"}</button>
      ${s && s.status === "open" ? `<button class="btn ghost" id="shCancel" style="color:var(--err);border-color:var(--err)">${en ? "Cancel this shift" : "Cancelar este turno"}</button>` : ""}
      <div class="small">${en ? "Workers can clock in only on a shift they're on, on its day, from an hour before the start." : "Solo pueden registrar entrada en su turno, ese día, desde una hora antes."}</div>`, (m) => {
      const sel = {}; workers.forEach((w) => (sel[w.id] = pick(w.id)));
      m.querySelectorAll(".seg[data-w]").forEach((g) => g.querySelectorAll("button").forEach((b) => (b.onclick = () => { sel[g.dataset.w] = b.dataset.v; g.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); modalDirty = true; })));
      m.querySelector("#shJob").onchange = (e) => { m.querySelector("#shAct").innerHTML = actOpts(e.target.value); };
      m.querySelector("#shDay").onchange = (e) => m.querySelectorAll("[data-avw]").forEach((el) => (el.innerHTML = crAvChip(el.dataset.avw, e.target.value)));
      m.querySelector("#shSave").onclick = (e) => crSave(e.target, async () => {
        if (!val(m, "shDay")) throw new Error(en ? "Pick the day." : "Escoge el día.");
        const people = Object.keys(sel).filter((k) => sel[k]).map((k) => ({ worker_id: k, status: sel[k] === "offer" ? "offered" : "assigned" }));
        const r = await sb.rpc("save_shift", { p: { id: s ? s.id : null, project_id: val(m, "shJob"), activity_id: val(m, "shAct") || null, day: val(m, "shDay"), start_time: val(m, "shStart") || "07:00", end_time: val(m, "shEnd") || null, note: val(m, "shNote"), spots: Number(val(m, "shSpots")) || 1, open_to_all: m.querySelector("#shOpen").checked, people } });
        if (r.error || !r.data || !r.data.ok) throw new Error((r.data && r.data.code === "not_allowed") ? (en ? "You can't schedule on this job." : "No puedes agendar en esta obra.") : (r.error && r.error.message) || t("not_saved"));
        S.crDay = val(m, "shDay");
      });
      const c = m.querySelector("#shCancel");
      if (c) c.onclick = () => { if (c.dataset.sure) crSave(c, async () => { const r = await sb.rpc("cancel_shift", { p_shift: s.id }); if (r.data !== "ok") throw new Error(t("not_saved")); }); else { c.dataset.sure = "1"; c.textContent = en ? "Tap again to cancel it (the crew sees Canceled)" : "Toca otra vez para cancelarlo"; } };
    });
  }
  function modalCrPerson(sid, wid) {
    const en = L() === "en", s = S.cr.shifts.find((x) => x.id === sid), w = crWorker(wid), ps = crPunches(sid, wid);
    const sp = S.cr.people.find((p) => p.shift_id === sid && p.worker_id === wid) || {};
    const st = crPersonState(sp, s);
    openModal(w.name, `<div class="small">${esc(crJob(s.project_id).name)} · ${esc(fDate(s.day, { weekday: "long", month: "short", day: "numeric" }))} · ${esc(fTime(s.start_time))}</div>
      <span class="chip ${st[0]}" style="align-self:flex-start">${esc(st[1])}</span>
      <section class="card"><h2>${en ? "Clock-ins" : "Entradas y salidas"}</h2><div class="list">${ps.map((p) => `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${p.kind === "in" ? (en ? "In" : "Entrada") : (en ? "Out" : "Salida")} · ${esc(hm(p.at))}</span>
        <span class="small">${p.manual ? `${en ? "Fix added by" : "Arreglo de"} ${esc((p.by_email || "").split("@")[0])}${p.note ? " · " + esc(p.note) : ""}` : p.lat == null ? (en ? "No location (phone didn't share it)" : "Sin ubicación") : p.distance_ft == null ? (en ? "Location saved · job spot not set" : "Ubicación guardada · obra sin ubicación") : `${p.distance_ft.toLocaleString()} ${en ? "ft from the job" : "pies de la obra"}`}</span></div>
        ${p.away ? `<span class="chip c-warn">${en ? "Away" : "Lejos"}</span>` : ""}${p.lat != null ? `<a class="btn small ghost" href="${esc(mapsQ(p.lat + "," + p.lng))}" target="_blank" rel="noopener">${en ? "Map" : "Mapa"}</a>` : ""}</div>`).join("") || `<div class="empty">${en ? "No clock-in yet." : "Sin entrada todavía."}</div>`}</div>
        <div class="kv2"><b>${en ? "Hours" : "Horas"}</b><b>${hrs1(punchHours(ps, Date.now()))} h${isIn(ps) ? (en ? " so far" : " hasta ahora") : ""}</b></div>
        <span class="small">${en ? "Clocked hours go into Crew hours on the job when they clock out." : "Las horas pasan a Horas del equipo al registrar la salida."}</span></section>
      <section class="card"><h2>${en ? "Add a fix" : "Agregar arreglo"}</h2><span class="small">${en ? "For a missed clock-in or clock-out. The original entries stay; the fix is marked with your name." : "Para una entrada o salida que faltó. Lo original se queda; el arreglo lleva tu nombre."}</span>
        <div class="row" style="gap:8px"><div class="seg" role="group" id="fxK"><button data-k="in" aria-pressed="${!isIn(ps)}">${en ? "In" : "Entrada"}</button><button data-k="out" aria-pressed="${isIn(ps)}">${en ? "Out" : "Salida"}</button></div><input class="in grow" id="fxT" type="time" aria-label="${en ? "Time" : "Hora"}"></div>
        <input class="in" id="fxN" maxlength="300" placeholder="${en ? "Why (forgot to clock out)" : "Por qué (se le olvidó)"}">
        <button class="btn ghost" id="fxSave">${en ? "Save the fix" : "Guardar arreglo"}</button></section>
      <section class="card"><h2>${en ? "Tasks" : "Tareas"}</h2>${crTaskRows(crTasksFor(s.project_id, s.day, wid)) || `<div class="empty">${en ? "No tasks for this day." : "Sin tareas este día."}</div>`}
        <button class="btn ghost" data-act="cr-task" data-p="${s.project_id}" data-d="${s.day}" data-w="${wid}">+ ${en ? "Task for" : "Tarea para"} ${esc(w.name.split(" ")[0])}</button></section>`, (m) => {
      m.querySelectorAll("[data-act=cr-task]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); closeModal(true); crAct2("cr-task", b); }));
      m.querySelectorAll("[data-act=cr-task-open]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); closeModal(true); modalTask(b.dataset.id); }));
      let k = isIn(ps) ? "out" : "in";
      m.querySelectorAll("#fxK [data-k]").forEach((b) => (b.onclick = () => { k = b.dataset.k; m.querySelectorAll("#fxK [data-k]").forEach((x) => x.setAttribute("aria-pressed", x === b)); }));
      m.querySelector("#fxSave").onclick = (e) => crSave(e.target, async () => {
        const tm = val(m, "fxT"); if (!tm) throw new Error(en ? "Pick the time." : "Escoge la hora.");
        const [h, mi] = tm.split(":").map(Number); const at = parseD(s.day); at.setHours(h, mi, 0, 0);
        const r = await sb.rpc("fix_punch", { p_shift: sid, p_worker: wid, p_kind: k, p_at: at.toISOString(), p_note: val(m, "fxN") });
        if (r.error || !r.data || !r.data.ok) throw new Error((r.error && r.error.message) || t("not_saved"));
      });
    });
  }
  function modalCrReq(id) {
    const en = L() === "en", r = S.cr.requests.find((x) => x.id === id);
    openModal(en ? "Request" : "Pedido", `<b>${esc(crWorker(r.worker_id).name)}</b><div class="small">${r.project_id ? esc(crJob(r.project_id).name) + " · " : ""}${r.day ? esc(fDate(r.day)) + " · " : ""}${esc(fAgo(r.created_at))}</div>
      <div class="note">${esc(r.body)}</div>
      <label class="f">${en ? "Answer (they see it)" : "Respuesta (la ven)"}<textarea class="in grow" id="rqR" rows="2" maxlength="500">${esc(r.reply || "")}</textarea></label>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary grow" data-s="done">✓ ${en ? "Done" : "Listo"}</button><button class="btn ghost grow" data-s="seen">${en ? "Seen" : "Visto"}</button><button class="btn ghost grow" data-s="no">${en ? "Not this time" : "Esta vez no"}</button></div>`, (m) => {
      m.querySelectorAll("[data-s]").forEach((b) => (b.onclick = () => crSave(b, async () => { const x = await sb.rpc("answer_worker_request", { p_req: id, p_status: b.dataset.s, p_reply: val(m, "rqR") }); if (x.data !== "ok") throw new Error(t("not_saved")); })));
    });
  }
  function modalWorker(id) {
    const en = L() === "en", w = id ? S.cr.workers.find((x) => x.id === id) : null;
    openModal(w ? w.name : (en ? "Add a person to the crew" : "Agregar al equipo"), `<label class="f">${en ? "Name" : "Nombre"}<input class="in" id="wkN" maxlength="80" value="${esc(w ? w.name : "")}"></label>
      <label class="f">${en ? "Email (they sign in with it)" : "Correo (con él entran)"}<input class="in" id="wkE" type="email" autocomplete="off" value="${esc(w ? w.email : "")}" ${w ? "readonly" : ""}></label>
      <label class="f">${en ? "Phone (optional, for you)" : "Teléfono (opcional, para ti)"}<input class="in" id="wkP" type="tel" value="${esc(w ? w.phone || "" : "")}"></label>
      <div class="f" style="font-size:13px;font-weight:600">${en ? "Their language" : "Su idioma"}</div>
      <div class="seg" role="group" id="wkL" style="align-self:flex-start"><button data-l="es-MX-SON" aria-pressed="${!w || w.language !== "en"}">Español</button><button data-l="en" aria-pressed="${!!w && w.language === "en"}">English</button></div>
      <button class="btn primary" id="wkSave">${w ? (en ? "Save" : "Guardar") : (en ? "Add and email the invite" : "Agregar y mandar invitación")}</button>
      ${w ? `<button class="btn ghost" id="wkRe">${en ? "Email the invite again" : "Mandar la invitación otra vez"}</button><button class="btn ghost" id="wkRm" style="color:var(--err);border-color:var(--err)">${en ? "Take off the crew" : "Quitar del equipo"}</button>` : ""}
      <div class="small">${en ? "Taking someone off cuts their sign-in at once. Their clock-ins and hours stay." : "Quitar a alguien le corta el acceso de inmediato. Sus horas se quedan."}</div>`, (m) => {
      let lang = !w || w.language !== "en" ? "es-MX-SON" : "en";
      m.querySelectorAll("#wkL [data-l]").forEach((b) => (b.onclick = () => { lang = b.dataset.l; m.querySelectorAll("#wkL [data-l]").forEach((x) => x.setAttribute("aria-pressed", x === b)); modalDirty = true; }));
      const send = (resend) => api("people", { action: "worker_invite", email: val(m, "wkE"), name: val(m, "wkN"), phone: val(m, "wkP"), language: lang, resend }).then((j) => { if (j.message) toast(j.message); });
      m.querySelector("#wkSave").onclick = (e) => crSave(e.target, async () => { if (!val(m, "wkN")) throw new Error(en ? "Add their name." : "Agrega su nombre."); await send(!w); });
      const re = m.querySelector("#wkRe"); if (re) re.onclick = () => crSave(re, () => send(true));
      const rm = m.querySelector("#wkRm"); if (rm) rm.onclick = () => { if (rm.dataset.sure) crSave(rm, () => api("people", { action: "worker_remove", email: w.email })); else { rm.dataset.sure = "1"; rm.textContent = en ? `Tap again to take ${w.name.split(" ")[0]} off` : `Toca otra vez para quitar a ${w.name.split(" ")[0]}`; } };
    });
  }
  function modalJobGeo(pid) {
    const en = L() === "en", j = crJob(pid), g = S.cr.geo[pid];
    openModal(en ? "Job spot" : "Ubicación de la obra", `<b>${esc(j.name)}</b>${j.address ? `<div class="small">${esc(j.address)}</div>` : ""}
      ${g ? `<div class="small">✓ ${en ? "Set" : "Lista"} · <a href="${esc(mapsQ(g.lat + "," + g.lng))}" target="_blank" rel="noopener">${en ? "See it on the map" : "Ver en el mapa"}</a></div>` : ""}
      <button class="btn primary" id="geoHere">${ic("pin", 18)} ${en ? "I'm at the job: use where I am now" : "Estoy en la obra: usar dónde estoy"}</button>
      <label class="f">${en ? "Or paste a Google Maps link or \"lat, lng\"" : "O pega un enlace de Google Maps o \"lat, lng\""}<input class="in" id="geoTxt" placeholder="32.7466, -117.1290" value="${g ? esc(g.lat + ", " + g.lng) : ""}"></label>
      <label class="f">${en ? "Counts as at the job within" : "Cuenta como en la obra dentro de"}<select class="in" id="geoR">${[200, 300, 500, 1000].map((r) => `<option value="${r}" ${(g ? g.radius_ft || 300 : 300) === r ? "selected" : ""}>${r} ${en ? "ft" : "pies"}</option>`).join("")}</select></label>
      <button class="btn ghost" id="geoSave">${en ? "Save" : "Guardar"}</button>`, (m) => {
      const save = (btn, lat, lng) => crSave(btn, async () => { const r = await sb.rpc("set_job_geo", { p: pid, p_lat: lat, p_lng: lng, p_radius: Number(val(m, "geoR")) || 300 }); if (r.data !== "ok") throw new Error(r.data === "bad_spot" ? (en ? "That spot doesn't look right." : "Esa ubicación no se ve bien.") : t("not_saved")); });
      m.querySelector("#geoHere").onclick = async (e) => { e.target.disabled = true; const h = await hereNow(); e.target.disabled = false; if (!h) { toast(en ? "Couldn't get your location. Allow location for this app and try again." : "No se pudo obtener tu ubicación."); return; } save(e.target, h.lat, h.lng); };
      m.querySelector("#geoSave").onclick = (e) => { const p = parseLatLng(val(m, "geoTxt")); if (!p) { toast(en ? "Paste a Maps link or two numbers like 32.74, -117.12" : "Pega un enlace o dos números"); return; } save(e.target, p[0], p[1]); };
    });
  }
  // ---- Tasks for the crew (2026-12-28, Marc: "Can we assign them tasks")
  const crTasksFor = (pid, day, wid) => ((S.cr && S.cr.tasks) || []).filter((x) => x.project_id === pid && x.day === day && (x.worker_id === wid || !x.worker_id));
  function crTaskState(x) {
    const en = L() === "en";
    if (x.status === "done") return ["c-ok", `✓ ${en ? "Done" : "Hecho"}${x.done_by ? " · " + crWorker(x.done_by).name.split(" ")[0] : ""}${x.done_at ? " " + hm(x.done_at) : ""}`];
    if (x.status === "stuck") return ["c-warn", `${en ? "Stuck" : "Atorado"}${x.done_by ? " · " + crWorker(x.done_by).name.split(" ")[0] : ""}`];
    return ["c-mute", en ? "Open" : "Pendiente"];
  }
  function crTaskRows(list, act) {
    const en = L() === "en";
    return list.length ? `<div class="list">${list.map((x) => { const st = crTaskState(x); return `<button class="item" data-act="${act || "cr-task-open"}" data-id="${x.id}"><div class="grow"><span class="ttl">${esc(x.title)}</span>
      <span class="small">${x.worker_id ? esc(crWorker(x.worker_id).name) : (en ? "Everyone on the job" : "Todos en la obra")} · ${esc(crJob(x.project_id).name)}</span>${x.status === "stuck" && x.worker_note ? `<span class="small">“${esc(x.worker_note)}”</span>` : ""}</div><span class="chip ${st[0]}">${esc(st[1])}</span></button>`; }).join("")}</div>` : "";
  }
  function crTasksCard(d) {
    const en = L() === "en", list = ((S.cr && S.cr.tasks) || []).filter((x) => x.day === d).sort((a, b) => (a.status === "stuck" ? -1 : 0) - (b.status === "stuck" ? -1 : 0));
    const done = list.filter((x) => x.status === "done").length, stuck = list.filter((x) => x.status === "stuck").length;
    return `<section class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${en ? "Tasks" : "Tareas"} · ${esc(fDate(d))}</h2>${list.length ? `<span class="chip ${stuck ? "c-warn" : "c-mute"}">${done}/${list.length}${stuck ? ` · ${stuck} ${en ? "stuck" : "atorado"}` : ""}</span>` : ""}</div>
      ${crTaskRows(list, "cr-task") || `<div class="empty">${en ? "No tasks this day." : "Sin tareas este día."}</div>`}
      <button class="btn ghost" data-act="cr-task" data-d="${d}">+ ${en ? "Add a task" : "Agregar tarea"}</button>
      <span class="small">${en ? "They see their tasks on My day in their language, check them off, or tap Stuck? with a note." : "Las ven en Mi día en su idioma, las marcan o tocan ¿Atorado? con una nota."}</span></section>`;
  }
  function modalTask(id, pre) {
    const en = L() === "en", x = id ? S.cr.tasks.find((y) => y.id === id) : null; pre = pre || {};
    const jobs = crJobs(), pid0 = x ? x.project_id : pre.project_id || (jobs[0] || {}).project_id, day0 = x ? x.day : pre.day || S.crDay || today();
    const workers = S.cr.workers.filter((w) => w.status === "active");
    const onShift = (pid, day) => new Set(S.cr.shifts.filter((s) => s.project_id === pid && s.day === day && s.status === "open").flatMap((s) => S.cr.people.filter((p) => p.shift_id === s.id && WORKING.includes(p.status)).map((p) => p.worker_id)));
    const whoOpts = (pid, day, cur) => { const on = onShift(pid, day); return `<option value="">${en ? "Everyone on the job that day" : "Todos en la obra ese día"}</option>` + workers.slice().sort((a, b) => (on.has(b.id) ? 1 : 0) - (on.has(a.id) ? 1 : 0)).map((w) => `<option value="${w.id}" ${cur === w.id ? "selected" : ""}>${esc(w.name)}${on.has(w.id) ? (en ? " · on a shift" : " · con turno") : ""}</option>`).join(""); };
    const planChips = (pid, day) => { const items = S.cr.plan.filter((i) => i.project_id === pid && i.day === day); return items.length ? `<div class="f" style="font-size:13px;font-weight:600">${en ? "From the day plan" : "Del plan del día"}</div><div class="chips">${items.map((i) => `<button class="chip c-info" type="button" data-pl="${esc(i.title)}">+ ${esc(i.title)}</button>`).join("")}</div>` : ""; };
    const st = x ? crTaskState(x) : null;
    openModal(x ? (en ? "Task" : "Tarea") : (en ? "Add a task" : "Agregar tarea"), `
      ${x ? `<span class="chip ${st[0]}" style="align-self:flex-start">${esc(st[1])}</span>${x.worker_note ? `<div class="note">“${esc(x.worker_note)}”</div>` : ""}` : ""}
      <label class="f">${en ? "Job" : "Obra"}<select class="in" id="tkJob">${jobs.map((j) => `<option value="${j.project_id}" ${j.project_id === pid0 ? "selected" : ""}>${esc(j.name)}</option>`).join("")}</select></label>
      <label class="f">${en ? "Day" : "Día"}<input class="in" id="tkDay" type="date" value="${esc(day0)}"></label>
      <label class="f">${en ? "Who" : "Quién"}<select class="in" id="tkWho">${whoOpts(pid0, day0, x ? x.worker_id : pre.worker_id)}</select></label>
      <div id="tkPlan">${planChips(pid0, day0)}</div>
      <label class="f">${en ? "Task" : "Tarea"}<textarea class="in grow oneline" id="tkT" rows="1" maxlength="300" placeholder="${esc(en ? "Set 8 posts on the back side" : "Poner 8 postes atrás")}">${esc(x ? x.title : "")}</textarea></label>
      <label class="f">${en ? "Details (optional)" : "Detalles (opcional)"}<textarea class="in grow" id="tkN" rows="2" maxlength="600">${esc(x ? x.note || "" : "")}</textarea></label>
      <div class="small">${en ? "Translated for them automatically. Unfinished tasks carry over to their next day for a week." : "Se traduce sola. Las que no terminen pasan a su siguiente día por una semana."}</div>
      <button class="btn primary" id="tkSave">${x ? (en ? "Save" : "Guardar") : (en ? "Add the task" : "Agregar tarea")}</button>
      ${x ? `<button class="btn ghost" id="tkRm" style="color:var(--err);border-color:var(--err)">${en ? "Take this task off" : "Quitar esta tarea"}</button>` : ""}`, (m) => {
      const refresh = () => { const pid = val(m, "tkJob"), day = val(m, "tkDay"); m.querySelector("#tkWho").innerHTML = whoOpts(pid, day, val(m, "tkWho")); m.querySelector("#tkPlan").innerHTML = planChips(pid, day); bindChips(); };
      const bindChips = () => m.querySelectorAll("[data-pl]").forEach((b) => (b.onclick = () => { const ta = m.querySelector("#tkT"); ta.value = b.dataset.pl; ta.dispatchEvent(new Event("input", { bubbles: true })); modalDirty = true; }));
      bindChips(); m.querySelector("#tkJob").onchange = refresh; m.querySelector("#tkDay").onchange = refresh;
      m.querySelector("#tkSave").onclick = (e) => crSave(e.target, async () => {
        const title = val(m, "tkT"), pid = val(m, "tkJob"); if (!title) throw new Error(en ? "Write the task." : "Escribe la tarea.");
        if (!val(m, "tkDay")) throw new Error(en ? "Pick the day." : "Escoge el día.");
        let tr = null;
        const note = val(m, "tkN");
        if (!x || x.title !== title || (x.note || "") !== note) { try { const r = await Promise.race([api("translate", { project_id: pid, fields: { title, summary: note } }), new Promise((res) => setTimeout(() => res(null), 9000))]); if (r && r.en && r.es) tr = { en: r.en.title, es: r.es.title, note_en: note ? r.en.summary : null, note_es: note ? r.es.summary : null }; } catch (er) {} }
        const r = await sb.rpc("save_worker_task", { p: { id: x ? x.id : null, project_id: pid, day: val(m, "tkDay"), worker_id: val(m, "tkWho") || null, title, tr, note: val(m, "tkN") } });
        if (r.error || !r.data || !r.data.ok) throw new Error((r.error && r.error.message) || t("not_saved"));
        S.crDay = val(m, "tkDay");
      });
      const rm = m.querySelector("#tkRm");
      if (rm) rm.onclick = () => { if (rm.dataset.sure) crSave(rm, async () => { const r = await sb.rpc("save_worker_task", { p: { id: x.id, project_id: x.project_id, remove: true } }); if (!r.data || !r.data.ok) throw new Error(t("not_saved")); }); else { rm.dataset.sure = "1"; rm.textContent = en ? "Tap again to take it off (kept in history)" : "Toca otra vez para quitarla"; } };
    });
  }
  function parseLatLng(s) {
    const t0 = String(s || "");
    const m = t0.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || t0.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || t0.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (!m) return null; const lat = Number(m[1]), lng = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
  }

  /* ------------------------------------------------------------------ Client preferences: "Let's Get to Know You" (2026-12-30)
     supabase/changes/2026-12-30-client-preferences.sql. Marc: "it has to be simple… only the questions that help us operate…
     can't take up a bunch of time": 9 quick screens, about 2 minutes. Each household member answers for themselves; answers are
     structured (client_preferences.answers), saved after every screen, editable later. The team sees Office > Client preferences. */
  const PQ = () => {
    const en = L() === "en";
    const o = (k, e, s, i) => ({ k, l: en ? e : s, i: i || "" });
    return [
      { id: "comm", type: "one", icon: "💬", t: en ? "How much should we keep in touch?" : "¿Qué tanto quieres que te contactemos?", opts: [o("minimal", "Minimal: only when it's needed", "Mínimo: solo cuando haga falta"), o("balanced", "Balanced: the important steps", "Balanceado: los pasos importantes"), o("detailed", "Detailed: daily updates and photos", "Detallado: avisos y fotos cada día"), o("over", "Tell me everything", "Cuéntame todo")] },
      { id: "channels", type: "many", icon: "📱", t: en ? "Best ways to reach you" : "La mejor forma de contactarte", sub: en ? "Pick any." : "Escoge las que quieras.", opts: [o("text", "Text messages", "Mensajes de texto"), o("chat", "Chat in this app", "Chat en esta app"), o("call", "Phone calls", "Llamadas"), o("email", "Email", "Correo"), o("person", "In person", "En persona")] },
      { id: "priorities", type: "many", max: 3, icon: "⭐", t: en ? "What matters most to you?" : "¿Qué es lo más importante para ti?", sub: en ? "Pick up to 3." : "Escoge hasta 3.", opts: [o("quality", "Quality work", "Trabajo de calidad"), o("budget", "Staying on budget", "No pasarse del presupuesto"), o("time", "Finishing on time", "Terminar a tiempo"), o("clean", "A clean site", "Obra limpia"), o("quiet", "Little disruption at home", "Pocas molestias en casa"), o("updates", "Clear communication", "Comunicación clara")] },
      { id: "decisions", type: "one", icon: "🧭", t: en ? "When there's a choice to make…" : "Cuando hay que decidir algo…", opts: [o("recommend", "Just give me your recommendation", "Dame tu recomendación"), o("options", "Give me 2 or 3 options", "Dame 2 o 3 opciones"), o("proscons", "Explain the pros, cons and costs", "Explícame pros, contras y costos"), o("pictures", "Show me pictures", "Enséñame fotos")] },
      { id: "surprises", type: "one", icon: "⚡", t: en ? "If something unexpected comes up…" : "Si sale algo inesperado…", opts: [o("now", "Tell me right away", "Avísame de inmediato"), o("solutions", "Tell me when you have options", "Avísame cuando tengas opciones"), o("minor", "Handle small things, tell me about big ones", "Resuelve lo pequeño, avísame de lo grande")], note: en ? "Anything that changes the price or the work still needs your OK." : "Cualquier cambio de precio o de trabajo siempre necesita tu OK." },
      { id: "home", type: "many", icon: "🏡", t: en ? "Anything at home we should plan around?" : "¿Algo en casa que debamos tomar en cuenta?", sub: en ? "Pick any, or skip." : "Escoge las que apliquen, o salta.", opts: [o("wfh", "Someone works from home", "Alguien trabaja desde casa"), o("kids", "Kids", "Niños"), o("pets", "Pets", "Mascotas"), o("naps", "Nap times", "Horas de siesta"), o("noise", "Noise limits", "Límites de ruido"), o("parking", "Parking limits", "Límites de estacionamiento")], text: { k: "home_notes", l: en ? "Anything else? (gate code, dog stays in the yard…)" : "¿Algo más? (código del portón, el perro se queda en el patio…)" } },
      { id: "hours", type: "hours", icon: "🕗", t: en ? "What work hours work for you?" : "¿Qué horario de trabajo te funciona?" },
      { id: "materials", type: "one", icon: "🧱", t: en ? "Materials: how do you want to handle them?" : "Materiales: ¿cómo prefieres manejarlos?", opts: [o("we_buy", "You buy them and show me the receipts", "Ustedes los compran y me enseñan los recibos"), o("i_pay", "I'll pay suppliers directly", "Yo le pago directo al proveedor"), o("case", "Case by case", "Depende del caso")] },
      { id: "last", type: "last", icon: "✅", t: en ? "Last one" : "La última" },
    ];
  };
  const PQ_N = 9;
  const prefsOn = () => Array.isArray(S.prefs);
  const prefsMine = () => (S.prefs || []).find((r) => r.respondent_email === S.email && !r.archived_at);
  const isHousehold = () => ["decision", "viewer"].includes(S.role);
  async function loadPrefs() {
    if (!S.project || !(isTeam() || isHousehold())) { S.prefs = null; return; }
    const P = S.project.id;
    const r = await sb.from("client_preferences").select("*").eq("project_id", P);
    if (S.project && S.project.id === P) S.prefs = r.error ? null : r.data || [];
  }
  const pLabel = (q, k) => { const o = (q.opts || []).find((x) => x.k === k); return o ? o.l : k; };
  const pqById = (id) => PQ().find((q) => q.id === id);
  // A short sentence of one person's answers, for the team.
  function prefsLine(a, id) {
    const q = pqById(id); if (!q || !a) return "";
    if (q.type === "one") return a[id] ? pLabel(q, a[id]) : "";
    if (q.type === "many") return [...(a[id] || []).map((k) => pLabel(q, k)), id === "home" && a.home_notes ? `“${a.home_notes}”` : ""].filter(Boolean).join(", ");
    if (q.type === "hours") { const h = a.hours || {}; return [h.start && h.end ? `${fTime(h.start)} – ${fTime(h.end)}` : h.start ? (L() === "en" ? "From " : "Desde ") + fTime(h.start) : "", h.avoid ? `${L() === "en" ? "Avoid" : "Evitar"}: ${h.avoid}` : ""].filter(Boolean).join(" · "); }
    if (q.type === "last") { const p = a.people || {}; return [p.approver ? `${L() === "en" ? "Approves changes" : "Aprueba cambios"}: ${p.approver}` : "", a.careful ? `${L() === "en" ? "Be careful with" : "Cuidado con"}: ${a.careful}` : ""].filter(Boolean).join(" · "); }
    return "";
  }

  // The questionnaire: one question per screen, saved after each one.
  function modalPrefs(startStep) {
    const en = L() === "en", mine = prefsMine();
    const st = { a: JSON.parse(JSON.stringify((mine && mine.answers) || {})), step: startStep != null ? startStep : mine && mine.status === "completed" ? -1 : mine && mine.step ? Math.min(mine.step, PQ_N) : 0 };
    const qs = PQ();
    const save = async (submit) => {
      const r = await sb.rpc("prefs_save", { p: S.project.id, p_answers: st.a, p_step: Math.max(0, st.step), p_submit: !!submit });
      if (r.error || r.data !== "ok") { toast(en ? "Couldn't save. Check your connection and try again." : "No se pudo guardar. Revisa tu conexión.", true); return false; }
      await loadPrefs(); return true;
    };
    openModal(en ? "Let's Get to Know You" : "Conozcámonos", `<div id="pqBody"></div>`, (m) => {
      const body = m.querySelector("#pqBody");
      const draw = () => {
        const s = st.step;
        if (s === -1) { // review (already finished)
          body.innerHTML = `<div class="pqdone"><div class="pqicon" aria-hidden="true">✓</div><b>${en ? "Your answers" : "Tus respuestas"}</b></div>
            <div class="list">${qs.map((q) => `<div class="kv2" style="align-items:flex-start"><span class="small" style="flex:1">${esc(q.t)}</span><span style="flex:1;text-align:right">${esc(prefsLine(st.a, q.id) || "—")}</span></div>`).join("")}</div>
            <button class="btn primary" id="pqEdit">${en ? "Change my answers" : "Cambiar mis respuestas"}</button>`;
          body.querySelector("#pqEdit").onclick = () => { st.step = 1; draw(); };
          return;
        }
        if (s === 0) { // welcome
          body.innerHTML = `<div class="pqwelcome"><div class="pqicon" aria-hidden="true">👋</div>
            <p>${en ? "Every family is different, and so is every home. A few quick taps help us make your project as smooth as possible." : "Cada familia y cada casa es diferente. Unos toques rápidos nos ayudan a que tu proyecto sea lo más fácil posible."}</p>
            <p class="small">${en ? "9 quick questions · about 2 minutes · no right or wrong answers. Skip anything, stop anytime; we save as you go." : "9 preguntas rápidas · unos 2 minutos · no hay respuestas buenas o malas. Puedes saltar o parar; se guarda solo."}</p></div>
            <button class="btn primary big" id="pqGo">${en ? "Let's start" : "Empezar"}</button>`;
          body.querySelector("#pqGo").onclick = () => { st.step = 1; draw(); };
          return;
        }
        if (s > PQ_N) { // thank you
          body.innerHTML = `<div class="pqwelcome"><div class="pqicon" aria-hidden="true">🎉</div><h2 style="margin:0">${en ? "Thank you for helping us get to know you!" : "¡Gracias por ayudarnos a conocerte!"}</h2>
            <p>${en ? "We'll use your preferences to work in a way that respects your home, your family and your expectations." : "Usaremos tus preferencias para trabajar respetando tu casa, tu familia y lo que esperas."}</p>
            <p class="small">${en ? "You can change your answers anytime from the card in the chat." : "Puedes cambiar tus respuestas cuando quieras desde la tarjeta en el chat."}</p></div>
            <button class="btn primary" id="pqClose">${en ? "Done" : "Listo"}</button>`;
          body.querySelector("#pqClose").onclick = () => { closeModal(true); render(); };
          return;
        }
        const q = qs[s - 1], a = st.a;
        let inner = "";
        if (q.type === "one") inner = `<div class="pqopts" role="radiogroup">${q.opts.map((x) => `<button class="pqopt" role="radio" data-k="${x.k}" aria-checked="${a[q.id] === x.k}"><span class="pqmark" aria-hidden="true">${a[q.id] === x.k ? "●" : ""}</span>${esc(x.l)}</button>`).join("")}</div>`;
        else if (q.type === "many") { const sel = a[q.id] || []; inner = `<div class="pqopts" role="group">${q.opts.map((x) => `<button class="pqopt multi" data-k="${x.k}" aria-pressed="${sel.includes(x.k)}"><span class="pqmark" aria-hidden="true">${sel.includes(x.k) ? "✓" : ""}</span>${esc(x.l)}</button>`).join("")}</div>${q.text ? `<label class="f">${esc(q.text.l)}<textarea class="in grow" id="pqText" rows="2" maxlength="400">${esc(a[q.text.k] || "")}</textarea></label>` : ""}`; }
        else if (q.type === "hours") { const h = a.hours || {}; inner = `<div class="grid2"><label class="f">${en ? "Start no earlier than" : "Empezar no antes de"}<input class="in" type="time" id="pqH1" value="${esc(h.start || "")}"></label><label class="f">${en ? "Finish by" : "Terminar antes de"}<input class="in" type="time" id="pqH2" value="${esc(h.end || "")}"></label></div>
            <label class="f">${en ? "Days or dates to avoid (optional)" : "Días o fechas a evitar (opcional)"}<textarea class="in grow" id="pqH3" rows="2" maxlength="300" placeholder="${en ? "No Saturdays · out of town Jan 20–24" : "Sin sábados · fuera del 20 al 24 de ene"}">${esc(h.avoid || "")}</textarea></label>`; }
        else if (q.type === "last") { const p = a.people || {}; inner = `<label class="f">${en ? "Who should approve changes to the work or price?" : "¿Quién aprueba cambios al trabajo o al precio?"}<input class="in" id="pqL1" maxlength="120" value="${esc(p.approver || "")}" placeholder="${en ? "Me, or both of us" : "Yo, o los dos"}"></label>
            <label class="f">${en ? "Anything in your home we should be extra careful with? (optional)" : "¿Algo en tu casa que debamos cuidar mucho? (opcional)"}<textarea class="in grow" id="pqL2" rows="2" maxlength="400" placeholder="${en ? "Hardwood floors in the hall" : "El piso de madera del pasillo"}">${esc(a.careful || "")}</textarea></label>`; }
        body.innerHTML = `<div class="pqbar" role="progressbar" aria-valuemin="0" aria-valuemax="${PQ_N}" aria-valuenow="${s}"><span style="width:${Math.round((s / PQ_N) * 100)}%"></span></div>
          <div class="small pqcount">${s} ${en ? "of" : "de"} ${PQ_N}</div>
          <div class="pqq"><span class="pqicon sm" aria-hidden="true">${q.icon}</span><h2>${esc(q.t)}</h2>${q.sub ? `<span class="small">${esc(q.sub)}</span>` : ""}</div>
          ${inner}${q.note ? `<div class="note small">${esc(q.note)}</div>` : ""}
          <div class="row pqnav"><button class="btn ghost" id="pqBack">${s === 1 ? (en ? "Back" : "Atrás") : "‹ " + (en ? "Back" : "Atrás")}</button><button class="linkbtn" id="pqSkip">${en ? "Skip" : "Saltar"}</button><button class="btn primary grow" id="pqNext">${s === PQ_N ? (en ? "Finish" : "Terminar") : (en ? "Next" : "Siguiente")}</button></div>
          <button class="linkbtn small" id="pqLater" style="align-self:center">${en ? "Save and finish later" : "Guardar y terminar después"}</button>`;
        body.querySelectorAll(".pqopt").forEach((b) => (b.onclick = () => {
          const k = b.dataset.k;
          if (q.type === "one") { a[q.id] = a[q.id] === k ? undefined : k; draw(); return; }
          const sel = a[q.id] || []; if (sel.includes(k)) a[q.id] = sel.filter((x) => x !== k);
          else { if (q.max && sel.length >= q.max) { toast(en ? `Pick up to ${q.max}.` : `Escoge hasta ${q.max}.`); return; } a[q.id] = sel.concat(k); }
          const tx = body.querySelector("#pqText"); if (tx) a[q.text.k] = tx.value.trim();
          draw();
        }));
        const grab = () => {
          const tx = body.querySelector("#pqText"); if (tx && q.text) a[q.text.k] = tx.value.trim();
          if (q.type === "hours") a.hours = { start: val(body, "pqH1"), end: val(body, "pqH2"), avoid: val(body, "pqH3") };
          if (q.type === "last") { a.people = { approver: val(body, "pqL1") }; a.careful = val(body, "pqL2"); }
        };
        body.querySelector("#pqBack").onclick = () => { grab(); st.step = s === 1 ? 0 : s - 1; draw(); };
        const fwd = async (btn) => { grab(); btn.disabled = true; st.step = s + 1; const ok = await save(s === PQ_N); btn.disabled = false; if (!ok) { st.step = s; return; } if (s === PQ_N) prefsDone(); draw(); };
        body.querySelector("#pqNext").onclick = (e) => fwd(e.target);
        body.querySelector("#pqSkip").onclick = (e) => fwd(e.target);
        body.querySelector("#pqLater").onclick = async (e) => { grab(); e.target.disabled = true; await save(false); closeModal(true); render(); toast(en ? "Saved. Pick up where you left off from the chat card." : "Guardado. Sigue donde te quedaste desde la tarjeta del chat."); };
      };
      draw();
    });
  }
  // After finishing: a short card in the chat and an email to the team (once; edits later don't post again).
  async function prefsDone() {
    const mine = prefsMine(); if (!mine) return;
    const th = S.D.threads.find((x) => x.kind === "general");
    const posted = S.D.messages.some((m) => (m.meta || {}).card === "prefs_done" && m.author_email === S.email);
    if (th && !posted) {
      const r = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, kind: "text", body: L() === "en" ? "I shared my preferences ✓" : "Compartí mis preferencias ✓", lang: L(), meta: { card: "prefs_done" }, client_id: uid() }).select().single();
      if (r.data) S.D.messages.push(r.data);
    }
    notify("prefs_done", mine.id);
  }
  // Chat cards.
  function prefsCard(m) {
    const en = L() === "en";
    if (isHousehold()) {
      const mine = prefsMine(), done = mine && mine.status === "completed", step = mine && mine.step ? Math.min(mine.step, PQ_N) : 0;
      return `<div class="card prefscard"><span class="lab">👋 ${en ? "Let's Get to Know You" : "Conozcámonos"}</span>
        <span class="small" style="color:var(--ink)">${en ? "9 quick questions, about 2 minutes, so we can work the way you like." : "9 preguntas rápidas, unos 2 minutos, para trabajar como te gusta."}</span>
        ${done ? `<span class="chip c-ok" style="align-self:flex-start">✓ ${en ? "Done, thank you" : "Listo, gracias"}</span>` : step ? `<span class="small">${step} ${en ? "of" : "de"} ${PQ_N} ${en ? "answered" : "contestadas"}</span>` : ""}
        <button class="btn small ${done ? "ghost" : "primary"}" data-act="prefs-open" style="align-self:flex-start">${done ? (en ? "See or change my answers" : "Ver o cambiar mis respuestas") : step ? (en ? "Continue" : "Continuar") : (en ? "Start" : "Empezar")}</button></div>`;
    }
    const rows = S.prefs || [], d = rows.filter((r) => r.status === "completed").length;
    return `<div class="card prefscard"><span class="lab">👋 ${en ? "Let's Get to Know You · sent" : "Conozcámonos · enviado"}</span><span class="small">${d} ${en ? "of" : "de"} ${rows.length} ${en ? "done" : "listos"}</span>${isTeam() ? `<button class="btn small ghost" data-go="prefs" style="align-self:flex-start">${en ? "Client preferences" : "Preferencias del cliente"}</button>` : ""}</div>`;
  }
  function prefsHomeCard() {
    if (!prefsOn() || !isHousehold()) return "";
    const mine = prefsMine(); if (!mine || mine.status === "completed") return "";
    const en = L() === "en", step = mine.step ? Math.min(mine.step, PQ_N) : 0;
    return `<section class="card prefscard" style="border:2px solid var(--gold,#C9A24B)"><span class="lab">👋 ${en ? "Let's Get to Know You" : "Conozcámonos"}</span><span class="small" style="color:var(--ink)">${step ? `${step} ${en ? "of" : "de"} ${PQ_N} ${en ? "answered" : "contestadas"}` : (en ? "9 quick questions · about 2 minutes" : "9 preguntas rápidas · unos 2 minutos")}</span>
      <button class="btn primary" data-act="prefs-open">${step ? (en ? "Continue" : "Continuar") : (en ? "Start" : "Empezar")}</button></section>`;
  }

  // ---- Team: Office > Client preferences (#prefs)
  function prefsStatus(r) {
    const en = L() === "en";
    if (!r) return ["c-mute", en ? "Not sent" : "No enviado"];
    if (r.status === "completed") return ["c-ok", `✓ ${en ? "Completed" : "Listo"} ${localMd(r.submitted_at || r.updated_at)}`];
    if (r.status === "in_progress") return ["c-info", `${en ? "In progress" : "En curso"} · ${Math.min(r.step || 0, PQ_N)} ${en ? "of" : "de"} ${PQ_N}`];
    return ["c-warn", en ? "Not started" : "Sin empezar"];
  }
  // Plain-words summary for the crew and office (built from the answers, no AI).
  function prefsSummary(a) {
    const en = L() === "en", out = [];
    const v = (id) => prefsLine(a, id);
    if (a.comm) out.push((en ? "Keep in touch: " : "Contacto: ") + v("comm").toLowerCase() + (a.channels && a.channels.length ? (en ? ", by " : ", por ") + v("channels").toLowerCase() : "") + ".");
    else if (a.channels && a.channels.length) out.push((en ? "Reach them by " : "Contactar por ") + v("channels").toLowerCase() + ".");
    if (a.priorities && a.priorities.length) out.push((en ? "Cares most about " : "Lo más importante: ") + v("priorities").toLowerCase() + ".");
    if (a.decisions) out.push((en ? "For choices: " : "Para decidir: ") + v("decisions").toLowerCase() + ".");
    if (a.surprises) out.push((en ? "Surprises: " : "Imprevistos: ") + v("surprises").toLowerCase() + ".");
    if ((a.home && a.home.length) || a.home_notes) out.push((en ? "Plan around: " : "Tomar en cuenta: ") + v("home") + ".");
    if (v("hours")) out.push((en ? "Hours: " : "Horario: ") + v("hours") + ".");
    if (a.materials) out.push((en ? "Materials: " : "Materiales: ") + v("materials").toLowerCase() + ".");
    if (v("last")) out.push(v("last") + ".");
    return out;
  }
  function pagePrefs() {
    const en = L() === "en";
    if (!prefsOn()) return `<section class="card"><b>${en ? "Client preferences need one database change first" : "Falta un cambio en la base de datos"}</b><span class="small">${en ? "Back up, then run supabase/changes/2026-12-30-client-preferences.sql." : "Respalda y corre el cambio de preferencias."}</span></section>`;
    const house = (S.D.members || []).filter((x) => ["decision", "viewer"].includes(x.role) && x.status !== "removed");
    const rows = S.prefs.filter((r) => !r.archived_at), byEmail = Object.fromEntries(rows.map((r) => [r.respondent_email, r]));
    const answered = rows.filter((r) => r.status !== "not_started" && Object.keys(r.answers || {}).length);
    const nm = (r) => (r.respondent_name || nameOf(r.respondent_email) || r.respondent_email).split(" ")[0];
    const qs = PQ();
    // Quick reference: one row per topic; when people differ, each person's answer is shown.
    const quick = qs.map((q) => {
      const vals = answered.map((r) => ({ r, v: prefsLine(r.answers || {}, q.id) })).filter((x) => x.v);
      if (!vals.length) return "";
      const same = vals.every((x) => x.v === vals[0].v);
      return `<div class="prefrow"><span class="small"><span aria-hidden="true">${q.icon}</span> ${esc(q.t)}</span>${same ? `<b>${esc(vals[0].v)}</b>` : `<div>${vals.map((x) => `<div><b>${esc(nm(x.r))}:</b> ${esc(x.v)}</div>`).join("")}<span class="chip c-warn">${en ? "Different answers" : "Respuestas diferentes"}</span></div>`}</div>`;
    }).join("");
    const hrs = answered.map((r) => (r.answers || {}).hours).find((h) => h && h.start && h.end);
    return `<section class="card"><h2>${en ? "Household" : "Familia"}</h2><div class="list">${house.map((x) => { const r = byEmail[x.email], st = prefsStatus(r); return `<div class="item" style="cursor:default"><div class="grow"><span class="ttl">${esc(x.name || x.email)}</span><span class="small">${x.role === "decision" ? (en ? "Decision-maker" : "Decide") : (en ? "Viewer" : "Solo ve")}${r && r.sent_at ? ` · ${en ? "sent" : "enviado"} ${localMd(r.sent_at)}` : ""}</span></div><span class="chip ${st[0]}">${esc(st[1])}</span></div>`; }).join("") || `<div class="empty">${en ? "Invite the family to the job first (People)." : "Primero invita a la familia (Personas)."}</div>`}</div>
        ${house.length ? `<button class="btn primary" data-act="prefs-send">${rows.some((r) => r.sent_at) ? (en ? "Send again in the chat" : "Mandar otra vez en el chat") : (en ? "Send “Let's Get to Know You” in the chat" : "Mandar “Conozcámonos” en el chat")}</button>` : ""}
        <span class="small">${en ? "9 quick questions, about 2 minutes. Each person answers for themselves and can change their answers later. Only the job team sees them." : "9 preguntas rápidas. Cada persona contesta por su cuenta y puede cambiarlas. Solo el equipo las ve."}</span></section>
      ${answered.length ? `<section class="card focal"><h2>${en ? "Quick reference" : "Referencia rápida"}</h2>${quick}
        ${hrs && isOwner() ? `<button class="btn ghost small" data-act="prefs-hours" data-a="${esc(hrs.start)}" data-b="${esc(hrs.end)}">${en ? `Use ${fTime(hrs.start)} – ${fTime(hrs.end)} as this job's standard hours` : `Usar ${fTime(hrs.start)} – ${fTime(hrs.end)} como horario normal`}</button>` : ""}</section>
      ${answered.map((r) => `<section class="card"><div class="rowh"><h2>${esc(r.respondent_name || r.respondent_email)}</h2><span class="chip ${prefsStatus(r)[0]}">${esc(prefsStatus(r)[1])}</span></div>
        <div class="small" style="color:var(--ink);display:flex;flex-direction:column;gap:4px">${prefsSummary(r.answers || {}).map((x) => `<span>${esc(x)}</span>`).join("")}</div></section>`).join("")}
      <div class="row" style="gap:8px"><button class="btn ghost grow" data-act="prefs-csv">${en ? "Export (CSV)" : "Exportar (CSV)"}</button><button class="btn ghost grow" data-act="prefs-copy">${en ? "Copy summary" : "Copiar resumen"}</button></div>` : ""}`;
  }
  async function prefsSend(btn) {
    const en = L() === "en";
    const house = (S.D.members || []).filter((x) => ["decision", "viewer"].includes(x.role) && x.status !== "removed");
    btn.disabled = true;
    const r = await sb.rpc("send_prefs", { p: S.project.id, p_emails: house.map((x) => x.email) });
    if (r.error || !(r.data > 0)) { btn.disabled = false; toast(t("not_saved"), true); return; }
    const th = S.D.threads.find((x) => x.kind === "general");
    if (th) {
      const msg = await sb.from("messages").insert({ project_id: S.project.id, thread_id: th.id, kind: "text", body: en ? "Let's Get to Know You: 9 quick questions so we can work the way you like." : "Conozcámonos: 9 preguntas rápidas para trabajar como te gusta.", lang: L(), meta: { card: "prefs" }, client_id: uid() }).select().single();
      if (msg.data) { api("translate", { message_id: msg.data.id }).catch(() => {}); notify("message", msg.data.id); }
    }
    toast(en ? "Sent to the family chat" : "Enviado al chat de la familia");
    await loadAll(); await loadPrefs(); render();
  }
  function prefsCsv() {
    const qs = PQ(), rows = (S.prefs || []).filter((r) => !r.archived_at);
    const q = (s) => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
    const head = ["Name", "Email", "Status", "Submitted", "Last updated"].concat(qs.map((x) => x.t));
    const lines = [head.map(q).join(",")].concat(rows.map((r) => [r.respondent_name, r.respondent_email, r.status, r.submitted_at || "", r.updated_at || ""].concat(qs.map((x) => prefsLine(r.answers || {}, x.id))).map(q).join(",")));
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `client-preferences-${(S.project.name || "job").replace(/[^\w-]+/g, "-")}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  async function boot() {
    if (!CFG.supabaseUrl || /YOUR-/.test(CFG.supabaseUrl)) { $app.innerHTML = `<div class="login"><div class="box"><h1>Almost set up</h1><p>Add the Supabase URL and publishable key to config.js.</p></div></div>`; return; }
    const { data } = await sb.auth.getSession();
    await onSession(data.session);
    sb.auth.onAuthStateChange((evt, s) => {
      if (evt === "SIGNED_IN" && !S.project && S.view !== "company") onSession(s);
      else if (evt === "TOKEN_REFRESHED") S.session = s;
      else if (evt === "SIGNED_OUT") { S.project = null; S.view = "job"; showLogin("email"); }
    });
  }
  window.RA = { S, render, loadAll }; // for testing
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", boot) : boot();
})();
