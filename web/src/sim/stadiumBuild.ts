// Port of sim/StadiumBuild.kt.

import type { StadiumItem, WeaponSpec } from "../data/model";
import { DamageOptimizer } from "./damageOptimizer";
import { Modifiers } from "./modifiers";
import { WeaponModel } from "./weaponModel";

export type { StadiumBuff, StadiumItem } from "../data/model";
export { parseStadiumBuff, parseStadiumItem } from "../data/model";

/** Whether any of this item's buffs change what the damage model computes. */
export function affectsDamage(item: StadiumItem): boolean {
  return item.buffs.some((b) => b.simulated !== null);
}

export function percentOf(item: StadiumItem, field: string): number {
  let sum = 0.0;
  for (const b of item.buffs) if (b.simulated === field) sum += b.value ?? 0.0;
  return sum;
}

/** One item in a proposed build, with what adding it was worth. */
export interface BuildStep {
  readonly item: StadiumItem;
  /** Damage per second after adding this item. */
  readonly dps: number;
  /** What this item added on its own, given everything picked before it. */
  readonly gain: number;
  readonly spent: number;
}

export interface StadiumBuild {
  readonly steps: readonly BuildStep[];
  readonly baseDps: number;
  readonly finalDps: number;
  readonly cost: number;
}

/** Stadium gives six item slots. */
export const DEFAULT_SLOTS = 6;

/**
 * Proposes a Stadium build rather than asking someone to assemble one: repeatedly take
 * whichever affordable item adds the most, and report what each was worth.
 *
 * Only Weapon Power and Attack Speed are considered, because they are the only buffs the
 * damage model computes. Survival and ability items are real and often better - they are
 * simply not what this ranks.
 */
export class StadiumOptimizer {
  static readonly DEFAULT_SLOTS = DEFAULT_SLOTS;

  constructor(private readonly optimizer: DamageOptimizer = new DamageOptimizer()) {}

  bestBuild(
    spec: WeaponSpec,
    items: readonly StadiumItem[],
    budget: number,
    slots: number = DEFAULT_SLOTS,
    modifiers: Modifiers = Modifiers.NONE,
  ): StadiumBuild {
    const candidates = items.filter((it) => affectsDamage(it) && (it.hero === "All heroes" || it.hero === spec.hero));

    const chosen: BuildStep[] = [];
    const remaining = [...candidates];
    let spent = 0.0;

    const baseDps = this.dpsWith(spec, [], modifiers);
    let currentDps = baseDps;

    for (let slot = 0; slot < slots; slot++) {
      // Chosen by gain per unit of cash, not gain alone: with a budget, the biggest single
      // upgrade is often the wrong buy.
      let best: { item: StadiumItem; dps: number } | null = null;
      let bestValue = 0.0;
      for (const item of remaining) {
        const cost = item.cost ?? 0.0;
        if (spent + cost > budget) continue;
        const dps = this.dpsWith(spec, [...chosen.map((s) => s.item), item], modifiers);
        const gain = dps - currentDps;
        if (gain <= 0) continue;
        const value = cost > 0 ? gain / cost : Number.MAX_VALUE;
        if (best === null || value > bestValue) {
          best = { item, dps };
          bestValue = value;
        }
      }
      if (best === null) continue;

      spent += best.item.cost ?? 0.0;
      chosen.push({ item: best.item, dps: best.dps, gain: best.dps - currentDps, spent });
      currentDps = best.dps;
      remaining.splice(remaining.indexOf(best.item), 1);
    }

    return { steps: chosen, baseDps, finalDps: currentDps, cost: spent };
  }

  /** Applies a set of items to the weapon and measures its best damage per second. */
  dpsWith(spec: WeaponSpec, items: readonly StadiumItem[], modifiers: Modifiers = Modifiers.NONE): number {
    let powerSum = 0.0;
    let speedSum = 0.0;
    for (const it of items) powerSum += percentOf(it, "weaponPower");
    for (const it of items) speedSum += percentOf(it, "attackSpeed");
    const weaponPower = 1 + powerSum / 100.0;
    const attackSpeed = 1 + speedSum / 100.0;

    const boosted: WeaponSpec = {
      ...spec,
      damage: {
        ...spec.damage,
        dpshot: spec.damage.dpshot.map((d) => d * weaponPower),
        chargeDamage: spec.damage.chargeDamage?.map((d) => d * weaponPower) ?? null,
        dpshotBall: spec.damage.dpshotBall !== null ? spec.damage.dpshotBall * weaponPower : null,
        dps: spec.damage.dps !== null ? spec.damage.dps * weaponPower : null,
      },
    };
    // Attack speed rides the same path as Kitsune Rush: it compresses the firing cycle rather
    // than scaling each hit.
    return this.optimizer.bestFor(new WeaponModel(boosted, attackSpeed), modifiers).dps;
  }
}
