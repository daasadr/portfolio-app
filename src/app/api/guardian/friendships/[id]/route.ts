import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { isGuardianOf } from '@/lib/guardian-server';
import { removeDirectShares, type FriendshipRow } from '@/lib/friends-server';
import { isValidId } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

async function load(id: string): Promise<FriendshipRow | null> {
  const res = await fetch(
    `${directusUrl}/items/friendships/${id}?fields=id,requester_id,addressee_id,status,requester_guardian_ok,addressee_guardian_ok`,
    { headers: adminHeaders() },
  );
  return res.ok ? (((await res.json()) as { data?: FriendshipRow }).data ?? null) : null;
}

/** Which side of the friendship is my child (null = neither). */
async function myChildSide(me: number, row: FriendshipRow): Promise<'requester' | 'addressee' | null> {
  if (await isGuardianOf(me, row.requester_id)) return 'requester';
  if (await isGuardianOf(me, row.addressee_id)) return 'addressee';
  return null;
}

// PATCH /api/guardian/friendships/[id] { action: 'approve' | 'decline' } — a parent decides on a new friendship
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const row = await load(id);
  const side = row ? await myChildSide(me, row) : null;
  if (!row || !side || row.status !== 'pending_guardian') return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  const { action } = await request.json().catch(() => ({})) as { action?: string };
  if (action !== 'approve' && action !== 'decline') return NextResponse.json({ message: t('Neplatná akce', 'Invalid action') }, { status: 400 });

  let patch: Record<string, unknown>;
  if (action === 'decline') {
    patch = { status: 'declined', responded_at: new Date().toISOString() };
  } else {
    const ok = { requester_guardian_ok: row.requester_guardian_ok, addressee_guardian_ok: row.addressee_guardian_ok, [`${side}_guardian_ok`]: true };
    // Accepted once every parent who had to approve has done so (null = not needed)
    const done = ok.requester_guardian_ok !== false && ok.addressee_guardian_ok !== false;
    patch = { ...ok, ...(done ? { status: 'accepted', responded_at: new Date().toISOString() } : {}) };
  }
  const res = await fetch(`${directusUrl}/items/friendships/${id}`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify(patch) });
  if (!res.ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  return NextResponse.json({ success: true, status: patch.status ?? row.status });
}

// DELETE /api/guardian/friendships/[id] — a parent ends their child's friendship
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const row = await load(id);
  if (!row || !(await myChildSide(me, row))) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  const res = await fetch(`${directusUrl}/items/friendships/${id}`, { method: 'DELETE', headers: adminHeaders() });
  if (!res.ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  await removeDirectShares(row.requester_id, row.addressee_id);
  return NextResponse.json({ success: true });
}
