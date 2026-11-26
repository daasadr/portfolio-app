import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromRequest } from '@/lib/auth-server';
import { contentImageIds } from '@/lib/content-images';
import { readableIds, type AccessPage } from '@/lib/page-access-server';

const directusUrl = process.env.DIRECTUS_URL ?? process.env.NEXT_PUBLIC_DIRECTUS_URL!;
const adminToken = process.env.DIRECTUS_ADMIN_TOKEN!;

function adminHeaders() {
  return { Authorization: `Bearer ${adminToken}` };
}

const UUID_RE = /^[0-9a-f-]{36}$/i;
const SHARE_TOKEN_RE = /^[a-zA-Z0-9_-]{10,}$/;

const SAFE_INLINE_TYPES = new Set([
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
  'image/avif', 'image/bmp', 'image/ico', 'image/x-icon',
  'video/mp4', 'video/webm', 'video/ogg',
  'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm',
]);

async function serveAsset(id: string, request: NextRequest): Promise<NextResponse> {
  const qs = new URLSearchParams(request.nextUrl.searchParams);
  qs.delete('share');
  const queryString = qs.toString();

  const fetchHeaders: Record<string, string> = { ...adminHeaders() };
  const range = request.headers.get('range');
  if (range) fetchHeaders['range'] = range;

  const url = `${directusUrl}/assets/${id}${queryString ? `?${queryString}` : ''}`;
  const upstream = await fetch(url, { headers: fetchHeaders });

  const out = new Headers();
  for (const h of ['content-length', 'content-range', 'accept-ranges', 'cache-control', 'etag', 'last-modified']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }

  const contentType = upstream.headers.get('content-type') ?? 'application/octet-stream';
  const mimeBase = contentType.split(';')[0].trim().toLowerCase();
  out.set('content-type', contentType);
  if (!SAFE_INLINE_TYPES.has(mimeBase)) out.set('content-disposition', 'attachment');
  out.set('x-content-type-options', 'nosniff');
  out.set('content-security-policy', "default-src 'none'");

  return new NextResponse(upstream.body, { status: upstream.status, headers: out });
}

/**
 * Page attachments are student-written JSON, so a file id listed on a page proves nothing —
 * the file itself must have been uploaded by that student.
 */
async function isFileOwnedByStudent(fileId: string, studentId: string | number): Promise<boolean> {
  const [fileRes, studentRes] = await Promise.all([
    fetch(`${directusUrl}/files/${fileId}?fields=uploaded_by`, { headers: adminHeaders() }),
    fetch(`${directusUrl}/items/students/${encodeURIComponent(String(studentId))}?fields=user_id`, { headers: adminHeaders() }),
  ]);
  if (!fileRes.ok || !studentRes.ok) return false;
  const { data: file } = await fileRes.json() as { data: { uploaded_by: string | null } };
  const { data: student } = await studentRes.json() as { data: { user_id: string | null } };
  return !!file?.uploaded_by && file.uploaded_by === student?.user_id;
}

// Check if fileId appears in pages accessible via a public share token
async function isAllowedByShareToken(shareToken: string, fileId: string): Promise<boolean> {
  if (!SHARE_TOKEN_RE.test(shareToken)) return false;

  const linkRes = await fetch(
    `${directusUrl}/items/shared_links?filter[share_token][_eq]=${encodeURIComponent(shareToken)}&limit=1`,
    { headers: adminHeaders() }
  );
  if (!linkRes.ok) return false;
  const { data: links } = await linkRes.json() as {
    data: {
      student_id: string;
      share_type: 'full_portfolio' | 'category' | 'single_page';
      category_id?: string;
      page_id?: string;
      expires_at?: string;
      is_active: boolean;
    }[]
  };
  const link = links?.[0];
  if (!link?.is_active) return false;
  if (link.expires_at && new Date(link.expires_at) < new Date()) return false;

  let pagesFilter: string;
  if (link.share_type === 'single_page' && link.page_id) {
    pagesFilter = `filter[id][_eq]=${link.page_id}&filter[visibility][_eq]=shared`;
  } else if (link.share_type === 'category' && link.category_id) {
    pagesFilter = `filter[student_id][_eq]=${link.student_id}&filter[visibility][_eq]=shared&filter[category_id][_eq]=${link.category_id}`;
  } else {
    pagesFilter = `filter[student_id][_eq]=${link.student_id}&filter[visibility][_eq]=shared`;
  }

  const pagesRes = await fetch(
    `${directusUrl}/items/portfolio_pages?${pagesFilter}&fields[]=attachments&fields[]=content`,
    { headers: adminHeaders() }
  );
  if (!pagesRes.ok) return false;
  const { data: pages } = await pagesRes.json() as { data: { attachments?: unknown; content?: string | null }[] };

  for (const page of pages ?? []) {
    const raw = page.attachments;
    const arr: { id: string }[] = Array.isArray(raw)
      ? raw
      : typeof raw === 'string'
        ? (JSON.parse(raw) as { id: string }[])
        : [];
    // Attachments and photos inside the page text — the file must still be the author's own upload
    if (arr.some(a => a.id === fileId) || contentImageIds(page.content).includes(fileId.toLowerCase())) {
      return isFileOwnedByStudent(fileId, link.student_id);
    }
  }
  return false;
}

