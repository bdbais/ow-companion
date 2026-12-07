// Port of WikiViewModel.kt (WikiUiState, HeroSort) plus the small shared pieces the wiki
// screen used from elsewhere: HeroRole (ui/chart/ChartState.kt), parseHeroColor
// (ui/chart/ChartRowView.kt), roleName and localised (ui/common/Names.kt).

import type { HeroWiki } from "../../data/model";
import { lazy, maskedList, maskedText } from "../../common/masked";
import { t } from "../../i18n";
import { localName, namesReady } from "../../store";

export const HeroRole = {
  Tank: { id: "Tank", label: "role_tank", keys: ["tank"] },
  Damage: { id: "Damage", label: "role_damage", keys: ["damage"] },
  // The reference dataset says "healer"; Blizzard's own roster says "support".
  Support: { id: "Support", label: "role_support", keys: ["support", "healer"] },
} as const;
export type HeroRole = keyof typeof HeroRole;
export const HERO_ROLES: readonly HeroRole[] = ["Tank", "Damage", "Support"];

export function roleOf(role: string): HeroRole | null {
  const lower = role.toLowerCase();
  return HERO_ROLES.find((r) => (HeroRole[r].keys as readonly string[]).includes(lower)) ?? null;
}

export const HeroSort = {
  Name: "wiki_sort_name",
  Release: "wiki_sort_release",
  Health: "wiki_sort_health",
  Changes: "wiki_sort_changes",
} as const;
export type HeroSort = keyof typeof HeroSort;
export const HERO_SORTS: readonly HeroSort[] = ["Name", "Release", "Health", "Changes"];

/** A term the roster does not contain. Masked so that reading this file does not spend it. */
export const shorthand = lazy(() => maskedText("PtBfqA=="));

/** What it resolves to, in the order it resolves to. */
export const shortlist = lazy(() => maskedList("DcxYrB77O85ZsXbXNMQjghr+Pw=="));

export interface WikiQuery {
  query: string;
  roles: ReadonlySet<HeroRole>;
  sort: HeroSort;
}

/**
 * Whether the query is the shorthand rather than a hero anybody is looking for. Typed in full
 * it narrows the list to three names and nothing else.
 */
export function isNarrowed(query: string): boolean {
  return query.trim().toLowerCase() === shorthand().toLowerCase();
}

const contains = (text: string | null | undefined, query: string) =>
  !!text && text.toLowerCase().includes(query.toLowerCase());

const totalChanges = (hero: HeroWiki) => hero.patches.reduce((n, p) => n + p.changes.length, 0);

/** Kotlin String.compareTo: UTF-16 code units, not the locale. */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The heroes the grid shows for this query, role filter and order. */
export function visibleHeroes(
  heroes: readonly HeroWiki[],
  state: WikiQuery,
  localise: (english: string | null) => string = (s) => s ?? "",
): HeroWiki[] {
  if (isNarrowed(state.query)) {
    return shortlist()
      .map((name) => heroes.find((h) => h.name === name))
      .filter((h): h is HeroWiki => !!h);
  }
  const query = state.query;
  const filtered = heroes.filter((hero) => {
    const role = roleOf(hero.role);
    const roleMatches = role === null || state.roles.has(role);
    const queryMatches =
      query.trim() === "" ||
      contains(hero.name, query) ||
      // The reader types names in their own language; the Android app only matched English.
      contains(localise(hero.name), query) ||
      hero.abilities.some((a) => contains(a.name, query) || contains(localise(a.name), query));
    return roleMatches && queryMatches;
  });
  const sorted = [...filtered];
  switch (state.sort) {
    case "Name":
      sorted.sort((a, b) => byText(a.name, b.name));
      break;
    case "Release":
      // Newest first: what changed recently is what people look up.
      sorted.sort((a, b) => byText(b.releaseDate ?? "", a.releaseDate ?? ""));
      break;
    case "Health":
      sorted.sort((a, b) => (b.totalHitpoints ?? 0) - (a.totalHitpoints ?? 0));
      break;
    case "Changes":
      sorted.sort((a, b) => totalChanges(b) - totalChanges(a));
      break;
  }
  return sorted;
}

/** A hero from a route segment: dataset key first, then the English or localised name. */
export function findHero(heroes: readonly HeroWiki[], ref: string | undefined): HeroWiki | null {
  if (!ref) return null;
  const lower = ref.toLowerCase();
  return (
    heroes.find((h) => h.key === ref) ??
    heroes.find((h) => h.key.toLowerCase() === lower) ??
    heroes.find((h) => h.name.toLowerCase() === lower) ??
    heroes.find((h) => localName(h.name).toLowerCase() === lower) ??
    null
  );
}

/** `#rrggbb` or the fallback; anything else in the data is not trusted as a colour. */
export function parseHeroColor(hex: string | null | undefined, fallback: string): string {
  if (!hex || !hex.startsWith("#") || hex.length !== 7) return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
}

/** A role, in the reader's language. */
export function roleName(role: string): string {
  switch (role.toLowerCase()) {
    case "tank":
      return t("role_tank");
    case "damage":
      return t("role_damage");
    case "support":
      return t("role_support");
    default:
      return capitalise(role);
  }
}

export function capitalise(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

const ALT_FIRE = " Alt Fire";

/**
 * Port of `localised()`: Blizzard's name for a hero, ability or item, and the one composed
 * name worth unpicking - "X Alt Fire", which no table carries whole.
 */
export function localised(english: string | null | undefined): string {
  const text = english ?? "";
  if (text.endsWith(ALT_FIRE) && !(text in namesReady.value)) {
    return t("weapon_alt_fire", localName(text.slice(0, -ALT_FIRE.length)));
  }
  return localName(text);
}

/** Java's `"%.Nf".format(value)` in the reader's locale: no grouping, fixed decimals. */
export function fixed(value: number, decimals: number, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  }).format(value);
}
