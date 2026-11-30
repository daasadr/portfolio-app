import type { Visibility } from '@/lib/visibility';

/** Rodičovská nastavení dítěte (sdílené typy pro klienta i server). */
export interface ParentalSettings {
  /** New friendships wait until a parent approves them */
  friend_approval: boolean;
  /** Visibility levels the child may use for pages ("only me" is always allowed) */
  allowed_visibility: Visibility[];
  /** May the child take part in the pen-pal exchange (on unless a parent switches it off) */
  penpal_allowed: boolean;
}
