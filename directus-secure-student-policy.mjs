/**
 * Zabezpečí policy „Student“ v Directusu: žák smí jen své vlastní záznamy, a jen v kolekcích,
 * které aplikace opravdu používá přes svou proxy. Ostatní kolekce obsluhuje server s admin tokenem.
 *
 *   node directus-secure-student-policy.mjs            → jen KONTROLA, nic nemění
 *   node directus-secure-student-policy.mjs --fix      → uloží zálohu a nastaví správná oprávnění
 *   node directus-secure-student-policy.mjs --restore <záloha.json>  → vrátí oprávnění ze zálohy
 *
 * Na serveru ve složce projektu (vedle .env):
 *   docker run --rm --network host -v "$PWD":/app -w /app node:22-alpine node directus-secure-student-policy.mjs
 *
 * Pozor: vyžaduje Directus 11 (Access Policies).
 */

import { readFileSync, writeFileSync } from 'node:fs';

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

// Collections the app uses through its proxy: the pupil works with their own rows only
const OWNED = ['portfolio_pages', 'categories', 'personal_goals', 'dreams', 'dream_board_items', 'calendar_entries', 'shared_links'];
const OWN = { student_id: { user_id: { _eq: '$CURRENT_USER' } } };
const OWN_FILE = { uploaded_by: { _eq: '$CURRENT_USER' } };
// Everything else is handled by the server — the Student role needs no access at all
const SERVER_ONLY = [
  'students', 'page_shares', 'share_requests', 'student_connections', 'user_badges', 'reading_diary',
  'page_reactions', 'page_views', 'friendships', 'guardianships', 'organisations', 'organisation_members',
  'groups', 'group_members', 'page_templates', 'dreams_directus_files', 'messages', 'teachers',
];
const ACTIONS = ['create', 'read', 'update', 'delete'];

const args = process.argv.slice(2);
const mode = args.includes('--restore') ? 'restore' : args.includes('--fix') ? 'fix' : 'check';
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// ── Find the Student policy ──
const pol = await api(`/policies?filter[name][_icontains]=student&fields=id,name,app_access,admin_access&limit=-1`);
if (!pol.ok) fail(`Policies nejdou načíst (${pol.error ?? pol.status}). Je to Directus 11?`);
const policies = (pol.data ?? []).filter(p => !p.admin_access);
if (policies.length !== 1) fail(`Čekala jsem právě jednu policy „Student“, našla jsem ${policies.length}: ${policies.map(p => p.name).join(', ') || '—'}`);
const policy = policies[0];
console.log(`🔐 Policy „${policy.name}“ (${policy.id}) — Directus ${URL_}\n`);

const permsRes = await api(`/permissions?filter[policy][_eq]=${policy.id}&fields=id,collection,action,permissions,validation,presets,fields&limit=-1`);
if (!permsRes.ok) fail(`Oprávnění nejdou načíst: ${permsRes.error ?? permsRes.status}`);
const perms = permsRes.data ?? [];

// ── Restore ──
if (mode === 'restore') {
  const file = args[args.indexOf('--restore') + 1];
  if (!file) fail('Zadejte soubor se zálohou: --restore directus-student-policy-backup-….json');
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  if (backup.policy !== policy.id) fail('Záloha patří k jiné policy.');
  if (perms.length) await api('/permissions', 'DELETE', perms.map(p => p.id));
  const rows = backup.permissions.map(({ id, ...rest }) => ({ ...rest, policy: policy.id }));
  const r = await api('/permissions', 'POST', rows);
  if (!r.ok) fail(`Obnova selhala: ${r.error ?? r.status}`);
  await api(`/policies/${policy.id}`, 'PATCH', { app_access: backup.app_access });
  console.log(`✅ Obnoveno ${rows.length} oprávnění ze zálohy ${file}`);
  process.exit(0);
}

// ── Plan ──
const plan = { update: [], create: [], remove: [], problems: [] };

for (const collection of OWNED) {
  if (!(await api(`/collections/${collection}`)).ok) continue; // collection not in this install
  const rel = await api(`/relations/${collection}/student_id`);
  if (!(rel.ok && rel.data)) { plan.problems.push(`${collection}: chybí vazba student_id → students, filtr „vlastní“ nejde nastavit — kolekci přeskakuji`); continue; }
  for (const action of ACTIONS) {
    const want = action === 'create' ? {} : OWN; // new rows: the proxy checks the owner
    const row = perms.find(p => p.collection === collection && p.action === action);
    if (!row) plan.create.push({ collection, action, permissions: want });
    else if (!same(row.permissions, want) && !(action === 'create' && row.permissions === null)) plan.update.push({ id: row.id, collection, action, from: row.permissions, permissions: want });
  }
}

