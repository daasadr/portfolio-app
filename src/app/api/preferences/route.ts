import { NextRequest, NextResponse } from 'next/server';
import { getStudentId, directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { themeById } from '@/lib/dreamboard-themes';
import { requestT } from '@/lib/i18n-server';

/** Personal settings stored in students.preferences (JSON). Only known keys are accepted. */
interface Preferences { dreamboard_theme?: string | null }

let fieldReady = false;
/** The admin token silently drops unknown fields — check the field exists before relying on it. */
async function preferencesSupported(): Promise<boolean> {
  if (fieldReady) return true;
  try {
    const res = await fetch(`${directusUrl}/fields/students/preferences`, { headers: adminHeaders() });
    fieldReady = res.ok;
  } catch { /* unavailable */ }
  return fieldReady;
}

async function readPrefs(studentId: number): Promise<Preferences> {
  const res = await fetch(`${directusUrl}/items/students/${studentId}?fields=preferences`, { headers: adminHeaders() });
  if (!res.ok) return {};
  const raw = ((await res.json()) as { data?: { preferences?: unknown } }).data?.preferences;
  const obj = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : raw;
  return obj && typeof obj === 'object' ? obj as Preferences : {};
}

// GET /api/preferences
export async function GET(request: NextRequest) {
  const t = requestT(request);
  const studentId = await getStudentId(request);
  if (!studentId) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await preferencesSupported())) return NextResponse.json({ preferences: {}, available: false });
  return NextResponse.json({ preferences: await readPrefs(studentId), available: true }, { headers: { 'Cache-Control': 'no-store' } });
}

// PATCH /api/preferences { dreamboard_theme: 'luxury' | null }
export async function PATCH(request: NextRequest) {
  const t = requestT(request);
  const studentId = await getStudentId(request);
  if (!studentId) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  if (!(await preferencesSupported())) {
    return NextResponse.json({ message: t('Nastavení zatím nejde uložit na server.', 'Settings cannot be saved on the server yet.') }, { status: 503 });
  }

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const next = await readPrefs(studentId);
  if ('dreamboard_theme' in body) {
    const theme = body.dreamboard_theme;
    if (theme !== null && !themeById(theme)) return NextResponse.json({ message: t('Neznámý styl', 'Unknown style') }, { status: 400 });
    next.dreamboard_theme = theme as string | null;
  }

  const res = await fetch(`${directusUrl}/items/students/${studentId}`, {
    method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ preferences: next }),
  });
  if (!res.ok) return NextResponse.json({ message: t('Nepodařilo se uložit.', 'Could not save.') }, { status: 502 });
  return NextResponse.json({ preferences: next });
}
