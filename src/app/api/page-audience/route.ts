import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { relationsOf } from '@/lib/page-access-server';
import { PAGE_ID_RE } from '@/lib/reactions-server';
import { requestT } from '@/lib/i18n-server';
import { visibilityAllowed } from '@/lib/guardian-server';

// "Vybraní lidé" — who a page is shared with directly (stored as page_shares rows).

async function ownPage(pageId: string, me: number): Promise<{ id: string | number } | null> {
  const res = await fetch(`${directusUrl}/items/portfolio_pages/${encodeURIComponent(pageId)}?fields=id,student_id`, { headers: adminHeaders() });
  if (!res.ok) return null;
  const page = ((await res.json()) as { data?: { id: string | number; student_id: string | number } }).data;
  return page && String(page.student_id) === String(me) ? page : null;
}

async function currentShares(pageId: string, me: number) {
  const res = await fetch(`${directusUrl}/items/page_shares?filter[page_id][_eq]=${encodeURIComponent(pageId)}&filter[from_id][_eq]=${me}&fields=id,to_id&limit=-1`, { headers: adminHeaders() });
  return res.ok ? (((await res.json()) as { data?: { id: number; to_id: number }[] }).data ?? []) : [];
}

// GET /api/page-audience?page_id= — ids of people I picked for my page
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const pageId = request.nextUrl.searchParams.get('page_id') ?? '';
  if (!PAGE_ID_RE.test(pageId) || !(await ownPage(pageId, me))) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  return NextResponse.json({ to_ids: (await currentShares(pageId, me)).map(s => String(s.to_id)) });
}

// PUT /api/page-audience { page_id, to_ids } — replace the picked people (only my connections)
export async function PUT(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { page_id?: unknown; to_ids?: unknown };
  const pageId = String(body.page_id ?? '');
  if (!PAGE_ID_RE.test(pageId)) return NextResponse.json({ message: t('Neplatná data', 'Invalid data') }, { status: 400 });
  const page = await ownPage(pageId, me);
  if (!page) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  const wantsSome = Array.isArray(body.to_ids) && body.to_ids.length > 0;
  if (wantsSome && !(await visibilityAllowed(me, 'selected'))) {
    return NextResponse.json({ message: t('Sdílení s vybranými lidmi ti rodič nepovolil.', "Your parent hasn't allowed sharing with selected people.") }, { status: 403 });
  }

  const rel = await relationsOf(me);
  const allowed = new Set([...rel.teachers, ...rel.pupils, ...rel.friends, ...rel.parents, ...rel.children]);
  const wanted = new Set((Array.isArray(body.to_ids) ? body.to_ids : []).map(String).filter(id => allowed.has(id)));

  const existing = await currentShares(pageId, me);
  const toDelete = existing.filter(s => !wanted.has(String(s.to_id))).map(s => s.id);
  const have = new Set(existing.map(s => String(s.to_id)));
  const toCreate = [...wanted].filter(id => !have.has(id)).map(id => ({ page_id: page.id, from_id: me, to_id: Number(id) }));

  const writes: Promise<Response>[] = [];
  if (toDelete.length) writes.push(fetch(`${directusUrl}/items/page_shares`, { method: 'DELETE', headers: adminHeaders(), body: JSON.stringify(toDelete) }));
  if (toCreate.length) writes.push(fetch(`${directusUrl}/items/page_shares`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify(toCreate) }));
  const results = await Promise.all(writes);
  if (results.some(r => !r.ok)) return NextResponse.json({ message: t('Nepodařilo se uložit, komu je stránka určena.', 'Could not save who the page is for.') }, { status: 502 });
  return NextResponse.json({ to_ids: [...wanted] });
}
