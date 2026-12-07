// Port of sim/Sensitivity.kt: zoom sensitivity for "Relative Aim Sensitivity While Zoomed".
// One number per scope is needed, the field of view it zooms to; only measured ones ship.

/** The widest the game's field of view slider goes, and what most players use. */
export const DEFAULT_FOV = 103.0;

/** Centre: 0% monitor distance (37.89% on Ana). Ratio: plain fov ratio (49.46%). */
export type Match = "Centre" | "Ratio";

export interface Scope {
  hero: string;
  weapon: string;
  /** Horizontal field of view while scoped, in degrees, at 16:9. */
  fov: number;
}

/** Only scopes whose field of view has actually been measured; Ashe's is an estimate. */
export const KNOWN: readonly Scope[] = [
  { hero: "Ana", weapon: "Biotic Rifle", fov: 50.94 },
  { hero: "Widowmaker", weapon: "Widow's Kiss", fov: 50.94 },
];

const halfTan = (degrees: number) => Math.tan(((degrees / 2) * Math.PI) / 180);

/** The percentage to put in the setting so that a scope matches the hip view. */
export function relative(baseFov: number, zoomFov: number, match: Match): number {
  if (!(baseFov > 0 && zoomFov > 0)) throw new Error("a field of view has to be positive");
  return match === "Centre" ? (halfTan(zoomFov) / halfTan(baseFov)) * 100 : (zoomFov / baseFov) * 100;
}

/** The setting that gives one scope the feel another already has; the slider cancels out. */
export function convert(fromSens: number, fromZoomFov: number, toZoomFov: number, match: Match): number {
  if (!(fromZoomFov > 0 && toZoomFov > 0)) throw new Error("a field of view has to be positive");
  return match === "Centre" ? (fromSens * halfTan(toZoomFov)) / halfTan(fromZoomFov) : (fromSens * toZoomFov) / fromZoomFov;
}

/** A zoomed field of view from a magnification, the way players quote scopes ("2x"). */
export function fovFromMagnification(baseFov: number, magnification: number): number {
  if (!(magnification > 0)) throw new Error("a magnification has to be positive");
  return baseFov / magnification;
}

/** Two decimals, because the setting takes them: `((value * 100).roundToInt() / 100.0).toString()`. */
export function format(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
}
