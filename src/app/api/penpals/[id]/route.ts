import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { loadLink } from '@/lib/penpals-server';
import { isValidId } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

// PATCH /api/penpals/[id] { action: 'accept' | 'decline' | 'end' | 'block' }
//   accept/decline — only the child who received the request
//   end — either child stops writing (letters stay readable)
//   block — either child; the other can never write or ask again
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const link = await loadLink(id);
  const mine = link && (String(link.requester_id) === String(me) || String(link.addressee_id) === String(me));
  if (!link || !mine) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  const { action } = await request.json().catch(() => ({})) as { action?: string };
  const now = new Date().toISOString();

  let patch: Record<string, unknown> | null = null;
  if ((action === 'accept' || action === 'decline') && link.status === 'pending' && String(link.addressee_id) === String(me)) {
    patch = { status: action === 'accept' ? 'accepted' : 'declined', responded_at: now };
  } else if (action === 'end' && (link.status === 'accepted' || link.status === 'pending')) {
    patch = { status: 'ended', responded_at: now };
  } else if (action === 'block' && link.status !== 'blocked') {
    patch = { status: 'blocked', blocked_by: me, responded_at: now };
  }
  if (!patch) return NextResponse.json({ message: t('Tohle teď udělat nejde.', "That can't be done right now.") }, { status: 400 });

  const res = await fetch(`${directusUrl}/items/penpals/${id}`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify(patch) });
  if (!res.ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  return NextResponse.json({ status: patch.status });
}
