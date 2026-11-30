'use client';

import { useState, useEffect } from 'react';
import { safeFormatDate } from '@/lib/date';
import { use } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ArrowLeft, BookOpen, BookMarked, FileText, FolderOpen } from 'lucide-react';
import { BADGES } from '@/lib/badges';
import {
  BookshelfStyles, BookSpine, BookTable, OpenBook, OPEN_BOOK_DIALOG_CLASS,
} from '@/components/reading-diary/Bookshelf';
import type { Student, Category, PortfolioPage, ReadingDiaryEntry } from '@/types';
import { useLocale } from '@/components/LocaleProvider';
import { ProfileView } from '@/components/profile/Profile';
import type { Profile } from '@/lib/interests';
import { VisibilityBadge } from '@/components/visibility/Visibility';
import { usePageReactions, ReactionChips } from '@/components/reactions/Reactions';
import { useNews, NewsBadge } from '@/components/news/News';

export default function StudentPortfolioPage({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = use(params);
  const { t, locale, plural } = useLocale();
  const [student, setStudent] = useState<Student | null>(null);
  const [pages, setPages] = useState<PortfolioPage[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [earnedBadgeSlugs, setEarnedBadgeSlugs] = useState<string[]>([]);
  const [diary, setDiary] = useState<ReadingDiaryEntry[]>([]);
  const [openBook, setOpenBook] = useState<ReadingDiaryEntry | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const { reactions } = usePageReactions(pages.map(p => p.id));
  const news = useNews();

  useEffect(() => {
    const load = async () => {
      const res = await fetch(`/api/teacher/student/${studentId}`);
      if (!res.ok) {
        const data = await res.json() as { message?: string };
        setError(data.message ?? t('Chyba při načítání', 'Error while loading'));
        setIsLoading(false);
        return;
      }
      const data = await res.json() as {
        student: Student; pages: PortfolioPage[]; categories: Category[];
        badges?: { badge_slug: string }[]; readingDiary?: ReadingDiaryEntry[]; profile?: Profile | null;
      };
      setStudent(data.student);
      setPages(data.pages);
      setCategories(data.categories);
      setEarnedBadgeSlugs((data.badges ?? []).map(b => b.badge_slug));
      setDiary(data.readingDiary ?? []);
      setProfile(data.profile ?? null);
      setIsLoading(false);
    };
    load();
  }, [studentId]);

  if (isLoading) return (
    <div className="flex items-center justify-center h-64">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
    </div>
  );

  if (error) return (
    <div className="text-center py-16 text-gray-500">
      <p className="text-red-500 mb-4">{error}</p>
      <Link href="/dashboard/students"><Button variant="outline"><ArrowLeft className="h-4 w-4 mr-2" />{t('Zpět', 'Back')}</Button></Link>
    </div>
  );

  // Seskup stránky podle kategorií
  const pagesByCategory = categories.map(cat => ({
    cat,
    pages: pages.filter(p => p.category_id === cat.id),
  })).filter(g => g.pages.length > 0);

  const uncategorized = pages.filter(p => !p.category_id || !categories.find(c => c.id === p.category_id));

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <Link href="/dashboard/students">
          <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" />{t('Zpět', 'Back')}</Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">
            Portfolio — {student?.first_name} {student?.last_name}
          </h1>
          <p className="text-sm text-gray-500">{t('Zobrazení portfolia žáka (jen pro čtení)', 'Pupil’s portfolio (read-only)')}</p>
          {earnedBadgeSlugs.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {earnedBadgeSlugs.map(slug => {
                const badge = BADGES.find(b => b.slug === slug);
                if (!badge) return null;
                return (
                  <span
                    key={slug}
                    title={t(badge.name)}
                    className="inline-flex items-center gap-1.5 bg-teal-50 text-teal-700 border border-teal-200 rounded-full px-3 py-1 text-xs font-semibold"
                  >
                    🦫 {t(badge.name)}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {profile && <ProfileView profile={profile} title={t('Zájmy a koníčky', 'Interests and hobbies')} />}

      {pages.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <BookOpen className="h-12 w-12 mx-auto mb-4 text-gray-300" />
          <p>{t('Žák zatím nemá žádné stránky v portfoliu.', 'This pupil doesn’t have any portfolio pages yet.')}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {pagesByCategory.map(({ cat, pages: catPages }) => (
            <div key={cat.id}>
              <div className="flex items-center gap-2 mb-3">
                <FolderOpen className="h-4 w-4 text-gray-400" />
                <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">{cat.name}</h2>
                <span className="text-xs text-gray-400">({catPages.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {catPages.map(page => (
                  <Link key={page.id} href={`/dashboard/students/${studentId}/pages/${page.id}`}>
                    <Card className="hover:shadow-md transition-shadow cursor-pointer">
                      <CardContent className="pt-4">
                        <div className="flex items-start gap-3">
                          <FileText className="h-5 w-5 text-blue-400 flex-shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <p className="font-medium text-gray-900 truncate">{page.title}</p>
                              <NewsBadge items={news.items} pageId={page.id} />
                            </div>
                            <p className="text-xs text-gray-400 mt-0.5">
                              {safeFormatDate(page.updated_at ?? page.created_at, undefined, locale)}
                            </p>
                            <ReactionChips summary={reactions[String(page.id)]} className="mt-1.5" />
                          </div>
                          <VisibilityBadge value={page.visibility} className="flex-shrink-0" />
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </div>
          ))}

          {uncategorized.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <FolderOpen className="h-4 w-4 text-gray-400" />
                <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">{t('Bez kategorie', 'No category')}</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {uncategorized.map(page => (
                  <Link key={page.id} href={`/dashboard/students/${studentId}/pages/${page.id}`}>
                    <Card className="hover:shadow-md transition-shadow cursor-pointer">
                      <CardContent className="pt-4">
                        <div className="flex items-start gap-3">
                          <FileText className="h-5 w-5 text-blue-400 flex-shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <p className="font-medium text-gray-900 truncate">{page.title}</p>
                              <NewsBadge items={news.items} pageId={page.id} />
                            </div>
                            <p className="text-xs text-gray-400 mt-0.5">
                              {safeFormatDate(page.updated_at ?? page.created_at, undefined, locale)}
                            </p>
                            <ReactionChips summary={reactions[String(page.id)]} className="mt-1.5" />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Čtenářský deník — jen knihy, které žák ukazuje učiteli */}
      {diary.length > 0 && (
        <div>
          <BookshelfStyles />
          <div className="flex items-center gap-2 mb-3">
            <BookMarked className="h-4 w-4 text-amber-700" />
            <h2 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">{t('Čtenářský deník', 'Reading diary')}</h2>
            <span className="text-xs text-gray-400">({diary.length} {plural(diary.length, ['kniha', 'knihy', 'knih'], ['book', 'books'])})</span>
          </div>
          <div className="max-w-2xl bg-white/80 backdrop-blur rounded-2xl shadow-sm border border-gray-100 px-4 sm:px-10 pt-8 pb-5">
            <div className="flex flex-col gap-[3px]">
              {diary.map(entry => (
                <BookSpine key={entry.id} entry={entry} onOpen={() => setOpenBook(entry)} />
              ))}
            </div>
            <BookTable />
            <p className="text-center text-xs text-gray-400 mt-4">{t('Zobrazují se jen knihy, které žák sám nasdílel.', 'Only books the pupil chose to share are shown.')}</p>
          </div>

          <Dialog open={!!openBook} onOpenChange={open => { if (!open) setOpenBook(null); }}>
            <DialogContent className={OPEN_BOOK_DIALOG_CLASS}>
              {openBook && <OpenBook entry={openBook} />}
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  );
}
