import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { loadLink, otherSide } from '@/lib/penpals-server';
import { hasOffAppContact, LETTER_MAX_LEN } from '@/lib/penpals';
import { isRateLimited, isValidId } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

async function myLink(id: string, me: number) {
  const link = await loadLink(id);
  if (!link) return null;
  return String(link.requester_id) === String(me) || String(link.addressee_id) === String(me) ? link : null;
}

// GET /api/penpals/[id]/letters — our letters, oldest first; marks mine as read
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const link = await myLink(id, me);
  // Past letters stay readable after the link ended or was blocked — only writing stops
  if (!link || !['accepted', 'ended', 'blocked'].includes(link.status)) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });

  const res = await fetch(`${directusUrl}/items/letters?filter[penpal_id][_eq]=${id}&fields=id,sender_id,body,created_at,read_at&sort[]=created_at&limit=-1`, { headers: adminHeaders() });
  const letters = res.ok ? (((await res.json()) as { data?: { id: number; sender_id: number; body: string; created_at: string; read_at: string | null }[] }).data ?? []) : [];
  const unread = letters.filter(l => String(l.sender_id) !== String(me) && !l.read_at).map(l => l.id);
  if (unread.length) {
    await fetch(`${directusUrl}/items/letters`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ keys: unread, data: { read_at: new Date().toISOString() } }) });
  }
  return NextResponse.json({
    status: link.status,
    letters: letters.map(l => ({ id: l.id, mine: String(l.sender_id) === String(me), body: l.body, created_at: l.created_at })),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST /api/penpals/[id]/letters { body } — send a letter
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const link = await myLink(id, me);
  if (!link || link.status !== 'accepted') return NextResponse.json({ message: t('Tomuhle dopisovateli teď psát nejde.', "You can't write to this pen pal right now.") }, { status: 403 });
  // Letters, not chat: a calm pace keeps it safe and worth reading
  if (isRateLimited(`letter:${me}:${id}`, 5, 86400)) {
    return NextResponse.json({ message: t('Dnes jsi tomuhle dopisovateli napsal/a už 5 dopisů. Zítra můžeš psát dál 🙂', "You've written 5 letters to this pen pal today. You can write more tomorrow 🙂") }, { status: 429 });
  }

  const { body } = await request.json().catch(() => ({})) as { body?: unknown };
  const text = typeof body === 'string' ? body.trim() : '';
  if (!text) return NextResponse.json({ message: t('Dopis je prázdný.', 'The letter is empty.') }, { status: 400 });
  if (text.length > LETTER_MAX_LEN) return NextResponse.json({ message: t('Dopis je moc dlouhý.', 'The letter is too long.') }, { status: 400 });
  if (hasOffAppContact(text)) {
    return NextResponse.json({ message: t(
      'V dopise je telefon, e-mail, odkaz nebo název jiné aplikace. Pište si prosím jen tady — tak jste oba v bezpečí.',
      'Your letter contains a phone number, e-mail, link or the name of another app. Please only write to each other here — that keeps you both safe.',
    ) }, { status: 400 });
  }

  const res = await fetch(`${directusUrl}/items/letters`, {
    method: 'POST', headers: adminHeaders(),
    body: JSON.stringify({ penpal_id: link.id, sender_id: me, recipient_id: otherSide(link, me), body: text }),
  });
  if (!res.ok) return NextResponse.json({ message: t('Dopis se nepodařilo odeslat.', 'Could not send the letter.') }, { status: 502 });
  return NextResponse.json({ success: true });
}
