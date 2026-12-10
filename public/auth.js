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
    ? `<a href="#/cabinet">Кабинет</a><span class="who">${esc(p.full_name || p.username)} <span class="tag">${ROLE_NAMES[p.role]}</span></span><a href="#/logout">Шығу</a>`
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
  box.innerHTML = `<div id="acc"></div><div id="main"></div>`;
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
