import 'server-only';
import { randomInt } from 'crypto';
import { directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { VISIBILITY_LEVELS, isVisibility, type Visibility } from '@/lib/visibility';
import type { ParentalSettings } from '@/lib/parental';

// Rodič ↔ dítě. Propojení vzniká jednorázovým kódem, který si dítě vygeneruje ve svém účtu
// (platí 24 h) — rodič tak dokazuje, že má k účtu dítěte přístup. Nastavení ukládáme do
// students.preferences.parental a dítě je samo měnit nemůže.

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const GUARDIAN_CODE_RE = /^RP-[A-HJ-NP-Z2-9]{6}$/;
const CODE_TTL_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_PARENTAL: ParentalSettings = { friend_approval: false, allowed_visibility: [...VISIBILITY_LEVELS], penpal_allowed: true };

export function normalizeGuardianCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = `RP-${input.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^RP/, '')}`;
  return GUARDIAN_CODE_RE.test(code) ? code : null;
}

let ready = false;
/** True once directus-setup-parents.mjs has run. */
export async function parentsSupported(): Promise<boolean> {
  if (ready) return true;
  try {
    const [a, b] = await Promise.all([
      fetch(`${directusUrl}/collections/guardianships`, { headers: adminHeaders() }),
      fetch(`${directusUrl}/fields/students/guardian_code`, { headers: adminHeaders() }),
    ]);
    ready = a.ok && b.ok;
  } catch { /* unavailable */ }
  return ready;
}

/** A fresh code for the child, replacing any previous one. */
export async function createGuardianCode(childId: number): Promise<{ code: string; expires: string } | null> {
  const expires = new Date(Date.now() + CODE_TTL_MS).toISOString();
  for (let attempt = 0; attempt < 5; attempt++) {
    let code = 'RP-';
    for (let i = 0; i < 6; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    const r = await fetch(`${directusUrl}/items/students/${childId}`, {
      method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ guardian_code: code, guardian_code_expires: expires }),
    });
    if (r.ok) return { code, expires };
  }
  return null;
}

/** Child whose valid code this is (the code is used up on success by the caller). */
export async function childForCode(code: string): Promise<{ id: number; first_name: string; last_name: string } | null> {
  const res = await fetch(
    `${directusUrl}/items/students?filter[guardian_code][_eq]=${code}&filter[guardian_code_expires][_gt]=${encodeURIComponent(new Date().toISOString())}` +
      `&fields=id,first_name,last_name&limit=1`,
    { headers: adminHeaders() },
  );
  if (!res.ok) return null;
  return (((await res.json()) as { data?: { id: number; first_name: string; last_name: string }[] }).data ?? [])[0] ?? null;
}

export async function clearGuardianCode(childId: number) {
  await fetch(`${directusUrl}/items/students/${childId}`, {
    method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ guardian_code: null, guardian_code_expires: null }),
  });
}

async function links(filter: string): Promise<{ id: number; guardian_id: number; child_id: number }[]> {
  const res = await fetch(`${directusUrl}/items/guardianships?${filter}&fields=id,guardian_id,child_id&limit=-1`, { headers: adminHeaders() });
  return res.ok ? (((await res.json()) as { data?: { id: number; guardian_id: number; child_id: number }[] }).data ?? []) : [];
}
export const childrenOf = (guardianId: number | string) => links(`filter[guardian_id][_eq]=${guardianId}`);
export const guardiansOf = (childId: number | string) => links(`filter[child_id][_eq]=${childId}`);

export async function isGuardianOf(guardianId: number | string, childId: number | string): Promise<boolean> {
  return (await links(`filter[guardian_id][_eq]=${guardianId}&filter[child_id][_eq]=${childId}`)).length > 0;
}

// ── Parental settings (students.preferences.parental) ──

async function readPreferences(studentId: number | string): Promise<Record<string, unknown>> {
  const res = await fetch(`${directusUrl}/items/students/${studentId}?fields=preferences`, { headers: adminHeaders() });
  if (!res.ok) return {};
  const raw = ((await res.json()) as { data?: { preferences?: unknown } }).data?.preferences;
  const obj = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : raw;
  return obj && typeof obj === 'object' ? obj as Record<string, unknown> : {};
}

export function cleanParental(raw: unknown): ParentalSettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<ParentalSettings>;
  const allowed = Array.isArray(src.allowed_visibility) ? src.allowed_visibility.filter(isVisibility) : [...VISIBILITY_LEVELS];
  if (!allowed.includes('private')) allowed.unshift('private'); // "only me" is always allowed
  return { friend_approval: src.friend_approval === true, allowed_visibility: allowed, penpal_allowed: src.penpal_allowed !== false };
}

/** Settings that apply to a child. Children without a parent have no restrictions. */
export async function parentalSettings(studentId: number | string): Promise<ParentalSettings> {
  if (!(await parentsSupported())) return DEFAULT_PARENTAL;
  const [prefs, guardians] = await Promise.all([readPreferences(studentId), guardiansOf(studentId)]);
  if (guardians.length === 0) return DEFAULT_PARENTAL;
  return cleanParental(prefs.parental);
}

export async function saveParentalSettings(childId: number | string, settings: ParentalSettings): Promise<boolean> {
  const prefs = await readPreferences(childId);
  const res = await fetch(`${directusUrl}/items/students/${childId}`, {
    method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ preferences: { ...prefs, parental: settings } }),
  });
  return res.ok;
}

/** May this student use this visibility level? */
export async function visibilityAllowed(studentId: number | string, level: Visibility): Promise<boolean> {
  return (await parentalSettings(studentId)).allowed_visibility.includes(level);
}

/** Does a new friendship of this student need a parent's OK? */
export async function needsGuardianApproval(studentId: number | string): Promise<boolean> {
  return (await parentalSettings(studentId)).friend_approval;
}
