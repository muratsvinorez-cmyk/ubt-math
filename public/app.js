const app = document.getElementById("app");
const LETTERS = "ABCDEF";
let state = null;
let timerId = null;

function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

// ҰБТ бағалау ережесі
function scoreQ(q, sel) {
  sel = sel || [];
  if (q.type === "single") return sel.length === 1 && sel[0] === q.answer[0] ? 1 : 0;
  const k = q.answer.length;
  const c = sel.filter(i => q.answer.includes(i)).length;
  const w = sel.length - c;
  if (w >= 2) return 0;
  if (c === k) return w === 0 ? 2 : 1;
  if (k >= 2 && c === k - 1) return 1;
  return 0;
}
const maxQ = q => (q.type === "multi" ? 2 : 1);

function loadHistory() { try { return JSON.parse(localStorage.getItem("ubt_history") || "[]"); } catch { return []; } }
function saveHistory(item) { try { const h = loadHistory(); h.unshift(item); localStorage.setItem("ubt_history", JSON.stringify(h.slice(0, 50))); } catch {} }

// ---------- Беттер ----------
function home() {
  stopTimer();
  const m = SUBJECTS.math.questions.length, s = SUBJECTS.matsauat.questions.length;
  app.innerHTML = `
    <h1>ҰБТ-ға математикадан дайындал</h1>
    <p class="lead">Математика мен математикалық сауаттылық бойынша тесттер, жауаптың түсіндірмесі және уақыты шектелген сынақ.</p>
    <div class="facts">
      <div class="fact"><b>120</b><span>ҰБТ-дағы тапсырма</span></div>
      <div class="fact"><b>140</b><span>ең жоғары балл</span></div>
      <div class="fact"><b>240</b><span>минут</span></div>
      <div class="fact"><b>${m + s}</b><span>сайттағы сұрақ</span></div>
    </div>
    <h2>Жаттығу</h2>
    <div class="grid">
      <div class="card"><h3>Математикалық сауаттылық</h3><p>${s} сұрақ · жауап бірден тексеріледі</p><a class="btn" href="#/practice/matsauat">Бастау</a></div>
      <div class="card"><h3>Математика (бейіндік)</h3><p>${m} сұрақ · контекстік және бірнеше жауапты тапсырмалар</p><a class="btn" href="#/practice/math">Бастау</a></div>
    </div>
    <h2>ҰБТ сынағы</h2>
    <div class="card">
      <h3>Толық сынақ</h3>
      <p>Мат. сауаттылық (${SUBJECTS.matsauat.examCount} сұрақ) + Математика (${m} сұрақ). Әр сұраққа 2 минут, ҰБТ ережесімен бағаланады.</p>
      <a class="btn" href="#/exam">Сынақты бастау</a>
    </div>
    <h2>ҰБТ форматы</h2>
    <div class="card"><p style="color:var(--text)">
      Міндетті пәндер: Қазақстан тарихы (20), математикалық сауаттылық (10), оқу сауаттылығы (10). Екі бейіндік пән — әрқайсысы 40 тапсырма.
      Бір дұрыс жауапты тапсырма — 1 балл. Бір немесе бірнеше дұрыс жауапты тапсырма — 2 балл: бәрі дұрыс болса 2, бір қате болса 1, екі және одан көп қате болса 0.
    </p></div>`;
}

function startPractice(key) {
  stopTimer();
  const subj = SUBJECTS[key];
  state = { mode: "practice", key, title: subj.name, qs: shuffle(subj.questions), i: 0, sel: {}, checked: {} };
  renderQuestion();
}

function startExam() {
  stopTimer();
  const ms = shuffle(SUBJECTS.matsauat.questions).slice(0, SUBJECTS.matsauat.examCount).map(q => ({ ...q, subj: "matsauat" }));
  const math = SUBJECTS.math.questions;
  const ordered = [...math.filter(q => q.type === "single" && !q.context), ...math.filter(q => q.context), ...math.filter(q => q.type === "multi")]
    .map(q => ({ ...q, subj: "math" }));
  const qs = [...ms, ...ordered];
  state = { mode: "exam", title: "ҰБТ сынағы", qs, i: 0, sel: {}, endAt: Date.now() + qs.length * 2 * 60 * 1000 };
  timerId = setInterval(tick, 1000);
  renderQuestion();
}

function tick() {
  const el = document.getElementById("timer");
  const left = Math.max(0, state.endAt - Date.now());
  if (el) {
    const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
    el.textContent = `⏱ ${mm}:${String(ss).padStart(2, "0")}`;
    el.classList.toggle("low", left < 5 * 60000);
  }
  if (left <= 0) finishExam();
}
function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }

