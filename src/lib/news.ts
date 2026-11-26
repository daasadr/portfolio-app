/**
 * Novinky — stránky ostatních, které smím vidět a ještě jsem je neviděl/a (nebo se od té doby změnily).
 * Teď je dostává učitel od propojených žáků; komunita a propojení mezi žáky přidají další zdroje.
 */

export type NewsKind = 'new' | 'updated';

export interface NewsItem {
  page_id: string;
  title: string;
  kind: NewsKind;
  /** When the page was created or last changed */
  changed_at: string;
  owner: { id: string; name: string };
  /** Where the viewer reads the page */
  href: string;
}

export interface NewsResponse {
  items: NewsItem[];
  total: number;
  /** false until the page_views collection exists on the server */
  available: boolean;
}

/** Window event pages fire after something was marked as seen, so the bell refreshes at once. */
export const NEWS_CHANGED = 'pp-news-changed';
