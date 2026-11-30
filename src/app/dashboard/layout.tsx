'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  BookOpen,
  Target,
  Calendar,
  Settings,
  Share2,
  Menu,
  X,
  LogOut,
  LayoutDashboard,
  HelpCircle,
  GraduationCap,
  Users,
  Building2,
  Globe2,
  BookMarked,
  Heart,
  Baby,
  Mail,
} from 'lucide-react';
import { getCurrentStudent, logout } from '@/lib/directus';
import { bgStyle } from '@/components/portfolio/CategoryEditor';
import { BADGES } from '@/lib/badges';
import { setDraftOwner, clearOwnDrafts } from '@/lib/drafts';
import { AchievementShelf, AchievementModal, useAchievements } from '@/components/achievements/AchievementShelf';
import type { Achievement } from '@/lib/achievements';
import type { Student } from '@/types';
import { useLocale } from '@/components/LocaleProvider';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { NewsBell } from '@/components/news/News';

const DEFAULT_BG = '/images/paradise-bg.webp';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

// Splněné (a ještě platné) bobříky pro zobrazení v top baru
function fetchEarnedBadgeSlugs(): Promise<string[]> {
  return fetch('/api/user-badges')
    .then(r => r.ok ? r.json() : { user_badges: [] })
    .then((data: { user_badges?: { badge_slug: string; status: string; expires_at: string | null }[] }) => {
      const now = new Date().toISOString();
      return (data.user_badges ?? [])
        .filter(ub => ub.status === 'completed' && (!ub.expires_at || ub.expires_at > now))
        .map(ub => ub.badge_slug);
    })
    .catch(() => []);
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const { t } = useLocale();
  const [student, setStudent] = useState<Student | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bg, setBg] = useState(DEFAULT_BG);
  const [pendingCount, setPendingCount] = useState(0);
  const [friendRequests, setFriendRequests] = useState(0);
  const [approvals, setApprovals] = useState(0);
  const [letters, setLetters] = useState(0);
  const [earnedBadgeSlugs, setEarnedBadgeSlugs] = useState<string[]>([]);
  const router = useRouter();
  const { counts: achievementCounts, fresh: freshAchievements, dismissFresh } = useAchievements(student?.id ?? null);
  const [openedAchievement, setOpenedAchievement] = useState<Achievement | null>(null);

  const loadEarnedBadges = () => { fetchEarnedBadgeSlugs().then(setEarnedBadgeSlugs); };
  // Unread letters + pen-pal requests waiting for me
  const loadLetters = () => {
    fetch('/api/penpals')
      .then(r => (r.ok ? r.json() : {}))
      .then((d: { unread_total?: number; incoming?: unknown[] }) => setLetters((d.unread_total ?? 0) + (d.incoming?.length ?? 0)))
      .catch(() => {});
  };

  // Pages fire this after a badge is completed so the top bar updates without a reload
  useEffect(() => {
    window.addEventListener('pp-badges-changed', loadEarnedBadges);
    return () => window.removeEventListener('pp-badges-changed', loadEarnedBadges);
  }, []);

  useEffect(() => {
    const loadStudent = async () => {
      try {
        const studentData = await getCurrentStudent();
        if (!studentData) {
          router.push('/login');
          return;
        }
        setDraftOwner(studentData.id);
        setStudent(studentData);
        const saved = localStorage.getItem(`pp_bg_${studentData.id}`);
        if (saved) setBg(saved);

        if (!studentData.is_teacher) {
          fetch('/api/connections')
            .then(r => r.ok ? r.json() : { connections: [] })
            .then((data: { connections?: { status: string }[] }) => {
              setPendingCount((data.connections ?? []).filter(c => c.status === 'pending').length);
            })
            .catch(() => {});
        }

        fetch('/api/friends')
          .then(r => (r.ok ? r.json() : { incoming: [] }))
          .then((data: { incoming?: unknown[] }) => setFriendRequests((data.incoming ?? []).length))
          .catch(() => {});

        if (!studentData.is_teacher && !studentData.is_parent) loadLetters();
        if (studentData.is_parent) {
          fetch('/api/guardian/children')
            .then(r => (r.ok ? r.json() : { children: [] }))
            .then((data: { children?: { awaiting_approval?: unknown[] }[] }) =>
              setApprovals((data.children ?? []).reduce((n, c) => n + (c.awaiting_approval?.length ?? 0), 0)))
            .catch(() => {});
        }

        loadEarnedBadges();
      } catch {
        router.push('/login');
      } finally {
        setIsLoading(false);
      }
    };

    loadStudent();
    window.addEventListener('pp-letters-read', loadLetters);
    // Settings → "I am a parent" changes the menu without a reload
    const onStudentChanged = () => { loadStudent(); };
    window.addEventListener('pp-student-changed', onStudentChanged);
    return () => {
      window.removeEventListener('pp-student-changed', onStudentChanged);
      window.removeEventListener('pp-letters-read', loadLetters);
    };
  }, [router]);

  useEffect(() => {
    if (!student) return;
    const handler = () => {
      const s = localStorage.getItem(`pp_bg_${student.id}`);
      if (s) setBg(s);
    };
    window.addEventListener('pp-bg-changed', handler);
    return () => window.removeEventListener('pp-bg-changed', handler);
  }, [student]);

  const handleLogout = async () => {
    try {
      clearOwnDrafts(); // shared school computers — drafts must not outlive the session
      await logout();
      router.push('/login');
    } catch (error) {
      console.error('Chyba při odhlášení:', error);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ ...bgStyle(bg), backgroundAttachment: 'fixed' }}>
        <div className="text-center bg-white/80 backdrop-blur rounded-xl p-6 shadow">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-2 text-gray-600">{t('Načítám...', 'Loading...')}</p>
        </div>
      </div>
    );
  }

  if (!student && !isLoading) return null;

  const studentNavigation = [
    { name: t('Přehled', 'Overview'), href: '/dashboard', icon: BookOpen },
    { name: t('Osobní cíle', 'Personal goals'), href: '/dashboard/goals', icon: Target },
    { name: t('Nástěnka snů', 'Dream board'), href: '/dashboard/dreamboard', icon: LayoutDashboard },
    { name: t('Portfolio', 'Portfolio'), href: '/dashboard/portfolio', icon: BookOpen },
    { name: t('Čtenářský deník', 'Reading diary'), href: '/dashboard/reading-diary', icon: BookMarked },
    { name: t('Kalendář', 'Calendar'), href: '/dashboard/calendar', icon: Calendar },
    { name: t('Sdílení', 'Sharing'), href: '/dashboard/share', icon: Share2 },
    { name: t('Přátelé', 'Friends'), href: '/dashboard/friends', icon: Heart },
    { name: t('Světoběžník', 'Globetrotter'), href: '/dashboard/world', icon: Globe2 },
    { name: t('Komunita', 'Community'), href: '/dashboard/community', icon: Building2 },
    { name: t('Nastavení', 'Settings'), href: '/dashboard/settings', icon: Settings },
    { name: t('Nápověda', 'Help'), href: '/dashboard/help', icon: HelpCircle },
  ];

  const teacherNavigation = [
    { name: t('Přehled', 'Overview'), href: '/dashboard', icon: BookOpen },
    { name: t('Moji žáci', 'My pupils'), href: '/dashboard/students', icon: Users },
    { name: t('Osobní cíle', 'Personal goals'), href: '/dashboard/goals', icon: Target },
    { name: t('Nástěnka snů', 'Dream board'), href: '/dashboard/dreamboard', icon: LayoutDashboard },
    { name: t('Portfolio', 'Portfolio'), href: '/dashboard/portfolio', icon: BookOpen },
    { name: t('Čtenářský deník', 'Reading diary'), href: '/dashboard/reading-diary', icon: BookMarked },
    { name: t('Kalendář', 'Calendar'), href: '/dashboard/calendar', icon: Calendar },
    { name: t('Sdílení', 'Sharing'), href: '/dashboard/share', icon: Share2 },
    { name: t('Přátelé', 'Friends'), href: '/dashboard/friends', icon: Heart },
    { name: t('Světoběžník', 'Globetrotter'), href: '/dashboard/world', icon: Globe2 },
    { name: t('Komunita', 'Community'), href: '/dashboard/community', icon: Building2 },
    { name: t('Nastavení', 'Settings'), href: '/dashboard/settings', icon: Settings },
    { name: t('Nápověda', 'Help'), href: '/dashboard/help', icon: HelpCircle },
  ];

  const baseNavigation = student?.is_teacher ? teacherNavigation : studentNavigation;
  // Parents (who may also be teachers) get "My children" right after the overview
  const withPenpals = student && !student.is_teacher && !student.is_parent
    ? baseNavigation.flatMap(item => item.href === '/dashboard/friends' ? [item, { name: t('Dopisování', 'Pen pals'), href: '/dashboard/penpals', icon: Mail }] : [item])
    : baseNavigation;
  const navigation = student?.is_parent
    ? [withPenpals[0], { name: t('Moje děti', 'My children'), href: '/dashboard/children', icon: Baby }, ...withPenpals.slice(1)]
    : withPenpals;

  return (
    <div className="min-h-screen" style={{ ...bgStyle(bg), backgroundAttachment: 'fixed' }}>
      {/* Mobile sidebar */}
      <div className={`fixed inset-0 z-50 lg:hidden ${sidebarOpen ? 'block' : 'hidden'}`}>
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75" onClick={() => setSidebarOpen(false)} />
        <div className="fixed inset-y-0 left-0 flex w-64 flex-col bg-white">
          <div className="flex h-16 items-center justify-between px-4">
            <h1 className="text-lg font-semibold">Portfolio Paradise</h1>
            <Button variant="ghost" size="sm" onClick={() => setSidebarOpen(false)}>
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto">
          <nav className="px-4 pt-4 pb-3">
            {navigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="flex items-center px-3 py-2 text-sm font-medium text-gray-700 rounded-md hover:bg-gray-100 mb-1"
                onClick={() => setSidebarOpen(false)}
              >
                <item.icon className="mr-3 h-5 w-5" />
                {item.name}
                {item.href === '/dashboard/penpals' && letters > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {letters}
                  </span>
                )}
                {item.href === '/dashboard/children' && approvals > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {approvals}
                  </span>
                )}
                {item.href === '/dashboard/friends' && friendRequests > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {friendRequests}
                  </span>
                )}
                {item.href === '/dashboard/share' && pendingCount > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {pendingCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          <AchievementShelf counts={achievementCounts} onOpen={setOpenedAchievement} />
          </div>
          <div className="border-t px-4 py-4">
            <Button variant="ghost" onClick={handleLogout} className="w-full justify-start">
              <LogOut className="mr-3 h-5 w-5" />
              {t('Odhlásit se', 'Log out')}
            </Button>
          </div>
        </div>
      </div>

      {/* Desktop sidebar */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex flex-col flex-grow bg-white border-r border-gray-200">
          <div className="flex h-16 items-center px-4">
            <h1 className="text-lg font-semibold">Portfolio Paradise</h1>
          </div>
          <div className="flex-1 overflow-y-auto">
          <nav className="px-4 pt-4 pb-3">
            {navigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="flex items-center px-3 py-2 text-sm font-medium text-gray-700 rounded-md hover:bg-gray-100 mb-1"
              >
                <item.icon className="mr-3 h-5 w-5" />
                {item.name}
                {item.href === '/dashboard/penpals' && letters > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {letters}
                  </span>
                )}
                {item.href === '/dashboard/children' && approvals > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {approvals}
                  </span>
                )}
                {item.href === '/dashboard/friends' && friendRequests > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {friendRequests}
                  </span>
                )}
                {item.href === '/dashboard/share' && pendingCount > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                    {pendingCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          <AchievementShelf counts={achievementCounts} onOpen={setOpenedAchievement} />
          </div>
          <div className="border-t px-4 py-4">
            <Button variant="ghost" onClick={handleLogout} className="w-full justify-start">
              <LogOut className="mr-3 h-5 w-5" />
              {t('Odhlásit se', 'Log out')}
            </Button>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="lg:pl-64">
        {/* Top bar */}
        <div className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-x-4 border-b border-gray-200 bg-white px-4 shadow-sm sm:gap-x-6 sm:px-6 lg:px-8">
          <Button
            variant="ghost"
            size="sm"
            className="lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
          
          <div className="flex flex-1 gap-x-4 self-stretch lg:gap-x-6">
            <div className="flex flex-1" />
            <div className="flex items-center gap-x-4 lg:gap-x-6">
              {/* Splněné bobříci */}
              {earnedBadgeSlugs.length > 0 && (
                <Link href="/dashboard/world" className="flex items-center gap-1">
                  {earnedBadgeSlugs.map(slug => {
                    const badge = BADGES.find(b => b.slug === slug);
                    if (!badge) return null;
                    return (
                      <span
                        key={slug}
                        title={t(badge.name)}
                        className="inline-flex items-center gap-1 bg-teal-50 text-teal-700 border border-teal-200 rounded-full pl-1.5 pr-2 py-0.5 text-xs font-medium hover:bg-teal-100 transition-colors"
                      >
                        🦫 <span className="hidden sm:inline truncate max-w-[100px]">{t(badge.name).replace(/^Bobřík /, '').replace(/ Beaver$/, '')}</span>
                      </span>
                    );
                  })}
                </Link>
              )}
              <div className="text-sm flex items-center gap-2">
                <span className="font-medium text-gray-900">
                  {student?.first_name} {student?.last_name}
                </span>
                {student?.is_teacher && (
                  <span className="inline-flex items-center gap-1 text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-medium">
                    <GraduationCap className="h-3 w-3" /> {t('Učitel', 'Teacher')}
                  </span>
                )}
                <NewsBell isTeacher={!!student?.is_teacher} />
                <LanguageSwitcher />
              </div>
            </div>
          </div>
        </div>

        {/* Page content */}
        <main className="py-6 bg-white/55 backdrop-blur-[2px] min-h-[calc(100vh-4rem)]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            {children}
          </div>
        </main>
      </div>

      {freshAchievements.length > 0 ? (
        <AchievementModal key={freshAchievements.map(a => a.id).join()} items={freshAchievements} celebrate onClose={dismissFresh} />
      ) : openedAchievement && (
        <AchievementModal key={openedAchievement.id} items={[openedAchievement]} celebrate={false} onClose={() => setOpenedAchievement(null)} />
      )}
    </div>
  );
}