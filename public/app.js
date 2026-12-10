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
      <div class="card"><h3>Математикалық сауаттылық</h3><p>${s} сұрақ · жауап бірден тексеріледі</p><a class="btn" href="#/practice/matsauat">Бастау</a> <span class="lvlinks">${Object.keys(LEVELS).map(l => `<a href="#/practice/matsauat/all/${l}">${l}</a>`).join("")}</span></div>
      <div class="card"><h3>Математика (бейіндік)</h3><p>${m} сұрақ · контекстік және бірнеше жауапты тапсырмалар</p><a class="btn" href="#/practice/math">Бастау</a> <span class="lvlinks">${Object.keys(LEVELS).map(l => `<a href="#/practice/math/all/${l}">${l}</a>`).join("")}</span></div>
    </div>
    <h2>Оқу мақсаттары</h2>
    <div class="card"><p>Спецификацияның барлық тақырыптары мен оқу мақсаттары. Әр мақсат бойынша бөлек жаттығуға болады.</p><a class="btn" href="#/goals/matsauat">Мақсаттарды көру</a></div>
    <h2>ҰБТ сынағы</h2>
    <div class="card">
      <h3>Толық сынақ</h3>
      <p>Мат. сауаттылық (${SUBJECTS.matsauat.examCount} сұрақ) + Математика (40 сұрақ, ҰБТ форматы). Сұрақтар банктен деңгейлер бойынша іріктеледі. Әр сұраққа 2 минут, ҰБТ ережесімен бағаланады.</p>
      <a class="btn" href="#/exam">Сынақты бастау</a>
    </div>
    <h2>ҰБТ форматы</h2>
    <div class="card"><p style="color:var(--text)">
      Міндетті пәндер: Қазақстан тарихы (20), математикалық сауаттылық (10), оқу сауаттылығы (10). Екі бейіндік пән — әрқайсысы 40 тапсырма.
      Бір дұрыс жауапты тапсырма — 1 балл. Бір немесе бірнеше дұрыс жауапты тапсырма — 2 балл: бәрі дұрыс болса 2, бір қате болса 1, екі және одан көп қате болса 0.
    </p></div>`;
}

function startPractice(key, filter, level) {
  stopTimer();
  const subj = SUBJECTS[key];
  let qs = subj.questions, title = subj.name;
  if (level && LEVELS[level]) { qs = qs.filter(q => levelOf(q) === level); title += ` · ${level} деңгей`; }
  if (filter) {
    qs = qs.filter(q => q.goal && (q.goal === filter || q.goal.startsWith(filter + ".")));
    const info = goalInfo(filter);
    title = `${title} · ${filter}`;
    if (!qs.length) {
      app.innerHTML = `<div class="card"><h2 style="margin-top:0">${esc(filter)}</h2><p>${info ? esc(info.text) : ""}</p><p>Бұл мақсат бойынша сұрақтар әлі қосылмаған.</p><a class="btn" href="#/goals/${key}">Оқу мақсаттарына оралу</a></div>`;
      return;
    }
  }
  qs = shuffle(qs);
  if (!filter && qs.length > 20) { qs = qs.slice(0, 20); title += " · кездейсоқ 20 сұрақ"; }
  state = { mode: "practice", key, title, qs, i: 0, sel: {}, checked: {} };
  renderQuestion();
}

// ---------- Деңгейлер ----------
const LEVELS = { A: "A — базалық", B: "B — орташа", C: "C — жоғары" };
const levelOf = q => q.level || "A";
let goalLevel = "all";

// ---------- Оқу мақсаттары ----------
function goalInfo(code) {
  for (const subj in GOALS) for (const sec of GOALS[subj]) for (const t of sec.topics) {
    if (t.code === code) return { subj, text: t.name, topic: t, section: sec };
    const g = t.goals.find(g => g.code === code);
    if (g) return { subj, text: g.text, short: g.short, topic: t, section: sec };
  }
  return null;
}
function countQ(subj, code) { return SUBJECTS[subj].questions.filter(q => q.goal && (q.goal === code || q.goal.startsWith(code + ".")) && (goalLevel === "all" || levelOf(q) === goalLevel)).length; }
function practiceLink(subj, code) { return `#/practice/${subj}/${encodeURIComponent(code)}${goalLevel === "all" ? "" : "/" + goalLevel}`; }