function renderQuestion() {
  const s = state, q = s.qs[s.i], sel = s.sel[s.i] || [];
  const checked = s.mode === "practice" && s.checked[s.i];
  const subjName = s.mode === "exam" ? SUBJECTS[q.subj].name : "";
  const opts = q.options.map((o, idx) => {
    let cls = sel.includes(idx) ? "sel" : "";
    if (checked) cls = q.answer.includes(idx) ? "ok" : sel.includes(idx) ? "bad" : "";
    return `<button class="opt ${cls}" data-i="${idx}" ${checked ? "disabled" : ""}><span class="letter">${LETTERS[idx]}</span>${esc(o)}</button>`;
  }).join("");
  const last = s.i === s.qs.length - 1;
  let actions = "";
  if (s.mode === "practice") {
    actions = checked
      ? `<button class="btn" id="next">${last ? "Аяқтау" : "Келесі →"}</button>`
      : `<button class="btn" id="check" ${sel.length ? "" : "disabled"}>Тексеру</button>`;
  } else {
    actions = `${s.i > 0 ? '<button class="btn ghost" id="prev">← Алдыңғы</button>' : ""}
      ${last ? "" : '<button class="btn ghost" id="nextq">Келесі →</button>'}
      <button class="btn" id="finish">Сынақты аяқтау</button>`;
  }
  app.innerHTML = `
    <div class="bar"><b>${esc(s.title)}${subjName ? `<span class="tag">${esc(subjName)}</span>` : ""}</b>
      <span>${s.i + 1} / ${s.qs.length}</span>
      ${s.mode === "exam" ? '<span class="timer" id="timer"></span>' : ""}</div>
    <div class="progress"><div style="width:${((s.i + 1) / s.qs.length) * 100}%"></div></div>
    <div class="card">
      ${q.context ? `<div class="context">${esc(q.context)}</div>` : ""}
      <p class="qtext">${esc(q.q)}</p>
      <div class="hint">${q.type === "multi" ? "Бір немесе бірнеше дұрыс жауапты таңдаңыз (2 балл)" : "Бір дұрыс жауапты таңдаңыз (1 балл)"}</div>
      ${opts}
      ${checked ? `<div class="explain"><b>${scoreQ(q, sel) === maxQ(q) ? "✅ Дұрыс!" : scoreQ(q, sel) > 0 ? "🟡 Жартылай дұрыс" : "❌ Қате"}</b> ${scoreQ(q, sel)}/${maxQ(q)} балл<br>${esc(q.explain)}</div>` : ""}
      <div class="row">${actions}</div>
    </div>
    ${s.mode === "exam" ? `<div class="nav-q">${s.qs.map((_, k) => `<button data-go="${k}" class="${(s.sel[k] || []).length ? "done" : ""} ${k === s.i ? "cur" : ""}">${k + 1}</button>`).join("")}</div>` : ""}`;

  app.querySelectorAll(".opt").forEach(b => b.onclick = () => {
    const idx = +b.dataset.i;
    let cur = s.sel[s.i] || [];
    if (q.type === "single") cur = [idx];
    else cur = cur.includes(idx) ? cur.filter(x => x !== idx) : [...cur, idx];
    s.sel[s.i] = cur; renderQuestion();
  });
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on("check", () => { s.checked[s.i] = true; renderQuestion(); });
  on("next", () => { if (last) finishPractice(); else { s.i++; renderQuestion(); } });
  on("prev", () => { s.i--; renderQuestion(); });
  on("nextq", () => { s.i++; renderQuestion(); });
  on("finish", () => {
    const empty = s.qs.length - Object.values(s.sel).filter(a => a.length).length;
    if (empty === 0 || confirmFinish(empty)) finishExam();
  });
  app.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { s.i = +b.dataset.go; renderQuestion(); });
  if (s.mode === "exam") tick();
  window.scrollTo(0, 0);
}

function confirmFinish(empty) {
  const box = document.createElement("div");
  box.className = "card"; box.style.marginTop = "14px";
  box.innerHTML = `<b>${empty} сұраққа жауап берілмеген.</b> Сонда да аяқтайсыз ба? <div class="row"><button class="btn" id="yes">Иә, аяқтау</button><button class="btn ghost" id="no">Жоқ, жалғастыру</button></div>`;
  app.querySelector(".card").after(box);
  box.querySelector("#yes").onclick = finishExam;
  box.querySelector("#no").onclick = () => box.remove();
  return false;
}

