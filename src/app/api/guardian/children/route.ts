import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import {
  childForCode, childrenOf, cleanParental, clearGuardianCode, normalizeGuardianCode, parentsSupported,
} from '@/lib/guardian-server';
import { friendshipsOf } from '@/lib/friends-server';
import { loadPeople } from '@/lib/reactions-server';
import { isRateLimited } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

// Parent's side: my children, their friends, friendships waiting for my OK, and their settings.

// GET /api/guardian/children
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await parentsSupported())) return NextResponse.json({ available: false, children: [] });

  const links = await childrenOf(me);
  const childIds = links.map(l => l.child_id);
  const prefsRes = childIds.length
    ? await fetch(`${directusUrl}/items/students?filter[id][_in]=${childIds.join(',')}&fields=id,first_name,last_name,preferences&limit=-1`, { headers: adminHeaders() })
    : null;
  const rows = prefsRes?.ok ? (((await prefsRes.json()) as { data?: { id: number; first_name: string; last_name: string; preferences?: unknown }[] }).data ?? []) : [];

  const children = await Promise.all(rows.map(async child => {
    const friendships = (await friendshipsOf(child.id)).filter(f => f.status !== 'declined');
    const otherId = (f: { requester_id: number; addressee_id: number }) => (String(f.requester_id) === String(child.id) ? f.addressee_id : f.requester_id);
    const people = await loadPeople(friendships.map(otherId));
    const entry = (f: (typeof friendships)[number]) => ({
      friendship_id: f.id,
      id: String(otherId(f)),
      name: people.get(String(otherId(f)))?.name ?? '?',
      is_teacher: people.get(String(otherId(f)))?.is_teacher ?? false,
      since: f.responded_at ?? f.created_at ?? null,
    });
    // Waiting for *this* child's parent (the other side's parent decides separately)
    const mySideOk = (f: (typeof friendships)[number]) => (String(f.requester_id) === String(child.id) ? f.requester_guardian_ok : f.addressee_guardian_ok);
    const rawPrefs = typeof child.preferences === 'string' ? (() => { try { return JSON.parse(child.preferences as string); } catch { return {}; } })() : child.preferences;
    const prefs = (rawPrefs && typeof rawPrefs === 'object' ? rawPrefs : {}) as { parental?: unknown };
    return {
      id: String(child.id),
      name: `${child.first_name ?? ''} ${child.last_name ?? ''}`.trim(),
      settings: cleanParental(prefs.parental),
      friends: friendships.filter(f => f.status === 'accepted').map(entry),
      awaiting_approval: friendships.filter(f => f.status === 'pending_guardian' && mySideOk(f) === false).map(entry),
      pending_requests: friendships.filter(f => f.status === 'pending').map(entry),
    };
  }));
  return NextResponse.json({ available: true, children }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST /api/guardian/children { code } — connect a child with the code from the child's account
export async function POST(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await parentsSupported())) return NextResponse.json({ message: t('Rodičovské účty zatím nejsou na serveru zapnuté.', 'Parent accounts are not enabled on the server yet.') }, { status: 503 });
  if (isRateLimited(`guardian-link:${me}`, 10, 600)) return NextResponse.json({ message: t('Příliš mnoho pokusů. Zkuste to později.', 'Too many attempts. Please try again later.') }, { status: 429 });

  const body = await request.json().catch(() => ({})) as { code?: unknown };
  const code = normalizeGuardianCode(body.code);
  if (!code) return NextResponse.json({ message: t('Tohle nevypadá jako rodičovský kód (např. RP-4F7KQ2).', "That doesn't look like a parent code (e.g. RP-4F7KQ2).") }, { status: 400 });
  const child = await childForCode(code);
  if (!child) return NextResponse.json({ message: t('Kód neplatí — možná vypršel. Ať dítě vygeneruje nový v Nastavení.', 'The code is not valid — it may have expired. Ask your child to create a new one in Settings.') }, { status: 404 });
  if (String(child.id) === String(me)) return NextResponse.json({ message: t('Sami sebe propojit nejde 🙂', "You can't connect yourself 🙂") }, { status: 400 });

  const existing = (await childrenOf(me)).some(l => String(l.child_id) === String(child.id));
  if (!existing) {
    const res = await fetch(`${directusUrl}/items/guardianships`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ guardian_id: me, child_id: child.id }) });
    if (!res.ok) return NextResponse.json({ message: t('Propojení se nepodařilo uložit.', 'Could not save the connection.') }, { status: 502 });
  }
  await Promise.all([
    clearGuardianCode(child.id), // one-time code
    fetch(`${directusUrl}/items/students/${me}`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ is_parent: true }) }),
  ]);
  const name = `${child.first_name ?? ''} ${child.last_name ?? ''}`.trim();
  return NextResponse.json({ message: t(`Propojeno: ${name}`, `Connected: ${name}`), child: { id: String(child.id), name } });
}
