// Finding the separate maps inside one picture. Port of ui/board/Panels.kt.
//
// A control map's sheet is three diagrams side by side with a plain gutter between them. A
// column is "empty" when it is nearly one colour, a run of empty columns is a gutter, and
// what lies between two gutters is a panel. Pure arithmetic over a per-column summary.

/** A slice of the picture, as fractions of its width. */
export interface Panel {
  start: number;
  end: number;
}

export const panelWidth = (p: Panel) => p.end - p.start;

/** How uniform a column has to be before it counts as background. */
const FLAT = 0.045;
/** A gutter narrower than this is a line in the artwork, not a separation. */
const MIN_GUTTER = 0.012;
/** Anything narrower than this is a margin or a caption strip, not a map. */
const MIN_PANEL = 0.12;

/**
 * Splits a picture into panels from a per-column measure of how varied it is (0 = one
 * colour, 1 = the most varied column). One map comes back as one panel covering all of it.
 */
export function split(variance: ArrayLike<number>): Panel[] {
  // Kotlin works in Float; rounding through a Float32Array keeps the fractions identical.
  const f = (v: number) => Math.fround(v);
  if (variance.length === 0) return [{ start: 0, end: 1 }];
  const width = variance.length;
  const flat = Array.from({ length: width }, (_, i) => variance[i] <= FLAT);

  const panels: Panel[] = [];
  let start: number | null = null;
  let index = 0;
  while (index < width) {
    if (flat[index]) {
      let end = index;
      while (end < width && flat[end]) end += 1;
      const gutter = (end - index) / width;
      if (gutter >= MIN_GUTTER) {
        if (start !== null) panels.push({ start: f(start / width), end: f(index / width) });
        start = null;
      } else if (start === null) {
        start = index;
      }
      index = end;
    } else {
      if (start === null) start = index;
      index += 1;
    }
  }
  if (start !== null) panels.push({ start: f(start / width), end: 1 });

  const kept = panels.filter((p) => panelWidth(p) >= MIN_PANEL);
  return kept.length ? kept : [{ start: 0, end: 1 }];
}

/** Per-column variance of a picture, normalised to the most varied column. */
export function columnVariance(data: Uint8ClampedArray, width: number, height: number): Float32Array {
  const out = new Float32Array(width);
  let most = 0;
  for (let x = 0; x < width; x++) {
    let sum = 0;
    let sq = 0;
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      const l = (data[i] * 77 + data[i + 1] * 151 + data[i + 2] * 28) / 256 / 255;
      sum += l;
      sq += l * l;
    }
    const mean = sum / height;
    out[x] = Math.sqrt(Math.max(0, sq / height - mean * mean));
    most = Math.max(most, out[x]);
  }
  if (most > 0) for (let x = 0; x < width; x++) out[x] /= most;
  return out;
}
