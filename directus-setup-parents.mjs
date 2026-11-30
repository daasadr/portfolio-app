/**
 * Rodičovský účet a rodičovská nastavení:
 *   - students.is_parent                     — účet rodiče (může být zároveň učitel)
 *   - students.guardian_code / _expires      — jednorázový kód, kterým dítě propojí rodiče (platí 24 h)
 *   - guardianships                          — kdo je rodičem kterého dítěte
 *   - friendships.*_guardian_ok + stav „pending_guardian“ — schvalování přátel rodičem
 * Bezpečné spustit opakovaně — co existuje, nechá být.
 *
 * Spuštění na serveru ve složce projektu (vedle .env):
 *   docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-parents.mjs
 *
 * Předtím musí proběhnout directus-setup-friends.mjs (kolekce friendships) a directus-setup-preferences.mjs.
 * Aplikace k těmto údajům přistupuje jen přes vlastní API s admin tokenem.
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

async function ensureFields(collection, fields) {
  const have = new Set(((await api(`/fields/${collection}`)).data ?? []).map(f => f.field));
  for (const f of fields) {
    if (have.has(f.field)) { console.log(`✓ Pole ${collection}.${f.field} existuje`); continue; }
    const r = await api(`/fields/${collection}`, 'POST', f);
    if (!r.ok) fail(`Pole ${collection}.${f.field}: ${r.error ?? r.status}`);
    console.log(`✅ Pole ${collection}.${f.field} přidáno`);
  }
}

console.log(`👪 Rodiče — Directus ${URL_}\n`);
if (!(await api('/collections/friendships')).ok) fail('Chybí kolekce friendships — spusťte nejdřív directus-setup-friends.mjs');

const sid = await api('/fields/students/id');
if (!sid.ok) fail(`Nepodařilo se načíst students.id: ${sid.error ?? sid.status}`);
const studentIdType = sid.data.type;

// 1) Účet rodiče a kód pro propojení
await ensureFields('students', [
  { field: 'is_parent', type: 'boolean', meta: { interface: 'boolean', note: 'Účet rodiče (může být zároveň učitel)' }, schema: { default_value: false, is_nullable: false } },
  { field: 'guardian_code', type: 'string', meta: { interface: 'input', readonly: true, note: 'Jednorázový kód pro propojení s rodičem' }, schema: { max_length: 16, is_nullable: true, is_unique: true } },
  { field: 'guardian_code_expires', type: 'timestamp', meta: { interface: 'datetime', readonly: true, note: 'Do kdy kód platí' }, schema: { is_nullable: true } },
]);

// 2) Rodič ↔ dítě
if ((await api('/collections/guardianships')).ok) {
  console.log('✓ Kolekce guardianships existuje');
} else {
  const r = await api('/collections', 'POST', {
    collection: 'guardianships',
    meta: { icon: 'family_restroom', note: 'Rodiče a jejich děti' },
    schema: {},
    fields: [{ field: 'id', type: 'integer', meta: { hidden: true, readonly: true, interface: 'input' }, schema: { is_primary_key: true, has_auto_increment: true } }],
  });
  if (!r.ok) fail(`Kolekce guardianships: ${r.error ?? r.status}`);
  console.log('✅ Kolekce guardianships vytvořena');
}
await ensureFields('guardianships', [
  { field: 'guardian_id', type: studentIdType, meta: { interface: 'select-dropdown-m2o', special: ['m2o'], required: true, note: 'Rodič' }, schema: { is_nullable: false } },
  { field: 'child_id', type: studentIdType, meta: { interface: 'select-dropdown-m2o', special: ['m2o'], required: true, note: 'Dítě' }, schema: { is_nullable: false } },
  { field: 'created_at', type: 'timestamp', meta: { interface: 'datetime', special: ['date-created'], readonly: true } },
]);
for (const field of ['guardian_id', 'child_id']) {
  const rel = await api(`/relations/guardianships/${field}`);
  if (rel.ok && rel.data) continue;
  const r = await api('/relations', 'POST', { collection: 'guardianships', field, related_collection: 'students', schema: { on_delete: 'CASCADE' } });
  if (!r.ok) fail(`Vazba guardianships.${field}: ${r.error ?? r.status}`);
  console.log(`✅ Vazba guardianships.${field} → students vytvořena`);
}

// 3) Schvalování přátel rodičem
await ensureFields('friendships', [
  { field: 'requester_guardian_ok', type: 'boolean', meta: { interface: 'boolean', note: 'Rodič žadatele schválil (prázdné = schválení není potřeba)' }, schema: { is_nullable: true } },
  { field: 'addressee_guardian_ok', type: 'boolean', meta: { interface: 'boolean', note: 'Rodič adresáta schválil (prázdné = schválení není potřeba)' }, schema: { is_nullable: true } },
]);
const st = await api('/fields/friendships/status');
if (st.ok) {
  const r = await api('/fields/friendships/status', 'PATCH', {
    meta: { options: { choices: [
      { text: 'Čeká na přijetí', value: 'pending' },
      { text: 'Čeká na schválení rodičem', value: 'pending_guardian' },
      { text: 'Přátelé', value: 'accepted' },
      { text: 'Odmítnuto', value: 'declined' },
    ] }, validation: null },
  });
  console.log(r.ok ? '✅ Stavy přátelství aktualizovány' : `⚠️  Stavy přátelství se nepodařilo upravit (${r.error ?? r.status}) — aplikaci to nevadí`);
}

console.log('\n🎉 Hotovo — rodičovské účty jsou připravené.');
