import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { loadLink, otherSide } from '@/lib/penpals-server';
import { isRateLimited } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

// POST /api/penpals/report { link_id, letter_id?, reason } — report a pen pal; they are blocked at once
export async function POST(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (isRateLimited(`penpal-report:${me}`, 10, 86400)) return NextResponse.json({ message: t('Příliš mnoho hlášení. Zkus to zítra.', 'Too many reports. Try tomorrow.') }, { status: 429 });

  const body = await request.json().catch(() => ({})) as { link_id?: unknown; letter_id?: unknown; reason?: unknown };
  const link = /^\d+$/.test(String(body.link_id ?? '')) ? await loadLink(String(body.link_id)) : null;
  if (!link || (String(link.requester_id) !== String(me) && String(link.addressee_id) !== String(me))) {
    return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  }

  // Keep a copy of the reported letter — evidence must survive even if the letter is deleted
  let letterId: number | null = null;
  let letterText: string | null = null;
  if (/^\d+$/.test(String(body.letter_id ?? ''))) {
    const lr = await fetch(`${directusUrl}/items/letters/${body.letter_id}?fields=id,penpal_id,body`, { headers: adminHeaders() });
    const letter = lr.ok ? ((await lr.json()) as { data?: { id: number; penpal_id: number; body: string } }).data : undefined;
    if (letter && String(letter.penpal_id) === String(link.id)) { letterId = letter.id; letterText = letter.body; }
  }
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 2000) : '';

  const [rep, blk] = await Promise.all([
    fetch(`${directusUrl}/items/penpal_reports`, {
      method: 'POST', headers: adminHeaders(),
      body: JSON.stringify({ reporter_id: me, reported_id: otherSide(link, me), letter_id: letterId, letter_text: letterText, reason, status: 'open' }),
    }),
    fetch(`${directusUrl}/items/penpals/${link.id}`, {
      method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ status: 'blocked', blocked_by: me, responded_at: new Date().toISOString() }),
    }),
  ]);
  if (!rep.ok) console.error('[penpals] report failed', rep.status);
  if (!rep.ok && !blk.ok) return NextResponse.json({ message: t('Nahlášení se nepodařilo uložit.', 'Could not save the report.') }, { status: 502 });
  return NextResponse.json({ message: t('Děkujeme. Dopisovatel je zablokovaný a správce se na to podívá.', 'Thank you. The pen pal is blocked and the administrator will look into it.') });
}