function goalsPage(subj) {
  stopTimer();
  if (!GOALS[subj]) subj = "matsauat";
  const total = GOALS[subj].reduce((n, s) => n + s.topics.reduce((m, t) => m + t.goals.length, 0), 0);
  app.innerHTML = `
    <h1>Тақырыптар мен тақырыпшалар</h1>
    <p class="lead">ҰТО спецификациясы (2026 жылдан бастап) негізінде · ${total} тақырыпша (оқу мақсаты). Тақырыпты ашып, тақырыпша бойынша жаттығыңыз.</p>
    <div class="tabs">
      <a class="${subj === "matsauat" ? "active" : ""}" href="#/goals/matsauat">Математикалық сауаттылық</a>
      <a class="${subj === "math" ? "active" : ""}" href="#/goals/math">Математика</a>
    </div>
    <div class="tabs levels">
      <span class="lbl">Деңгей:</span>
      ${[["all", "Барлығы"], ...Object.entries(LEVELS)].map(([k, v]) => `<a href="#" data-lv="${k}" class="${goalLevel === k ? "active" : ""}">${v}</a>`).join("")}
    </div>
    ${GOALS[subj].map(sec => `
      <div class="card goal-sec">
        <h2>${sec.code}. ${esc(sec.name)}</h2>
        ${sec.topics.map(t => { const n = countQ(subj, t.code); return `
          <details>
            <summary><span class="tag">${t.code}</span> ${esc(t.name)} <span class="qcount">${n} сұрақ</span></summary>
            <ul class="goals">${t.goals.map(g => { const k = countQ(subj, g.code); return `
              <li><span class="code">${g.code}</span><span class="gtext"><b>${esc(g.short)}</b> — ${esc(g.text)}</span>
                ${k ? `<a class="btn small" href="${practiceLink(subj, g.code)}">Жаттығу (${k})</a>` : `<span class="qcount">сұрақ жоқ</span>`}</li>`; }).join("")}
            </ul>
            ${n ? `<a class="btn ghost small" href="${practiceLink(subj, t.code)}">Тақырып бойынша жаттығу (${n})</a>` : ""}
          </details>`; }).join("")}
      </div>`).join("")}`;
  app.querySelectorAll("[data-lv]").forEach(a => a.onclick = e => { e.preventDefault(); goalLevel = a.dataset.lv; goalsPage(subj); });
}

function startExam() {
  stopTimer();
  const pool = shuffle(SUBJECTS.matsauat.questions), want = { A: 5, B: 3, C: 2 }, picked = [];
  pool.forEach(q => { const l = levelOf(q); if (want[l] > 0) { want[l]--; picked.push(q); } });
  pool.forEach(q => { if (picked.length < SUBJECTS.matsauat.examCount && !picked.includes(q)) picked.push(q); });
  const order = { A: 0, B: 1, C: 2 };
  const ms = picked.slice(0, SUBJECTS.matsauat.examCount).sort((a, b) => order[levelOf(a)] - order[levelOf(b)]).map(q => ({ ...q, subj: "matsauat" }));
  const ordered = pickMathExam().map(q => ({ ...q, subj: "math" }));
  const qs = [...ms, ...ordered];
  state = { mode: "exam", title: "ҰБТ сынағы", qs, i: 0, sel: {}, endAt: Date.now() + qs.length * 2 * 60 * 1000 };
  timerId = setInterval(tick, 1000);
  renderQuestion();
}

