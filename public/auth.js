// Кіру, тіркелу, рөлдер (Supabase)
const EMAIL_DOMAIN = "ubt-math.app";
const ROLE_NAMES = { student: "Оқушы", teacher: "Мұғалім", admin: "Админ" };

const Auth = {
  sb: null,
  user: null,
  profile: null,
  ready: false,

  async init() {
    if (!window.supabase || !window.UBT_CONFIG) { this.ready = true; renderNav(); return; }
    this.sb = window.supabase.createClient(window.UBT_CONFIG.url, window.UBT_CONFIG.key);
    const { data } = await this.sb.auth.getSession();
    await this.load(data.session);
    this.sb.auth.onAuthStateChange((_e, session) => { setTimeout(() => this.load(session), 0); });
    this.ready = true;
  },

  async load(session) {
    const user = session ? session.user : null;
    if (user && this.user && this.profile && user.id === this.user.id) { renderNav(); return; }
    let profile = null;
    if (user) {
      const { data } = await this.sb.from("profiles").select("*").eq("id", user.id).single();
      profile = data;
    }
    this.user = user;
    this.profile = profile;
    renderNav();
  },

  toEmail(login) { return `${login.trim().toLowerCase()}@${EMAIL_DOMAIN}`; },
  validLogin(login) { return /^[a-z0-9_.-]{3,20}$/.test(login.trim().toLowerCase()); },

  async signIn(login, password) {
    const { error } = await this.sb.auth.signInWithPassword({ email: this.toEmail(login), password });
    if (error) throw new Error("Логин немесе құпиясөз қате.");
  },

  async signUp(fullName, login, password) {
    if (!this.validLogin(login)) throw new Error("Логин 3–20 таңба: латын әріптері, сандар, _ . -");
    if (password.length < 6) throw new Error("Құпиясөз кемінде 6 таңба болуы керек.");
    const { data: taken } = await this.sb.rpc("username_taken", { u: login.trim() });
    if (taken) throw new Error("Бұл логин бос емес, басқасын таңдаңыз.");
    const { error } = await this.sb.auth.signUp({
      email: this.toEmail(login), password,
      options: { data: { username: login.trim().toLowerCase(), full_name: fullName.trim() } },
    });
    if (error) throw new Error("Тіркелу сәтсіз: " + error.message);
    await this.signIn(login, password);
  },

  async api(payload) {
    const { data } = await this.sb.auth.getSession();
    const r = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session ? data.session.access_token : ""}` },
      body: JSON.stringify(payload),
    });
    const out = await r.json().catch(() => ({ error: "Сервер жауап бермеді" }));
    if (!r.ok) throw new Error(out.error || "Қате");
    return out;
  },

  async signOut() { await this.sb.auth.signOut(); location.hash = "#/"; },

  async saveResult(item, details) {
    if (!this.user) return;
    await this.sb.from("results").insert({ title: item.title, got: item.got, max: item.max, details });
  },
};

function renderNav() {
  const nav = document.getElementById("nav");
  if (!nav) return;
  const p = Auth.profile;
  nav.innerHTML = `<a href="#/">Басты бет</a><a href="#/goals/matsauat">Мақсаттар</a>` + (p
    ? `<a href="#/cabinet">Кабинет</a>${["teacher", "admin"].includes(p.role) ? `<a href="#/monitoring/matsauat/all/topics">Мониторинг</a>` : ""}<span class="who">${esc(p.full_name || p.username)} <span class="tag">${ROLE_NAMES[p.role]}</span></span><a href="#/logout">Шығу</a>`
    : `<a href="#/history">Нәтижелер</a><a href="#/login">Кіру</a>`);
}

// ---------- Беттер ----------
function loginPage(mode) {
  stopTimer();
  if (!Auth.sb) { app.innerHTML = `<div class="card"><p>Кіру жүйесі әлі бапталмаған.</p></div>`; return; }
  const reg = mode === "register";
  app.innerHTML = `
    <div class="card auth">
      <h1>${reg ? "Тіркелу" : "Кіру"}</h1>
      <form id="authForm">
        ${reg ? `<label>Аты-жөні<input name="name" required maxlength="60" placeholder="Айгерім Серікқызы"></label>` : ""}
        <label>Логин<input name="login" required autocomplete="username" placeholder="aigerim" autocapitalize="none"></label>
        <label>Құпиясөз<input name="password" type="password" required autocomplete="${reg ? "new-password" : "current-password"}" minlength="6"></label>
        <div class="err" id="err"></div>
        <button class="btn" type="submit">${reg ? "Тіркелу" : "Кіру"}</button>
      </form>
      <p class="switch">${reg ? 'Аккаунтыңыз бар ма? <a href="#/login">Кіру</a>' : 'Логин мен құпиясөзді мұғаліміңізден алыңыз.'}</p>
    </div>`;
  const form = document.getElementById("authForm");
  form.onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(form), btn = form.querySelector("button");
    btn.disabled = true; document.getElementById("err").textContent = "";
    try {
      if (reg) await Auth.signUp(f.get("name"), f.get("login"), f.get("password"));
      else await Auth.signIn(f.get("login"), f.get("password"));
      await Auth.load((await Auth.sb.auth.getSession()).data.session);
      location.hash = "#/cabinet";
    } catch (err) {
      document.getElementById("err").textContent = err.message;
      btn.disabled = false;
    }
  };
}

const pct = (g, m) => (m ? Math.round((g / m) * 100) : 0);
const fmtDate = d => new Date(d).toLocaleString("kk-KZ", { dateStyle: "short", timeStyle: "short" });

async function cabinetPage() {
  stopTimer();
  if (!Auth.profile) { location.hash = "#/login"; return; }
  const p = Auth.profile;
  app.innerHTML = `<h1>Жеке кабинет</h1><p class="lead">${esc(p.full_name || p.username)} · ${ROLE_NAMES[p.role]} · логин: ${esc(p.username)}</p><div id="cab">Жүктелуде…</div>`;
  const box = document.getElementById("cab");
  if (p.role === "student") return studentView(box, p.id);
  box.innerHTML = `<div class="card"><b>Мониторинг:</b> оқушылардың тақырыптар бойынша нәтижесі. <a class="btn small" href="#/monitoring/matsauat/all/topics">Ашу</a></div><div id="acc"></div><div id="main"></div>`;
  accountsSection(document.getElementById("acc"), p.role);
  if (p.role === "teacher") return teacherView(document.getElementById("main"));
  return adminView(document.getElementById("main"));
}

async function studentView(box, userId, heading) {
  const { data: rows } = await Auth.sb.from("results").select("*").eq("user_id", userId).order("created_at", { ascending: false });
  const list = rows || [];
  const avg = list.length ? Math.round(list.reduce((s, r) => s + pct(r.got, r.max), 0) / list.length) : 0;
  const best = list.reduce((b, r) => Math.max(b, pct(r.got, r.max)), 0);
  box.innerHTML = `${heading || ""}
    <div class="facts">
      <div class="fact"><b>${list.length}</b><span>тапсырылған тест</span></div>
      <div class="fact"><b>${avg}%</b><span>орташа нәтиже</span></div>
      <div class="fact"><b>${best}%</b><span>ең жақсы нәтиже</span></div>
    </div>
    ${goalTable(aggregateGoals(list), "Оқу мақсаттары бойынша жалпы нәтиже")}
    <h2>Нәтижелер</h2>
    ${list.length ? `<table><tr><th>Күні</th><th>Тест</th><th>Балл</th><th>%</th></tr>
      ${list.map(r => `<tr><td>${fmtDate(r.created_at)}</td><td>${esc(r.title)}</td><td>${r.got} / ${r.max}</td><td>${pct(r.got, r.max)}%</td></tr>`).join("")}</table>`
      : `<div class="card"><p>Әзірге нәтиже жоқ.</p><a class="btn" href="#/">Тест тапсыру</a></div>`}`;
}

async function teacherView(box) {
  const [{ data: profs }, { data: res }] = await Promise.all([
    Auth.sb.from("profiles").select("*").eq("role", "student").order("full_name"),
    Auth.sb.from("results").select("user_id,got,max,created_at"),
  ]);
  const stats = {};
  (res || []).forEach(r => {
    const s = stats[r.user_id] || (stats[r.user_id] = { n: 0, sum: 0, last: null });
    s.n++; s.sum += pct(r.got, r.max);
    if (!s.last || r.created_at > s.last) s.last = r.created_at;
  });
  const students = profs || [];
  box.innerHTML = `<h2>Оқушылар (${students.length})</h2>
    ${students.length ? `<table><tr><th>Аты-жөні</th><th>Логин</th><th>Тест саны</th><th>Орташа %</th><th>Соңғы тест</th><th></th></tr>
      ${students.map(s => { const st = stats[s.id] || { n: 0, sum: 0 };
        return `<tr class="click" data-id="${s.id}" data-name="${esc(s.full_name || s.username)}"><td>${esc(s.full_name || "—")}</td><td>${esc(s.username)}</td><td>${st.n}</td><td>${st.n ? Math.round(st.sum / st.n) + "%" : "—"}</td><td>${st.last ? fmtDate(st.last) : "—"}</td><td><button class="btn ghost small" data-reset="${s.id}">Құпиясөзді жаңарту</button></td></tr>`; }).join("")}</table>
      <p class="hint">Оқушының нәтижелерін көру үшін жолды басыңыз.</p>`
      : `<div class="card"><p>Әзірге тіркелген оқушы жоқ.</p></div>`}
    <div id="detail"></div>`;
  box.querySelectorAll("[data-reset]").forEach(b => b.onclick = async e => {
    e.stopPropagation();
    b.disabled = true;
    try {
      const r = await Auth.api({ action: "reset", userId: b.dataset.reset });
      showCredentials([{ full_name: r.full_name, username: r.username, password: r.password }], "Жаңа құпиясөз");
    } catch (err) { alertBox(err.message); }
    b.disabled = false;
  });
  box.querySelectorAll("tr.click").forEach(tr => tr.onclick = () => {
    const d = document.getElementById("detail");
    studentView(d, tr.dataset.id, `<h2>${esc(tr.dataset.name)} — нәтижелері</h2>`).then(() => d.scrollIntoView({ behavior: "smooth" }));
  });
}

async function adminView(box) {
  const { data: profs } = await Auth.sb.from("profiles").select("*").order("created_at");
  const users = profs || [];
  const counts = { student: 0, teacher: 0, admin: 0 };
  users.forEach(u => counts[u.role]++);
  box.innerHTML = `
    <div class="facts">
      <div class="fact"><b>${counts.student}</b><span>оқушы</span></div>
      <div class="fact"><b>${counts.teacher}</b><span>мұғалім</span></div>
      <div class="fact"><b>${counts.admin}</b><span>админ</span></div>
    </div>
    <h2>Пайдаланушылар</h2>
    <table><tr><th>Аты-жөні</th><th>Логин</th><th>Тіркелген</th><th>Рөлі</th></tr>
      ${users.map(u => `<tr><td>${esc(u.full_name || "—")}</td><td>${esc(u.username)}</td><td>${fmtDate(u.created_at)}</td>
        <td>${u.id === Auth.user.id ? ROLE_NAMES[u.role] + " (сіз)" : `<select data-id="${u.id}">${Object.entries(ROLE_NAMES).map(([k, v]) => `<option value="${k}" ${k === u.role ? "selected" : ""}>${v}</option>`).join("")}</select>`}</td></tr>`).join("")}
    </table>
    <p class="hint" id="saveMsg">Рөлді өзгерту үшін тізімнен таңдаңыз — бірден сақталады.</p>
    <h2>Оқушылар нәтижелері</h2><div id="teach"></div>`;
  box.querySelectorAll("select[data-id]").forEach(sel => sel.onchange = async () => {
    const { error } = await Auth.sb.from("profiles").update({ role: sel.value }).eq("id", sel.dataset.id);
    document.getElementById("saveMsg").textContent = error ? "Қате: " + error.message : "✅ Рөл сақталды.";
  });
  teacherView(document.getElementById("teach"));
}

// ---------- Аккаунт жасау ----------
function accountsSection(box, role) {
  box.innerHTML = `
    <div class="card">
      <h2 style="margin-top:0">Оқушыларға логин мен құпиясөз жасау</h2>
      <p class="hint">Әр жолға бір адамның аты-жөнін жазыңыз (бір рет 100-ге дейін). Логин мен құпиясөз автоматты түрде жасалады.</p>
      <textarea id="names" rows="6" placeholder="Айгерім Серікқызы&#10;Нұрлан Әбдіров&#10;Дана Қасымова"></textarea>
      <div class="row">
        ${role === "admin" ? `<select id="newRole"><option value="student">Оқушы</option><option value="teacher">Мұғалім</option></select>` : ""}
        <button class="btn" id="createBtn">Аккаунттарды жасау</button>
      </div>
      <div class="err" id="accErr"></div>
      <div id="creds"></div>
    </div>`;
  document.getElementById("createBtn").onclick = async () => {
    const names = document.getElementById("names").value.split("\n").map(s => s.trim()).filter(Boolean);
    const err = document.getElementById("accErr"), btn = document.getElementById("createBtn");
    err.textContent = "";
    if (!names.length) { err.textContent = "Кемінде бір аты-жөнін жазыңыз."; return; }
    btn.disabled = true; btn.textContent = "Жасалуда…";
    try {
      const sel = document.getElementById("newRole");
      const r = await Auth.api({ action: "create", names, role: sel ? sel.value : "student" });
      document.getElementById("names").value = "";
      showCredentials(r.created, "Жасалған аккаунттар");
      if (Auth.profile.role === "teacher") teacherView(document.getElementById("main"));
      else adminView(document.getElementById("main"));
    } catch (e2) { err.textContent = e2.message; }
    btn.disabled = false; btn.textContent = "Аккаунттарды жасау";
  };
}

function showCredentials(list, title) {
  const box = document.getElementById("creds") || document.getElementById("acc");
  const text = list.map(c => `${c.full_name}\tЛогин: ${c.username}\tҚұпиясөз: ${c.password}`).join("\n");
  const csv = "Аты-жөні,Логин,Құпиясөз\n" + list.map(c => `"${c.full_name.replace(/"/g, '""')}",${c.username},${c.password}`).join("\n");
  box.innerHTML = `
    <h3>${esc(title)}</h3>
    <p class="warn">⚠️ Құпиясөздер тек қазір көрсетіледі. Көшіріп алыңыз немесе файлға сақтаңыз.</p>
    <table><tr><th>Аты-жөні</th><th>Логин</th><th>Құпиясөз</th></tr>
      ${list.map(c => `<tr><td>${esc(c.full_name)}</td><td><code>${esc(c.username)}</code></td><td><code>${esc(c.password)}</code></td></tr>`).join("")}</table>
    <div class="row">
      <button class="btn ghost" id="copyCreds">Көшіру</button>
      <a class="btn ghost" id="dlCreds" download="ubt-math-logins.csv">CSV жүктеу</a>
      <button class="btn ghost" onclick="window.print()">Басып шығару</button>
    </div>`;
  document.getElementById("dlCreds").href = "data:text/csv;charset=utf-8," + encodeURIComponent("\uFEFF" + csv);
  document.getElementById("copyCreds").onclick = async e => {
    try { await navigator.clipboard.writeText("Сайт: https://ubt-math.vercel.app\n" + text); e.target.textContent = "✅ Көшірілді"; }
    catch { e.target.textContent = "Көшіру мүмкін болмады"; }
  };
  box.scrollIntoView({ behavior: "smooth" });
}

