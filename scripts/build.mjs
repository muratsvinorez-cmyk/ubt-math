// Vercel build: 1) public/config.js жасайды, 2) supabase/schema.sql-ды дерекқорда орындайды.
import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error("Supabase URL немесе anon key табылмады (Vercel env).");
  process.exit(1);
}
writeFileSync("public/config.js", `window.UBT_CONFIG = ${JSON.stringify({ url, key })};\n`);
console.log("config.js жазылды");

const dbUrl = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
if (!dbUrl) {
  console.warn("POSTGRES_URL жоқ — схема орындалмады.");
  process.exit(0);
}
const client = new pg.Client({
  connectionString: dbUrl.replace(/[?&]sslmode=[^&]*/, ""),
  ssl: { rejectUnauthorized: false },
});
await client.connect();
await client.query(readFileSync("supabase/schema.sql", "utf8"));
const { rows } = await client.query("select username, full_name, role from public.profiles order by created_at");
console.log(`Пайдаланушылар: ${rows.length}`);
rows.filter(r => r.role === "admin").forEach(r => console.log(`Админ: ${r.full_name} (${r.username})`));
await client.end();
console.log("Дерекқор схемасы жаңартылды");
