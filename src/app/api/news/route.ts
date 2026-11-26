import { NextRequest, NextResponse } from 'next/server';
import { getStudentId } from '@/lib/reading-diary-server';
import { newsFor, markSeen } from '@/lib/news-server';
import { PAGE_ID_RE } from '@/lib/reactions-server';
import { requestT } from '@/lib/i18n-server';

async function viewer(request: NextRequest) {
  const id = await getStudentId(request);
  return id ? { id } : null;
}

// GET /api/news — pages I may read that are new or changed since I last saw them
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const v = await viewer(request);
  if (!v) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  return NextResponse.json(await newsFor(v.id), { headers: { 'Cache-Control': 'no-store' } });
}

// POST /api/news { page_ids: [...] } or { all: true } — mark as seen
export async function POST(request: NextRequest) {
  const t = requestT(request);
  const v = await viewer(request);
  if (!v) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const body = await request.json().catch(() => ({})) as { page_ids?: unknown; all?: unknown };
  const ids = body.all === true
    ? 'all' as const
    : Array.isArray(body.page_ids) ? body.page_ids.map(String).filter(id => PAGE_ID_RE.test(id)).slice(0, 300) : [];
  const ok = await markSeen(v.id, ids);
  if (!ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 503 });
  return NextResponse.json({ success: true });
}
