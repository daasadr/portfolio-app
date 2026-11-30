import type { L10n } from '@/lib/i18n';
import { containsContact } from '@/lib/interests';

/**
 * Dopisování: burza kontaktů a dopisy mezi dětmi. Sdílené definice pro klienta i server.
 * Názvy zemí a jazyků bereme z prohlížeče (Intl.DisplayNames), takže fungují v každém jazyce.
 */

export const AGE_GROUPS = ['6-9', '10-12', '13-15', '16-18'] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];
export const AGE_GROUP_LABEL: Record<AgeGroup, L10n> = {
  '6-9': { cs: '6–9 let', en: '6–9 years' },
  '10-12': { cs: '10–12 let', en: '10–12 years' },
  '13-15': { cs: '13–15 let', en: '13–15 years' },
  '16-18': { cs: '16–18 let', en: '16–18 years' },
};

/** Age group from a date of birth (YYYY-MM-DD), or null outside 6–18. */
export function ageGroupFromDob(dob: string | null | undefined, now = new Date()): AgeGroup | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const birth = new Date(`${dob.slice(0, 10)}T12:00:00Z`);
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate())) age--;
  if (age >= 6 && age <= 9) return '6-9';
  if (age >= 10 && age <= 12) return '10-12';
  if (age >= 13 && age <= 15) return '13-15';
  if (age >= 16 && age <= 18) return '16-18';
  return null;
}

/** ISO 639-1 codes offered in the form. */
export const LANGUAGES = ['cs', 'sk', 'en', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'hu', 'nl', 'sv', 'no', 'da', 'fi', 'uk', 'ru', 'hr', 'sl', 'ro', 'el', 'tr', 'ar', 'he', 'zh', 'ja', 'ko', 'hi'] as const;

/** ISO 3166-1 alpha-2 codes offered in the form (others can be added any time). */
export const COUNTRIES = [
  'CZ', 'SK', 'PL', 'DE', 'AT', 'CH', 'HU', 'SI', 'HR', 'IT', 'FR', 'ES', 'PT', 'GB', 'IE', 'NL', 'BE', 'LU', 'DK', 'SE', 'NO', 'FI', 'IS',
  'EE', 'LV', 'LT', 'UA', 'RO', 'BG', 'GR', 'CY', 'MT', 'TR', 'US', 'CA', 'MX', 'BR', 'AR', 'CL', 'AU', 'NZ', 'ZA', 'KE', 'IN', 'JP', 'KR', 'CN', 'IL',
] as const;

/** 🇨🇿 from 'CZ' */
export function flag(country: string): string {
  if (!/^[A-Z]{2}$/.test(country)) return '🌍';
  return String.fromCodePoint(...[...country].map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function countryName(code: string, intl: string): string {
  try { return new Intl.DisplayNames([intl], { type: 'region' }).of(code) ?? code; } catch { return code; }
}
export function languageName(code: string, intl: string): string {
  try { return new Intl.DisplayNames([intl], { type: 'language' }).of(code) ?? code; } catch { return code; }
}

export interface PenpalProfile {
  active: boolean;
  age_group: AgeGroup | null;
  country: string | null;
  languages: string[];   // languages I can write in
  learning: string[];    // languages I'd like to practise
  intro: string;         // short introduction for the exchange
  show_interests: boolean; // show my interests in the exchange (independent of the profile's own visibility)
}

export const EMPTY_PENPAL: PenpalProfile = { active: false, age_group: null, country: null, languages: [], learning: [], intro: '', show_interests: true };
export const INTRO_MAX_LEN = 400;
export const LETTER_MAX_LEN = 5000;

/** Names of messaging apps and social networks — kids should keep talking inside the app. */
const OFF_APP = /\b(instagram|insta|whats ?app|snap ?chat|tik ?tok|discord|telegram|messenger|facebook|signal|viber|skype|wechat|kik|roblox|minecraft server)\b|(^|\s)@[a-z0-9_.]{3,}/i;

/** Contact details or a way to move the conversation elsewhere. */
export function hasOffAppContact(text: string): boolean {
  return containsContact(text) || OFF_APP.test(text);
}

/** Card shown in the exchange — first name only, never the surname. */
export interface DirectoryEntry {
  id: string;
  first_name: string;
  age_group: AgeGroup;
  country: string | null;
  languages: string[];
  learning: string[];
  intro: string;
  interests: string[];
  custom: string[];
  score: number;
  common_interests: string[];
  language_match: boolean;
}
