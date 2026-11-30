import 'server-only';
import { randomInt } from 'crypto';
import { directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { needsGuardianApproval } from '@/lib/guardian-server';

// Kódy přátel: krátké, bez záměnných znaků (0/O, 1/I/L), např. PP-7K3QXM.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const FRIEND_CODE_RE = /^PP-[A-HJ-NP-Z2-9]{6}$/;

export function newFriendCode(): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `PP-${s}`;
}

/** "pp 7k3 qxm" → "PP-7K3QXM"; null when it cannot be a code. */
export function normalizeFriendCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^PP/, '');
  const code = `PP-${raw}`;
  return FRIEND_CODE_RE.test(code) ? code : null;
}

let ready = false;
/** True once friend_code and friendships exist in Directus (directus-setup-friends.mjs). */
export async function friendsSupported(): Promise<boolean> {
  if (ready) return true;
  try {
    const [f, c] = await Promise.all([
      fetch(`${directusUrl}/fields/students/friend_code`, { headers: adminHeaders() }),
      fetch(`${directusUrl}/collections/friendships`, { headers: adminHeaders() }),
    ]);
    ready = f.ok && c.ok;
  } catch { /* unavailable */ }
  return ready;
}

/** The student's friend code, created on first use. */
export async function ensureFriendCode(studentId: number): Promise<string | null> {
  const res = await fetch(`${directusUrl}/items/students/${studentId}?fields=friend_code`, { headers: adminHeaders() });
  if (!res.ok) return null;
  const current = ((await res.json()) as { data?: { friend_code?: string | null } }).data?.friend_code;
  if (current) return current;
  for (let attempt = 0; attempt < 5; attempt++) { // the field is unique — retry on the rare clash
    const code = newFriendCode();
    const r = await fetch(`${directusUrl}/items/students/${studentId}`, {
      method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ friend_code: code }),
    });
    if (r.ok) return code;
  }
  return null;
}

export interface FriendshipRow {
  id: number;
  requester_id: number;
  addressee_id: number;
  status: 'pending' | 'pending_guardian' | 'accepted' | 'declined';
  requester_guardian_ok?: boolean | null;
  addressee_guardian_ok?: boolean | null;
  created_at?: string;
  responded_at?: string | null;
}

export async function friendshipsOf(studentId: number): Promise<FriendshipRow[]> {
  const res = await fetch(
    `${directusUrl}/items/friendships?filter[_or][0][requester_id][_eq]=${studentId}&filter[_or][1][addressee_id][_eq]=${studentId}` +
      `&fields=id,requester_id,addressee_id,status,created_at,responded_at,requester_guardian_ok,addressee_guardian_ok&sort[]=-created_at&limit=-1`,
    { headers: adminHeaders() },
  );
  if (!res.ok) return [];
  return ((await res.json()) as { data?: FriendshipRow[] }).data ?? [];
}

/** When two people stop being friends, pages they had picked for each other are no longer shared. */
export async function removeDirectShares(a: number, b: number) {
  const res = await fetch(
    `${directusUrl}/items/page_shares?filter[_or][0][_and][0][from_id][_eq]=${a}&filter[_or][0][_and][1][to_id][_eq]=${b}` +
      `&filter[_or][1][_and][0][from_id][_eq]=${b}&filter[_or][1][_and][1][to_id][_eq]=${a}&fields=id&limit=-1`,
    { headers: adminHeaders() },
  );
  if (!res.ok) return;
  const ids = (((await res.json()) as { data?: { id: number }[] }).data ?? []).map(r => r.id);
  if (ids.length) await fetch(`${directusUrl}/items/page_shares`, { method: 'DELETE', headers: adminHeaders(), body: JSON.stringify(ids) });
}

/**
 * What a friendship becomes once both children said yes: accepted, or — when a parent of either
 * side has "approve new friends" switched on — waiting for that parent ('pending_guardian').
 * `*_guardian_ok`: null = no approval needed, false = waiting, true = approved.
 */
export async function acceptedState(requesterId: number | string, addresseeId: number | string) {
  const [r, a] = await Promise.all([needsGuardianApproval(requesterId), needsGuardianApproval(addresseeId)]);
  const now = new Date().toISOString();
  if (!r && !a) return { status: 'accepted' as const, responded_at: now };
  return {
    status: 'pending_guardian' as const,
    responded_at: now,
    requester_guardian_ok: r ? false : null,
    addressee_guardian_ok: a ? false : null,
  };
}
