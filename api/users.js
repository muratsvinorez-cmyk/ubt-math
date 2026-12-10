// Оқушы/мұғалім аккаунттарын жасау және құпиясөзді жаңарту.
// Тек админ мен мұғалім шақыра алады. Service role кілті тек серверде қолданылады.
const URL_ = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
const DOMAIN = "ubt-math.app";

const svcHeaders = () => {
  const h = { apikey: SERVICE, "Content-Type": "application/json" };
  if (SERVICE && SERVICE.startsWith("eyJ")) h.Authorization = `Bearer ${SERVICE}`;
  return h;
};

async function sb(path, opts = {}) {
  const r = await fetch(`${URL_}${path}`, { ...opts, headers: { ...svcHeaders(), ...(opts.headers || {}) } });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) throw new Error((data && (data.msg || data.message || data.error_description || data.error)) || `HTTP ${r.status}`);
  return data;
}

const MAP = { а:"a",ә:"a",б:"b",в:"v",г:"g",ғ:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"i",к:"k",қ:"k",л:"l",м:"m",н:"n",ң:"n",о:"o",ө:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ұ:"u",ү:"u",ф:"f",х:"h",һ:"h",ц:"ts",ч:"ch",ш:"sh",щ:"sh",ъ:"",ы:"y",і:"i",ь:"",э:"e",ю:"yu",я:"ya" };
const translit = s => [...s.toLowerCase()].map(c => MAP[c] ?? c).join("").replace(/[^a-z0-9]/g, "");

function baseLogin(fullName) {
  const parts = fullName.trim().split(/\s+/).map(translit).filter(Boolean);
  const first = parts[0] || "user", last = parts[1] || "";
  return (first + (last ? "." + last[0] : "")).slice(0, 16) || "user";
}

function makePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let p = "";
  for (let i = 0; i < 8; i++) p += chars[Math.floor(Math.random() * chars.length)];
  return p;
}

async function loginExists(login) {
  const rows = await sb(`/rest/v1/profiles?username=eq.${encodeURIComponent(login)}&select=id`);
  return rows.length > 0;
}

async function uniqueLogin(base, used) {
  let login = base, n = 1;
  while (used.has(login) || (await loginExists(login))) { n++; login = `${base}${n}`; }
  used.add(login);
  return login;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!URL_ || !SERVICE || !ANON) return res.status(500).json({ error: "Supabase кілттері бапталмаған" });

  // Шақырушыны тексеру
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Кіру қажет" });
  const ur = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
  if (!ur.ok) return res.status(401).json({ error: "Сессия жарамсыз, қайта кіріңіз" });
  const caller = await ur.json();
  const [me] = await sb(`/rest/v1/profiles?id=eq.${caller.id}&select=id,role`);
  if (!me || !["admin", "teacher"].includes(me.role)) return res.status(403).json({ error: "Тек админ мен мұғалімге рұқсат" });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

  try {
    if (body.action === "create") {
      const names = (body.names || []).map(s => String(s).trim()).filter(Boolean).slice(0, 100);
      if (!names.length) return res.status(400).json({ error: "Есімдер тізімі бос" });
      const role = me.role === "admin" && ["student", "teacher"].includes(body.role) ? body.role : "student";
      const used = new Set(), created = [];
      for (const full_name of names) {
        const username = await uniqueLogin(baseLogin(full_name), used);
        const password = makePassword();
        const u = await sb(`/auth/v1/admin/users`, {
          method: "POST",
          body: JSON.stringify({ email: `${username}@${DOMAIN}`, password, email_confirm: true, user_metadata: { username, full_name } }),
        });
        const id = u.id || (u.user && u.user.id);
        await sb(`/rest/v1/profiles?id=eq.${id}`, {
          method: "PATCH", headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ role, created_by: me.id }),
        });
        created.push({ full_name, username, password, role });
      }
      return res.status(200).json({ created });
    }

    if (body.action === "reset") {
      const [target] = await sb(`/rest/v1/profiles?id=eq.${encodeURIComponent(body.userId)}&select=id,role,username,full_name`);
      if (!target) return res.status(404).json({ error: "Пайдаланушы табылмады" });
      if (me.role === "teacher" && target.role !== "student") return res.status(403).json({ error: "Мұғалім тек оқушының құпиясөзін жаңарта алады" });
      const password = makePassword();
      await sb(`/auth/v1/admin/users/${target.id}`, { method: "PUT", body: JSON.stringify({ password }) });
      return res.status(200).json({ username: target.username, full_name: target.full_name, password });
    }

    return res.status(400).json({ error: "Белгісіз әрекет" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
