import { NextRequest, NextResponse } from 'next/server';
import { getStudentId } from '@/lib/reading-diary-server';
import { relationsOf } from '@/lib/page-access-server';
import { loadPeople } from '@/lib/reactions-server';
import { requestT } from '@/lib/i18n-server';

export type PersonRelation = 'teacher' | 'pupil' | 'friend' | 'parent' | 'child';

// GET /api/people — everyone I am connected with (for "selected people" and the friend view)
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const rel = await relationsOf(me);
  const relationOf = new Map<string, PersonRelation[]>();
  const add = (id: string, r: PersonRelation) => relationOf.set(id, [...(relationOf.get(id) ?? []), r]);
  rel.teachers.forEach(id => add(id, 'teacher'));
  rel.pupils.forEach(id => add(id, 'pupil'));
  rel.friends.forEach(id => add(id, 'friend'));
  rel.parents.forEach(id => add(id, 'parent'));
  rel.children.forEach(id => add(id, 'child'));

  const names = await loadPeople([...relationOf.keys()]);
  const people = [...relationOf]
    .map(([id, relations]) => ({ id, name: names.get(id)?.name ?? '?', relations }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return NextResponse.json({ people }, { headers: { 'Cache-Control': 'no-store' } });
}
