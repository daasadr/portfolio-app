/**
 * Přátelé a úrovně viditelnosti:
 *   - students.friend_code      — kód přítele (např. PP-7K3QXM), vytvoří se sám při prvním otevření „Přátel“
 *   - friendships               — žádosti a přátelství mezi uživateli
 *   - portfolio_pages.visibility — doplní nové volby (🎓 učitelé, 👫 přátelé, 👤 vybraní) do administrace
 * Bezpečné spustit opakovaně — co existuje, nechá být.
 *
 * Spuštění na serveru ve složce projektu (vedle .env):
 *   docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-friends.mjs
 *
 * Aplikace k přátelům přistupuje jen přes vlastní API s admin tokenem, roli Student NENÍ potřeba nic povolovat.
 */

import { readFileSync } from 'node:fs';

// Minimal .env reader — no dependencies needed
function loadEnv(path) {
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch { /* .env is optional when variables are already set */ }
}
loadEnv(new URL('./.env', import.meta.url));

const URL_ = (process.env.DIRECTUS_URL ?? process.env.NEXT_PUBLIC_DIRECTUS_URL ?? '').replace(/\/$/, '');
const TOKEN = process.env.DIRECTUS_ADMIN_TOKEN?.trim();
if (!URL_ || !TOKEN) {
  console.error('❌ Chybí DIRECTUS_URL nebo DIRECTUS_ADMIN_TOKEN (v .env nebo v prostředí).');
  process.exit(1);
}

async function api(path, method = 'GET', body) {
  const res = await fetch(`${URL_}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data: json.data, error: json.errors?.[0]?.message };
}
const fail = (msg) => { console.error(`❌ ${msg}`); process.exit(1); };

console.log(`👫 Přátelé — Directus ${URL_}\n`);

// 1) Kód přítele
if ((await api('/fields/students/friend_code')).ok) {
  console.log('✓ Pole students.friend_code existuje');
} else {
  const r = await api('/fields/students', 'POST', {
    field: 'friend_code', type: 'string',
    meta: { interface: 'input', readonly: true, note: 'Kód přítele — žák ho dá kamarádovi, aby mu mohl poslat žádost' },
    schema: { max_length: 16, is_nullable: true, is_unique: true },
  });
  if (!r.ok) fail(`Pole friend_code: ${r.error ?? r.status}`);
  console.log('✅ Pole students.friend_code přidáno');
}

// 2) Přátelství
const sid = await api('/fields/students/id');
if (!sid.ok) fail(`Nepodařilo se načíst students.id: ${sid.error ?? sid.status}`);
const studentIdType = sid.data.type;

if ((await api('/collections/friendships')).ok) {
  console.log('✓ Kolekce friendships existuje');
} else {
  const r = await api('/collections', 'POST', {
    collection: 'friendships',
    meta: { icon: 'diversity_1', note: 'Přátelství mezi uživateli (žádost → přijato/odmítnuto)' },
    schema: {},
    fields: [{ field: 'id', type: 'integer', meta: { hidden: true, readonly: true, interface: 'input' }, schema: { is_primary_key: true, has_auto_increment: true } }],
  });
  if (!r.ok) fail(`Kolekce friendships: ${r.error ?? r.status}`);
  console.log('✅ Kolekce friendships vytvořena');
}
const FIELDS = [
  { field: 'requester_id', type: studentIdType, meta: { interface: 'select-dropdown-m2o', special: ['m2o'], required: true, note: 'Kdo žádost poslal' }, schema: { is_nullable: false } },
  { field: 'addressee_id', type: studentIdType, meta: { interface: 'select-dropdown-m2o', special: ['m2o'], required: true, note: 'Komu žádost přišla' }, schema: { is_nullable: false } },
  {
    field: 'status', type: 'string',
    meta: { interface: 'select-dropdown', required: true, options: { choices: [
      { text: 'Čeká na přijetí', value: 'pending' },
      { text: 'Přátelé', value: 'accepted' },
      { text: 'Odmítnuto', value: 'declined' },
    ] }, note: 'Později přibude i čekání na schválení rodičem' },
    schema: { max_length: 24, default_value: 'pending', is_nullable: false },
  },
  { field: 'created_at', type: 'timestamp', meta: { interface: 'datetime', special: ['date-created'], readonly: true } },
  { field: 'responded_at', type: 'timestamp', meta: { interface: 'datetime', note: 'Kdy byla žádost přijata/odmítnuta' } },
];
const have = new Set(((await api('/fields/friendships')).data ?? []).map(f => f.field));
for (const f of FIELDS) {
  if (have.has(f.field)) continue;
  const r = await api('/fields/friendships', 'POST', f);
  if (!r.ok) fail(`Pole friendships.${f.field}: ${r.error ?? r.status}`);
  console.log(`✅ Pole friendships.${f.field} přidáno`);
}
for (const field of ['requester_id', 'addressee_id']) {
  const rel = await api(`/relations/friendships/${field}`);
  if (rel.ok && rel.data) continue;
  const r = await api('/relations', 'POST', { collection: 'friendships', field, related_collection: 'students', schema: { on_delete: 'CASCADE' } });
  if (!r.ok) fail(`Vazba friendships.${field}: ${r.error ?? r.status}`);
  console.log(`✅ Vazba friendships.${field} → students vytvořena`);
}

// 3) Nové úrovně viditelnosti — jen volby v administraci; hodnota „shared“ zůstává (= kdokoli s odkazem)
const vis = await api('/fields/portfolio_pages/visibility');
if (vis.ok) {
  const r = await api('/fields/portfolio_pages/visibility', 'PATCH', {
    meta: { interface: 'select-dropdown', options: { choices: [
      { text: '🔒 Jen já', value: 'private' },
      { text: '🎓 Moji učitelé', value: 'teachers' },
      { text: '👫 Přátelé a učitelé', value: 'friends' },
      { text: '👤 Vybraní lidé', value: 'selected' },
      { text: '🔗 Kdokoli s odkazem', value: 'shared' },
    ] }, validation: null }, // an old rule allowing only private/shared would block the new levels
  });
  console.log(r.ok ? '✅ Volby viditelnosti stránek aktualizovány' : `⚠️  Volby viditelnosti se nepodařilo upravit (${r.error ?? r.status}) — aplikaci to nevadí`);
}

console.log('\n🎉 Hotovo — přátelé jsou připravení.');