function alertBox(msg) {
  const d = document.createElement("div");
  d.className = "card err"; d.textContent = msg;
  app.prepend(d); setTimeout(() => d.remove(), 5000);
}

function aggregateGoals(results) {
  const agg = {};
  results.forEach(r => {
    const goals = r.details && r.details.goals;
    if (!goals) return;
    Object.entries(goals).forEach(([code, v]) => {
      agg[code] = agg[code] || { got: 0, max: 0 };
      agg[code].got += v.got; agg[code].max += v.max;
    });
  });
  return agg;
}

// ---------- Мониторинг (мұғалім/админ) ----------
const PERIODS = { all: "Барлық уақыт", "30": "Соңғы 30 күн", "7": "Соңғы 7 күн" };
const VIEWS = { topics: "Тақырыптар бойынша", sub: "Тақырыпшалар бойынша" };
const topicOf = code => code.split(".").slice(0, 2).join(".");

async function monitoringPage(subj, period, view) {
  stopTimer();
  if (!Auth.profile || !["teacher", "admin"].includes(Auth.profile.role)) { location.hash = Auth.profile ? "#/cabinet" : "#/login"; return; }
  if (!GOALS[subj]) subj = "matsauat";
  if (!PERIODS[period]) period = "all";
  if (!VIEWS[view]) view = "topics";
  const topics = GOALS[subj].flatMap(s => s.topics);
  const sub = view === "sub";
  // Бірлік: тақырып немесе тақырыпша
  const units = sub
    ? topics.flatMap(t => t.goals.map(g => ({ code: g.code, name: g.short, full: `${g.short}: ${g.text}`, topic: t })))
    : topics.map(t => ({ code: t.code, name: t.name, full: t.name, topic: t }));
  const unitOf = code => (sub ? code : topicOf(code));
  const unitSet = new Set(units.map(u => u.code));
  const link = (s2, p2, v2) => `#/monitoring/${s2}/${p2}/${v2}`;

  app.innerHTML = `
    <h1>Мониторинг</h1>
    <p class="lead">Оқушылардың ${sub ? "тақырыпшалар (оқу мақсаттары)" : "спецификация тақырыптары"} бойынша нәтижесі, %.</p>
    <div class="tabs">
      <a class="${subj === "matsauat" ? "active" : ""}" href="${link("matsauat", period, view)}">Математикалық сауаттылық</a>
      <a class="${subj === "math" ? "active" : ""}" href="${link("math", period, view)}">Математика</a>
    </div>
    <div class="tabs">
      ${Object.entries(VIEWS).map(([k, v]) => `<a class="${k === view ? "active" : ""}" href="${link(subj, period, k)}">${v}</a>`).join("")}
      <span style="flex:1"></span>
      ${Object.entries(PERIODS).map(([k, v]) => `<a class="${k === period ? "active" : ""}" href="${link(subj, k, view)}">${v}</a>`).join("")}
    </div>
    <div id="mon">Жүктелуде…</div>`;

  let q = Auth.sb.from("results").select("user_id,details,created_at");
  if (period !== "all") q = q.gte("created_at", new Date(Date.now() - (+period) * 864e5).toISOString());
  const [{ data: profs }, { data: res }] = await Promise.all([
    Auth.sb.from("profiles").select("id,full_name,username").eq("role", "student").order("full_name"),
    q,
  ]);
  const students = profs || [];
  const cell = {}, cls = {}, tests = {};
  (res || []).forEach(r => {
    const goals = r.details && r.details.goals;
    if (!goals) return;
    let touched = false;
    Object.entries(goals).forEach(([code, v]) => {
      const u = unitOf(code);
      if (!unitSet.has(u)) return;
      touched = true;
      const k = r.user_id + "|" + u;
      cell[k] = cell[k] || { got: 0, max: 0 }; cell[k].got += v.got; cell[k].max += v.max;
      cls[u] = cls[u] || { got: 0, max: 0 }; cls[u].got += v.got; cls[u].max += v.max;
    });
    if (touched) tests[r.user_id] = (tests[r.user_id] || 0) + 1;
  });
  const pctOf = v => (v && v.max ? Math.round((v.got / v.max) * 100) : null);
  const badge = p => (p === null ? `<span class="empty">—</span>` : `<span class="pct ${p >= 80 ? "hi" : p >= 50 ? "mid" : "lo"}">${p}</span>`);
  const totalOf = id => { let g = 0, m = 0; units.forEach(u => { const v = cell[id + "|" + u.code]; if (v) { g += v.got; m += v.max; } }); return pctOf({ got: g, max: m }); };

  const box = document.getElementById("mon");
  if (!students.length) { box.innerHTML = `<div class="card"><p>Әзірге оқушы жоқ. Кабинетте оқушыларға логин жасаңыз.</p><a class="btn" href="#/cabinet">Кабинетке</a></div>`; return; }

  const weak = units.map(u => ({ u, p: pctOf(cls[u.code]) })).filter(x => x.p !== null && x.p < 80).sort((a, b) => a.p - b.p).slice(0, sub ? 5 : 3);
  const active = students.filter(s => tests[s.id]).length;
  let g0 = 0, m0 = 0; Object.values(cls).forEach(v => { g0 += v.got; m0 += v.max; });
  const avgAll = pctOf({ got: g0, max: m0 });

  // Тақырыпша режимінде екі қатарлы тақырып
  const head = sub
    ? `<tr><th class="sticky" rowspan="2">Оқушы</th><th rowspan="2">Тест</th><th rowspan="2">Жалпы</th>${topics.map(t => `<th class="grp" colspan="${t.goals.length}" title="${esc(t.name)}">${t.code}</th>`).join("")}</tr>
       <tr>${units.map(u => `<th class="subh" title="${esc(u.full)}">${esc(u.name)}</th>`).join("")}</tr>`
    : `<tr><th class="sticky">Оқушы</th><th>Тест</th><th>Жалпы</th>${units.map(u => `<th title="${esc(u.full)}">${u.code.split(".")[1]}</th>`).join("")}</tr>`;

  box.innerHTML = `
    <div class="facts">
      <div class="fact"><b>${students.length}</b><span>оқушы</span></div>
      <div class="fact"><b>${active}</b><span>тест тапсырғандар</span></div>
      <div class="fact"><b>${avgAll === null ? "—" : avgAll + "%"}</b><span>сынып бойынша орташа</span></div>
      <div class="fact"><b>${units.length}</b><span>${sub ? "тақырыпша" : "тақырып"}</span></div>
    </div>
    ${weak.length ? `<div class="card warnbox"><b>Ең әлсіз ${sub ? "тақырыпшалар" : "тақырыптар"}:</b> ${weak.map(x => `<a href="#/practice/${subj}/${encodeURIComponent(x.u.code)}">${x.u.code}</a> ${esc(x.u.name)} — <b>${x.p}%</b>`).join("; ")}</div>` : (avgAll === null ? `<div class="card"><p>Бұл кезеңде нәтиже жоқ. Оқушылар тест тапсырғанда кесте толады.</p></div>` : `<div class="card okbox"><b>Әлсіз ${sub ? "тақырыпша" : "тақырып"} жоқ</b> — барлығы 80% және жоғары.</div>`)}
    <div class="scroll">
    <table class="mon ${sub ? "subview" : ""}">
      ${head}
      ${students.map(s => `<tr><td class="sticky">${esc(s.full_name || s.username)}</td><td>${tests[s.id] || 0}</td><td>${badge(totalOf(s.id))}</td>${units.map(u => `<td title="${esc(u.code + " " + u.name)}">${badge(pctOf(cell[s.id + "|" + u.code]))}</td>`).join("")}</tr>`).join("")}
      <tr class="avg"><td class="sticky">Сынып бойынша</td><td></td><td>${badge(avgAll)}</td>${units.map(u => `<td>${badge(pctOf(cls[u.code]))}</td>`).join("")}</tr>
    </table>
    </div>
    <div class="row"><button class="btn ghost" id="csvMon">Excel (CSV) жүктеу</button></div>
    <h2>${sub ? "Тақырыпшалар" : "Тақырыптар"} бойынша сынып нәтижесі</h2>
    <table><tr><th>Код</th>${sub ? "<th>Тақырып</th>" : ""}<th>${sub ? "Тақырыпша" : "Тақырып"}</th><th>Сынып %</th><th>Тапсырғандар</th></tr>
      ${units.map(u => { const n = students.filter(s => cell[s.id + "|" + u.code]).length;
        return `<tr><td>${u.code}</td>${sub ? `<td>${esc(u.topic.code)}</td>` : ""}<td title="${esc(u.full)}">${esc(u.name)}</td><td>${badge(pctOf(cls[u.code]))}</td><td>${n} / ${students.length}</td></tr>`; }).join("")}</table>
    <p class="hint">Түстер: жасыл — 80% және жоғары, сары — 50–79%, қызыл — 50%-дан төмен, «—» — бұл ${sub ? "тақырыпша" : "тақырып"} бойынша сұрақ тапсырмаған. Баған атауының үстіне меңзерді апарсаңыз, толық атауы шығады.</p>`;

  document.getElementById("csvMon").onclick = () => {
    const headRow = ["Оқушы", "Логин", "Тест саны", "Жалпы %", ...units.map(u => `${u.code} ${u.name}`)];
    const rows = students.map(s => [s.full_name, s.username, tests[s.id] || 0, totalOf(s.id) ?? "", ...units.map(u => pctOf(cell[s.id + "|" + u.code]) ?? "")]);
    rows.push(["Сынып бойынша", "", "", avgAll ?? "", ...units.map(u => pctOf(cls[u.code]) ?? "")]);
    const csv = [headRow, ...rows].map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = "data:text/csv;charset=utf-8," + encodeURIComponent("﻿" + csv);
    a.download = `monitoring-${subj}-${sub ? "taqyrypsha" : "taqyryp"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };
}
