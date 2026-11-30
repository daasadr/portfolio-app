import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import {
  ageGroupFromDob, checkPenpalInput, cleanPenpal, isChildAccount, loadStudent, mayUseExchange, otherSide,
  penpalLinksOf, penpalsSupported, savePenpal,
} from '@/lib/penpals-server';
import { isRateLimited } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

// GET /api/penpals — my exchange profile, my pen pals, requests and unread letters
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await penpalsSupported())) return NextResponse.json({ available: false });

  const student = await loadStudent(me);
  if (!student) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const [allowed, links, unreadRes] = await Promise.all([
    mayUseExchange(student),
    penpalLinksOf(me),
    fetch(`${directusUrl}/items/letters?filter[recipient_id][_eq]=${me}&filter[read_at][_null]=true&fields=penpal_id&limit=-1`, { headers: adminHeaders() }),
  ]);
  const unread = unreadRes.ok ? (((await unreadRes.json()) as { data?: { penpal_id: number }[] }).data ?? []) : [];
  const unreadBy = new Map<string, number>();
  for (const u of unread) unreadBy.set(String(u.penpal_id), (unreadBy.get(String(u.penpal_id)) ?? 0) + 1);

  const live = links.filter(l => l.status === 'pending' || l.status === 'accepted' || l.status === 'ended');
  const othersRes = live.length
    ? await fetch(`${directusUrl}/items/students?filter[id][_in]=${[...new Set(live.map(l => otherSide(l, me)))].join(',')}&fields=id,first_name,penpal&limit=-1`, { headers: adminHeaders() })
    : null;
  const others = new Map((othersRes?.ok ? (((await othersRes.json()) as { data?: { id: number; first_name: string; penpal?: unknown }[] }).data ?? []) : [])
    .map(o => [String(o.id), o]));
  const card = (l: (typeof live)[number]) => {
    const o = others.get(String(otherSide(l, me)));
    const p = cleanPenpal(o?.penpal);
    return {
      link_id: l.id, status: l.status, since: l.responded_at ?? l.created_at ?? null, unread: unreadBy.get(String(l.id)) ?? 0,
      other: { id: String(otherSide(l, me)), first_name: (o?.first_name ?? '?').split(' ')[0], country: p.country, age_group: p.age_group, languages: p.languages },
    };
  };

  return NextResponse.json({
    available: true,
    is_child: isChildAccount(student),
    allowed,
    profile: cleanPenpal(student.penpal),
    suggested_age_group: ageGroupFromDob(student.date_of_birth),
    penpals: live.filter(l => l.status === 'accepted' || l.status === 'ended').map(card),
    incoming: live.filter(l => l.status === 'pending' && String(l.addressee_id) === String(me)).map(card),
    outgoing: live.filter(l => l.status === 'pending' && String(l.requester_id) === String(me)).map(card),
    unread_total: unread.length,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

// PUT /api/penpals — my exchange profile (join / leave / edit)
export async function PUT(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await penpalsSupported())) return NextResponse.json({ message: t('Dopisování zatím není na serveru zapnuté.', 'Pen pals are not enabled on the server yet.') }, { status: 503 });
  const student = await loadStudent(me);
  if (!student) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const check = checkPenpalInput(await request.json().catch(() => null));
  if (!check.ok) {
    const message = {
      incomplete: t('Vyplň věkovou skupinu, zemi a aspoň jeden jazyk, ve kterém umíš psát.', 'Fill in your age group, country and at least one language you can write in.'),
      contact: t('Do představení nepiš telefon, e-mail, odkazy ani přezdívky ze sociálních sítí.', "Don't put a phone number, e-mail, links or social media names in your introduction."),
      too_long: t('Představení je moc dlouhé.', 'The introduction is too long.'),
    }[check.reason];
    return NextResponse.json({ message }, { status: 400 });
  }
  if (check.profile.active && !(await mayUseExchange(student))) {
    return NextResponse.json({ message: isChildAccount(student)
      ? t('Dopisování ti rodič v rodičovských nastaveních vypnul.', 'A parent has switched off pen pals in the parental settings.')
      : t('Burza dopisovatelů je jen pro dětské účty.', 'The pen-pal exchange is for children\'s accounts only.') }, { status: 403 });
  }
  if (!(await savePenpal(me, check.profile))) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  return NextResponse.json({ profile: check.profile });
}

// POST /api/penpals { to_id } — ask a child from the exchange to be pen pals
export async function POST(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await penpalsSupported())) return NextResponse.json({ message: t('Dopisování zatím není na serveru zapnuté.', 'Pen pals are not enabled on the server yet.') }, { status: 503 });
  if (isRateLimited(`penpal-req:${me}`, 3, 86400)) {
    return NextResponse.json({ message: t('Dnes už jsi poslal/a 3 žádosti. Další zítra 🙂', "You've already sent 3 requests today. More tomorrow 🙂") }, { status: 429 });
  }
  const { to_id } = await request.json().catch(() => ({})) as { to_id?: unknown };
  const target = /^\d+$/.test(String(to_id ?? '')) ? await loadStudent(String(to_id)) : null;
  const student = await loadStudent(me);
  if (!student || !target || String(target.id) === String(me)) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });

  const mine = cleanPenpal(student.penpal);
  const theirs = cleanPenpal(target.penpal);
  // Same checks as the directory — a request cannot reach someone the exchange would not show
  if (!mine.active || !(await mayUseExchange(student))) return NextResponse.json({ message: t('Nejdřív se přihlas do burzy.', 'Join the exchange first.') }, { status: 403 });
  if (!theirs.active || !isChildAccount(target) || theirs.age_group !== mine.age_group) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  if ((await penpalLinksOf(me)).some(l => String(otherSide(l, me)) === String(target.id))) {
    return NextResponse.json({ message: t('S tímhle dopisovatelem už spojení máte.', 'You already have a link with this pen pal.') }, { status: 409 });
  }

  const res = await fetch(`${directusUrl}/items/penpals`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ requester_id: me, addressee_id: target.id, status: 'pending' }) });
  if (!res.ok) return NextResponse.json({ message: t('Žádost se nepodařilo poslat.', 'Could not send the request.') }, { status: 502 });
  const name = (target.first_name ?? '').split(' ')[0];
  return NextResponse.json({ message: t(`Žádost odeslána — ${name} ji teď musí přijmout.`, `Request sent — ${name} now needs to accept it.`) });
}
