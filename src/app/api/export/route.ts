import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import { getTokenFromRequest } from '@/lib/auth-server';
import { safeFormatDate } from '@/lib/date';
import { getRequestLocale } from '@/lib/i18n-server';
import { tr, intlLocale, type Locale, type L10n } from '@/lib/i18n';
import type { PortfolioPage, Category, PersonalGoal, Dream, DreamBoardItem, ReadingDiaryEntry } from '@/types';
import { contentImageIds, replaceContentImages } from '@/lib/content-images';
import { VISIBILITY, normalizeVisibility } from '@/lib/visibility';

const visibilityLabel = (v: unknown, locale: Locale) => {
  const level = VISIBILITY[normalizeVisibility(v)];
  return `${level.emoji} ${tr(locale, level.label)}`;
};

const directusUrl = process.env.DIRECTUS_URL ?? process.env.NEXT_PUBLIC_DIRECTUS_URL!;
const adminToken = process.env.DIRECTUS_ADMIN_TOKEN!;

function adminH() {
  return { Authorization: `Bearer ${adminToken}` };
}

interface ExportBody {
  format: 'html' | 'raw';
  sections: ('portfolio' | 'goals' | 'dreamboard' | 'reading_diary')[];
  privacy: 'all' | 'shared';
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>|<\/div>|<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Escape plain-text values for interpolation into the exported HTML. */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safeFilename(name: string, locale: Locale = 'cs'): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || tr(locale, 'soubor', 'file');
}

const GOAL_TYPE_LABELS: Record<string, L10n> = {
  short_term: { cs: 'Krátkodobý', en: 'Short-term' },
  long_term: { cs: 'Dlouhodobý', en: 'Long-term' },
  lifelong: { cs: 'Celoživotní přání', en: 'Lifelong wish' },
};

function goalTypeLabel(goalType: string, locale: Locale): string {
  const label = GOAL_TYPE_LABELS[goalType];
  return label ? tr(locale, label) : goalType;
}

// ---------------------------------------------------------------------------
// HTML export
// ---------------------------------------------------------------------------

