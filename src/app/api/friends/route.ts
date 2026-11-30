import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { loadPeople } from '@/lib/reactions-server';
import { acceptedState, ensureFriendCode, friendsSupported, friendshipsOf, normalizeFriendCode } from '@/lib/friends-server';
import { isRateLimited } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

/** "Petr Dvořák" → "Petr D." — people who are not friends yet see only this much */
const shortName = (name: string) => {
  const [first, ...rest] = name.split(' ');
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
};

// GET /api/friends — my code, friends and pending requests
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await friendsSupported())) return NextResponse.json({ available: false, code: null, friends: [], incoming: [], outgoing: [] });

  const [code, rows] = await Promise.all([ensureFriendCode(me), friendshipsOf(me)]);
  const live = rows.filter(r => r.status !== 'declined');
  const other = (r: { requester_id: number; addressee_id: number }) => (String(r.requester_id) === String(me) ? r.addressee_id : r.requester_id);
  const people = await loadPeople(live.map(other));
  const person = (r: (typeof live)[number], full: boolean) => {
    const p = people.get(String(other(r)));
    return { friendship_id: r.id, id: String(other(r)), name: p ? (full ? p.name : shortName(p.name)) : '?', is_teacher: p?.is_teacher ?? false, since: r.responded_at ?? r.created_at ?? null };
  };

  return NextResponse.json({
    available: true,
    code,
    friends: live.filter(r => r.status === 'accepted').map(r => person(r, true)),
    incoming: live.filter(r => r.status === 'pending' && String(r.addressee_id) === String(me)).map(r => person(r, false)),
    outgoing: live.filter(r => r.status === 'pending' && String(r.requester_id) === String(me)).map(r => person(r, false)),
    // Both said yes, a parent still has to approve
    awaiting_guardian: live.filter(r => r.status === 'pending_guardian').map(r => person(r, false)),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST /api/friends { code } — send a friend request
export async function POST(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await friendsSupported())) {
    return NextResponse.json({ message: t('Přátelé zatím nejsou na serveru zapnutí.', 'Friends are not enabled on the server yet.') }, { status: 503 });
  }
  // Codes must not be guessable by trying many in a row
  if (isRateLimited(`friend-req:${me}`, 10, 600) || isRateLimited(`friend-req-day:${me}`, 40, 86400)) {
    return NextResponse.json({ message: t('Příliš mnoho pokusů. Zkus to prosím později.', 'Too many attempts. Please try again later.') }, { status: 429 });
  }

  const body = await request.json().catch(() => ({})) as { code?: unknown };
  const code = normalizeFriendCode(body.code);
  if (!code) return NextResponse.json({ message: t('Tohle nevypadá jako kód přítele (např. PP-7K3QXM).', "That doesn't look like a friend code (e.g. PP-7K3QXM).") }, { status: 400 });

  const findRes = await fetch(`${directusUrl}/items/students?filter[friend_code][_eq]=${code}&fields=id,first_name,last_name&limit=1`, { headers: adminHeaders() });
  const target = findRes.ok ? (((await findRes.json()) as { data?: { id: number; first_name: string; last_name: string }[] }).data ?? [])[0] : undefined;
  if (!target) return NextResponse.json({ message: t('Kód jsme nenašli. Zkontroluj, že je opsaný přesně.', "We couldn't find that code. Check it is copied exactly.") }, { status: 404 });
  if (String(target.id) === String(me)) return NextResponse.json({ message: t('To je tvůj vlastní kód 🙂', "That's your own code 🙂") }, { status: 400 });

  const name = shortName(`${target.first_name ?? ''} ${target.last_name ?? ''}`.trim());
  const existing = (await friendshipsOf(me)).find(r => String(r.requester_id) === String(target.id) || String(r.addressee_id) === String(target.id));
  const now = new Date().toISOString();

  if (existing?.status === 'accepted') return NextResponse.json({ message: t(`Ty a ${name} už jste přátelé.`, `You and ${name} are already friends.`) }, { status: 409 });
  if (existing?.status === 'pending_guardian') {
    return NextResponse.json({ message: t('Přátelství už čeká na schválení rodičem.', 'This friendship is already waiting for a parent to approve it.') }, { status: 409 });
  }
  if (existing?.status === 'pending' && String(existing.requester_id) === String(me)) {
    return NextResponse.json({ message: t(`Žádost už čeká, až ji ${name} přijme.`, `Your request is already waiting for ${name} to accept it.`) }, { status: 409 });
  }
  if (existing?.status === 'pending') {
    // They already asked me — sending my request means yes
    const state = await acceptedState(existing.requester_id, existing.addressee_id);
    await fetch(`${directusUrl}/items/friendships/${existing.id}`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify(state) });
    return state.status === 'accepted'
      ? NextResponse.json({ message: t(`Hurá, ty a ${name} jste teď přátelé! 🎉`, `Hooray, you and ${name} are now friends! 🎉`), status: 'accepted' })
      : NextResponse.json({ message: t('Skvělé! Teď to ještě musí schválit rodič.', 'Great! Now a parent still needs to approve it.'), status: 'pending_guardian' });
  }

  const res = existing // declined earlier: ask again with the same row
    ? await fetch(`${directusUrl}/items/friendships/${existing.id}`, {
        method: 'PATCH', headers: adminHeaders(),
        body: JSON.stringify({ requester_id: me, addressee_id: target.id, status: 'pending', responded_at: null, requester_guardian_ok: null, addressee_guardian_ok: null }),
      })
    : await fetch(`${directusUrl}/items/friendships`, {
        method: 'POST', headers: adminHeaders(), body: JSON.stringify({ requester_id: me, addressee_id: target.id, status: 'pending' }),
      });
  if (!res.ok) return NextResponse.json({ message: t('Žádost se nepodařilo odeslat.', 'Could not send the request.') }, { status: 502 });
  return NextResponse.json({ message: t(`Žádost odeslána — ${name} ji teď musí přijmout.`, `Request sent — ${name} now needs to accept it.`), status: 'pending' });
}
