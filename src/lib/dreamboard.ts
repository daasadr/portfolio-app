/**
 * Nástěnka snů má pevný tvar (jako plakát): výška = BOARD_RATIO × šířka. Pozice a rozměry obrázků
 * se ukládají v procentech — x a šířka z šířky nástěnky, y a výška z její výšky — takže díky pevnému
 * tvaru vypadá rozložení i poměr stran fotek stejně na každém zařízení.
 */
export const BOARD_RATIO = 2;

/** Frame height (in % of board height) that keeps a photo's own proportions for a given width (% of board width). */
export function heightForWidth(widthPct: number, naturalW: number, naturalH: number): number {
  if (!naturalW || !naturalH) return widthPct / BOARD_RATIO;
  return (widthPct * (naturalH / naturalW)) / BOARD_RATIO;
}

/** Natural size of an image file (for a new board item); null if the browser cannot decode it. */
export async function imageSize(file: Blob): Promise<{ w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const size = { w: bmp.width, h: bmp.height };
    bmp.close();
    return size;
  } catch {
    return null;
  }
}