function generateHtml(opts: {
  student: { first_name: string; last_name: string };
  pages: PortfolioPage[];
  categories: Category[];
  goals: PersonalGoal[];
  dreams: Dream[];
  dreamItems: DreamBoardItem[];
  readingDiary: ReadingDiaryEntry[];
  fileBuffers: Map<string, { name: string; type: string }>;
  sections: string[];
  exportDate: string;
  locale: Locale;
}): string {
  const { student, pages, categories, goals, dreams, dreamItems, readingDiary, fileBuffers, sections, exportDate, locale } = opts;
  const t = (cs: string, en: string) => tr(locale, cs, en);
  const fmt = (value: string | null | undefined) => safeFormatDate(value, undefined, locale);
  const catMap = new Map(categories.map(c => [c.id, c.name]));

  const other = t('Ostatní', 'Other');
  const grouped = new Map<string, PortfolioPage[]>();
  for (const page of pages) {
    const key = page.category_id ? (catMap.get(page.category_id) ?? other) : other;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(page);
  }

  const pagesHtml = [...grouped.entries()].map(([catName, catPages]) => {
    const articlesHtml = catPages.map(page => {
      const atts = page.attachments;
      const arr: { id: string; name: string; type: string }[] = Array.isArray(atts)
        ? atts : typeof atts === 'string' ? JSON.parse(atts) : [];

      const attachmentsHtml = arr.map(att => {
        const file = fileBuffers.get(att.id);
        const src = file ? `assets/${encodeURIComponent(file.name)}` : '#';
        const mime = att.type ?? '';
        if (mime.startsWith('image/')) return `<img src="${src}" alt="${esc(att.name)}" class="att-img">`;
        if (mime.startsWith('video/')) return `<video controls class="att-video"><source src="${src}" type="${esc(mime)}"></video>`;
        if (mime.startsWith('audio/')) return `<audio controls class="att-audio"><source src="${src}" type="${esc(mime)}"></audio>`;
        return `<a href="${src}" class="att-file">📎 ${esc(att.name)}</a>`;
      }).join('\n');

      return `
      <article class="page">
        <h3>${esc(page.title)}</h3>
        <p class="meta">${visibilityLabel(page.visibility, locale)}${fmt(page.updated_at) ? ` · ${t('Upraveno', 'Edited')} ${fmt(page.updated_at)}` : ''}</p>
        <div class="content">${page.content
          // photos inside the text point to the server — use the copies in assets/ instead
          ? replaceContentImages(page.content, id => { const f = fileBuffers.get(id); return f ? `assets/${encodeURIComponent(f.name)}` : undefined; })
          : `<em>${t('Bez obsahu', 'No content')}</em>`}</div>
        ${arr.length ? `<div class="attachments">${attachmentsHtml}</div>` : ''}
      </article>`;
    }).join('');

    return `
    <section class="category">
      <h2>${esc(catName)}</h2>
      ${articlesHtml}
    </section>`;
  }).join('');

  const goalsHtml = sections.includes('goals') && goals.length ? `
  <section class="category">
    <h2>${t('Cíle a přání', 'Goals and wishes')}</h2>
    <div class="goals-list">
      ${goals.map(g => `
      <div class="goal ${g.completed ? 'completed' : ''}">
        <span class="goal-type">${esc(goalTypeLabel(g.goal_type, locale))}</span>
        <strong>${esc(g.title)}</strong>
        ${g.description ? `<p>${esc(g.description)}</p>` : ''}
        ${g.target_date ? `<p class="meta">${t('Termín', 'Target date')}: ${new Date(g.target_date).toLocaleDateString(intlLocale(locale))}</p>` : ''}
        ${g.completed ? `<span class="badge">✓ ${t('Splněno', 'Achieved')}</span>` : ''}
      </div>`).join('')}
    </div>
  </section>` : '';

  const dreamHtml = sections.includes('dreamboard') && (dreams.length || dreamItems.length) ? `
  <section class="category">
    <h2>Dream Board</h2>
    ${dreams.map(d => `
    <article class="page">
      <h3>${esc(d.title)}</h3>
      ${d.description ? `<p>${esc(d.description)}</p>` : ''}
    </article>`).join('')}
    <div class="dreamboard-grid">
      ${dreamItems.map(item => {
        const file = fileBuffers.get(item.file_id);
        return file ? `<img src="assets/${encodeURIComponent(file.name)}" alt="dream" class="dream-img">` : '';
      }).join('')}
    </div>
  </section>` : '';

  const diaryHtml = sections.includes('reading_diary') && readingDiary.length ? `
  <section class="category">
    <h2>${t('Čtenářský deník', 'Reading diary')}</h2>
    ${readingDiary.map(b => `
    <article class="page book">
      <h3>${esc(b.title)}</h3>
      <p class="meta">${esc(b.author)}${fmt(b.date_created) ? ` · ${t('Zapsáno', 'Written')} ${fmt(b.date_created)}` : ''}</p>
      ${b.summary ? `<h4>${t('O čem kniha je', 'What the book is about')}</h4><p class="text">${esc(b.summary)}</p>` : ''}
      ${b.opinion ? `<h4>${t('Můj názor', 'My opinion')}</h4><p class="text">${esc(b.opinion)}</p>` : ''}
      ${b.notes ? `<h4>${t('Poznámky', 'Notes')}</h4><p class="text">${esc(b.notes)}</p>` : ''}
    </article>`).join('')}
  </section>` : '';

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'">
<title>Portfolio – ${esc(student.first_name)} ${esc(student.last_name)}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #f5f5f5; color: #1a1a1a; }
  .header { background: linear-gradient(135deg, #667EEA, #764BA2); color: white; padding: 2rem; text-align: center; }
  .header h1 { font-size: 2rem; margin-bottom: 0.25rem; }
  .header p { opacity: 0.75; font-size: 0.875rem; }
  .main { max-width: 860px; margin: 2rem auto; padding: 0 1rem; }
  .category { margin-bottom: 2.5rem; }
  .category > h2 { font-size: 1.1rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;
    color: #6366f1; border-bottom: 2px solid #e0e7ff; padding-bottom: 0.5rem; margin-bottom: 1rem; }
  .page { background: white; border-radius: 12px; border: 1px solid #e5e7eb; padding: 1.5rem; margin-bottom: 1rem; }
  .page h3 { font-size: 1.125rem; font-weight: 600; margin-bottom: 0.25rem; }
  .meta { font-size: 0.75rem; color: #6b7280; margin-bottom: 0.75rem; }
  .content { font-size: 0.9375rem; line-height: 1.65; color: #374151; }
  .content p { margin: 0.5rem 0; }
  .content ul, .content ol { margin: 0.5rem 0 0.5rem 1.5rem; }
  .attachments { margin-top: 1rem; padding-top: 1rem; border-top: 1px solid #f3f4f6; display: flex; flex-wrap: wrap; gap: 0.75rem; }
  .att-img { max-width: 100%; max-height: 320px; border-radius: 8px; object-fit: contain; }
  .content img { max-width: 100%; height: auto; border-radius: 8px; }
  .pp-gallery { display: grid; gap: 0.5rem; margin: 1rem 0; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pp-gallery img { width: 100%; height: 100%; aspect-ratio: 4 / 3; object-fit: cover; }
  .pp-gallery[data-count="1"] { grid-template-columns: 1fr; }
  .pp-gallery[data-count="1"] img { aspect-ratio: auto; object-fit: contain; }
  .pp-gallery[data-count="2"], .pp-gallery[data-count="4"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pp-gallery[data-count="8"] { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .pp-gallery[data-layout="stack"] { grid-template-columns: 1fr; }
  .pp-gallery[data-layout="stack"] img { aspect-ratio: auto; object-fit: contain; }
  .att-video, .att-audio { max-width: 100%; border-radius: 8px; }
  .att-file { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.375rem 0.75rem;
    background: #f3f4f6; border-radius: 6px; text-decoration: none; color: #374151; font-size: 0.875rem; }
  .goals-list { display: grid; gap: 0.75rem; }
  .goal { background: white; border-radius: 10px; border: 1px solid #e5e7eb; padding: 1rem 1.25rem; }
  .goal.completed { border-color: #d1fae5; background: #f0fdf4; }
  .goal-type { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; display: block; margin-bottom: 0.25rem; }
  .goal strong { font-size: 1rem; }
  .goal p { font-size: 0.875rem; color: #6b7280; margin-top: 0.25rem; }
  .badge { display: inline-block; font-size: 0.75rem; background: #d1fae5; color: #065f46; padding: 0.125rem 0.5rem; border-radius: 99px; margin-top: 0.25rem; }
  .dreamboard-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.75rem; margin-top: 1rem; }
  .dream-img { width: 100%; height: 180px; object-fit: cover; border-radius: 8px; }
  .book h4 { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; color: #92400e; margin: 0.9rem 0 0.25rem; }
  .book .text { white-space: pre-wrap; font-family: Georgia, serif; line-height: 1.6; }
  .footer { text-align: center; padding: 2rem; font-size: 0.75rem; color: #9ca3af; }
  @media print {
    body { background: white; }
    .page { break-inside: avoid; border: none; box-shadow: none; }
    .category { break-before: auto; }
  }
</style>
</head>
<body>
<header class="header">
  <h1>${esc(student.first_name)} ${esc(student.last_name)}</h1>
  <p>Portfolio Paradise · ${t('Exportováno', 'Exported on')} ${exportDate}</p>
</header>
<main class="main">
  ${pagesHtml}
  ${goalsHtml}
  ${dreamHtml}
  ${diaryHtml}
</main>
<footer class="footer">Portfolio Paradise · ${exportDate}</footer>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  const locale = getRequestLocale(request);
  const t = (cs: string, en: string) => tr(locale, cs, en);
  const token = getTokenFromRequest(request);
  if (!token) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });

  const body = await request.json() as ExportBody;
  const { format, sections, privacy } = body;

  // Verify user
  const meRes = await fetch(`${directusUrl}/users/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!meRes.ok) return NextResponse.json({ message: t('Neautorizováno', 'Unauthorised') }, { status: 401 });
  const { data: user } = await meRes.json() as { data: { id: string } };

  // Get student record
  const studentRes = await fetch(
    `${directusUrl}/items/students?filter[user_id][_eq]=${user.id}&limit=1`,
    { headers: adminH() }
  );
  const { data: students } = await studentRes.json() as { data: { id: string; first_name: string; last_name: string }[] };
  const student = students?.[0];
  if (!student) return NextResponse.json({ message: t('Student nenalezen', 'Pupil not found') }, { status: 404 });

  // Load selected data
  let pages: PortfolioPage[] = [];
  let categories: Category[] = [];
  let goals: PersonalGoal[] = [];
  let dreams: Dream[] = [];
  let dreamItems: DreamBoardItem[] = [];
  let readingDiary: ReadingDiaryEntry[] = [];

  await Promise.all([
    sections.includes('portfolio') && (async () => {
      // "Jen sdílené" = everything someone else may see (all levels except 🔒 only me)
      const privacyFilter = privacy === 'shared' ? '&filter[visibility][_neq]=private' : '';
      const [pr, cr] = await Promise.all([
        fetch(`${directusUrl}/items/portfolio_pages?filter[student_id][_eq]=${student.id}${privacyFilter}&sort[]=title&limit=500`, { headers: adminH() }),
        fetch(`${directusUrl}/items/categories?filter[student_id][_eq]=${student.id}&sort[]=name&limit=100`, { headers: adminH() }),
      ]);
      pages = ((await pr.json()) as { data: PortfolioPage[] }).data ?? [];
      categories = ((await cr.json()) as { data: Category[] }).data ?? [];
    })(),

    sections.includes('goals') && (async () => {
      const gr = await fetch(
        `${directusUrl}/items/personal_goals?filter[student_id][_eq]=${student.id}&sort[]=goal_type&sort[]=title&limit=500`,
        { headers: adminH() }
      );
      goals = ((await gr.json()) as { data: PersonalGoal[] }).data ?? [];
    })(),

    sections.includes('dreamboard') && (async () => {
      const [dr, ir] = await Promise.all([
        fetch(`${directusUrl}/items/dreams?filter[student_id][_eq]=${student.id}&limit=100`, { headers: adminH() }),
        fetch(`${directusUrl}/items/dream_board_items?filter[student_id][_eq]=${student.id}&limit=500`, { headers: adminH() }),
      ]);
      dreams = ((await dr.json()) as { data: Dream[] }).data ?? [];
      dreamItems = ((await ir.json()) as { data: DreamBoardItem[] }).data ?? [];
    })(),

    sections.includes('reading_diary') && (async () => {
      const rr = await fetch(
        `${directusUrl}/items/reading_diary?filter[student_id][_eq]=${student.id}&sort[]=-date_created&limit=-1`,
        { headers: adminH() }
      );
      readingDiary = rr.ok ? ((await rr.json()) as { data: ReadingDiaryEntry[] }).data ?? [] : [];
    })(),
  ].filter(Boolean));

  // Collect all file IDs
  const fileIds = new Set<string>();
  for (const page of pages) {
    const raw = page.attachments;
    const arr: { id: string }[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? JSON.parse(raw) : [];
    arr.forEach(a => fileIds.add(a.id));
    contentImageIds(page.content).forEach(id => fileIds.add(id)); // photos inside the text
  }
  dreamItems.forEach(item => fileIds.add(item.file_id));

  // Download files — metadata + content in parallel
  const fileBuffers = new Map<string, { buffer: ArrayBuffer; name: string; type: string }>();
  await Promise.all([...fileIds].map(async (fileId) => {
    try {
      if (!/^[0-9a-f-]{36}$/i.test(fileId)) return;
      // Get original filename from Directus file metadata
      const metaRes = await fetch(`${directusUrl}/files/${fileId}?fields=filename_download,type,uploaded_by`, { headers: adminH() });
      if (!metaRes.ok) return;
      const meta = ((await metaRes.json()) as { data: { filename_download: string; type: string; uploaded_by: string | null } }).data;
      // Attachment ids come from student-written JSON — export only the student's own files
      if (meta?.uploaded_by !== user.id) return;

      const assetRes = await fetch(`${directusUrl}/assets/${fileId}`, { headers: adminH() });
      if (!assetRes.ok) return;

      const buffer = await assetRes.arrayBuffer();
      const type = meta?.type ?? assetRes.headers.get('content-type') ?? 'application/octet-stream';
      // id prefix keeps names unique — pasted photos are often all called "image.jpg"
      const name = `${fileId.slice(0, 8)}-${safeFilename(meta?.filename_download ?? fileId, locale)}`;
      fileBuffers.set(fileId, { buffer, name, type });
    } catch { /* skip */ }
  }));

  // Build ZIP
  const zip = new JSZip();
  const exportDate = new Date().toLocaleDateString(intlLocale(locale));

  if (format === 'html') {
    // Add assets folder
    const assetsFolder = zip.folder('assets')!;
    for (const { buffer, name } of fileBuffers.values()) {
      assetsFolder.file(name, buffer);
    }
    zip.file('index.html', generateHtml({ student, pages, categories, goals, dreams, dreamItems, readingDiary, fileBuffers, sections, exportDate, locale }));

  } else {
    // Raw format
    if (sections.includes('portfolio')) {
      const catMap = new Map(categories.map(c => [c.id, c.name]));
      const pFolder = zip.folder('portfolio')!;

      for (const page of pages) {
        const otherCat = t('Ostatni', 'Other');
        const catName = page.category_id ? (catMap.get(page.category_id) ?? otherCat) : otherCat;
        const safeTitle = safeFilename(page.title, locale);
        const raw = page.attachments;
        const arr: { id: string; name: string }[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? JSON.parse(raw) : [];
        const updated = safeFormatDate(page.updated_at, undefined, locale);

        const lines = [
          `${t('Název', 'Title')}: ${page.title}`,
          ...(updated ? [`${t('Datum', 'Date')}: ${updated}`] : []),
          `${t('Kategorie', 'Category')}: ${catName}`,
          `${t('Viditelnost', 'Visibility')}: ${visibilityLabel(page.visibility, locale)}`,
          '',
          page.content ? stripHtml(page.content) : t('(Bez obsahu)', '(No content)'),
        ];
        if (arr.length) lines.push('', `${t('Přílohy', 'Attachments')}: ${arr.map(a => a.name).join(', ')}`);

        pFolder.file(`${safeFilename(catName, locale)}/${safeTitle}.txt`, lines.join('\n'));
        for (const id of [...arr.map(a => a.id), ...contentImageIds(page.content)]) {
          const file = fileBuffers.get(id);
          if (file) pFolder.file(`${t('prilohy', 'attachments')}/${file.name}`, file.buffer);
        }
      }
    }

    if (sections.includes('goals') && goals.length) {
      const lines = [
        `${t('CÍLE A PŘÁNÍ', 'GOALS AND WISHES')} — ${student.first_name} ${student.last_name}`,
        `${t('Exportováno', 'Exported on')}: ${exportDate}`,
        '',
      ];
      for (const g of goals) {
        lines.push(
          `[${goalTypeLabel(g.goal_type, locale)}] ${g.title}${g.completed ? ' ✓' : ''}`,
          ...(g.description ? [`  ${g.description}`] : []),
          ...(g.target_date ? [`  ${t('Termín', 'Target date')}: ${new Date(g.target_date).toLocaleDateString(intlLocale(locale))}`] : []),
          '',
        );
      }
      zip.file(t('cile/cile.txt', 'goals/goals.txt'), lines.join('\n'));
    }

    if (sections.includes('dreamboard')) {
      const dbFolder = zip.folder('dreamboard')!;
      if (dreams.length) {
        const dreamLines = [`${t('PŘÁNÍ', 'WISHES')}\n`];
        for (const d of dreams) {
          dreamLines.push(`• ${d.title}`);
          if (d.description) dreamLines.push(`  ${d.description}`);
          dreamLines.push('');
        }
        dbFolder.file(t('prani.txt', 'wishes.txt'), dreamLines.join('\n'));
      }
      for (const item of dreamItems) {
        const file = fileBuffers.get(item.file_id);
        if (file) dbFolder.file(file.name, file.buffer);
      }
    }
  }

  if (format !== 'html' && sections.includes('reading_diary') && readingDiary.length) {
    const lines = [
      `${t('ČTENÁŘSKÝ DENÍK', 'READING DIARY')} — ${student.first_name} ${student.last_name}`,
      `${t('Exportováno', 'Exported on')}: ${exportDate}`,
      '',
    ];
    for (const b of readingDiary) {
      const written = safeFormatDate(b.date_created, undefined, locale);
      lines.push(
        '────────────────────────────────────────',
        `${b.title} — ${b.author}`,
        ...(written ? [`${t('Zapsáno', 'Written')}: ${written}`] : []),
        ...(b.summary ? ['', t('O čem kniha je:', 'What the book is about:'), b.summary] : []),
        ...(b.opinion ? ['', t('Můj názor:', 'My opinion:'), b.opinion] : []),
        ...(b.notes ? ['', t('Poznámky:', 'Notes:'), b.notes] : []),
        '',
      );
    }
    zip.file(t('ctenarsky-denik/ctenarsky-denik.txt', 'reading-diary/reading-diary.txt'), lines.join('\n'));
  }

  const zipBuffer = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const safeName = `${student.first_name}_${student.last_name}`.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `portfolio_${safeName}_${new Date().toISOString().slice(0, 10)}.zip`;

  return new NextResponse(zipBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
