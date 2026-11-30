import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { createGuardianCode, guardiansOf, parentalSettings, parentsSupported } from '@/lib/guardian-server';
import { loadPeople } from '@/lib/reactions-server';
import { isRateLimited } from '@/lib/security';
import { requestT } from '@/lib/i18n-server';

// Child's side: "connect my parent" — the code, who is connected, and the rules that apply to me.

// GET /api/guardian/link
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await parentsSupported())) return NextResponse.json({ available: false });

  const [codeRes, links, settings] = await Promise.all([
    fetch(`${directusUrl}/items/students/${me}?fields=guardian_code,guardian_code_expires`, { headers: adminHeaders() }),
    guardiansOf(me),
    parentalSettings(me),
  ]);
  const own = codeRes.ok ? ((await codeRes.json()) as { data?: { guardian_code?: string | null; guardian_code_expires?: string | null } }).data : undefined;
  const valid = own?.guardian_code && own.guardian_code_expires && new Date(own.guardian_code_expires) > new Date();
  const people = await loadPeople(links.map(l => l.guardian_id));
  return NextResponse.json({
    available: true,
    code: valid ? own!.guardian_code : null,
    expires: valid ? own!.guardian_code_expires : null,
    guardians: links.map(l => ({ id: String(l.guardian_id), name: people.get(String(l.guardian_id))?.name ?? '?' })),
    settings,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST /api/guardian/link — a new one-time code for my parent (valid 24 h)
export async function POST(request: NextRequest) {
  const t = requestT(request);
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await parentsSupported())) return NextResponse.json({ message: t('Rodičovské účty zatím nejsou na serveru zapnuté.', 'Parent accounts are not enabled on the server yet.') }, { status: 503 });
  if (isRateLimited(`guardian-code:${me}`, 10, 3600)) return NextResponse.json({ message: t('Příliš mnoho pokusů. Zkus to později.', 'Too many attempts. Try again later.') }, { status: 429 });
  const created = await createGuardianCode(me);
  if (!created) return NextResponse.json({ message: t('Kód se nepodařilo vytvořit.', 'Could not create the code.') }, { status: 502 });
  return NextResponse.json(created);
}
