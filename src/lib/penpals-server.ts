import 'server-only';
import { directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { parentalSettings } from '@/lib/guardian-server';
import { cleanStoredProfile } from '@/lib/profile-server';
import {
  AGE_GROUPS, COUNTRIES, EMPTY_PENPAL, INTRO_MAX_LEN, LANGUAGES, ageGroupFromDob, hasOffAppContact,
  type AgeGroup, type DirectoryEntry, type PenpalProfile,
} from '@/lib/penpals';

// Dopisování — rozhoduje server: kdo smí do burzy (jen dětské účty, rodič to může vypnout),
// koho burza ukáže (stejná věková skupina, jen křestní jméno), kdo komu smí psát.

let ready = false;
export async function penpalsSupported(): Promise<boolean> {
  if (ready) return true;
  try {
    const [f, c, l] = await Promise.all([
      fetch(`${directusUrl}/fields/students/penpal`, { headers: adminHeaders() }),
      fetch(`${directusUrl}/collections/penpals`, { headers: adminHeaders() }),
      fetch(`${directusUrl}/collections/letters`, { headers: adminHeaders() }),
    ]);
    ready = f.ok && c.ok && l.ok;
  } catch { /* unavailable */ }
  return ready;
}

export interface StudentRow {
  id: number;
  first_name: string;
  is_teacher?: boolean;
  is_parent?: boolean;
  date_of_birth?: string | null;
  penpal?: unknown;
  profile?: unknown;
}

export async function loadStudent(id: number | string): Promise<StudentRow | null> {
  const res = await fetch(`${directusUrl}/items/students/${id}?fields=id,first_name,is_teacher,is_parent,date_of_birth,penpal,profile`, { headers: adminHeaders() });
  return res.ok ? (((await res.json()) as { data?: StudentRow }).data ?? null) : null;
}

/** The exchange is for children only — teacher and parent accounts cannot join. */
export const isChildAccount = (s: StudentRow) => !s.is_teacher && !s.is_parent;

export function cleanPenpal(raw: unknown): PenpalProfile {
  const obj = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : raw;
  const src = (obj && typeof obj === 'object' ? obj : {}) as Partial<PenpalProfile>;
  const langs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => (LANGUAGES as readonly string[]).includes(x as string)))].slice(0, 6) : []);
  return {
    active: src.active === true,
    age_group: (AGE_GROUPS as readonly string[]).includes(src.age_group as string) ? src.age_group as AgeGroup : null,
    country: (COUNTRIES as readonly string[]).includes(src.country as string) ? src.country as string : null,
    languages: langs(src.languages),
    learning: langs(src.learning),
    intro: typeof src.intro === 'string' ? src.intro.slice(0, INTRO_MAX_LEN) : '',
    show_interests: src.show_interests !== false,
  };
}

export type PenpalCheck = { ok: true; profile: PenpalProfile } | { ok: false; reason: 'incomplete' | 'contact' | 'too_long' };

/** Validates the exchange profile sent by its owner. */
export function checkPenpalInput(input: unknown): PenpalCheck {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const intro = typeof src.intro === 'string' ? src.intro.trim() : '';
  if (intro.length > INTRO_MAX_LEN) return { ok: false, reason: 'too_long' };
  if (hasOffAppContact(intro)) return { ok: false, reason: 'contact' };
  const profile = cleanPenpal({ ...src, intro });
  if (profile.active && (!profile.age_group || !profile.country || profile.languages.length === 0)) return { ok: false, reason: 'incomplete' };
  return { ok: true, profile };
}

export async function savePenpal(studentId: number | string, profile: PenpalProfile) {
  const res = await fetch(`${directusUrl}/items/students/${studentId}`, { method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ penpal: profile }) });
  return res.ok;
}

/** May this child use the exchange right now? */
export async function mayUseExchange(s: StudentRow): Promise<boolean> {
  return isChildAccount(s) && (await parentalSettings(s.id)).penpal_allowed;
}

export interface PenpalRow {
  id: number;
  requester_id: number;
  addressee_id: number;
  status: 'pending' | 'accepted' | 'declined' | 'ended' | 'blocked';
  blocked_by?: number | null;
  created_at?: string;
  responded_at?: string | null;
}

export async function penpalLinksOf(studentId: number | string): Promise<PenpalRow[]> {
  const res = await fetch(
    `${directusUrl}/items/penpals?filter[_or][0][requester_id][_eq]=${studentId}&filter[_or][1][addressee_id][_eq]=${studentId}` +
      `&fields=id,requester_id,addressee_id,status,blocked_by,created_at,responded_at&sort[]=-created_at&limit=-1`,
    { headers: adminHeaders() },
  );
  return res.ok ? (((await res.json()) as { data?: PenpalRow[] }).data ?? []) : [];
}

export async function loadLink(id: string | number): Promise<PenpalRow | null> {
  const res = await fetch(`${directusUrl}/items/penpals/${id}?fields=id,requester_id,addressee_id,status,blocked_by,created_at,responded_at`, { headers: adminHeaders() });
  return res.ok ? (((await res.json()) as { data?: PenpalRow }).data ?? null) : null;
}

export const otherSide = (row: PenpalRow, me: number | string) => (String(row.requester_id) === String(me) ? row.addressee_id : row.requester_id);

/** Ranks how good a match two children are: shared interests and languages one can practise with the other. */
export function matchScore(me: PenpalProfile, myInterests: string[], them: PenpalProfile, theirInterests: string[]) {
  const common = theirInterests.filter(i => myInterests.includes(i));
  const languageMatch = me.learning.some(l => them.languages.includes(l)) || them.learning.some(l => me.languages.includes(l));
  const sharedLanguage = me.languages.some(l => them.languages.includes(l));
  return { score: common.length * 2 + (languageMatch ? 3 : 0) + (sharedLanguage ? 1 : 0), common, languageMatch };
}

/**
 * Children the viewer may write to: active in the exchange, same age group, not already linked
 * (any state — declined and blocked ones are not offered again).
 */
export async function directoryFor(me: StudentRow, myPenpal: PenpalProfile): Promise<DirectoryEntry[]> {
  if (!myPenpal.active || !myPenpal.age_group) return [];
  const [res, links] = await Promise.all([
    fetch(`${directusUrl}/items/students?filter[penpal][_nnull]=true&filter[id][_neq]=${me.id}&fields=id,first_name,is_teacher,is_parent,penpal,profile&limit=-1`, { headers: adminHeaders() }),
    penpalLinksOf(me.id),
  ]);
  if (!res.ok) return [];
  const linked = new Set(links.map(l => String(otherSide(l, me.id))));
  const myInterests = cleanStoredProfile(me.profile).interests;
  const rows = ((await res.json()) as { data?: StudentRow[] }).data ?? [];

  return rows
    .filter(s => isChildAccount(s) && !linked.has(String(s.id)))
    .map(s => ({ s, p: cleanPenpal(s.penpal) }))
    .filter(({ p }) => p.active && p.age_group === myPenpal.age_group)
    .map(({ s, p }) => {
      const prof = cleanStoredProfile(s.profile);
      const interests = p.show_interests ? prof.interests : [];
      const m = matchScore(myPenpal, myInterests, p, interests);
      return {
        id: String(s.id),
        first_name: (s.first_name ?? '').split(' ')[0],
        age_group: p.age_group!,
        country: p.country,
        languages: p.languages,
        learning: p.learning,
        intro: p.intro,
        interests,
        custom: p.show_interests ? prof.custom : [],
        score: m.score,
        common_interests: m.common,
        language_match: m.languageMatch,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 60);
}

export { ageGroupFromDob, EMPTY_PENPAL };
