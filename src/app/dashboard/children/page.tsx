'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, Link2, Check, X, BookOpen, ShieldCheck, Heart, Mail } from 'lucide-react';
import { countryName, flag } from '@/lib/penpals';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/components/LocaleProvider';
import { VISIBILITY, VISIBILITY_LEVELS, type Visibility } from '@/lib/visibility';
import type { ParentalSettings } from '@/lib/parental';

interface FriendEntry { friendship_id: number; id: string; name: string; is_teacher: boolean; since: string | null }
interface Child {
  id: string;
  name: string;
  settings: ParentalSettings;
  friends: FriendEntry[];
  awaiting_approval: FriendEntry[];
  pending_requests: FriendEntry[];
  penpals?: { link_id: number; first_name: string; country: string | null; status: string; since: string | null }[];
}

export default function ChildrenPage() {
  const { t, intl, plural } = useLocale();
  const [children, setChildren] = useState<Child[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [code, setCode] = useState('');
  const [linking, setLinking] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch('/api/guardian/children', { cache: 'no-store' });
    if (!res.ok) { setChildren([]); return; }
    const json = await res.json() as { available: boolean; children: Child[] };
    setAvailable(json.available);
    setChildren(json.children ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function link(e: React.FormEvent) {
    e.preventDefault();
    setLinking(true);
    setMessage(null);
    try {
      const res = await fetch('/api/guardian/children', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const json = await res.json().catch(() => ({})) as { message?: string };
      setMessage({ ok: res.ok, text: json.message ?? '' });
      if (res.ok) { setCode(''); await load(); }
    } finally {
      setLinking(false);
    }
  }

  async function saveSettings(child: Child, settings: ParentalSettings) {
    setChildren(prev => prev?.map(c => (c.id === child.id ? { ...c, settings } : c)) ?? prev);
    const res = await fetch(`/api/guardian/children/${child.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings }) });
    const json = await res.json().catch(() => ({})) as { message?: string; changed?: { pages_made_private: number; links_deactivated: number; direct_shares_removed: number } };
    let note = res.ok ? t('Uloženo ✓', 'Saved ✓') : (json.message ?? t('Nepodařilo se uložit.', 'Could not save.'));
    const c = json.changed;
    if (res.ok && c && (c.pages_made_private || c.links_deactivated || c.direct_shares_removed)) {
      const parts = [
        c.pages_made_private ? t(`${c.pages_made_private} ${plural(c.pages_made_private, ['stránka přepnuta', 'stránky přepnuty', 'stránek přepnuto'], ['page', 'pages'])} na 🔒 Jen já`, `${c.pages_made_private} ${plural(c.pages_made_private, ['', '', ''], ['page', 'pages'])} switched to 🔒 Only me`) : '',
        c.links_deactivated ? t(`${c.links_deactivated} sdílecích odkazů vypnuto`, `${c.links_deactivated} share links turned off`) : '',
        c.direct_shares_removed ? t(`${c.direct_shares_removed} sdílení s vybranými zrušeno`, `${c.direct_shares_removed} shares with selected people removed`) : '',
      ].filter(Boolean);
      note += ` · ${parts.join(' · ')}`;
    }
    setSaved(prev => ({ ...prev, [child.id]: note }));
    if (!res.ok) await load();
  }

  async function friendship(id: number, method: 'PATCH' | 'DELETE', body?: object) {
    await fetch(`/api/guardian/friendships/${id}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    await load();
  }

  async function unlink(child: Child) {
    if (!confirm(t(`Opravdu zrušit propojení s dítětem (${child.name})? Přestanete vidět jeho stránky a nastavení.`, `Really disconnect from your child (${child.name})? You will no longer see their pages and settings.`))) return;
    await fetch(`/api/guardian/children/${child.id}`, { method: 'DELETE' });
    await load();
  }

  if (children === null) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>;
  if (!available) {
    return <div className="max-w-xl mx-auto py-16 text-center text-gray-600">{t('Rodičovské účty se na serveru právě připravují. Zkuste to prosím později.', 'Parent accounts are being set up on the server. Please try again later.')}</div>;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Users className="h-6 w-6 text-indigo-500" /> {t('Moje děti', 'My children')}</h1>
        <p className="text-gray-600 text-sm mt-1">
          {t('Uvidíte stránky, které vaše dítě ukazuje učitelům, jeho přátele a můžete nastavit rodičovská pravidla.',
            'You will see the pages your child shows to teachers, their friends, and you can set parental rules.')}
        </p>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2"><Link2 className="h-4 w-4" /> {t('Propojit dítě', 'Connect a child')}</CardTitle>
          <CardDescription>
            {t('Dítě si v Nastavení → „Rodič“ vytvoří rodičovský kód (platí 24 hodin). Opište ho sem.', 'Your child creates a parent code in Settings → "Parent" (valid for 24 hours). Type it in here.')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={link} className="flex gap-2">
            <Input value={code} onChange={e => setCode(e.target.value)} placeholder="RP-4F7KQ2" className="font-mono uppercase" maxLength={12} />
            <Button type="submit" disabled={linking || !code.trim()}>{linking ? t('Propojuji…', 'Connecting…') : t('Propojit', 'Connect')}</Button>
          </form>
          {message && <p className={`mt-2 text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</p>}
        </CardContent>
      </Card>

      {children.length === 0 && (
        <p className="text-center text-sm text-gray-500 py-6">{t('Zatím nemáte propojené žádné dítě.', 'You have not connected any child yet.')}</p>
      )}

      {children.map(child => (
        <Card key={child.id} className="border-indigo-200">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-lg">{child.name}</CardTitle>
              <div className="flex gap-2">
                <Link href={`/dashboard/people/${child.id}`}><Button size="sm" variant="outline"><BookOpen className="h-4 w-4 mr-1.5" />{t('Portfolio', 'Portfolio')}</Button></Link>
                <Button size="sm" variant="ghost" className="text-gray-400 hover:text-red-600" onClick={() => unlink(child)}>{t('Zrušit propojení', 'Disconnect')}</Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {child.awaiting_approval.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                <p className="mb-2 text-sm font-semibold text-amber-900">{t('Čeká na vaše schválení', 'Waiting for your approval')}</p>
                {child.awaiting_approval.map(f => (
                  <div key={f.friendship_id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                    <p className="text-sm">{t('Nové přátelství s', 'New friendship with')} <strong>{f.name}</strong>{f.is_teacher && <span className="ml-1 text-xs text-indigo-600">({t('učitel', 'teacher')})</span>}</p>
                    <div className="flex gap-2">
                      <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => friendship(f.friendship_id, 'PATCH', { action: 'approve' })}><Check className="h-4 w-4 mr-1" />{t('Schválit', 'Approve')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => friendship(f.friendship_id, 'PATCH', { action: 'decline' })}>{t('Zamítnout', 'Decline')}</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-gray-700"><Heart className="h-4 w-4 text-rose-400" />{t('Přátelé', 'Friends')} ({child.friends.length})</p>
              {child.friends.length === 0 ? (
                <p className="text-sm text-gray-500">{t('Zatím žádní.', 'None yet.')}</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {child.friends.map(f => (
                    <li key={f.friendship_id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span>{f.name}{f.is_teacher && <span className="ml-1 text-xs text-indigo-600">({t('učitel', 'teacher')})</span>}
                        {f.since && <span className="ml-2 text-xs text-gray-400">{t('od', 'since')} {new Date(f.since).toLocaleDateString(intl)}</span>}</span>
                      <button type="button" className="text-gray-400 hover:text-red-600" title={t('Ukončit přátelství', 'End friendship')} aria-label={t('Ukončit přátelství', 'End friendship')}
                        onClick={() => { if (confirm(t(`Ukončit přátelství (${f.name})?`, `End the friendship (${f.name})?`))) friendship(f.friendship_id, 'DELETE'); }}>
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {child.pending_requests.length > 0 && (
                <p className="mt-1.5 text-xs text-gray-500">
                  {t('Rozjednané žádosti', 'Pending requests')}: {child.pending_requests.map(f => f.name).join(', ')}
                </p>
              )}
            </div>

            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-gray-700"><Mail className="h-4 w-4 text-sky-500" />{t('Dopisovatelé', 'Pen pals')} ({child.penpals?.length ?? 0})</p>
              {(child.penpals?.length ?? 0) === 0 ? (
                <p className="text-sm text-gray-500">{t('Zatím žádní.', 'None yet.')}</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {child.penpals!.map(p => (
                    <li key={p.link_id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span>{p.country ? flag(p.country) : '🌍'} {p.first_name}{p.country && <span className="ml-1 text-xs text-gray-500">({countryName(p.country, intl)})</span>}</span>
                      <span className="text-xs text-gray-400">
                        {p.status === 'pending' ? t('čeká na přijetí', 'waiting to be accepted') : p.since ? `${t('od', 'since')} ${new Date(p.since).toLocaleDateString(intl)}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-xs text-gray-400">{t('Vidíte, s kým si dítě píše. Dopisy samotné jsou soukromé; dítě může kohokoli nahlásit a zablokovat.', 'You see who your child writes to. The letters themselves are private; your child can report and block anyone.')}</p>
            </div>

            <div className="rounded-lg bg-gray-50 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-700"><ShieldCheck className="h-4 w-4 text-indigo-500" />{t('Rodičovská nastavení', 'Parental settings')}</p>
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-indigo-600" checked={child.settings.friend_approval}
                  onChange={e => saveSettings(child, { ...child.settings, friend_approval: e.target.checked })} />
                <span>
                  {t('Nová přátelství musím schválit', 'I must approve new friendships')}
                  <span className="block text-xs text-gray-500">{t('Přátelství začne platit, až ho tady potvrdíte.', 'A friendship only starts once you confirm it here.')}</span>
                </span>
              </label>
              <p className="mt-3 mb-1 text-sm">{t('Komu smí dítě stránky ukazovat:', 'Who the child may show pages to:')}</p>
              <div className="flex flex-wrap gap-2">
                {VISIBILITY_LEVELS.map(level => {
                  const v = VISIBILITY[level];
                  const on = child.settings.allowed_visibility.includes(level);
                  const locked = level === 'private';
                  return (
                    <label key={level} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${on ? v.tone : 'border-gray-200 bg-white text-gray-400 line-through'} ${locked ? 'opacity-70' : 'cursor-pointer'}`}>
                      <input type="checkbox" className="h-3.5 w-3.5" checked={on} disabled={locked}
                        onChange={e => {
                          const next = e.target.checked
                            ? [...child.settings.allowed_visibility, level]
                            : child.settings.allowed_visibility.filter(l => l !== level);
                          saveSettings(child, { ...child.settings, allowed_visibility: VISIBILITY_LEVELS.filter(l => next.includes(l)) as Visibility[] });
                        }} />
                      {v.emoji} {t(v.label)}
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-gray-500">{t('Když úroveň vypnete, stránky, které ji už mají, se přepnou na 🔒 Jen já.', 'If you switch a level off, pages that already use it are switched to 🔒 Only me.')}</p>
              <label className="mt-3 flex cursor-pointer items-start gap-2 border-t pt-3 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-indigo-600" checked={child.settings.penpal_allowed}
                  onChange={e => saveSettings(child, { ...child.settings, penpal_allowed: e.target.checked })} />
                <span>
                  {t('Smí si dopisovat s dětmi z burzy', 'May write to children from the pen-pal exchange')}
                  <span className="block text-xs text-gray-500">{t('Když to vypnete, dítě se z burzy odhlásí a jeho dopisování skončí (dopisy zůstanou).', 'If you switch this off, your child leaves the exchange and their pen-pal links end (letters are kept).')}</span>
                </span>
              </label>
              {saved[child.id] && <p className="mt-2 text-xs text-green-700">{saved[child.id]}</p>}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
