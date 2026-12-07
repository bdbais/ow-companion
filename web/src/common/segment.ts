// The geometry of ui/common/SegmentPanel.kt.

export const LIMIT_SECONDS = 30;
export const SEGMENTS = 8;
export const PIECES = SEGMENTS + 1;
export const HUB = SEGMENTS;

export const INNER = 0.26;
export const OUTER = 0.46;
export const HUB_R = 0.16;

export const TINTS = [
  "#F99E1A", "#43484C", "#218FFE", "#7DBA3F",
  "#E61B23", "#9B59B6", "#00C4B4", "#FFD166",
  "#EE6C4D",
];

/**
 * Which piece a tap landed on, in polar coordinates: a ring and a disc, so the arithmetic
 * is exact.
 */
export function pieceAt(x: number, y: number, side: number): number | null {
  const middle = side / 2;
  const dx = x - middle;
  const dy = y - middle;
  const distance = Math.hypot(dx, dy);

  if (distance <= side * HUB_R) return HUB;
  if (distance < side * INNER || distance > side * OUTER) return null;

  // atan2 measures from the positive x axis; the ring starts at twelve o'clock.
  let degrees = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (degrees < 0) degrees += 360;
  return Math.trunc(degrees / (360 / SEGMENTS)) % SEGMENTS;
}
