import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { cleanParental, isGuardianOf, saveParentalSettings, childrenOf } from '@/lib/guardian-server';
import { isValidId } from '@/lib/security';
import { profileSupported, readProfile, saveProfile } from '@/lib/profile-server';
import { cleanPenpal, loadStudent, penpalLinksOf, penpalsSupported, savePenpal } from '@/lib/penpals-server';
import { requestT } from '@/lib/i18n-server';

// PATCH /api/guardian/children/[childId] { settings } — parental settings for my child
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ childId: string }> }) {
  const t = requestT(request);
  const { childId } = await params;
  if (!isValidId(childId)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await isGuardianOf(me, childId))) return NextResponse.json({ message: t('Přístup odepřen', 'Access denied') }, { status: 403 });

  const body = await request.json().catch(() => ({})) as { settings?: unknown };
  const settings = cleanParental(body.settings);
  if (!(await saveParentalSettings(childId, settings))) {
    return NextResponse.json({ message: t('Nastavení se nepodařilo uložit. Je na serveru spuštěný directus-setup-preferences.mjs?', 'Could not save the settings. Has directus-setup-preferences.mjs been run on the server?') }, { status: 502 });
  }
  if (!settings.penpal_allowed) await leaveExchange(childId);
  return NextResponse.json({ settings, ...(await applyLimits(childId, settings.allowed_visibility)) });
}

/** Pen pals switched off: the child leaves the exchange and current pen-pal links end (letters stay). */
async function leaveExchange(childId: string) {
  if (!(await penpalsSupported())) return;
  const student = await loadStudent(childId);
  if (student) await savePenpal(childId, { ...cleanPenpal(student.penpal), active: false });
  const open = (await penpalLinksOf(childId)).filter(l => l.status === 'pending' || l.status === 'accepted').map(l => l.id);
  if (open.length) {
    await fetch(`${directusUrl}/items/penpals`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ keys: open, data: { status: 'ended', responded_at: new Date().toISOString() } }) });
  }
}

/**
 * New limits apply to what already exists too: pages at a level that is no longer allowed become
 * "only me", share links stop working when links are not allowed, and picked people lose access
 * when "selected people" is not allowed.
 */
async function applyLimits(childId: string, allowed: string[]) {
  const ids = async (url: string) => {
    const r = await fetch(url, { headers: adminHeaders() });
    return r.ok ? (((await r.json()) as { data?: { id: string | number }[] }).data ?? []).map(x => x.id) : [];
  };
  const pages = await ids(`${directusUrl}/items/portfolio_pages?filter[student_id][_eq]=${childId}&filter[visibility][_nin]=${allowed.join(',')}&fields=id&limit=-1`);
  if (pages.length) {
    await fetch(`${directusUrl}/items/portfolio_pages`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ keys: pages, data: { visibility: 'private' } }) });
  }
  let links: (string | number)[] = [];
  if (!allowed.includes('shared')) {
    links = await ids(`${directusUrl}/items/shared_links?filter[student_id][_eq]=${childId}&filter[is_active][_eq]=true&fields=id&limit=-1`);
    if (links.length) await fetch(`${directusUrl}/items/shared_links`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ keys: links, data: { is_active: false } }) });
  }
  let shares: (string | number)[] = [];
  if (!allowed.includes('selected')) {
    shares = await ids(`${directusUrl}/items/page_shares?filter[from_id][_eq]=${childId}&fields=id&limit=-1`);
    if (shares.length) await fetch(`${directusUrl}/items/page_shares`, { method: 'DELETE', headers: adminHeaders(), body: JSON.stringify(shares) });
  }
  // The profile (interests) follows the same rules
  if (await profileSupported()) {
    const profile = await readProfile(childId);
    if (!allowed.includes(profile.visibility)) await saveProfile(childId, { ...profile, visibility: 'private' });
  }
  return { changed: { pages_made_private: pages.length, links_deactivated: links.length, direct_shares_removed: shares.length } };
}

// DELETE /api/guardian/children/[childId] — I stop being this child's parent in the app
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ childId: string }> }) {
  const t = requestT(request);
  const { childId } = await params;
  if (!isValidId(childId)) return NextResponse.json({ message: t('Neplatné ID', 'Invalid ID') }, { status: 400 });
  const me = await getStudentId(request);
  if (!me) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const link = (await childrenOf(me)).find(l => String(l.child_id) === childId);
  if (!link) return NextResponse.json({ message: t('Nenalezeno', 'Not found') }, { status: 404 });
  const res = await fetch(`${directusUrl}/items/guardianships/${link.id}`, { method: 'DELETE', headers: adminHeaders() });
  if (!res.ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  return NextResponse.json({ success: true });
}
