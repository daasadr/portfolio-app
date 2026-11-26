import type { L10n } from '@/lib/i18n';

/**
 * Kdo vidí stránku portfolia. Uložená hodnota `shared` je historická — znamená „Kdokoli s odkazem“
 * (sdílecí odkazy vždy ukazovaly jen tyto stránky), takže starší stránky fungují beze změny.
 *
 *   private  🔒 jen já
 *   teachers 🎓 moji propojení učitelé
 *   friends  👫 přátelé a učitelé
 *   selected 👤 jen vybraní lidé (záznamy v page_shares)
 *   shared   🔗 kdokoli s odkazem — a v aplikaci všichni, s kým jsem propojený/á
 */
export const VISIBILITY_LEVELS = ['private', 'teachers', 'friends', 'selected', 'shared'] as const;
export type Visibility = (typeof VISIBILITY_LEVELS)[number];

export const VISIBILITY: Record<Visibility, { emoji: string; label: L10n; hint: L10n; tone: string }> = {
  private: {
    emoji: '🔒', label: { cs: 'Jen já', en: 'Only me' },
    hint: { cs: 'Stránku vidíš jen ty.', en: 'Only you can see this page.' },
    tone: 'bg-gray-100 text-gray-700 border-gray-300',
  },
  teachers: {
    emoji: '🎓', label: { cs: 'Moji učitelé', en: 'My teachers' },
    hint: { cs: 'Uvidí ji propojení učitelé.', en: 'Your connected teachers can see it.' },
    tone: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  friends: {
    emoji: '👫', label: { cs: 'Přátelé a učitelé', en: 'Friends and teachers' },
    hint: { cs: 'Uvidí ji tví přátelé a propojení učitelé.', en: 'Your friends and connected teachers can see it.' },
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  selected: {
    emoji: '👤', label: { cs: 'Vybraní lidé', en: 'Selected people' },
    hint: { cs: 'Uvidí ji jen ti, které zaškrtneš.', en: 'Only the people you tick can see it.' },
    tone: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  shared: {
    emoji: '🔗', label: { cs: 'Kdokoli s odkazem', en: 'Anyone with the link' },
    hint: {
      cs: 'Uvidí ji všichni, s kým jsi propojený/á, a kdokoli, komu pošleš sdílecí odkaz.',
      en: 'Everyone you are connected with can see it, and anyone you send a share link to.',
    },
    tone: 'bg-blue-50 text-blue-700 border-blue-200',
  },
};

export function isVisibility(v: unknown): v is Visibility {
  return typeof v === 'string' && (VISIBILITY_LEVELS as readonly string[]).includes(v);
}

/** Unknown or missing values count as private — never show more than intended. */
export function normalizeVisibility(v: unknown): Visibility {
  return isVisibility(v) ? v : 'private';
}

/** How a viewer is connected to a page's author. */
export interface Relation { isTeacher: boolean; isFriend: boolean; isPupil: boolean }

/**
 * May someone see a page? `chosen` = the author shared this page with them directly
 * (selected people, or the older "share with a user" feature).
 */
export function audienceIncludes(level: Visibility, rel: Relation, chosen: boolean): boolean {
  if (chosen) return true;
  switch (level) {
    case 'private': return false;
    case 'teachers': return rel.isTeacher;
    case 'friends': return rel.isTeacher || rel.isFriend;
    case 'selected': return false;
    case 'shared': return rel.isTeacher || rel.isFriend || rel.isPupil;
  }
}
