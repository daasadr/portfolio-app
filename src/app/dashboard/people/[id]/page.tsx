'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { safeFormatDate } from '@/lib/date';
import { useLocale } from '@/components/LocaleProvider';
import { ProfileView, useMyProfile } from '@/components/profile/Profile';
import type { Profile } from '@/lib/interests';
import { VisibilityBadge } from '@/components/visibility/Visibility';
import { usePageReactions, ReactionChips } from '@/components/reactions/Reactions';
import { useNews, NewsBadge } from '@/components/news/News';
import type { PortfolioPage, Category } from '@/types';

interface Person { id: string; name: string; is_teacher: boolean; relation: { isTeacher: boolean; isFriend: boolean; isPupil: boolean }; profile?: Profile | null }

/** A friend's (or any connection's) portfolio — only the pages they let me see. */
export default function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t, locale, plural } = useLocale();
  const [person, setPerson] = useState<Person | null>(null);
  const [pages, setPages] = useState<PortfolioPage[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { reactions } = usePageReactions(pages.map(p => p.id));
  const news = useNews();
  const mine = useMyProfile();

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/people/${id}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({})) as { person?: Person; pages?: PortfolioPage[]; categories?: Category[]; message?: string };
      if (!res.ok || !json.person) setError(json.message ?? t('Sem nemáš přístup.', "You don't have access here."));
      else { setPerson(json.person); setPages(json.pages ?? []); setCategories(json.categories ?? []); }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>;
  if (error || !person) {
    return (
      <div className="text-center py-16">
        <p className="text-red-500 mb-4">{error}</p>
        <Link href="/dashboard/friends"><Button variant="outline"><ArrowLeft className="h-4 w-4 mr-2" />{t('Zpět na přátele', 'Back to friends')}</Button></Link>
      </div>
    );
  }

  const groups = [
    ...categories.map(c => ({ name: c.name, pages: pages.filter(p => p.category_id === c.id) })),
    { name: t('Bez kategorie', 'No category'), pages: pages.filter(p => !p.category_id || !categories.some(c => c.id === p.category_id)) },
  ].filter(g => g.pages.length > 0);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/friends"><Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" />{t('Přátelé', 'Friends')}</Button></Link>
      </div>
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{person.name}</h1>
        <p className="text-sm text-gray-500">
          {pages.length} {plural(pages.length, ['stránka, kterou ti ukazuje', 'stránky, které ti ukazuje', 'stránek, které ti ukazuje'], ['page shown to you', 'pages shown to you'])}
        </p>
      </div>

      {person.profile && <ProfileView profile={person.profile} mine={mine} title={t('Zájmy a koníčky', 'Interests and hobbies')} />}

      {pages.length === 0 ? (
        <Card className="bg-gray-50/60"><CardContent className="py-12 text-center text-sm text-gray-500">
          {t('Zatím ti neukazuje žádnou stránku.', "They aren't showing you any pages yet.")}
        </CardContent></Card>
      ) : groups.map(g => (
        <div key={g.name}>
          <div className="mb-2 flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-gray-400" />
            <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">{g.name}</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {g.pages.map(page => (
              <Link key={page.id} href={`/dashboard/people/${id}/pages/${page.id}`}>
                <Card className="cursor-pointer transition-shadow hover:shadow-md">
                  <CardContent className="pt-4">
                    <div className="flex items-start gap-3">
                      <FileText className="mt-0.5 h-5 w-5 flex-shrink-0 text-blue-400" />
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <p className="truncate font-medium text-gray-900">{page.title}</p>
                          <NewsBadge items={news.items} pageId={page.id} />
                        </div>
                        <p className="mt-0.5 text-xs text-gray-400">{safeFormatDate(page.updated_at ?? page.created_at, undefined, locale)}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <VisibilityBadge value={page.visibility} />
                          <ReactionChips summary={reactions[String(page.id)]} />
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