for (const [action, want] of [['create', {}], ['read', OWN_FILE], ['update', OWN_FILE], ['delete', OWN_FILE]]) {
  const row = perms.find(p => p.collection === 'directus_files' && p.action === action);
  if (!row) plan.create.push({ collection: 'directus_files', action, permissions: want });
  else if (!same(row.permissions, want) && !(action === 'create' && row.permissions === null)) plan.update.push({ id: row.id, collection: 'directus_files', action, from: row.permissions, permissions: want });
}

for (const p of perms) if (SERVER_ONLY.includes(p.collection)) plan.remove.push(p);

// ── Report ──
const show = (f) => (f == null ? 'VŠE' : JSON.stringify(f) === '{}' ? 'VŠE' : JSON.stringify(f).replace('"$CURRENT_USER"', 'já'));
console.log('Kolekce, ke kterým žák NEPOTŘEBUJE přístup (server je obslouží sám):');
if (plan.remove.length) for (const p of plan.remove) console.log(`  ⚠️  ${p.collection.padEnd(22)} ${p.action.padEnd(7)} ${show(p.permissions)}  → odebrat`);
else console.log('  ✓ žádné');
console.log('\nKolekce aplikace — žák smí jen své záznamy:');
if (plan.update.length) for (const u of plan.update) console.log(`  ⚠️  ${u.collection.padEnd(22)} ${u.action.padEnd(7)} ${show(u.from)}  → jen vlastní`);
if (plan.create.length) for (const c of plan.create) console.log(`  ➕ ${c.collection.padEnd(22)} ${c.action.padEnd(7)} chybí  → přidat (${show(c.permissions)})`);
if (!plan.update.length && !plan.create.length) console.log('  ✓ v pořádku');
if (policy.app_access) console.log('\n⚠️  App Access (vstup do administrace Directusu) je pro žáky ZAPNUTÝ → vypnout');
for (const p of plan.problems) console.log(`\n❗ ${p}`);

const todo = plan.remove.length + plan.update.length + plan.create.length + (policy.app_access ? 1 : 0);
if (mode === 'check') {
  console.log(todo ? `\n👉 Nalezeno ${todo} věcí k opravě. Spusťte znovu s --fix (předtím se uloží záloha).` : '\n🎉 Policy Student je v pořádku.');
  process.exit(0);
}
if (!todo) { console.log('\n🎉 Není co opravovat.'); process.exit(0); }

// ── Fix (with backup) ──
const backupFile = `directus-student-policy-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
writeFileSync(backupFile, JSON.stringify({ policy: policy.id, app_access: policy.app_access, permissions: perms }, null, 2));
console.log(`\n💾 Záloha uložena: ${backupFile}`);

for (const u of plan.update) {
  const r = await api(`/permissions/${u.id}`, 'PATCH', { permissions: u.permissions });
  if (!r.ok) fail(`Úprava ${u.collection}/${u.action}: ${r.error ?? r.status} — obnovte: --restore ${backupFile}`);
}
if (plan.create.length) {
  const r = await api('/permissions', 'POST', plan.create.map(c => ({ policy: policy.id, collection: c.collection, action: c.action, permissions: c.permissions, fields: ['*'] })));
  if (!r.ok) fail(`Přidání oprávnění: ${r.error ?? r.status} — obnovte: --restore ${backupFile}`);
}
if (plan.remove.length) {
  const r = await api('/permissions', 'DELETE', plan.remove.map(p => p.id));
  if (!r.ok) fail(`Odebrání oprávnění: ${r.error ?? r.status} — obnovte: --restore ${backupFile}`);
}
if (policy.app_access) await api(`/policies/${policy.id}`, 'PATCH', { app_access: false });

console.log(`\n✅ Hotovo: upraveno ${plan.update.length}, přidáno ${plan.create.length}, odebráno ${plan.remove.length}${policy.app_access ? ', App Access vypnut' : ''}.`);
console.log('   Vyzkoušejte aplikaci pod žákovským účtem. Kdyby něco nefungovalo:');
console.log(`   node directus-secure-student-policy.mjs --restore ${backupFile}`);
