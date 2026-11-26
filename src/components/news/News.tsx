'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, CheckCheck, Sparkles, Pencil } from 'lucide-react';
import { useLocale } from '@/components/LocaleProvider';
import { NEWS_CHANGED, type NewsItem, type NewsResponse } from '@/lib/news';

/** Tell the bell (and other news views) to refresh — e.g. after a page was opened. */
export function notifyNewsChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NEWS_CHANGED));
}

/** Marks pages as seen on the server, then refreshes news everywhere. */
export async function markNewsSeen(pageIds: string[] | 'all') {
  try {
    await fetch('/api/news', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pageIds === 'all' ? { all: true } : { page_ids: pageIds }),
    });
  } catch { /* offline — it will simply still show as new */ }
  notifyNewsChanged();
}

const POLL_MS = 3 * 60 * 1000;

/** Loads news and keeps them fresh (page changes, window focus, every few minutes). */
export function useNews(enabled = true) {
  const [data, setData] = useState<NewsResponse>({ items: [], total: 0, available: false });
  const pathname = usePathname();
  const last = useRef(0);

  const load = useCallback(async (force = false) => {
    if (!enabled) return;
    if (!force && Date.now() - last.current < 15_000) return;
    last.current = Date.now();
    try {
      const res = await fetch('/api/news', { cache: 'no-store' });
      if (res.ok) setData(await res.json() as NewsResponse);
    } catch { /* offline */ }
  }, [enabled]);

  useEffect(() => { load(); }, [load, pathname]);
  useEffect(() => {
    const refresh = () => load(true);
    const onFocus = () => load();
    window.addEventListener(NEWS_CHANGED, refresh);
    window.addEventListener('focus', onFocus);
    const timer = setInterval(() => load(true), POLL_MS);
    return () => {
      window.removeEventListener(NEWS_CHANGED, refresh);
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
    };
  }, [load]);

  return data;
}

function KindBadge({ kind }: { kind: NewsItem['kind'] }) {
  const { t } = useLocale();
  return kind === 'new' ? (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
      <Sparkles className="h-3 w-3" /> {t('Nová', 'New')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
      <Pencil className="h-3 w-3" /> {t('Upravená', 'Updated')}
    </span>
  );
}

/** "Nová" / "Upravená" label for a page that is news to the viewer; nothing otherwise. */
export function NewsBadge({ items, pageId }: { items: NewsItem[]; pageId: string | number }) {
  const item = items.find(i => i.page_id === String(pageId));
  return item ? <KindBadge kind={item.kind} /> : null;
}

function timeAgo(iso: string, intl: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const rtf = new Intl.RelativeTimeFormat(intl, { numeric: 'auto' });
  const min = Math.round(diff / 60_000);
  if (min < 60) return rtf.format(-Math.max(1, min), 'minute');
  const h = Math.round(min / 60);
  if (h < 24) return rtf.format(-h, 'hour');
  const d = Math.round(h / 24);
  if (d < 7) return rtf.format(-d, 'day');
  return new Date(iso).toLocaleDateString(intl, { day: 'numeric', month: 'numeric' });
}

/** Overview card with the latest news (teachers). Hidden when there is nothing new. */
export function NewsCard() {
  const { t, intl, plural } = useLocale();
  const { items, total, available } = useNews();
  if (!available || total === 0) return null;
  return (
    <div className="rounded-xl border border-sky-200 bg-gradient-to-r from-sky-50 to-indigo-50 p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold text-sky-900">
          <Bell className="h-4 w-4" />
          {t('Novinky od žáků', 'News from your pupils')}: {total} {plural(total, ['stránka', 'stránky', 'stránek'], ['page', 'pages'])}
        </p>
        <button type="button" onClick={() => markNewsSeen('all')} className="flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900">
          <CheckCheck className="h-3.5 w-3.5" /> {t('Vše jsem viděl/a', 'Mark all as seen')}
        </button>
      </div>
      <ul className="space-y-1.5">
        {items.slice(0, 5).map(item => (
          <li key={item.page_id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <KindBadge kind={item.kind} />
            <Link href={item.href} className="font-medium text-gray-900 hover:text-blue-700 hover:underline">{item.title}</Link>
            <span className="text-gray-500">· {item.owner.name}</span>
            <span className="text-xs text-gray-400">{timeAgo(item.changed_at, intl)}</span>
          </li>
        ))}
      </ul>
      {total > 5 && (
        <p className="mt-1.5 text-xs text-sky-800">{t('Další najdete pod zvonečkem nahoře.', 'You will find the rest under the bell at the top.')}</p>
      )}
    </div>
  );
}

/** Bell with a counter in the top bar. Always shown to teachers; to others only when there is news. */
export function NewsBell({ isTeacher }: { isTeacher: boolean }) {
  const { t, intl } = useLocale();
  const { items, total, available } = useNews();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (!available || (!isTeacher && total === 0)) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label={t(`Novinky (${total})`, `News (${total})`)}
        title={t('Novinky', 'News')}
        className="relative rounded-full p-2 text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
      >
        <Bell className="h-5 w-5" />
        {total > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-white shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <p className="text-sm font-semibold text-gray-900">{t('Novinky', 'News')}</p>
            {total > 0 && (
              <button
                type="button"
                onClick={() => markNewsSeen('all')}
                className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800"
              >
                <CheckCheck className="h-3.5 w-3.5" /> {t('Vše jsem viděl/a', 'Mark all as seen')}
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-gray-500">
              {t('Nic nového. Až žáci přidají nebo upraví sdílenou stránku, uvidíte ji tady.', 'Nothing new. When your pupils add or change a shared page, you will see it here.')}
            </p>
          ) : (
            <ul className="max-h-96 divide-y overflow-y-auto">
              {items.map(item => (
                <li key={item.page_id}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="block px-4 py-2.5 transition-colors hover:bg-gray-50"
                  >
                    <div className="flex items-center gap-2">
                      <KindBadge kind={item.kind} />
                      <span className="text-xs text-gray-400">{timeAgo(item.changed_at, intl)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-sm font-medium text-gray-900">{item.title}</p>
                    <p className="truncate text-xs text-gray-500">{item.owner.name}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {total > items.length && (
            <p className="border-t px-4 py-2 text-center text-xs text-gray-500">
              {t(`…a dalších ${total - items.length}`, `…and ${total - items.length} more`)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