// Математика: ҰБТ форматы — 40 тапсырма (бір жауапты + 1 контекст + бірнеше жауапты), деңгейлер ≈ 50/30/20
function pickMathExam() {
  const all = SUBJECTS.math.questions, N = 40;
  const multi = shuffle(all.filter(q => q.type === "multi")).slice(0, 10);
  const ctxNames = [...new Set(all.filter(q => q.context).map(q => q.context))];
  const ctx = ctxNames.length ? all.filter(q => q.context === shuffle(ctxNames)[0]).slice(0, 5) : [];
  const rest = N - multi.length - ctx.length;
  const want = { A: Math.round(rest * 0.5), B: Math.round(rest * 0.3) }; want.C = rest - want.A - want.B;
  const singles = shuffle(all.filter(q => q.type === "single" && !q.context)), picked = [];
  singles.forEach(q => { const l = levelOf(q); if (want[l] > 0) { want[l]--; picked.push(q); } });
  singles.forEach(q => { if (picked.length < rest && !picked.includes(q)) picked.push(q); });
  const order = { A: 0, B: 1, C: 2 };
  picked.sort((a, b) => order[levelOf(a)] - order[levelOf(b)]);
  return [...picked, ...ctx, ...multi];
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
      <span class="lv lv-${levelOf(q)}">${LEVELS[levelOf(q)]}</span>
      ${q.goal ? `<div class="goal-tag" title="${esc((goalInfo(q.goal) || {}).text || "")}">${esc(q.goal)} · <b>${esc((goalInfo(q.goal) || {}).short || "")}</b> — ${esc((goalInfo(q.goal) || {}).text || "")}</div>` : ""}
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
  const by = {}, byGoal = {};
  let got = 0, max = 0;
  state.qs.forEach((q, k) => {
    const g = scoreQ(q, state.sel[k]), m = maxQ(q);
    got += g; max += m;
    const name = q.subj ? SUBJECTS[q.subj].name : state.title;
    by[name] = by[name] || { got: 0, max: 0 };
    by[name].got += g; by[name].max += m;
    if (q.goal) { byGoal[q.goal] = byGoal[q.goal] || { got: 0, max: 0 }; byGoal[q.goal].got += g; byGoal[q.goal].max += m; }
  });
  return { got, max, by, byGoal };
}

function record(title, t) { const item = { date: Date.now(), title, got: t.got, max: t.max }; saveHistory(item); if (typeof Auth !== "undefined") Auth.saveResult(item, { subjects: t.by, goals: t.byGoal }); }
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
      <div class="row" style="justify-content:center"><a class="btn" href="#/">Басты бетке</a>${typeof Auth !== "undefined" && Auth.profile ? '<a class="btn ghost" href="#/cabinet">Кабинетке</a>' : '<a class="btn ghost" href="#/login">Нәтижені сақтау үшін кіріңіз</a>'}</div>
    </div>
    ${goalTable(t.byGoal, "Оқу мақсаттары бойынша нәтиже")}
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
  if (p[0] === "practice" && SUBJECTS[p[1]]) startPractice(p[1], p[2] && p[2] !== "all" ? decodeURIComponent(p[2]) : null, p[3] || null);
  else if (p[0] === "goals") goalsPage(p[1] || "matsauat");
  else if (p[0] === "monitoring") monitoringPage(p[1] || "matsauat", p[2] || "all", p[3] || "topics");
  else if (p[0] === "exam") startExam();
  else if (p[0] === "history") history();
  else if (p[0] === "login") loginPage("login");
  else if (p[0] === "register") loginPage("register");
  else if (p[0] === "cabinet") cabinetPage();
  else if (p[0] === "logout") Auth.signOut();
  else home();
}
window.addEventListener("hashchange", route);

function goalTable(byGoal, title) {
  const rows = Object.entries(byGoal || {}).map(([code, v]) => ({ code, ...v, p: v.max ? Math.round((v.got / v.max) * 100) : 0 })).sort((a, b) => a.p - b.p);
  if (!rows.length) return "";
  return `<h2>${esc(title)}</h2>
    <table><tr><th>Код</th><th>Тақырыпша</th><th>Балл</th><th>%</th></tr>
    ${rows.map(r => { const info = goalInfo(r.code); const subj = info ? info.subj : "";
      return `<tr><td><a href="#/practice/${subj}/${encodeURIComponent(r.code)}">${esc(r.code)}</a></td><td><b>${esc(info && info.short ? info.short : "")}</b>${info && info.short ? " — " : ""}${esc(info ? info.text : "")}</td><td>${r.got} / ${r.max}</td><td><span class="pct ${r.p >= 80 ? "hi" : r.p >= 50 ? "mid" : "lo"}">${r.p}%</span></td></tr>`; }).join("")}
    </table><p class="hint">Әлсіз мақсаттар жоғарыда. Кодты басып, сол мақсат бойынша жаттығуға болады.</p>`;
}