// Check if fileId is accessible by the signed-in user: their own upload, or a photo/attachment
// on a page of someone else that they may read (same rules as everywhere — private pages never)
async function isAllowedByUserToken(ppToken: string, fileId: string): Promise<boolean> {
  const [meRes, fileRes] = await Promise.all([
    fetch(`${directusUrl}/users/me?fields=id`, { headers: { Authorization: `Bearer ${ppToken}` } }),
    fetch(`${directusUrl}/files/${fileId}?fields=uploaded_by`, { headers: adminHeaders() }),
  ]);
  if (!meRes.ok || !fileRes.ok) return false;

  const { data: user } = await meRes.json() as { data: { id: string } };
  const { data: file } = await fileRes.json() as { data: { uploaded_by: string | null } };
  if (!file?.uploaded_by) return false;
  if (file.uploaded_by === user.id) return true;

  // Viewer and owner as student records
  const studentsRes = await fetch(
    `${directusUrl}/items/students?filter[user_id][_in]=${user.id},${file.uploaded_by}&fields=id,user_id&limit=2`,
    { headers: adminHeaders() }
  );
  if (!studentsRes.ok) return false;
  const { data: rows } = await studentsRes.json() as { data: { id: number; user_id: string }[] };
  const viewer = rows?.find(r => r.user_id === user.id);
  const owner = rows?.find(r => r.user_id === file.uploaded_by);
  if (!viewer || !owner) return false;

  // Owner's pages that contain this file
  const pagesRes = await fetch(
    `${directusUrl}/items/portfolio_pages?filter[student_id][_eq]=${owner.id}&filter[visibility][_neq]=private` +
      `&fields=id,student_id,visibility,attachments,content&limit=-1`,
    { headers: adminHeaders() }
  );
  const directRes = await fetch(
    `${directusUrl}/items/page_shares?filter[to_id][_eq]=${viewer.id}&filter[from_id][_eq]=${owner.id}&fields=page_id&limit=-1`,
    { headers: adminHeaders() }
  );
  const pages: AccessPage[] = pagesRes.ok ? ((await pagesRes.json()) as { data?: AccessPage[] }).data ?? [] : [];
  // Pages shared with the viewer directly may even be private — fetch those too
  const directIds = directRes.ok ? (((await directRes.json()) as { data?: { page_id: string | number }[] }).data ?? []).map(d => String(d.page_id)) : [];
  const missing = directIds.filter(id => !pages.some(p => String(p.id) === id));
  if (missing.length) {
    const extra = await fetch(
      `${directusUrl}/items/portfolio_pages?filter[id][_in]=${missing.map(encodeURIComponent).join(',')}&fields=id,student_id,visibility,attachments,content&limit=-1`,
      { headers: adminHeaders() }
    );
    if (extra.ok) pages.push(...(((await extra.json()) as { data?: AccessPage[] }).data ?? []));
  }

  const containing = pages.filter(p => {
    const raw = p.attachments;
    const arr: { id: string }[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return []; } })() : [];
    return arr.some(a => a.id === fileId) || contentImageIds(p.content).includes(fileId.toLowerCase());
  });
  if (containing.length === 0) return false;
  const { others } = await readableIds(viewer.id, containing);
  return others.size > 0;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!UUID_RE.test(id)) return new NextResponse('Not found', { status: 404 });

  // Path 1: Public share token
  const shareToken = request.nextUrl.searchParams.get('share');
  if (shareToken) {
    const allowed = await isAllowedByShareToken(shareToken, id);
    if (!allowed) return new NextResponse('Forbidden', { status: 403 });
    return serveAsset(id, request);
  }

  // Path 2: Authenticated user (owner or teacher with accepted connection)
  const ppToken = getTokenFromRequest(request);
  if (ppToken) {
    const allowed = await isAllowedByUserToken(ppToken, id);
    if (!allowed) return new NextResponse('Forbidden', { status: 403 });
    return serveAsset(id, request);
  }

  return new NextResponse('Unauthorized', { status: 401 });
}
