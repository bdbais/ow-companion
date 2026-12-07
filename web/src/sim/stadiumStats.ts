// Port of sim/StadiumStats.kt.
//
// Adds up what a set of items does to a hero. Every buff is counted, not only the two the
// damage simulation can act on: the rest are the reason half the catalogue exists, and a build
// that only reported damage would quietly suggest health and cooldowns do not matter.

import type { Hero, StadiumItem } from "../data/model";

/** A hero's numbers with a set of Stadium items applied, the way the Armory shows them. */
export interface StadiumStats {
  readonly health: number;
  readonly shields: number;
  readonly armor: number;
  /** Percentage points added, e.g. 25.0 for +25%. */
  readonly weaponPower: number;
  readonly abilityPower: number;
  readonly attackSpeed: number;
  readonly cooldownReduction: number;
  readonly moveSpeed: number;
  readonly weaponLifesteal: number;
  readonly abilityLifesteal: number;
  readonly maxAmmo: number;
  readonly totalHitpoints: number;
}

/** Which abilities a chosen item touches, so a build says what it actually changes. */
export interface BoostedAbility {
  readonly ability: string;
  readonly items: StadiumItem[];
}

/** Kotlin `roundToInt` (half rounds up), which is also what Math.round does. */
const roundToInt = (v: number) => {
  if (Number.isNaN(v)) throw new Error("Cannot round NaN value.");
  return Math.round(v);
};

const normalise = (stat: string) => stat.toLowerCase().trim();

export function applyStadiumItems(hero: Hero | null, items: readonly StadiumItem[]): StadiumStats {
  let health = hero?.health ?? 0;
  let shields = hero?.shields ?? 0;
  let armor = hero?.armor ?? 0;
  const percentages = new Map<string, number>();

  for (const item of items) {
    for (const buff of item.buffs) {
      const stat = normalise(buff.stat);
      const value = buff.value;
      if (value === null) continue;
      if (stat === "health" && !buff.percent) health += value;
      else if (stat === "shields" && !buff.percent) shields += value;
      else if (stat === "armor" && !buff.percent) armor += value;
      else percentages.set(stat, (percentages.get(stat) ?? 0.0) + value);
    }
  }

  const h = roundToInt(health);
  const s = roundToInt(shields);
  const a = roundToInt(armor);
  return {
    health: h,
    shields: s,
    armor: a,
    weaponPower: percentages.get("weapon power") ?? 0.0,
    abilityPower: percentages.get("ability power") ?? 0.0,
    attackSpeed: percentages.get("attack speed") ?? 0.0,
    cooldownReduction: percentages.get("cooldown reduction") ?? 0.0,
    moveSpeed: percentages.get("move speed") ?? 0.0,
    weaponLifesteal: percentages.get("weapon lifesteal") ?? 0.0,
    abilityLifesteal: percentages.get("ability lifesteal") ?? 0.0,
    maxAmmo: percentages.get("max ammo") ?? 0.0,
    totalHitpoints: h + s + a,
  };
}

const WEAPON_BUFFS: ReadonlySet<string> = new Set(["weapon power", "attack speed", "weapon lifesteal", "max ammo"]);
const ABILITY_BUFFS: ReadonlySet<string> = new Set(["ability power", "ability lifesteal", "cooldown reduction"]);

/**
 * Which of the hero's abilities each item bears on. Attribution follows the buff, not the
 * item's shelf in the Armory: an Ability item that only grants health boosts no ability.
 * Hero-specific items naming their ability in the text are matched to it directly.
 */
export function boostedAbilities(hero: Hero | null, items: readonly StadiumItem[]): BoostedAbility[] {
  const abilities = hero?.abilities ?? [];
  if (abilities.length === 0) return [];

  const byAbility = new Map<string, StadiumItem[]>();
  for (const item of items) {
    const description = item.description.toLowerCase();
    const name = item.name.toLowerCase();
    const named = abilities.filter((ability) => {
      const a = ability.toLowerCase();
      return description.includes(a) || name.includes(a);
    });
    const stats = new Set(item.buffs.map((b) => normalise(b.stat)));
    const anyIn = (set: ReadonlySet<string>) => [...stats].some((s) => set.has(s));
    let targets: string[];
    if (named.length > 0) targets = named;
    // The weapon is the hero's first listed ability.
    else if (anyIn(WEAPON_BUFFS)) targets = abilities.slice(0, 1);
    else if (anyIn(ABILITY_BUFFS)) targets = abilities.slice(1);
    else targets = [];
    for (const t of targets) {
      const list = byAbility.get(t);
      if (list) list.push(item);
      else byAbility.set(t, [item]);
    }
  }
  return [...byAbility.entries()].map(([ability, list]) => ({ ability, items: list }));
}
