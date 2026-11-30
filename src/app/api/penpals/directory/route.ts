import { NextRequest, NextResponse } from 'next/server';
import { getStudentId } from '@/lib/reading-diary-server';
import { cleanPenpal, directoryFor, loadStudent, mayUseExchange, penpalsSupported } from '@/lib/penpals-server';
import { requestT } from '@/lib/i18n-server';

// GET /api/penpals/directory — children of my age group in the exchange, best matches first
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await penpalsSupported())) return NextResponse.json({ entries: [] });
  const student = await loadStudent(me);
  if (!student || !(await mayUseExchange(student))) return NextResponse.json({ entries: [] });
  return NextResponse.json({ entries: await directoryFor(student, cleanPenpal(student.penpal)) }, { headers: { 'Cache-Control': 'no-store' } });
}
