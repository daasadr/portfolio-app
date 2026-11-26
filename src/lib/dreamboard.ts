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

export interface Placement { x: number; y: number; width: number; height: number }

/**
 * "Uspořádat": a tidy collage. Pictures keep their own proportions and are stacked into columns
 * (each goes to the shortest column), so photos of different shapes fit together without holes.
 * Everything is scaled to fit on the board. Input order is kept as reading order.
 * `ratios` are natural height/width of each picture; returns % of board width (x, width) and height (y, height).
 */
export function arrangeCollage(ratios: number[]): Placement[] {
  const n = ratios.length;
  if (n === 0) return [];
  const cols = n === 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
  const W = 100;                 // board width in "units"
  const H = 100 * BOARD_RATIO;   // board height in the same units
  const margin = n === 1 ? 15 : 5;
  const gap = 3;

  const layout = (colW: number) => {
    const heights = new Array(cols).fill(0);
    const spots = ratios.map(r => {
      const c = heights.indexOf(Math.min(...heights));
      const h = colW * (r > 0 ? r : 0.75);
      const spot = { col: c, y: heights[c], h };
      heights[c] += h + gap;
      return spot;
    });
    return { spots, tallest: Math.max(...heights) - gap };
  };

  let colW = (W - 2 * margin - (cols - 1) * gap) / cols;
  let { spots, tallest } = layout(colW);
  const room = H - 2 * margin;
  if (tallest > room) {           // too tall — shrink the columns until it fits
    colW *= room / tallest;
    ({ spots, tallest } = layout(colW));
  }
  const left = (W - (cols * colW + (cols - 1) * gap)) / 2; // centre horizontally
  return spots.map(s => ({
    x: left + s.col * (colW + gap),
    y: ((margin + s.y) / H) * 100,
    width: colW,
    height: (s.h / H) * 100,
  }));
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
