import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { acceptedState, removeDirectShares, type FriendshipRow } from '@/lib/friends-server';
import { isValidId } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

async function load(id: string): Promise<FriendshipRow | null> {
  const res = await fetch(`${directusUrl}/items/friendships/${id}?fields=id,requester_id,addressee_id,status`, { headers: adminHeaders() });
  return res.ok ? (((await res.json()) as { data?: FriendshipRow }).data ?? null) : null;
}

// PATCH /api/friends/[id] { action: 'accept' | 'decline' } — only the person who received the request
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const row = await load(id);
  if (!row || String(row.addressee_id) !== String(me) || row.status !== 'pending') {
    return NextResponse.json({ message: t('Žádost nenalezena', 'Request not found') }, { status: 404 });
  }
  const { action } = await request.json().catch(() => ({})) as { action?: string };
  if (action !== 'accept' && action !== 'decline') return NextResponse.json({ message: t('Neplatná akce', 'Invalid action') }, { status: 400 });

  const next = action === 'accept'
    ? await acceptedState(row.requester_id, row.addressee_id) // may need a parent's OK first
    : { status: 'declined', responded_at: new Date().toISOString() };
  const res = await fetch(`${directusUrl}/items/friendships/${id}`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify(next) });
  if (!res.ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  return NextResponse.json({ success: true, status: next.status });
}

// DELETE /api/friends/[id] — cancel my request, or end a friendship (either person)
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const row = await load(id);
  if (!row || (String(row.requester_id) !== String(me) && String(row.addressee_id) !== String(me))) {
    return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  }
  const res = await fetch(`${directusUrl}/items/friendships/${id}`, { method: 'DELETE', headers: adminHeaders() });
  if (!res.ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  if (row.status === 'accepted') await removeDirectShares(row.requester_id, row.addressee_id);
  return NextResponse.json({ success: true });
}
