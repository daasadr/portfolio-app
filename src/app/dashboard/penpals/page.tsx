'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Mail, Check, Globe2, Send, Pencil, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/components/LocaleProvider';
import { interestById } from '@/lib/interests';
import {
  AGE_GROUPS, AGE_GROUP_LABEL, COUNTRIES, EMPTY_PENPAL, INTRO_MAX_LEN, LANGUAGES, countryName, flag, hasOffAppContact, languageName,
  type AgeGroup, type DirectoryEntry, type PenpalProfile,
} from '@/lib/penpals';

interface LinkCard {
  link_id: number;
  status: string;
  since: string | null;
  unread: number;
  other: { id: string; first_name: string; country: string | null; age_group: AgeGroup | null; languages: string[] };
}
interface Overview {
  available: boolean;
  is_child?: boolean;
  allowed?: boolean;
  profile?: PenpalProfile;
  suggested_age_group?: AgeGroup | null;
  penpals?: LinkCard[];
  incoming?: LinkCard[];
  outgoing?: LinkCard[];
}

function Who({ o }: { o: LinkCard['other'] }) {
  const { t, intl } = useLocale();
  return (
    <span>
      <span className="mr-1 text-lg" aria-hidden>{o.country ? flag(o.country) : '🌍'}</span>
      <strong>{o.first_name}</strong>
      <span className="ml-1.5 text-xs text-gray-500">
        {[o.country && countryName(o.country, intl), o.age_group && t(AGE_GROUP_LABEL[o.age_group])].filter(Boolean).join(' · ')}
      </span>
    </span>
  );
}

