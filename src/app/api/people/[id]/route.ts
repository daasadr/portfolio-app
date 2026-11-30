import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { readablePagesOf, relationsOf, relationTo } from '@/lib/page-access-server';
import { isValidId } from '@/lib/security';
import { profileSupported, readProfile } from '@/lib/profile-server';
import { audienceIncludes } from '@/lib/visibility';
import { requestT } from '@/lib/i18n-server';

// GET /api/people/[id] — a friend's (or any connection's) pages that I may read
// GET /api/people/[id]?page=<pageId> — one of those pages in full
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const t = requestT(request);
  const { id } = await params;
  if (!isValidId(id)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (String(me) === id) return NextResponse.json({ message: t('To jsi ty 🙂', "That's you 🙂") }, { status: 400 });

  const pageId = request.nextUrl.searchParams.get('page');
  const [rel, pages] = await Promise.all([
    relationsOf(me),
    readablePagesOf(me, { ownerIds: [id], fields: pageId ? '*' : 'id,student_id,visibility,title,created_at,updated_at,category_id' }),
  ]);
  const relation = relationTo(rel, id);
  const connected = relation.isTeacher || relation.isFriend || relation.isPupil;
  // Not connected and nothing shared with me → I may not even learn the name
  if (!connected && pages.length === 0) return NextResponse.json({ message: t('Nemáte přístup', 'No access') }, { status: 403 });

  const personRes = await fetch(`${directusUrl}/items/students/${id}?fields=id,first_name,last_name,is_teacher`, { headers: adminHeaders() });
  const p = personRes.ok ? ((await personRes.json()) as { data?: { id: number; first_name: string; last_name: string; is_teacher: boolean } }).data : undefined;
  // Interests and "about me" only for those the owner shows them to
  const profile = (await profileSupported()) ? await readProfile(id) : null;
  const person = {
    id, name: p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : '?', is_teacher: !!p?.is_teacher, relation,
    profile: profile && audienceIncludes(profile.visibility, relation, false) ? profile : null,
  };

  if (pageId) {
    const page = pages.find(pg => String(pg.id) === pageId);
    if (!page) return NextResponse.json({ message: t('Stránka nenalezena nebo ji nesmíte vidět.', 'Page not found, or you may not see it.') }, { status: 404 });
    return NextResponse.json({ person, page });
  }

  // Category names for the pages I may see (never the whole category list)
  const catIds = [...new Set(pages.map(pg => pg.category_id).filter((c): c is number => c != null))];
  const catRes = catIds.length
    ? await fetch(`${directusUrl}/items/categories?filter[id][_in]=${catIds.join(',')}&fields=id,name,background&limit=-1`, { headers: adminHeaders() })
    : null;
  const categories = catRes?.ok ? ((await catRes.json()) as { data?: unknown[] }).data ?? [] : [];
  return NextResponse.json({ person, pages, categories }, { headers: { 'Cache-Control': 'no-store' } });
}