function totals() {
  const by = {};
  let got = 0, max = 0;
  state.qs.forEach((q, k) => {
    const g = scoreQ(q, state.sel[k]), m = maxQ(q);
    got += g; max += m;
    const name = q.subj ? SUBJECTS[q.subj].name : state.title;
    by[name] = by[name] || { got: 0, max: 0 };
    by[name].got += g; by[name].max += m;
  });
  return { got, max, by };
}

function record(title, t) { const item = { date: Date.now(), title, got: t.got, max: t.max }; saveHistory(item); if (typeof Auth !== "undefined") Auth.saveResult(item, t.by); }
function finishPractice() { const t = totals(); record(state.title + " (жаттығу)", t); renderResult(t); }
function finishExam() { if (!state || state.done) return; state.done = true; stopTimer(); const t = totals(); record("ҰБТ сынағы", t); renderResult(t); }

function renderResult(t) {
  const pct = Math.round((t.got / t.max) * 100);
  const rows = Object.entries(t.by).map(([n, v]) => `<tr><td>${esc(n)}</td><td>${v.got} / ${v.max}</td></tr>`).join("");
  const review = state.qs.map((q, k) => {
    const sel = state.sel[k] || [], g = scoreQ(q, sel), m = maxQ(q);
    const cls = g === m ? "okb" : g > 0 ? "half" : "badb";
    const yours = sel.length ? sel.map(i => LETTERS[i]).join(", ") : "—";
    const right = q.answer.map(i => `${LETTERS[i]}) ${esc(q.options[i])}`).join("; ");
    return `<div class="res-item ${cls}"><b>${k + 1}. ${esc(q.q)}</b><br>
      <small>Сіздің жауабыңыз: ${yours} · Дұрысы: ${right} · ${g}/${m} балл</small><br><small>${esc(q.explain)}</small></div>`;
  }).join("");
  app.innerHTML = `
    <div class="card" style="text-align:center">
      <h1>Нәтиже</h1>
      <div class="score">${t.got} / ${t.max}</div>
      <p class="lead">${pct}% · ${pct >= 80 ? "Керемет нәтиже! 🎉" : pct >= 50 ? "Жақсы, бірақ әлі де дайындалу керек 💪" : "Тақырыптарды қайталап, қайта тапсырып көріңіз 📚"}</p>
      <table><tr><th>Пән</th><th>Балл</th></tr>${rows}</table>
      <div class="row" style="justify-content:center"><a class="btn" href="#/">Басты бетке</a>${typeof Auth !== "undefined" && Auth.profile ? '<a class="btn ghost" href="#/cabinet">Кабинетке</a>' : '<a class="btn ghost" href="#/register">Нәтижені сақтау үшін тіркеліңіз</a>'}</div>
    </div>
    <h2>Жауаптарды талдау</h2>
    <div class="card">${review}</div>`;
  window.scrollTo(0, 0);
}

function history() {
  stopTimer();
  const h = loadHistory();
  app.innerHTML = `<h1>Менің нәтижелерім</h1><p class="lead">Нәтижелер тек осы браузерде сақталады.</p>
    ${h.length ? `<table><tr><th>Күні</th><th>Тест</th><th>Балл</th><th>%</th></tr>
      ${h.map(r => `<tr><td>${new Date(r.date).toLocaleString("kk-KZ")}</td><td>${esc(r.title)}</td><td>${r.got} / ${r.max}</td><td>${Math.round((r.got / r.max) * 100)}%</td></tr>`).join("")}</table>
      <div class="row"><button class="btn ghost" id="clear">Тарихты тазалау</button></div>`
      : `<div class="card"><p>Әзірге нәтиже жоқ.</p><a class="btn" href="#/">Тест тапсыру</a></div>`}`;
  const c = document.getElementById("clear");
  if (c) c.onclick = () => { try { localStorage.removeItem("ubt_history"); } catch {} history(); };
}

function route() {
  const h = location.hash.replace(/^#/, "") || "/";
  const p = h.split("/").filter(Boolean);
  if (p[0] === "practice" && SUBJECTS[p[1]]) startPractice(p[1]);
  else if (p[0] === "exam") startExam();
  else if (p[0] === "history") history();
  else if (p[0] === "login") loginPage("login");
  else if (p[0] === "register") loginPage("register");
  else if (p[0] === "cabinet") cabinetPage();
  else if (p[0] === "logout") Auth.signOut();
  else home();
}
window.addEventListener("hashchange", route);
