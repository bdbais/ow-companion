// Port of sim/Sensitivity.kt.
//
// Zoom sensitivity, for "Relative Aim Sensitivity While Zoomed": a percentage of the unscoped
// sensitivity, per hero. At 100% a full turn takes the same mouse distance either way, but the
// world is magnified so scoping feels faster; matching how it *looks* means lowering it.
//
// The arithmetic needs each scope's zoomed field of view, which Blizzard do not publish. The
// two known ones were measured by players: 50.94 with a 103 view reproduces the community's
// 37.89% and 49.46% exactly, which is why they are trusted and nothing else is guessed at.

/** The widest the game's field of view slider goes, and what most players use. */
export const DEFAULT_FOV = 103.0;

/** How a scoped view is matched to the unscoped one. */
export const Match = {
  /** Centre-of-screen movement matches (0% monitor distance); 37.89% on Ana and Widowmaker. */
  Centre: "Centre",
  /** Plain ratio of the fields of view: cruder, holds better towards the edges; 49.46%. */
  Ratio: "Ratio",
} as const;
export type Match = (typeof Match)[keyof typeof Match];

/** A scope whose zoomed field of view (horizontal, degrees, at 16:9) is known. */
export interface Scope {
  readonly hero: string;
  readonly weapon: string;
  readonly fov: number;
}

/**
 * Only scopes whose field of view has actually been measured. Ashe is deliberately absent: the
 * figures for her iron sights are estimates, so she is a value to type in, not ship as fact.
 */
export const KNOWN_SCOPES: readonly Scope[] = [
  { hero: "Ana", weapon: "Biotic Rifle", fov: 50.94 },
  { hero: "Widowmaker", weapon: "Widow's Kiss", fov: 50.94 },
];

// Same constant as java.lang.Math.toRadians, so results match the JVM bit for bit.
const DEGREES_TO_RADIANS = 0.017453292519943295;

function halfTan(degrees: number): number {
  return Math.tan((degrees / 2.0) * DEGREES_TO_RADIANS);
}

/**
 * The percentage to put in the setting so that a scope matches the hip view.
 * @param baseFov the field of view slider, 80 to 103.
 * @param zoomFov the field of view the scope zooms to.
 */
export function relative(baseFov: number, zoomFov: number, match: Match): number {
  if (!(baseFov > 0 && zoomFov > 0)) throw new RangeError("a field of view has to be positive");
  return match === Match.Centre ? (halfTan(zoomFov) / halfTan(baseFov)) * 100.0 : (zoomFov / baseFov) * 100.0;
}

/**
 * The setting that gives one scope the feel another already has. The field of view slider
 * cancels out, so this holds whatever it is set to.
 */
export function convert(fromSens: number, fromZoomFov: number, toZoomFov: number, match: Match): number {
  if (!(fromZoomFov > 0 && toZoomFov > 0)) throw new RangeError("a field of view has to be positive");
  return match === Match.Centre
    ? (fromSens * halfTan(toZoomFov)) / halfTan(fromZoomFov)
    : (fromSens * toZoomFov) / fromZoomFov;
}

/**
 * A zoomed field of view from a magnification. Players' "2x" means the ratio of the fields of
 * view (103 / 50.94 = 2.02), not anything optical; no better than the figure it is given.
 */
export function fovFromMagnification(baseFov: number, magnification: number): number {
  if (!(magnification > 0)) throw new RangeError("a magnification has to be positive");
  return baseFov / magnification;
}

/** Two decimals, because the setting takes them: `((value * 100).roundToInt() / 100.0).toString()`. */
export function format(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
}
