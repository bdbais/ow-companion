// Small helpers both screens share: hero colours (ChartRowView.kt `parseHeroColor`) and
// Kotlin's locale-aware "%.Nf" formatting.

import { lang } from "../../i18n";

/** A hero's `#rrggbb`, or the fallback when it is missing or malformed. */
export function heroColor(hex: string | null | undefined, fallback = "var(--orange)"): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return hex;
}

/** `"%.Nf".format(value)` in the reader's locale; the infinity sign when not finite. */
export function fixed(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return "∞";
  return value.toLocaleString(lang.value, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  });
}

/** Kotlin's `roundToInt` (half away from zero is close enough: half up for positives). */
export function roundToInt(value: number): number {
  return Math.round(value);
}
