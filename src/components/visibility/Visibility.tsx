'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from '@/components/LocaleProvider';
import { VISIBILITY, VISIBILITY_LEVELS, normalizeVisibility, type Visibility } from '@/lib/visibility';

export type PersonRelation = 'teacher' | 'pupil' | 'friend' | 'parent' | 'child';
export interface Person { id: string; name: string; relations: PersonRelation[] }

/** Small "🎓 My teachers" style label. */
export function VisibilityBadge({ value, className = '' }: { value: unknown; className?: string }) {
  const { t } = useLocale();
  const v = VISIBILITY[normalizeVisibility(value)];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${v.tone} ${className}`}>
      <span aria-hidden>{v.emoji}</span>{t(v.label)}
    </span>
  );
}

/** Visibility levels I may use (parental settings); all levels when there is no parent. */
export function useAllowedVisibility(): Visibility[] {
  const [allowed, setAllowed] = useState<Visibility[]>([...VISIBILITY_LEVELS]);
  useEffect(() => {
    fetch('/api/guardian/link', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { available?: boolean; settings?: { allowed_visibility?: Visibility[] } } | null) => {
        if (d?.available && d.settings?.allowed_visibility?.length) setAllowed(d.settings.allowed_visibility);
      })
      .catch(() => {});
  }, []);
  return allowed;
}

/** Everyone I am connected with — teachers, pupils, friends. */
export function usePeople() {
  const [people, setPeople] = useState<Person[] | null>(null);
  useEffect(() => {
    fetch('/api/people', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { people: [] }))
      .then((d: { people?: Person[] }) => setPeople(d.people ?? []))
      .catch(() => setPeople([]));
  }, []);
  return people;
}

function relationLabel(rel: PersonRelation[], t: (cs: string, en: string) => string) {
  if (rel.includes('parent')) return t('rodič', 'parent');
  if (rel.includes('child')) return t('dítě', 'child');
  if (rel.includes('teacher')) return t('učitel', 'teacher');
  if (rel.includes('pupil')) return t('žák', 'pupil');
  return t('přítel', 'friend');
}

/**
 * Who can see a page: five levels, and for "Selected people" a checklist of my connections.
 * `selected` holds the ids of picked people.
 */
export function VisibilityPicker({ value, onChange, selected, onSelectedChange }: {
  value: Visibility;
  onChange: (v: Visibility) => void;
  selected: string[];
  onSelectedChange: (ids: string[]) => void;
}) {
  const allowed = useAllowedVisibility();
  const { t } = useLocale();
  const people = usePeople();
  const toggle = (id: string) =>
    onSelectedChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="radiogroup">
        {VISIBILITY_LEVELS.filter(level => allowed.includes(level) || level === value).map(level => {
          const v = VISIBILITY[level];
          const active = value === level;
          return (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(level)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                active ? `${v.tone} border-current font-medium shadow-sm` : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              <span aria-hidden>{v.emoji}</span>{t(v.label)}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-gray-500">{t(VISIBILITY[value].hint)}</p>
      {!allowed.includes(value) && (
        <p className="text-xs text-amber-700">{t('Tuhle možnost ti rodič nepovolil — vyber prosím jinou.', "Your parent hasn't allowed this option — please choose another.")}</p>
      )}
      {allowed.length < VISIBILITY_LEVELS.length && allowed.includes(value) && (
        <p className="text-[11px] text-gray-400">{t('Některé možnosti skryl rodič v rodičovských nastaveních.', 'Some options are hidden by a parent in the parental settings.')}</p>
      )}

      {value === 'selected' && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          {people === null ? (
            <p className="text-xs text-gray-500">{t('Načítám…', 'Loading…')}</p>
          ) : people.length === 0 ? (
            <p className="text-xs text-gray-600">
              {t('Zatím nemáš žádné spojení. Přidej si přátele v ', 'You have no connections yet. Add friends under ')}
              <Link href="/dashboard/friends" className="font-medium text-blue-700 underline">{t('Přátelé', 'Friends')}</Link>.
            </p>
          ) : (
            <>
              <p className="mb-2 text-xs font-medium text-amber-900">{t('Kdo stránku uvidí:', 'Who will see the page:')}</p>
              <div className="flex flex-wrap gap-2">
                {people.map(p => {
                  const on = selected.includes(p.id);
                  return (
                    <label key={p.id} className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-sm transition-colors ${on ? 'border-amber-400 bg-white font-medium' : 'border-gray-200 bg-white/70 text-gray-600'}`}>
                      <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="h-3.5 w-3.5 accent-amber-500" />
                      {p.name}
                      <span className="text-[10px] text-gray-400">{relationLabel(p.relations, t)}</span>
                    </label>
                  );
                })}
              </div>
              {selected.length === 0 && (
                <p className="mt-2 text-xs text-amber-800">{t('Nikoho nemáš zaškrtnutého — zatím ji uvidíš jen ty.', 'Nobody is ticked — for now only you will see it.')}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
