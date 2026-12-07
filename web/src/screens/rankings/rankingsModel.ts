// Port of the pure parts of ui/leaderboard/LeaderboardViewModel.kt (state, filters, the
// rankings that need no simulation) and ui/wiki/Combo.kt. No DOM, so the tests use it as is.

import {
  damagingAbilities,
  type HealingSpec,
  type Hero,
  type HeroWiki,
  type UltimateSpec,
  type WeaponSet,
  type WeaponSpec,
} from "../../data/model";
import type { DamagePeak } from "../../sim/damageOptimizer";
import { heroOf, healingPerSecond } from "../../sim/model";
import { Modifiers } from "../../sim/modifiers";
import { HERO_ROLES, roleOf, type HeroRole } from "../chart/chartModel";

/** The buffs allowed when hunting for the peak. Off to begin with, and at every launch. */
export interface BuffSelection {
  damageBoost: boolean;
  discord: boolean;
  nanoboost: boolean;
  supercharger: boolean;
  amplificationMatrix: boolean;
  kitsuneRush: boolean;
}

export const NO_BUFFS: BuffSelection = {
  damageBoost: false,
  discord: false,
  nanoboost: false,
  supercharger: false,
  amplificationMatrix: false,
  kitsuneRush: false,
};

export function buffModifiers(b: BuffSelection): Modifiers {
  return new Modifiers({
    damageBoost: b.damageBoost,
    discord: b.discord,
    nanoboostOffence: b.nanoboost,
    supercharger: b.supercharger,
    amplificationMatrix: b.amplificationMatrix,
    kitsuneRush: b.kitsuneRush,
  });
}

export const BUFF_TOGGLES: readonly { label: string; key: keyof BuffSelection }[] = [
  { label: "modifier_damage_boost", key: "damageBoost" },
  { label: "modifier_discord", key: "discord" },
  { label: "buff_nano", key: "nanoboost" },
  { label: "modifier_supercharger", key: "supercharger" },
  { label: "modifier_amplification_matrix", key: "amplificationMatrix" },
  { label: "modifier_kitsune_rush", key: "kitsuneRush" },
];

/** How far back to include heroes, by when they arrived. */
export const ERAS = [
  { id: "All", since: null, label: "era_all" },
  { id: "Ow2", since: "2022-10-04", label: "era_ow2" },
  { id: "Recent", since: "2024-01-01", label: "era_recent" },
  { id: "Newest", since: "2025-01-01", label: "era_newest" },
] as const;
export type Era = (typeof ERAS)[number]["id"];

export const RANKING_MODES = ["Weapons", "Ultimates", "Healing", "Combos", "Shots", "Duel"] as const;
export type RankingMode = (typeof RANKING_MODES)[number];
export const MODE_LABEL: Record<RankingMode, string> = {
  Weapons: "rank_weapons",
  Ultimates: "rank_ultimates",
  Healing: "rank_healing",
  Combos: "rank_combos",
  Shots: "rank_shots",
  Duel: "rank_duel",
};

export interface LeaderboardEntry {
  rank: number;
  peak: DamagePeak;
  hero: Hero | null;
}
export interface UltimateEntry {
  rank: number;
  ultimate: UltimateSpec;
  hero: Hero | null;
}
export interface HealingEntry {
  rank: number;
  source: HealingSpec;
  healingPerSecond: number;
  hero: Hero | null;
}

/** One thing you press, and what it is worth. */
export interface ComboStep {
  name: string;
  damage: number;
  /** Seconds this step takes before the next one can start. */
  seconds: number;
  /** True when the figure is a second of sustained fire rather than one trigger pull. */
  perSecond: boolean;
}

export interface ComboEntry {
  rank: number;
  hero: Hero | null;
  heroName: string;
  total: number;
  seconds: number;
  steps: ComboStep[];
}

export interface Filters {
  roles: ReadonlySet<HeroRole>;
  era: Era;
  /** Release date per hero name. */
  released: ReadonlyMap<string, string>;
}

export const ALL_ROLES: ReadonlySet<HeroRole> = new Set(HERO_ROLES);

/** Whether a hero was released within the chosen era. Unknown dates are kept. */
export function arrivedInEra(f: Filters, heroName: string): boolean {
  const since = ERAS.find((e) => e.id === f.era)?.since ?? null;
  if (since === null) return true;
  const date = f.released.get(heroName);
  if (date === undefined) return true;
  // ISO dates, so string comparison is date comparison.
  return date >= since;
}

/** Applies the filters to whichever ranking is on screen. */
export function visible<T>(f: Filters, items: readonly T[], heroOfItem: (item: T) => Hero | null): T[] {
  return items.filter((item) => {
    const hero = heroOfItem(item);
    const role = roleOf(hero?.role);
    return (role === null || f.roles.has(role)) && (hero === null || arrivedInEra(f, hero.name));
  });
}

/** Ranked combos, narrowed to the chosen roles and era like every other list. */
export function visibleCombos(f: Filters, combos: readonly ComboEntry[]): ComboEntry[] {
  return combos.filter((entry) => {
    const role = roleOf(entry.hero?.role);
    return (role === null || f.roles.has(role)) && arrivedInEra(f, entry.heroName);
  });
}

