'use client';

import { useEffect, useState } from 'react';
import { Sparkles, Plus, X, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/components/LocaleProvider';
import { useAllowedVisibility } from '@/components/visibility/Visibility';
import { VISIBILITY } from '@/lib/visibility';
import {
  ABOUT_MAX_LEN, CUSTOM_MAX_LEN, EMPTY_PROFILE, INTEREST_GROUPS, MAX_CUSTOM, MAX_INTERESTS, PROFILE_LEVELS,
  containsContact, interestById, type Profile,
} from '@/lib/interests';

/** My own profile (for highlighting common interests). */
export function useMyProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    fetch('/api/profile', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { profile?: Profile } | null) => setProfile(d?.profile ?? null))
      .catch(() => {});
  }, []);
  return profile;
}

const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Someone's interests as chips; with `mine`, shared ones are highlighted and listed first. */
export function ProfileView({ profile, mine, title }: { profile: Profile; mine?: Profile | null; title?: string }) {
  const { t } = useLocale();
  const myIds = new Set(mine?.interests ?? []);
  const myCustom = new Set((mine?.custom ?? []).map(norm));
  const common = [
    ...profile.interests.filter(id => myIds.has(id)).map(id => { const it = interestById(id)!; return `${it.emoji} ${t(it.label)}`; }),
    ...profile.custom.filter(c => myCustom.has(norm(c))),
  ];
  if (!profile.interests.length && !profile.custom.length && !profile.about) return null;

  return (
    <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-pink-50 p-4">
      {title && <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-violet-900"><Sparkles className="h-4 w-4" />{title}</p>}
      {profile.about && <p className="mb-3 whitespace-pre-line text-sm text-gray-700">{profile.about}</p>}
      {mine && common.length > 0 && (
        <p className="mb-2 text-sm text-violet-900">💞 {t('Máte společné', 'You have in common')}: <strong>{common.join(', ')}</strong></p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {profile.interests.map(id => {
          const it = interestById(id);
          if (!it) return null;
          const shared = myIds.has(id);
          return (
            <span key={id} className={`rounded-full border px-2.5 py-1 text-xs ${shared ? 'border-pink-400 bg-white font-semibold text-pink-700' : 'border-violet-200 bg-white/70 text-gray-700'}`}>
              {it.emoji} {t(it.label)}
            </span>
          );
        })}
        {profile.custom.map(c => (
          <span key={c} className={`rounded-full border px-2.5 py-1 text-xs ${myCustom.has(norm(c)) ? 'border-pink-400 bg-white font-semibold text-pink-700' : 'border-dashed border-violet-300 bg-white/70 text-gray-700'}`}>
            ✨ {c}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Settings card: pick interests, add own ones, write a few words, choose who sees it. */
export function ProfileEditor() {
  const { t } = useLocale();
  const allowed = useAllowedVisibility();
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [custom, setCustom] = useState('');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/profile', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { available: false }))
      .then((d: { available?: boolean; profile?: Profile }) => { setAvailable(!!d.available); if (d.profile) setProfile(d.profile); })
      .catch(() => setAvailable(false));
  }, []);

  if (!available) return null;

  const toggle = (id: string) => setProfile(p => {
    if (p.interests.includes(id)) return { ...p, interests: p.interests.filter(x => x !== id) };
    if (p.interests.length >= MAX_INTERESTS) return p;
    return { ...p, interests: [...p.interests, id] };
  });
  const addCustom = () => {
    const c = custom.trim().replace(/\s+/g, ' ');
    if (!c || profile.custom.length >= MAX_CUSTOM || profile.custom.some(x => norm(x) === norm(c))) return;
    if (containsContact(c)) { setNote({ ok: false, text: t('Sem nepiš telefon, e-mail ani odkazy.', "Don't write a phone number, e-mail or links here.") }); return; }
    setProfile(p => ({ ...p, custom: [...p.custom, c.slice(0, CUSTOM_MAX_LEN)] }));
    setCustom('');
  };

  async function save() {
    setSaving(true);
    setNote(null);
    try {
      const res = await fetch('/api/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(profile) });
      const json = await res.json().catch(() => ({})) as { message?: string; profile?: Profile };
      if (res.ok && json.profile) { setProfile(json.profile); setNote({ ok: true, text: t('Uloženo ✓', 'Saved ✓') }); }
      else setNote({ ok: false, text: json.message ?? t('Nepodařilo se uložit.', 'Could not save.') });
    } finally {
      setSaving(false);
    }
  }

  const aboutHasContact = containsContact(profile.about);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-violet-500" />{t('Moje zájmy a koníčky', 'My interests and hobbies')}</CardTitle>
        <CardDescription>{t('Ať kamarádi a učitelé vědí, co tě baví. Společné zájmy se u přátel zvýrazní.', 'Let friends and teachers know what you enjoy. Interests you share with friends are highlighted.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {INTEREST_GROUPS.map(g => (
          <div key={g.id}>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{t(g.label)}</p>
            <div className="flex flex-wrap gap-1.5">
              {g.items.map(it => {
                const on = profile.interests.includes(it.id);
                return (
                  <button key={it.id} type="button" onClick={() => toggle(it.id)} aria-pressed={on}
                    className={`rounded-full border px-2.5 py-1 text-sm transition-colors ${on ? 'border-violet-400 bg-violet-100 font-medium text-violet-800' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                    {it.emoji} {t(it.label)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <p className="text-xs text-gray-400">{t(`Vybráno ${profile.interests.length} z nejvýš ${MAX_INTERESTS}.`, `${profile.interests.length} of at most ${MAX_INTERESTS} chosen.`)}</p>

        <div>
          <p className="mb-1.5 text-sm font-medium text-gray-700">{t('Něco dalšího, co mě baví', 'Something else I enjoy')}</p>
          <div className="flex gap-2">
            <Input value={custom} onChange={e => setCustom(e.target.value)} maxLength={CUSTOM_MAX_LEN}
              placeholder={t('např. origami', 'e.g. origami')} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }}
              disabled={profile.custom.length >= MAX_CUSTOM} />
            <Button type="button" variant="outline" onClick={addCustom} disabled={!custom.trim() || profile.custom.length >= MAX_CUSTOM}><Plus className="h-4 w-4" /></Button>
          </div>
          {profile.custom.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profile.custom.map(c => (
                <span key={c} className="flex items-center gap-1 rounded-full border border-dashed border-violet-300 bg-violet-50 px-2.5 py-1 text-sm text-violet-800">
                  ✨ {c}
                  <button type="button" onClick={() => setProfile(p => ({ ...p, custom: p.custom.filter(x => x !== c) }))} aria-label={t('Odebrat', 'Remove')}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-gray-700">{t('Něco o mně', 'About me')}</p>
          <textarea value={profile.about} onChange={e => setProfile(p => ({ ...p, about: e.target.value.slice(0, ABOUT_MAX_LEN) }))} rows={3}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
            placeholder={t('Třeba co mě teď nejvíc baví, co se chci naučit…', 'For example what I enjoy most right now, what I want to learn…')} />
          <p className={`text-xs ${aboutHasContact ? 'text-red-600' : 'text-gray-400'}`}>
            {aboutHasContact
              ? t('Prosím nepiš sem telefon, e-mail ani odkazy.', "Please don't write a phone number, e-mail or links here.")
              : t(`Nepiš sem adresu ani telefon. ${profile.about.length}/${ABOUT_MAX_LEN}`, `Don't write your address or phone number here. ${profile.about.length}/${ABOUT_MAX_LEN}`)}
          </p>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-gray-700">{t('Kdo to uvidí', 'Who can see this')}</p>
          <div className="flex flex-wrap gap-2">
            {PROFILE_LEVELS.filter(l => allowed.includes(l) || l === profile.visibility).map(level => {
              const v = VISIBILITY[level];
              const active = profile.visibility === level;
              return (
                <button key={level} type="button" onClick={() => setProfile(p => ({ ...p, visibility: level }))}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${active ? `${v.tone} border-current font-medium` : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                  {v.emoji} {level === 'shared' ? t('Všichni, s kým jsem propojený/á', 'Everyone I am connected with') : t(v.label)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-600'}`}>{note.text}</p>}
          <Button onClick={save} disabled={saving || aboutHasContact}><Save className="mr-2 h-4 w-4" />{saving ? t('Ukládám…', 'Saving…') : t('Uložit zájmy', 'Save interests')}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
