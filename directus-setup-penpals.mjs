/**
 * Dopisování a burza kontaktů:
 *   - students.penpal        — profil v burze (věková skupina, země, jazyky, krátké představení, zda je aktivní)
 *   - penpals                — dvojice dopisovatelů (žádost → přijato / odmítnuto / ukončeno / zablokováno)
 *   - letters                — dopisy mezi dopisovateli
 *   - penpal_reports         — nahlášení (správce je prochází v administraci Directusu)
 * Bezpečné spustit opakovaně — co existuje, nechá být.
 *
 * Spuštění na serveru ve složce projektu (vedle .env):
 *   docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-penpals.mjs
 *
 * Aplikace k těmto údajům přistupuje jen přes vlastní API s admin tokenem.
 */

import { readFileSync } from 'node:fs';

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

async function idType(collection) {
  const r = await api(`/fields/${collection}/id`);
  if (!r.ok) fail(`Nepodařilo se načíst ${collection}.id: ${r.error ?? r.status}`);
  return r.data.type;
}
async function ensureCollection(name, note, icon) {
  if ((await api(`/collections/${name}`)).ok) { console.log(`✓ Kolekce ${name} existuje`); return; }
  const r = await api('/collections', 'POST', {
    collection: name, meta: { icon, note }, schema: {},
    fields: [{ field: 'id', type: 'integer', meta: { hidden: true, readonly: true, interface: 'input' }, schema: { is_primary_key: true, has_auto_increment: true } }],
  });
  if (!r.ok) fail(`Kolekce ${name}: ${r.error ?? r.status}`);
  console.log(`✅ Kolekce ${name} vytvořena`);
}
async function ensureFields(collection, fields) {
  const have = new Set(((await api(`/fields/${collection}`)).data ?? []).map(f => f.field));
  for (const f of fields) {
    if (have.has(f.field)) continue;
    const r = await api(`/fields/${collection}`, 'POST', f);
    if (!r.ok) fail(`Pole ${collection}.${f.field}: ${r.error ?? r.status}`);
    console.log(`✅ Pole ${collection}.${f.field} přidáno`);
  }
}
async function ensureRelation(collection, field, related, onDelete) {
  const rel = await api(`/relations/${collection}/${field}`);
  if (rel.ok && rel.data) return;
  const r = await api('/relations', 'POST', { collection, field, related_collection: related, schema: { on_delete: onDelete } });
  if (!r.ok) fail(`Vazba ${collection}.${field}: ${r.error ?? r.status}`);
  console.log(`✅ Vazba ${collection}.${field} → ${related}`);
}
const m2o = (field, type, note, required = true) => ({
  field, type, meta: { interface: 'select-dropdown-m2o', special: ['m2o'], required, note }, schema: { is_nullable: !required },
});
const createdAt = { field: 'created_at', type: 'timestamp', meta: { interface: 'datetime', special: ['date-created'], readonly: true } };

console.log(`💌 Dopisování — Directus ${URL_}\n`);
const studentId = await idType('students');

// 1) Profil v burze
await ensureFields('students', [{
  field: 'penpal', type: 'json',
  meta: { interface: 'input-code', options: { language: 'json' }, note: 'Profil v burze dopisovatelů (věková skupina, země, jazyky, představení, aktivní)' },
  schema: { is_nullable: true },
}]);

// 2) Dvojice dopisovatelů
await ensureCollection('penpals', 'Dopisovatelé z burzy (dvojice dětí)', 'mail');
await ensureFields('penpals', [
  m2o('requester_id', studentId, 'Kdo žádost poslal'),
  m2o('addressee_id', studentId, 'Komu žádost přišla'),
  {
    field: 'status', type: 'string',
    meta: { interface: 'select-dropdown', required: true, options: { choices: [
      { text: 'Čeká na přijetí', value: 'pending' },
      { text: 'Dopisují si', value: 'accepted' },
      { text: 'Odmítnuto', value: 'declined' },
      { text: 'Ukončeno', value: 'ended' },
      { text: 'Zablokováno', value: 'blocked' },
    ] } },
    schema: { max_length: 16, default_value: 'pending', is_nullable: false },
  },
  m2o('blocked_by', studentId, 'Kdo dopisovatele zablokoval', false),
  createdAt,
  { field: 'responded_at', type: 'timestamp', meta: { interface: 'datetime' } },
]);
await ensureRelation('penpals', 'requester_id', 'students', 'CASCADE');
await ensureRelation('penpals', 'addressee_id', 'students', 'CASCADE');
await ensureRelation('penpals', 'blocked_by', 'students', 'SET NULL');

// 3) Dopisy
await ensureCollection('letters', 'Dopisy mezi dopisovateli', 'drafts');
const penpalId = await idType('penpals');
await ensureFields('letters', [
  m2o('penpal_id', penpalId, 'Dvojice dopisovatelů'),
  m2o('sender_id', studentId, 'Odesílatel'),
  m2o('recipient_id', studentId, 'Příjemce'),
  { field: 'body', type: 'text', meta: { interface: 'input-multiline', required: true }, schema: { is_nullable: false } },
  createdAt,
  { field: 'read_at', type: 'timestamp', meta: { interface: 'datetime', note: 'Kdy si příjemce dopis přečetl' } },
]);
await ensureRelation('letters', 'penpal_id', 'penpals', 'CASCADE');
await ensureRelation('letters', 'sender_id', 'students', 'CASCADE');
await ensureRelation('letters', 'recipient_id', 'students', 'CASCADE');

// 4) Nahlášení
await ensureCollection('penpal_reports', 'Nahlášení dopisovatelů — projděte a vyřiďte', 'flag');
const letterId = await idType('letters');
await ensureFields('penpal_reports', [
  m2o('reporter_id', studentId, 'Kdo nahlásil'),
  m2o('reported_id', studentId, 'Koho nahlásil'),
  m2o('letter_id', letterId, 'Nahlášený dopis (nepovinné)', false),
  { field: 'reason', type: 'text', meta: { interface: 'input-multiline' } },
  { field: 'letter_text', type: 'text', meta: { interface: 'input-multiline', readonly: true, note: 'Kopie nahlášeného dopisu (zůstane, i kdyby se dopis smazal)' } },
  {
    field: 'status', type: 'string',
    meta: { interface: 'select-dropdown', options: { choices: [{ text: 'Nové', value: 'open' }, { text: 'Vyřízeno', value: 'resolved' }] } },
    schema: { max_length: 16, default_value: 'open', is_nullable: false },
  },
  createdAt,
]);
await ensureRelation('penpal_reports', 'reporter_id', 'students', 'CASCADE');
await ensureRelation('penpal_reports', 'reported_id', 'students', 'CASCADE');
await ensureRelation('penpal_reports', 'letter_id', 'letters', 'SET NULL');

console.log('\n🎉 Hotovo — dopisování je připravené.');