const byDesc = <T>(f: (x: T) => number) => (a: T, b: T) => {
  const x = f(a);
  const y = f(b);
  return y < x ? -1 : y > x ? 1 : 0;
};

/** Ultimates with a single-cast damage figure, highest first. */
export function rankUltimates(set: WeaponSet): { entries: UltimateEntry[]; withoutDamage: number } {
  const entries = set.ultimates
    .filter((u) => (u.damage ?? 0) > 0 && !u.unrankable)
    .sort(byDesc((u) => u.damage ?? 0))
    .map((ultimate, i) => ({ rank: i + 1, ultimate, hero: heroOf(set, ultimate.hero) }));
  const withoutDamage = set.ultimates.filter((u) => (u.damage ?? 0) <= 0 || u.unrankable).length;
  return { entries, withoutDamage };
}

/** Weapon healing only: an ultimate that heals is not competing with a primary fire. */
export function rankHealing(set: WeaponSet): HealingEntry[] {
  return set.healing
    .filter((h) => h.kind === "weapon")
    .map((source) => [source, healingPerSecond(source)] as const)
    .filter((pair): pair is readonly [HealingSpec, number] => pair[1] !== null)
    .sort(byDesc((pair) => pair[1]))
    .map(([source, hps], i) => ({ rank: i + 1, source, healingPerSecond: hps, hero: heroOf(set, source.hero) }));
}

export function releasedDates(heroes: readonly HeroWiki[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const h of heroes) if (h.releaseDate !== null) out.set(h.name, h.releaseDate);
  return out;
}

/**
 * What one weapon adds to an opening, at point-blank range before falloff: one trigger pull,
 * or one second for a beam, whose ticks are far too small to mean anything on their own.
 */
function contribution(spec: WeaponSpec): number {
  const perPellet = spec.damage.dpshot[0] ?? 0.0;
  const pellets = spec.pellets[0] ?? 1.0;
  const perShot = perPellet * pellets;
  if (!spec.type.includes("beam")) return perShot;
  const ticks = spec.tickRate ?? spec.fireRate ?? 1.0;
  return perShot * ticks;
}

/**
 * The most damage a hero can put on one target in a single opening: every ability once,
 * then a melee, then one shot of the hero's hardest-hitting weapon (Combo.stepsFor).
 */
export function comboSteps(hero: HeroWiki, weapons: readonly WeaponSpec[]): ComboStep[] {
  const steps: ComboStep[] = [];
  damagingAbilities(hero)
    .filter((a) => (a.damage ?? 0) > 0)
    .sort(byDesc((a) => a.damage ?? 0))
    .forEach((ability) =>
      steps.push({ name: ability.name ?? "", damage: ability.damage ?? 0, seconds: ability.castTime ?? 0, perSecond: false }),
    );

  const mine = weapons.filter((w) => w.hero === hero.name);
  const melee = mine.find((w) => w.name === "Quick Melee");
  if (melee) steps.push({ name: melee.name, damage: contribution(melee), seconds: melee.shotTime ?? 1.0, perSecond: false });

  // maxByOrNull: the first of equal maxima wins.
  let best: WeaponSpec | null = null;
  let bestValue = -Infinity;
  for (const w of mine) {
    if (w.name === "Quick Melee" || w.perk !== null) continue;
    const value = contribution(w);
    if (best === null || value > bestValue) {
      best = w;
      bestValue = value;
    }
  }
  if (best) {
    const beam = best.type.includes("beam");
    steps.push({ name: best.name, damage: bestValue, seconds: beam ? 1.0 : best.shotTime ?? 0.0, perSecond: beam });
  }
  return steps;
}

export function rankCombos(set: WeaponSet, heroes: readonly HeroWiki[]): ComboEntry[] {
  return heroes
    .map((hero) => ({ hero, steps: comboSteps(hero, set.weapons) }))
    .filter(({ steps }) => steps.length > 1)
    .map(({ hero, steps }) => ({ hero, steps, total: steps.reduce((s, x) => s + x.damage, 0) }))
    .sort(byDesc((x) => x.total))
    .map(({ hero, steps, total }, i) => ({
      rank: i + 1,
      hero: heroOf(set, hero.name),
      heroName: hero.name,
      total,
      seconds: steps.reduce((s, x) => s + x.seconds, 0),
      steps,
    }));
}

/**
 * One entry per hero, not per weapon: a hero's ranking is what their best gun can do.
 * `peaks` must be in dataset order, as Kotlin's awaitAll returned them.
 */
export function rankPeaks(set: WeaponSet, peaks: readonly DamagePeak[]): LeaderboardEntry[] {
  const groups = new Map<string, DamagePeak>();
  for (const peak of peaks) {
    const current = groups.get(peak.spec.hero);
    if (current === undefined || peak.dps > current.dps) groups.set(peak.spec.hero, peak);
  }
  return [...groups.values()]
    .sort(byDesc((p) => p.dps))
    .map((peak, i) => ({ rank: i + 1, peak, hero: heroOf(set, peak.spec.hero) }));
}

/** `trim` in LeaderboardScreen.kt: whole numbers without decimals, otherwise one. */
export function trimNumber(value: number, format: (v: number, d: number) => string): string {
  return Number.isInteger(value) ? String(value) : format(value, 1);
}
