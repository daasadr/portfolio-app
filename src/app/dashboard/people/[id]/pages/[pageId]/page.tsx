'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Paperclip, FileText, Music, Video, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { safeFormatDate } from '@/lib/date';
import { useLocale } from '@/components/LocaleProvider';
import { PageContent } from '@/components/portfolio/PageContent';
import { ReactionPicker } from '@/components/reactions/Reactions';
import { markNewsSeen } from '@/components/news/News';
import { VisibilityBadge } from '@/components/visibility/Visibility';
import type { PortfolioPage } from '@/types';

interface Attachment { id: string; name: string; type: string }

function FileIcon({ type }: { type: string }) {
  if (type.startsWith('image/')) return <ImageIcon className="h-4 w-4 text-blue-500" />;
  if (type.startsWith('video/')) return <Video className="h-4 w-4 text-purple-500" />;
  if (type.startsWith('audio/')) return <Music className="h-4 w-4 text-green-500" />;
  return <FileText className="h-4 w-4 text-gray-500" />;
}

/** One page of a friend's portfolio, read-only, with reactions. */
export default function PersonPageView({ params }: { params: Promise<{ id: string; pageId: string }> }) {
  const { id, pageId } = use(params);
  const { t, locale } = useLocale();
  const [page, setPage] = useState<PortfolioPage | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/people/${id}?page=${encodeURIComponent(pageId)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({})) as { person?: { name: string }; page?: PortfolioPage; message?: string };
      if (!res.ok || !json.page) setError(json.message ?? t('Stránka nenalezena.', 'Page not found.'));
      else {
        setPage(json.page);
        setName(json.person?.name ?? '');
        markNewsSeen([String(json.page.id)]); // no longer "new" under the bell
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, pageId]);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>;
  if (error || !page) {
    return (
      <div className="text-center py-16 text-gray-500">
        <p className="text-red-500 mb-4">{error}</p>
        <Link href={`/dashboard/people/${id}`}><Button variant="outline"><ArrowLeft className="h-4 w-4 mr-2" />{t('Zpět', 'Back')}</Button></Link>
      </div>
    );
  }

  const raw = page.attachments as unknown;
  const attachments: Attachment[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return []; } })() : [];

  return (
    <div className="max-w-3xl mx-auto">
      <div className="rounded-t-2xl px-6 py-5" style={{ background: 'linear-gradient(135deg,#f472b6,#a78bfa)' }}>
        <Link href={`/dashboard/people/${id}`}>
          <Button variant="ghost" size="sm" className="mb-3 text-white hover:bg-white/20"><ArrowLeft className="h-4 w-4 mr-1" />{name || t('Zpět', 'Back')}</Button>
        </Link>
        <VisibilityBadge value={page.visibility} className="mb-1.5" />
        <h1 className="text-2xl font-bold text-white" style={{ textShadow: '0 1px 3px rgba(0,0,0,0.3)' }}>{page.title}</h1>
        <p className="mt-1 text-xs text-white/80">
          {name}{safeFormatDate(page.updated_at ?? page.created_at, undefined, locale) ? ` · ${t('Upraveno', 'Edited')} ${safeFormatDate(page.updated_at ?? page.created_at, undefined, locale)}` : ''}
        </p>
      </div>

      <div className="rounded-b-2xl border border-t-0 bg-white px-6 py-6 shadow-sm">
        {page.content
          ? <PageContent html={page.content} />
          : <p className="py-8 text-center italic text-gray-400">{t('Tato stránka nemá žádný obsah.', 'This page has no content.')}</p>}

        {attachments.length > 0 && (
          <div className="mt-8 border-t pt-6">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-600"><Paperclip className="h-4 w-4" />{t('Přílohy', 'Attachments')} ({attachments.length})</h3>
            <div className="space-y-3">
              {attachments.map(att => {
                const src = `/api/asset/${att.id}`;
                return (
                  <div key={att.id} className="overflow-hidden rounded-lg border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {att.type.startsWith('image/') && <img src={src} alt={att.name} className="max-h-96 w-full bg-gray-50 object-contain" />}
                    {att.type.startsWith('video/') && <video controls src={src} className="max-h-96 w-full bg-black" />}
                    {att.type.startsWith('audio/') && <div className="bg-gray-50 p-3"><audio controls src={src} className="w-full" /></div>}
                    <a href={src} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 transition-colors hover:bg-gray-50">
                      <FileIcon type={att.type} />
                      <p className="truncate text-sm font-medium">{att.name}</p>
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="pt-4">
        <ReactionPicker pageId={page.id} />
      </div>
    </div>
  );
}
