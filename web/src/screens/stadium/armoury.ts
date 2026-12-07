// The arithmetic half of StadiumViewModel.kt (StadiumUiState and selectHero/toggleSelected),
// kept free of signals and the DOM so the tests can drive it.

import type { StadiumItem, WeaponSet, WeaponSpec } from "../../data/model";
import type { StadiumStats } from "../../sim/stadiumStats";

export const DEFAULT_HERO_COLOR = "#9aa4b2";
export const BUDGET_MIN = 1_000;
export const BUDGET_MAX = 30_000;
export const DEFAULT_BUDGET = 10_000;

/** The gun the damage figure is about: the hardest-hitting one, never the generic melee. */
export function heroWeapon(set: WeaponSet, hero: string): WeaponSpec | null {
  let best: WeaponSpec | null = null;
  for (const w of set.weapons) {
    if (w.hero !== hero || w.name === "Quick Melee") continue;
    if (best === null || (w.damage.dpshot[0] ?? 0) > (best.damage.dpshot[0] ?? 0)) best = w;
  }
  return best;
}

/** Every item in the Armory for this hero plus the general ones, cheapest first. */
export function heroItems(set: WeaponSet, hero: string): StadiumItem[] {
  return set.stadiumItems
    .filter((it) => it.hero === "All heroes" || it.hero === hero)
    .sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function categoriesOf(items: readonly StadiumItem[]): string[] {
  return [...new Set(items.map((i) => i.category).filter((c) => c.trim() !== ""))];
}

export function visibleItems(items: readonly StadiumItem[], category: string): StadiumItem[] {
  return items.filter((i) => category.trim() === "" || i.category === category);
}

export function chosenItems(items: readonly StadiumItem[], selected: ReadonlySet<string>): StadiumItem[] {
  return items.filter((i) => selected.has(i.name));
}

export function spentOn(items: readonly StadiumItem[], selected: ReadonlySet<string>): number {
  return chosenItems(items, selected).reduce((s, i) => s + (i.cost ?? 0), 0);
}

export function canAfford(item: StadiumItem, items: readonly StadiumItem[], selected: ReadonlySet<string>, budget: number): boolean {
  return selected.has(item.name) || spentOn(items, selected) + (item.cost ?? 0) <= budget;
}

/** A tap on an item: out if it was in, in if it can be paid for, otherwise nothing. */
export function toggle(name: string, items: readonly StadiumItem[], selected: ReadonlySet<string>, budget: number): Set<string> {
  const next = new Set(selected);
  if (next.has(name)) {
    next.delete(name);
    return next;
  }
  const item = items.find((i) => i.name === name);
  if (item && !canAfford(item, items, selected, budget)) return next;
  next.add(name);
  return next;
}

/** Only the percentage stats a build actually moved, as [string key, value]; zeroes are noise. */
export function percentStats(stats: StadiumStats): [string, number][] {
  const all: [string, number][] = [
    ["stat_weapon_power", stats.weaponPower],
    ["stat_attack_speed", stats.attackSpeed],
    ["stat_ability_power", stats.abilityPower],
    ["stat_cooldown", stats.cooldownReduction],
    ["stat_move_speed", stats.moveSpeed],
    ["stat_weapon_lifesteal", stats.weaponLifesteal],
    ["stat_ability_lifesteal", stats.abilityLifesteal],
    ["stat_max_ammo", stats.maxAmmo],
  ];
  return all.filter(([, v]) => v !== 0);
}

export function defaultBuildName(hero: string | null, savedForHero: number): string {
  return `${hero ?? ""} build ${savedForHero + 1}`;
}
