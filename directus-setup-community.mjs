/**
 * Komunita — zkontroluje a doplní v Directusu kolekce organizací a skupin a jejich členů:
 *   organisations, organisation_members, groups, group_members
 * Vypíše, co chybělo. Bezpečné spustit opakovaně — co existuje, nechá být.
 *
 * Spuštění na serveru ve složce projektu (vedle .env):
 *   docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-setup-community.mjs
 *
 * Aplikace ke komunitě přistupuje jen přes vlastní API s admin tokenem, roli Student NENÍ potřeba nic povolovat.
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
let changes = 0;

async function idType(collection) {
  const r = await api(`/fields/${collection}/id`);
  if (!r.ok) fail(`Nepodařilo se načíst ${collection}.id: ${r.error ?? r.status}`);
  return r.data.type;
}

async function ensureCollection(name, note, icon) {
  if ((await api(`/collections/${name}`)).ok) { console.log(`✓ Kolekce ${name} existuje`); return; }
  const r = await api('/collections', 'POST', {
    collection: name,
    meta: { icon, note },
    schema: {},
    fields: [{ field: 'id', type: 'integer', meta: { hidden: true, readonly: true, interface: 'input' }, schema: { is_primary_key: true, has_auto_increment: true } }],
  });
  if (!r.ok) fail(`Kolekci ${name} se nepodařilo vytvořit: ${r.error ?? r.status}`);
  console.log(`✅ Kolekce ${name} CHYBĚLA — vytvořena`);
  changes++;
}

async function ensureFields(collection, fields) {
  const have = new Set(((await api(`/fields/${collection}`)).data ?? []).map(f => f.field));
  for (const f of fields) {
    if (have.has(f.field)) continue;
    const r = await api(`/fields/${collection}`, 'POST', f);
    if (!r.ok) fail(`Pole ${collection}.${f.field}: ${r.error ?? r.status}`);
    console.log(`✅ Pole ${collection}.${f.field} CHYBĚLO — přidáno`);
    changes++;
  }
}

async function ensureRelation(collection, field, related, onDelete) {
  const rel = await api(`/relations/${collection}/${field}`);
  if (rel.ok && rel.data) return;
  const r = await api('/relations', 'POST', { collection, field, related_collection: related, schema: { on_delete: onDelete } });
  if (!r.ok) fail(`Vazba ${collection}.${field} → ${related}: ${r.error ?? r.status}`);
  console.log(`✅ Vazba ${collection}.${field} → ${related} vytvořena`);
  changes++;
}

const m2o = (field, type, note, required = true) => ({
  field, type,
  meta: { interface: 'select-dropdown-m2o', special: ['m2o'], required, note },
  schema: { is_nullable: !required },
});
const createdAt = { field: 'created_at', type: 'timestamp', meta: { interface: 'datetime', special: ['date-created'], readonly: true } };
const role = {
  field: 'role', type: 'string',
  meta: { interface: 'select-dropdown', options: { choices: [{ text: 'Správce', value: 'admin' }, { text: 'Člen', value: 'member' }] }, note: 'admin = zakladatel/správce' },
  schema: { max_length: 16, default_value: 'member', is_nullable: false },
};

console.log(`🏘️  Komunita — Directus ${URL_}\n`);
const studentId = await idType('students');

// Organizace
await ensureCollection('organisations', 'Komunitní organizace (např. komunitní škola, spolek)', 'apartment');
await ensureFields('organisations', [
  { field: 'name', type: 'string', meta: { interface: 'input', required: true }, schema: { max_length: 120, is_nullable: false } },
  { field: 'description', type: 'text', meta: { interface: 'input-multiline' } },
  m2o('created_by', studentId, 'Kdo organizaci založil', false),
  createdAt,
]);
await ensureRelation('organisations', 'created_by', 'students', 'SET NULL');

await ensureCollection('organisation_members', 'Členové organizací', 'group');
const orgId = await idType('organisations');
await ensureFields('organisation_members', [m2o('organisation_id', orgId, 'Organizace'), m2o('student_id', studentId, 'Člen'), role, createdAt]);
await ensureRelation('organisation_members', 'organisation_id', 'organisations', 'CASCADE');
await ensureRelation('organisation_members', 'student_id', 'students', 'CASCADE');

// Skupiny
await ensureCollection('groups', 'Skupiny (kroužek, třída, zájmová skupina)', 'groups');
await ensureFields('groups', [
  { field: 'name', type: 'string', meta: { interface: 'input', required: true }, schema: { max_length: 120, is_nullable: false } },
  { field: 'description', type: 'text', meta: { interface: 'input-multiline' } },
  m2o('organisation_id', orgId, 'Organizace, pod kterou skupina patří (nepovinné)', false),
  m2o('created_by', studentId, 'Kdo skupinu založil', false),
  createdAt,
]);
await ensureRelation('groups', 'organisation_id', 'organisations', 'SET NULL');
await ensureRelation('groups', 'created_by', 'students', 'SET NULL');

await ensureCollection('group_members', 'Členové skupin', 'person_add');
const groupId = await idType('groups');
await ensureFields('group_members', [m2o('group_id', groupId, 'Skupina'), m2o('student_id', studentId, 'Člen'), role, createdAt]);
await ensureRelation('group_members', 'group_id', 'groups', 'CASCADE');
await ensureRelation('group_members', 'student_id', 'students', 'CASCADE');

console.log(changes ? `\n🎉 Hotovo — doplněno ${changes} věcí, které chyběly.` : '\n🎉 Vše už bylo v pořádku, nic nechybělo.');
