import 'server-only';
import { directusUrl, adminHeaders } from '@/lib/reading-diary-server';
import { connectedIds, loadPeople } from '@/lib/reactions-server';
import type { NewsItem } from '@/lib/news';

// Server-only helpers for /api/news. Which pages are news is decided here from what the viewer
// may actually see — never from ids sent by the client.

interface PageRow { id: string | number; title: string; student_id: string | number; created_at?: string | null; updated_at?: string | null }

const MAX_ITEMS = 100;

/**
 * Pages the viewer may read in the app: shared pages of people they are connected with.
 * (Teachers read them under "My pupils". Community sources will be added here.)
 */
async function readablePages(viewerId: number, isTeacher: boolean): Promise<PageRow[]> {
  if (!isTeacher) return []; // pupils have no page viewer for others' pages yet
  const owners = [...(await connectedIds(viewerId))];
  if (owners.length === 0) return [];
  const res = await fetch(
    `${directusUrl}/items/portfolio_pages?filter[student_id][_in]=${owners.join(',')}&filter[visibility][_eq]=shared` +
      `&fields=id,title,student_id,created_at,updated_at&sort[]=-updated_at&limit=300`,
    { headers: adminHeaders() },
  );
  if (!res.ok) return [];
  return ((await res.json()) as { data?: PageRow[] }).data ?? [];
}

/** viewed_at per page id for this viewer; `null` when the collection does not exist yet. */
async function viewsFor(viewerId: number, pageIds: string[]): Promise<Map<string, { id: number; viewed_at: string }> | null> {
  if (pageIds.length === 0) {
    const probe = await fetch(`${directusUrl}/items/page_views?limit=0`, { headers: adminHeaders() });
    return probe.ok ? new Map() : null;
  }
  const res = await fetch(
    `${directusUrl}/items/page_views?filter[student_id][_eq]=${viewerId}&filter[page_id][_in]=${pageIds.map(encodeURIComponent).join(',')}` +
      `&fields=id,page_id,viewed_at&limit=-1`,
    { headers: adminHeaders() },
  );
  if (!res.ok) return null;
  const rows = ((await res.json()) as { data?: { id: number; page_id: string | number; viewed_at: string }[] }).data ?? [];
  return new Map(rows.map(r => [String(r.page_id), { id: r.id, viewed_at: r.viewed_at }]));
}

const changedAt = (p: PageRow) => {
  const times = [p.updated_at, p.created_at].filter(Boolean).map(t => new Date(t!).getTime()).filter(n => !Number.isNaN(n));
  return times.length ? Math.max(...times) : 0;
};

export async function newsFor(viewerId: number, isTeacher: boolean): Promise<{ items: NewsItem[]; total: number; available: boolean }> {
  const pages = await readablePages(viewerId, isTeacher);
  const views = await viewsFor(viewerId, pages.map(p => String(p.id)));
  if (views === null) return { items: [], total: 0, available: false };

  const fresh = pages
    .map(p => {
      const seen = views.get(String(p.id));
      const changed = changedAt(p);
      if (seen && new Date(seen.viewed_at).getTime() >= changed) return null;
      return { page: p, kind: (seen ? 'updated' : 'new') as NewsItem['kind'], changed };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.changed - a.changed);

  const shown = fresh.slice(0, MAX_ITEMS);
  const people = await loadPeople(shown.map(f => f.page.student_id));
  const items: NewsItem[] = shown.map(({ page, kind, changed }) => ({
    page_id: String(page.id),
    title: page.title,
    kind,
    changed_at: new Date(changed || Date.now()).toISOString(),
    owner: { id: String(page.student_id), name: people.get(String(page.student_id))?.name ?? '' },
    href: `/dashboard/students/${page.student_id}/pages/${page.id}`,
  }));
  return { items, total: fresh.length, available: true };
}

/** Records that the viewer has seen these pages now (only pages they may read). */
export async function markSeen(viewerId: number, isTeacher: boolean, pageIds: string[] | 'all'): Promise<boolean> {
  const readable = await readablePages(viewerId, isTeacher);
  const allowed = new Set(readable.map(p => String(p.id)));
  const ids = pageIds === 'all' ? [...allowed] : pageIds.filter(id => allowed.has(id));
  if (ids.length === 0) return true;

  const views = await viewsFor(viewerId, ids);
  if (views === null) return false;
  const now = new Date().toISOString();
  const existing = ids.filter(id => views.has(id)).map(id => views.get(id)!.id);
  const missing = ids.filter(id => !views.has(id));
  const byId = new Map(readable.map(p => [String(p.id), p.id]));

  const writes: Promise<Response>[] = [];
  if (existing.length) {
    writes.push(fetch(`${directusUrl}/items/page_views`, {
      method: 'PATCH', headers: adminHeaders(), body: JSON.stringify({ keys: existing, data: { viewed_at: now } }),
    }));
  }
  if (missing.length) {
    writes.push(fetch(`${directusUrl}/items/page_views`, {
      method: 'POST', headers: adminHeaders(),
      body: JSON.stringify(missing.map(id => ({ page_id: byId.get(id), student_id: viewerId, viewed_at: now }))),
    }));
  }
  const results = await Promise.all(writes);
  const failed = results.filter(r => !r.ok);
  if (failed.length) console.error('[news] markSeen failed', failed.map(r => r.status));
  return failed.length === 0;
}
