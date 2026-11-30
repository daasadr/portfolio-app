import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest } from '@/lib/auth-server';
import { isValidId } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';
import { readablePagesOf } from '@/lib/page-access-server';
import { profileSupported, readProfile } from '@/lib/profile-server';
import { audienceIncludes } from '@/lib/visibility';

const directusUrl = process.env.DIRECTUS_URL ?? process.env.NEXT_PUBLIC_DIRECTUS_URL!;
const adminToken = process.env.DIRECTUS_ADMIN_TOKEN!;

function adminHeaders() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };
}

async function getTeacherFromToken(request: NextRequest) {
  const token = getTokenFromRequest(request);
  if (!token) return null;
  const meRes = await fetch(`${directusUrl}/users/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!meRes.ok) return null;
  const { data: user } = await meRes.json() as { data: { id: string } };
  const sRes = await fetch(
    `${directusUrl}/items/students?filter[user_id][_eq]=${user.id}&limit=1`,
    { headers: adminHeaders() }
  );
  if (!sRes.ok) return null;
  const { data } = await sRes.json() as { data: unknown[] };
  const s = data?.[0] as { id: number; is_teacher: boolean } | null;
  if (!s?.is_teacher) return null;
  return s;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ studentId: string }> }) {
  const t = requestT(request);
  const { studentId } = await params;
  if (!isValidId(studentId)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const teacher = await getTeacherFromToken(request);
  if (!teacher) return NextResponse.json({ message: t('Přístup odepřen', 'Access denied') }, { status: 403 });

  // Ověř, že existuje přijaté propojení
  const connRes = await fetch(
    `${directusUrl}/items/student_connections?filter[teacher_id][_eq]=${teacher.id}&filter[student_id][_eq]=${studentId}&filter[status][_eq]=accepted&limit=1`,
    { headers: adminHeaders() }
  );
  const { data: conns } = await connRes.json() as { data: unknown[] };
  if (!conns?.length) return NextResponse.json({ message: t('Nemáte přístup k tomuto žákovi', 'You do not have access to this pupil') }, { status: 403 });

  // Načti data žáka
  const [studentRes, catsRes, badgesRes, diaryRes] = await Promise.all([
    // Jen jméno — nikdy security_answer, email ani datum narození
    fetch(`${directusUrl}/items/students/${studentId}?fields=id,first_name,last_name`, { headers: adminHeaders() }),
    fetch(`${directusUrl}/items/categories?filter[student_id][_eq]=${studentId}&sort[]=name`, { headers: adminHeaders() }),
    fetch(`${directusUrl}/items/user_badges?filter[student_id][_eq]=${studentId}&filter[status][_eq]=completed&sort[]=-completed_at`, { headers: adminHeaders() }),
    // Čtenářský deník — jen knihy, které žák sám označil „Ukázat učiteli“
    fetch(`${directusUrl}/items/reading_diary?filter[student_id][_eq]=${studentId}&filter[share_with_teacher][_eq]=true&fields=id,student_id,title,author,summary,opinion,notes,share_with_teacher,date_created&sort[]=-date_created&limit=-1`, { headers: adminHeaders() }),
  ]);

  const { data: student } = await studentRes.json() as { data: unknown };
  // Jen stránky, které žák učitelům ukazuje (🎓 / 👫 / 🔗 nebo mu je vybral) — soukromé nikdy
  const pages = (await readablePagesOf(teacher.id, { ownerIds: [studentId], fields: '*' }))
    .sort((a, b) => String(a.title ?? '').localeCompare(String(b.title ?? '')));
  const { data: categories } = await catsRes.json() as { data: unknown[] };
  const { data: rawBadges } = await badgesRes.json() as { data: { badge_slug: string; completed_at: string | null; expires_at: string | null }[] };
  const now = new Date().toISOString();
  const badges = (rawBadges ?? []).filter(b => !b.expires_at || b.expires_at > now);

  const readingDiary = diaryRes.ok ? ((await diaryRes.json()) as { data: unknown[] }).data ?? [] : [];

  const profile = (await profileSupported()) ? await readProfile(studentId) : null;
  const visibleProfile = profile && audienceIncludes(profile.visibility, { isTeacher: true, isFriend: false, isPupil: false }, false) ? profile : null;

  return NextResponse.json({ student, profile: visibleProfile, pages, categories: categories ?? [], badges, readingDiary });
}
