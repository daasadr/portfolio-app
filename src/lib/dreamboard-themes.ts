import type { L10n } from '@/lib/i18n';

/**
 * Styly nástěnky snů. Rámečky se kreslí VNĚ obrázku (nemění jeho rozměry), takže poměr stran
 * fotek zůstává přesný v každém stylu. Animace (třpyt, hvězdy) jsou v globals.css.
 */
export type BoardThemeId = 'luxury' | 'polaroid' | 'cosmic' | 'pastel' | 'nature' | 'cork';

export interface BoardTheme {
  id: BoardThemeId;
  emoji: string;
  name: L10n;
  description: L10n;
  /** Board background (CSS) */
  background: string;
  /** Decorative layer over the background */
  overlay?: 'sparkles' | 'stars' | 'clouds' | 'leaves';
  /** Frame drawn around each picture: extra px on each side and its CSS background */
  frame?: { top: number; side: number; bottom: number; background: string; shadow?: string; radius?: number; inner?: string };
  /** Corner radius of the picture itself */
  imageRadius?: number;
  /** Slight random tilt of pictures, in degrees (max) */
  tilt?: number;
  /** A pin on top of each picture */
  pin?: string;
  /** Text colour on the board (empty-board message) */
  text: string;
}

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'luxury',
    emoji: '💎',
    name: { cs: 'Luxus', en: 'Luxury' },
    description: { cs: 'Zlaté rámečky a třpyt diamantů', en: 'Golden frames and sparkling diamonds' },
    background: 'radial-gradient(ellipse at top, #2a2238 0%, #120d1a 55%, #07050b 100%)',
    overlay: 'sparkles',
    frame: {
      top: 7, side: 7, bottom: 7,
      background: 'linear-gradient(135deg, #8a6a1f 0%, #f6e27a 22%, #c99a2e 45%, #fff3b0 60%, #b8860b 80%, #f6e27a 100%)',
      shadow: '0 10px 30px rgba(0,0,0,.6), 0 0 18px rgba(246,226,122,.25)',
      radius: 4,
      inner: 'inset 0 0 0 1px rgba(80,55,10,.7)',
    },
    text: '#f6e27a',
  },
  {
    id: 'polaroid',
    emoji: '📸',
    name: { cs: 'Polaroid', en: 'Polaroid' },
    description: { cs: 'Bílé fotorámečky trochu nakřivo', en: 'White instant-photo frames, slightly tilted' },
    background: 'linear-gradient(160deg, #e9e4da 0%, #d8d0c2 100%)',
    frame: { top: 10, side: 10, bottom: 34, background: '#fdfdfb', shadow: '0 8px 20px rgba(60,45,20,.28)', radius: 2 },
    tilt: 4,
    text: '#5b5040',
  },
  {
    id: 'cosmic',
    emoji: '🌌',
    name: { cs: 'Vesmír', en: 'Cosmos' },
    description: { cs: 'Noční obloha s blikajícími hvězdami', en: 'A night sky with twinkling stars' },
    background: 'radial-gradient(ellipse at 20% 10%, #3b1f6b 0%, transparent 45%), radial-gradient(ellipse at 80% 60%, #12406b 0%, transparent 50%), #05060f',
    overlay: 'stars',
    frame: { top: 3, side: 3, bottom: 3, background: 'linear-gradient(135deg, #7dd3fc, #a78bfa, #f0abfc)', shadow: '0 0 22px rgba(167,139,250,.55)', radius: 10 },
    imageRadius: 8,
    text: '#c4b5fd',
  },
  {
    id: 'pastel',
    emoji: '☁️',
    name: { cs: 'Pastelové sny', en: 'Pastel dreams' },
    description: { cs: 'Jemné barvy, obláčky a kulaté rohy', en: 'Soft colours, little clouds and round corners' },
    background: 'linear-gradient(160deg, #fde2f3 0%, #e0e7ff 50%, #d1fae5 100%)',
    overlay: 'clouds',
    frame: { top: 6, side: 6, bottom: 6, background: '#ffffff', shadow: '0 10px 25px rgba(147,112,219,.25)', radius: 22 },
    imageRadius: 16,
    text: '#7c6fa6',
  },
  {
    id: 'nature',
    emoji: '🌿',
    name: { cs: 'Příroda', en: 'Nature' },
    description: { cs: 'Dřevěné rámečky a lístečky', en: 'Wooden frames and little leaves' },
    background: 'linear-gradient(170deg, #dcebd5 0%, #b7d3a8 55%, #8fb47c 100%)',
    overlay: 'leaves',
    frame: {
      top: 8, side: 8, bottom: 8,
      background: 'repeating-linear-gradient(90deg, #8b5a2b 0px, #a0693a 6px, #7a4b22 11px, #96612f 17px)',
      shadow: '0 8px 18px rgba(40,60,20,.35)', radius: 3,
      inner: 'inset 0 0 0 2px rgba(60,35,10,.45)',
    },
    tilt: 1.5,
    text: '#3f5f2f',
  },
  {
    id: 'cork',
    emoji: '📌',
    name: { cs: 'Korková nástěnka', en: 'Cork board' },
    description: { cs: 'Jako nástěnka v pokojíčku — s připínáčky', en: 'Like the board in your room — with pins' },
    background: 'radial-gradient(circle at 20% 30%, rgba(120,72,30,.25) 0 2px, transparent 3px) 0 0/18px 18px, radial-gradient(circle at 70% 60%, rgba(90,50,20,.2) 0 1.5px, transparent 2.5px) 0 0/23px 23px, linear-gradient(135deg, #c8915a, #b07a45)',
    frame: { top: 6, side: 6, bottom: 6, background: '#fffaf0', shadow: '0 7px 14px rgba(70,40,10,.35)', radius: 2 },
    tilt: 3,
    pin: '#e11d48',
    text: '#4a2c12',
  },
];

export function themeById(id: unknown): BoardTheme | null {
  return BOARD_THEMES.find(t => t.id === id) ?? null;
}

/** Deterministic pseudo-random number in [-1, 1] from an id — the same tilt on every visit. */
export function seededUnit(id: string | number, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 2001) / 1000 - 1;
}
