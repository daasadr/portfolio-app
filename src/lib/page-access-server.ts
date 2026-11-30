import 'server-only';
import { directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { audienceIncludes, normalizeVisibility, type Relation } from '@/lib/visibility';

// One place that decides who may read which portfolio page. Used by the teacher view, the
// friend view, reactions, news and photo access — so the rules cannot drift apart.

export interface AccessPage {
  id: string | number;
  student_id: string | number;
  visibility?: string | null;
  title?: string;
  created_at?: string | null;
  updated_at?: string | null;
  category_id?: number | null;
  content?: string | null;
  attachments?: unknown;
}

export interface Relations {
  /** owners whose teacher the viewer is */
  pupils: Set<string>;
  /** owners who teach the viewer */
  teachers: Set<string>;
  /** accepted friends */
  friends: Set<string>;
  /** children of the viewer (viewer is their parent) — they see pages like a teacher */
  children: Set<string>;
  /** parents of the viewer */
  parents: Set<string>;
}

/** Everyone the viewer is connected with (accepted connections and friendships). */
export async function relationsOf(viewerId: number | string): Promise<Relations> {
  const v = String(viewerId);
  const [connRes, friendRes, guardRes] = await Promise.all([
    fetch(
      `${directusUrl}/items/student_connections?filter[_or][0][teacher_id][_eq]=${v}&filter[_or][1][student_id][_eq]=${v}` +
        `&filter[status][_eq]=accepted&fields=teacher_id,student_id&limit=-1`,
      { headers: adminHeaders() },
    ),
    fetch(
      `${directusUrl}/items/friendships?filter[_or][0][requester_id][_eq]=${v}&filter[_or][1][addressee_id][_eq]=${v}` +
        `&filter[status][_eq]=accepted&fields=requester_id,addressee_id&limit=-1`,
      { headers: adminHeaders() },
    ),
    fetch(
      `${directusUrl}/items/guardianships?filter[_or][0][guardian_id][_eq]=${v}&filter[_or][1][child_id][_eq]=${v}&fields=guardian_id,child_id&limit=-1`,
      { headers: adminHeaders() },
    ),
  ]);
  const rel: Relations = { pupils: new Set(), teachers: new Set(), friends: new Set(), children: new Set(), parents: new Set() };
  if (connRes.ok) {
    for (const c of ((await connRes.json()) as { data?: { teacher_id: number; student_id: number }[] }).data ?? []) {
      if (String(c.teacher_id) === v) rel.pupils.add(String(c.student_id));
      else rel.teachers.add(String(c.teacher_id));
    }
  }
  if (friendRes.ok) { // collection may not exist yet
    for (const f of ((await friendRes.json()) as { data?: { requester_id: number; addressee_id: number }[] }).data ?? []) {
      rel.friends.add(String(String(f.requester_id) === v ? f.addressee_id : f.requester_id));
    }
  }
  if (guardRes.ok) { // collection may not exist yet
    for (const g of ((await guardRes.json()) as { data?: { guardian_id: number; child_id: number }[] }).data ?? []) {
      if (String(g.guardian_id) === v) rel.children.add(String(g.child_id));
      else rel.parents.add(String(g.guardian_id));
    }
  }
  return rel;
}

/** How the viewer relates to one author. */
export function relationTo(rel: Relations, ownerId: string | number): Relation {
  const o = String(ownerId);
  // A parent sees their child's pages the way a teacher does
  return { isTeacher: rel.pupils.has(o) || rel.children.has(o), isFriend: rel.friends.has(o), isPupil: rel.teachers.has(o) };
}

/** Page ids among `pageIds` that were shared with the viewer directly (selected people). */
export async function chosenPages(viewerId: number | string, pageIds: (string | number)[]): Promise<Set<string>> {
  if (pageIds.length === 0) return new Set();
  const res = await fetch(
    `${directusUrl}/items/page_shares?filter[to_id][_eq]=${viewerId}&filter[page_id][_in]=${pageIds.map(id => encodeURIComponent(String(id))).join(',')}&fields=page_id&limit=-1`,
    { headers: adminHeaders() },
  );
  if (!res.ok) return new Set();
  return new Set((((await res.json()) as { data?: { page_id: string | number }[] }).data ?? []).map(s => String(s.page_id)));
}

/** Which of `pages` the viewer may read (own pages included). */
export async function readableIds(viewerId: number | string, pages: AccessPage[], rel?: Relations): Promise<{ own: Set<string>; others: Set<string> }> {
  const v = String(viewerId);
  const foreign = pages.filter(p => String(p.student_id) !== v);
  const [relations, chosen] = await Promise.all([
    rel ?? (foreign.length ? relationsOf(v) : Promise.resolve({ pupils: new Set<string>(), teachers: new Set<string>(), friends: new Set<string>(), children: new Set<string>(), parents: new Set<string>() })),
    chosenPages(v, foreign.map(p => p.id)),
  ]);
  const own = new Set<string>();
  const others = new Set<string>();
  for (const p of pages) {
    const id = String(p.id);
    if (String(p.student_id) === v) { own.add(id); continue; }
    if (audienceIncludes(normalizeVisibility(p.visibility), relationTo(relations, p.student_id), chosen.has(id))) others.add(id);
  }
  return { own, others };
}

const PAGE_FIELDS = 'id,student_id,visibility,title,created_at,updated_at,category_id';

/**
 * All pages of other people the viewer may read, optionally only from `ownerIds`.
 * Includes pages shared with the viewer directly.
 */
export async function readablePagesOf(viewerId: number | string, opts: { ownerIds?: (string | number)[]; fields?: string } = {}): Promise<AccessPage[]> {
  const rel = await relationsOf(viewerId);
  const connected = new Set([...rel.pupils, ...rel.teachers, ...rel.friends, ...rel.children]);
  const owners = opts.ownerIds ? opts.ownerIds.map(String).filter(o => o !== String(viewerId)) : [...connected];
  const fields = opts.fields ?? PAGE_FIELDS;

  // Directly shared pages can come from anyone, connected or not
  const sharesRes = await fetch(`${directusUrl}/items/page_shares?filter[to_id][_eq]=${viewerId}&fields=page_id&limit=-1`, { headers: adminHeaders() });
  const directIds = sharesRes.ok ? (((await sharesRes.json()) as { data?: { page_id: string | number }[] }).data ?? []).map(s => String(s.page_id)) : [];

  const queries: Promise<AccessPage[]>[] = [];
  const connectedOwners = owners.filter(o => connected.has(o));
  if (connectedOwners.length) {
    queries.push(fetch(
      `${directusUrl}/items/portfolio_pages?filter[student_id][_in]=${connectedOwners.join(',')}&filter[visibility][_in]=teachers,friends,shared&fields=${fields}&sort[]=-updated_at&limit=500`,
      { headers: adminHeaders() },
    ).then(async r => (r.ok ? (((await r.json()) as { data?: AccessPage[] }).data ?? []) : [])));
  }
  if (directIds.length) {
    queries.push(fetch(
      `${directusUrl}/items/portfolio_pages?filter[id][_in]=${directIds.map(encodeURIComponent).join(',')}&fields=${fields}&limit=-1`,
      { headers: adminHeaders() },
    ).then(async r => (r.ok ? (((await r.json()) as { data?: AccessPage[] }).data ?? []) : [])));
  }
  const all = new Map<string, AccessPage>();
  for (const list of await Promise.all(queries)) for (const p of list) all.set(String(p.id), p);
  let pages = [...all.values()];
  if (opts.ownerIds) pages = pages.filter(p => owners.includes(String(p.student_id)));

  const { others } = await readableIds(viewerId, pages, rel);
  return pages.filter(p => others.has(String(p.id)));
}
