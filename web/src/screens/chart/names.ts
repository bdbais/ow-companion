// Small helpers both screens share: names in the reader's language (ui/common/Names.kt
// `localised`), hero colours (ChartRowView.kt `parseHeroColor`) and Kotlin's locale-aware
// "%.Nf" formatting.

import { lang, t } from "../../i18n";
import { localName, namesReady } from "../../store";

/** The suffix the pipeline appends, and the only composed name worth unpicking. */
const ALT_FIRE = " Alt Fire";

/**
 * A hero, weapon or ability name in the reader's language. "<primary> Alt Fire" is this
 * app's own composition, so when Blizzard has no name for the whole string the primary's
 * name is looked up and the suffix translated.
 */
export function localised(english: string | null | undefined): string {
  const text = english ?? "";
  if (text.endsWith(ALT_FIRE) && namesReady.value[text] === undefined) {
    return t("weapon_alt_fire", localName(text.slice(0, -ALT_FIRE.length)));
  }
  return localName(text);
}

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