/** Join / edit the exchange profile. */
function ExchangeForm({ initial, suggested, onSaved }: { initial: PenpalProfile; suggested: AgeGroup | null; onSaved: (p: PenpalProfile) => void }) {
  const { t, intl } = useLocale();
  const [p, setP] = useState<PenpalProfile>({ ...initial, age_group: initial.age_group ?? suggested });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (key: 'languages' | 'learning', code: string) =>
    setP(prev => ({ ...prev, [key]: prev[key].includes(code) ? prev[key].filter(c => c !== code) : [...prev[key], code].slice(0, 6) }));
  const countries = [...COUNTRIES].sort((a, b) => countryName(a, intl).localeCompare(countryName(b, intl), intl));

  async function save(active: boolean) {
    setSaving(true);
    setError(null);
    const res = await fetch('/api/penpals', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...p, active }) });
    const json = await res.json().catch(() => ({})) as { profile?: PenpalProfile; message?: string };
    setSaving(false);
    if (res.ok && json.profile) onSaved(json.profile);
    else setError(json.message ?? t('Nepodařilo se uložit.', 'Could not save.'));
  }

  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs transition-colors ${on ? 'border-sky-400 bg-sky-100 font-medium text-sky-800' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-gray-700">{t('Kolik mi je', 'My age')}</span>
          <select value={p.age_group ?? ''} onChange={e => setP({ ...p, age_group: (e.target.value || null) as AgeGroup | null })}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
            <option value="">{t('— vyber —', '— choose —')}</option>
            {AGE_GROUPS.map(g => <option key={g} value={g}>{t(AGE_GROUP_LABEL[g])}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-gray-700">{t('Kde bydlím (země)', 'Where I live (country)')}</span>
          <select value={p.country ?? ''} onChange={e => setP({ ...p, country: e.target.value || null })}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
            <option value="">{t('— vyber —', '— choose —')}</option>
            {countries.map(c => <option key={c} value={c}>{flag(c)} {countryName(c, intl)}</option>)}
          </select>
        </label>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-gray-700">{t('Umím psát v jazyce', 'I can write in')}</p>
        <div className="flex flex-wrap gap-1.5">{LANGUAGES.map(l => <button key={l} type="button" className={chip(p.languages.includes(l))} onClick={() => toggle('languages', l)}>{languageName(l, intl)}</button>)}</div>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-gray-700">{t('Rád/a bych si procvičil/a', "I'd like to practise")}</p>
        <div className="flex flex-wrap gap-1.5">{LANGUAGES.map(l => <button key={l} type="button" className={chip(p.learning.includes(l))} onClick={() => toggle('learning', l)}>{languageName(l, intl)}</button>)}</div>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-gray-700">{t('Krátce se představ', 'Introduce yourself briefly')}</p>
        <textarea value={p.intro} onChange={e => setP({ ...p, intro: e.target.value.slice(0, INTRO_MAX_LEN) })} rows={3}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          placeholder={t('Ahoj! Ráda kreslím koně a chtěla bych si psát s někým z jiné země…', 'Hi! I love drawing horses and would like to write to someone from another country…')} />
        <p className={`text-xs ${hasOffAppContact(p.intro) ? 'text-red-600' : 'text-gray-400'}`}>
          {hasOffAppContact(p.intro)
            ? t('Sem nepiš telefon, e-mail, odkazy ani přezdívky ze sociálních sítí.', "Don't write a phone number, e-mail, links or social media names here.")
            : t('V burze uvidí ostatní jen tvoje křestní jméno, zemi, věk, jazyky, tohle představení a (pokud chceš) tvoje zájmy.', 'In the exchange, others see only your first name, country, age group, languages, this introduction and (if you want) your interests.')}
        </p>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-sky-600" checked={p.show_interests} onChange={e => setP({ ...p, show_interests: e.target.checked })} />
        {t('Ukázat v burze moje zájmy a koníčky', 'Show my interests and hobbies in the exchange')}
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {initial.active && <Button variant="ghost" disabled={saving} onClick={() => save(false)}>{t('Odejít z burzy', 'Leave the exchange')}</Button>}
        <Button disabled={saving || hasOffAppContact(p.intro)} onClick={() => save(true)}>
          {saving ? t('Ukládám…', 'Saving…') : initial.active ? t('Uložit', 'Save') : t('Přihlásit se do burzy', 'Join the exchange')}
        </Button>
      </div>
    </div>
  );
}

export default function PenpalsPage() {
  const { t, intl } = useLocale();
  const [data, setData] = useState<Overview | null>(null);
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/penpals', { cache: 'no-store' });
    const json = res.ok ? await res.json() as Overview : { available: false };
    setData(json);
    if (json.available && json.allowed && json.profile?.active) {
      const d = await fetch('/api/penpals/directory', { cache: 'no-store' }).then(r => (r.ok ? r.json() : { entries: [] }));
      setEntries((d as { entries: DirectoryEntry[] }).entries ?? []);
    } else {
      setEntries(null);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function ask(entry: DirectoryEntry) {
    setBusy(entry.id);
    setNote(null);
    const res = await fetch('/api/penpals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to_id: entry.id }) });
    const json = await res.json().catch(() => ({})) as { message?: string };
    setNote({ ok: res.ok, text: json.message ?? '' });
    setBusy(null);
    await load();
  }
  async function respond(linkId: number, action: 'accept' | 'decline' | 'end') {
    setBusy(String(linkId));
    await fetch(`/api/penpals/${linkId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    setBusy(null);
    await load();
  }

  if (!data) return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-b-2 border-blue-600" /></div>;
  const header = (
    <div>
      <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><Mail className="h-6 w-6 text-sky-500" />{t('Dopisování', 'Pen pals')}</h1>
      <p className="mt-1 text-sm text-gray-600">{t('Najdi si dopisovatele mezi dětmi na domácím vzdělávání — z Česka i z celého světa — a pište si dopisy.', 'Find a pen pal among home-educated children — nearby or anywhere in the world — and write each other letters.')}</p>
    </div>
  );
  if (!data.available) return <div className="mx-auto max-w-3xl space-y-4">{header}<p className="text-sm text-gray-500">{t('Dopisování se na serveru právě připravuje.', 'Pen pals are being set up on the server.')}</p></div>;
  if (!data.is_child) return <div className="mx-auto max-w-3xl space-y-4">{header}<Card><CardContent className="py-8 text-center text-sm text-gray-600">{t('Burza dopisovatelů je jen pro dětské účty. Jako rodič uvidíte v „Moje děti“, s kým si vaše dítě píše.', 'The pen-pal exchange is for children\'s accounts only. As a parent you can see under "My children" who your child writes to.')}</CardContent></Card></div>;
  if (!data.allowed) return <div className="mx-auto max-w-3xl space-y-4">{header}<Card><CardContent className="py-8 text-center text-sm text-gray-600"><ShieldCheck className="mx-auto mb-2 h-8 w-8 text-indigo-400" />{t('Dopisování ti rodič v rodičovských nastaveních vypnul.', 'A parent has switched off pen pals in the parental settings.')}</CardContent></Card></div>;

  const profile = data.profile ?? EMPTY_PENPAL;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {header}

      {(data.incoming?.length ?? 0) > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-600">{t('Chtějí si s tebou psát', 'Want to write to you')}</h2>
          <div className="space-y-2">
            {data.incoming!.map(l => (
              <Card key={l.link_id} className="border-amber-300 bg-amber-50/60">
                <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-4">
                  <Who o={l.other} />
                  <div className="flex gap-2">
                    <Button size="sm" className="bg-green-600 hover:bg-green-700" disabled={busy === String(l.link_id)} onClick={() => respond(l.link_id, 'accept')}><Check className="mr-1 h-4 w-4" />{t('Přijmout', 'Accept')}</Button>
                    <Button size="sm" variant="ghost" disabled={busy === String(l.link_id)} onClick={() => respond(l.link_id, 'decline')}>{t('Odmítnout', 'Decline')}</Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-600">{t('Moji dopisovatelé', 'My pen pals')}</h2>
        {(data.penpals?.length ?? 0) === 0 ? (
          <p className="text-sm text-gray-500">{t('Zatím žádní — najdi si někoho v burze níž 👇', 'None yet — find someone in the exchange below 👇')}</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {data.penpals!.map(l => (
              <Link key={l.link_id} href={`/dashboard/penpals/${l.link_id}`}>
                <Card className="cursor-pointer transition-shadow hover:shadow-md">
                  <CardContent className="flex items-center justify-between gap-2 pt-4">
                    <Who o={l.other} />
                    {l.unread > 0
                      ? <span className="rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white">✉️ {l.unread}</span>
                      : l.status === 'ended' && <span className="text-xs text-gray-400">{t('ukončeno', 'ended')}</span>}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
        {(data.outgoing?.length ?? 0) > 0 && (
          <p className="mt-2 text-xs text-gray-500">{t('Čekají na přijetí', 'Waiting to be accepted')}: {data.outgoing!.map(l => l.other.first_name).join(', ')}</p>
        )}
      </div>

      <Card className="border-sky-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Globe2 className="h-5 w-5 text-sky-500" />{t('Burza dopisovatelů', 'Pen-pal exchange')}</CardTitle>
          <CardDescription>{t('Děti podobného věku, které si chtějí dopisovat. Nahoře ti nejbližší — se společnými zájmy a jazyky.', 'Children of a similar age who want pen pals. Best matches first — shared interests and languages.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!profile.active || editing ? (
            <ExchangeForm initial={profile} suggested={data.suggested_age_group ?? null} onSaved={() => { setEditing(false); load(); }} />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
                <span>{t('Jsi v burze', "You're in the exchange")}: {profile.country ? `${flag(profile.country)} ` : ''}{profile.age_group ? t(AGE_GROUP_LABEL[profile.age_group]) : ''}</span>
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-1 h-3.5 w-3.5" />{t('Upravit', 'Edit')}</Button>
              </div>
              {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-600'}`}>{note.text}</p>}
              {entries === null ? null : entries.length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-500">{t('Zatím tu nikdo z tvé věkové skupiny není. Zkus to zase za pár dní 🌱', 'Nobody from your age group is here yet. Check again in a few days 🌱')}</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {entries.map(e => (
                    <div key={e.id} className="rounded-xl border bg-white p-4 shadow-sm">
                      <p className="text-base">
                        <span className="mr-1 text-xl" aria-hidden>{e.country ? flag(e.country) : '🌍'}</span>
                        <strong>{e.first_name}</strong>
                        <span className="ml-1.5 text-xs text-gray-500">{[e.country && countryName(e.country, intl), t(AGE_GROUP_LABEL[e.age_group])].filter(Boolean).join(' · ')}</span>
                      </p>
                      <p className="mt-1 text-xs text-gray-600">✍️ {e.languages.map(l => languageName(l, intl)).join(', ')}{e.learning.length > 0 && <> · 📖 {e.learning.map(l => languageName(l, intl)).join(', ')}</>}</p>
                      {e.intro && <p className="mt-2 whitespace-pre-line text-sm text-gray-700">{e.intro}</p>}
                      {(e.interests.length > 0 || e.custom.length > 0) && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {e.interests.map(id => { const it = interestById(id); return it ? <span key={id} className={`rounded-full border px-2 py-0.5 text-[11px] ${e.common_interests.includes(id) ? 'border-pink-400 font-semibold text-pink-700' : 'border-gray-200 text-gray-600'}`}>{it.emoji} {t(it.label)}</span> : null; })}
                          {e.custom.map(c => <span key={c} className="rounded-full border border-dashed border-gray-300 px-2 py-0.5 text-[11px] text-gray-600">✨ {c}</span>)}
                        </div>
                      )}
                      {(e.common_interests.length > 0 || e.language_match) && (
                        <p className="mt-2 text-xs text-pink-700">💞 {[e.common_interests.length > 0 && t('máte společné zájmy', 'you share interests'), e.language_match && t('můžete si procvičit jazyk', 'you can practise a language')].filter(Boolean).join(' · ')}</p>
                      )}
                      <Button size="sm" className="mt-3" disabled={busy === e.id} onClick={() => ask(e)}><Send className="mr-1.5 h-4 w-4" />{t('Chci si psát', "Let's write")}</Button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-gray-500">
        🛡️ {t('Pište si jen tady v aplikaci. Telefon, e-mail ani odkazy si neposílejte. Když ti něco není příjemné, dopisovatele nahlas — je to v pořádku a hned se zablokuje.',
          "Only write to each other here in the app. Don't send phone numbers, e-mails or links. If something feels wrong, report the pen pal — that's OK, and they're blocked at once.")}
      </p>
    </div>
  );
}
