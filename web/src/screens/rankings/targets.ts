// The pickers the Shots and Duel tabs share.

import type { Hero, WeaponSet, WeaponSpec } from "../../data/model";
import { makeTarget, targetsFrom, type Target } from "../../sim/breakpoints";

/** `heroes.associateBy { it.name }.values`: first position, last value for a repeated name. */
export function heroesByName(set: WeaponSet): Hero[] {
  const map = new Map<string, Hero>();
  for (const hero of set.heroes) map.set(hero.name, hero);
  return [...map.values()];
}

/** The distinct health pools worth checking, commonest first, smallest total first. */
export function targetsOf(set: WeaponSet): Target[] {
  return targetsFrom(
    heroesByName(set).map((hero) =>
      makeTarget({ name: hero.name, health: hero.health ?? 0, armor: hero.armor ?? 0, shields: hero.shields ?? 0 }),
    ),
  );
}

/** Weapons someone actually duels with: the generated quick melee would fill half the list. */
export function attackersOf(set: WeaponSet): WeaponSpec[] {
  return set.weapons
    .filter((w) => w.name !== "Quick Melee")
    .map((w) => [w.hero + w.name, w] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([, w]) => w);
}

export const clampIndex = (index: number, length: number) => Math.min(Math.max(index, 0), Math.max(length - 1, 0));

// rememberSaveable: kept for a reload of the tab, not across visits.
export function readIndex(key: string): number {
  try {
    const v = Number(sessionStorage.getItem(key));
    return Number.isInteger(v) && v >= 0 ? v : 0;
  } catch {
    return 0;
  }
}
export function saveIndex(key: string, value: number): void {
  try {
    sessionStorage.setItem(key, String(value));
  } catch {
    // Not remembered, still applied.
  }
}
