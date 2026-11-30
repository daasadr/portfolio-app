import 'server-only';
import { directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { normalizeVisibility } from '@/lib/visibility';
import {
  ABOUT_MAX_LEN, CUSTOM_MAX_LEN, EMPTY_PROFILE, MAX_CUSTOM, MAX_INTERESTS, PROFILE_LEVELS,
  containsContact, interestById, type Profile,
} from '@/lib/interests';

let ready = false;
/** The admin token silently drops unknown fields — check students.profile exists first. */
export async function profileSupported(): Promise<boolean> {
  if (ready) return true;
  try {
    ready = (await fetch(`${directusUrl}/fields/students/profile`, { headers: adminHeaders() })).ok;
  } catch { /* unavailable */ }
  return ready;
}

/** Stored profile, cleaned (unknown ids dropped, defaults filled in). */
export function cleanStoredProfile(raw: unknown): Profile {
  const obj = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : raw;
  const src = (obj && typeof obj === 'object' ? obj : {}) as Partial<Profile>;
  const level = normalizeVisibility(src.visibility ?? EMPTY_PROFILE.visibility);
  return {
    interests: Array.isArray(src.interests) ? src.interests.filter((id): id is string => typeof id === 'string' && !!interestById(id)).slice(0, MAX_INTERESTS) : [],
    custom: Array.isArray(src.custom) ? src.custom.filter((c): c is string => typeof c === 'string').slice(0, MAX_CUSTOM) : [],
    about: typeof src.about === 'string' ? src.about.slice(0, ABOUT_MAX_LEN) : '',
    visibility: PROFILE_LEVELS.includes(level) ? level : 'friends',
  };
}

export async function readProfile(studentId: number | string): Promise<Profile> {
  const res = await fetch(`${directusUrl}/items/students/${studentId}?fields=profile`, { headers: adminHeaders() });
  if (!res.ok) return EMPTY_PROFILE;
  return cleanStoredProfile(((await res.json()) as { data?: { profile?: unknown } }).data?.profile);
}

export type ProfileCheck = { ok: true; profile: Profile } | { ok: false; reason: 'too_many' | 'too_long' | 'contact' | 'level' };

/** Validates a profile sent by the owner. */
export function checkProfileInput(input: unknown): ProfileCheck {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const interests = Array.isArray(src.interests) ? [...new Set(src.interests.filter((id): id is string => typeof id === 'string' && !!interestById(id)))] : [];
  const seen = new Set<string>(); // "Origami" and "origami" are the same interest
  const custom = (Array.isArray(src.custom) ? src.custom : [])
    .filter((c): c is string => typeof c === 'string')
    .map(c => c.trim().replace(/\s+/g, ' '))
    .filter(c => c && !seen.has(c.toLocaleLowerCase()) && seen.add(c.toLocaleLowerCase()));
  const about = typeof src.about === 'string' ? src.about.trim() : '';
  if (interests.length > MAX_INTERESTS || custom.length > MAX_CUSTOM) return { ok: false, reason: 'too_many' };
  if (about.length > ABOUT_MAX_LEN || custom.some(c => c.length > CUSTOM_MAX_LEN)) return { ok: false, reason: 'too_long' };
  if (containsContact(about) || custom.some(containsContact)) return { ok: false, reason: 'contact' };
  const level = normalizeVisibility(src.visibility);
  if (!PROFILE_LEVELS.includes(level)) return { ok: false, reason: 'level' };
  return { ok: true, profile: { interests, custom, about, visibility: level } };
}

export async function saveProfile(studentId: number | string, profile: Profile): Promise<boolean> {
  const res = await fetch(`${directusUrl}/items/students/${studentId}`, {
    method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ profile }),
  });
  return res.ok;
}
