// Port of sim/Model.kt. The data shapes live in data/model.ts (they are what weapons.json
// decodes into); this module adds the behaviour the Kotlin data classes carried.

import {
  WeaponBehavior,
  type HealingSpec,
  type Hero,
  type WeaponSet,
  type WeaponSpec,
} from "../data/model";

export {
  WeaponBehavior,
  parseWeaponSet,
  parseWeaponSpec,
  parseDamageSpec,
  parseSpreadSpec,
} from "../data/model";
export type {
  BurstSpec,
  DamageSpec,
  DatasetMeta,
  HealingSpec,
  Hero,
  SpreadSpec,
  UltimateSpec,
  WeaponSet,
  WeaponSpec,
  WeaponSpecInput,
} from "../data/model";

/** Which weapons respond to the charge control. */
export function isChargeScaled(behavior: WeaponBehavior): boolean {
  return (
    behavior === WeaponBehavior.ParticleCannon ||
    behavior === WeaponBehavior.PhotonProjector ||
    behavior === WeaponBehavior.ChargeScaled
  );
}

/** Healing per second including reload, or null when there is not enough to say. */
export function healingPerSecond(h: HealingSpec): number | null {
  if (h.healPerSecond !== null) return h.healPerSecond;
  const perShot = h.healPerShot;
  if (perShot === null) return null;
  const rate = h.fireRate;
  if (rate === null) return null;
  if (rate <= 0) return null;
  const cycle = 1.0 / rate + reloadAmortised(h);
  return cycle > 0 ? perShot / cycle : null;
}

function reloadAmortised(h: HealingSpec): number {
  const reload = h.reloadTime;
  if (reload === null) return 0.0;
  const magazine = h.ammo;
  if (magazine === null) return 0.0;
  return magazine > 0 ? reload / magazine : 0.0;
}

const heroIndex = new WeakMap<WeaponSet, Map<string, Hero>>();

/** Hero by display name (`associateBy`: a duplicated name resolves to the last one). */
export function heroOf(set: WeaponSet, name: string): Hero | null {
  let index = heroIndex.get(set);
  if (!index) {
    index = new Map(set.heroes.map((h) => [h.name, h] as const));
    heroIndex.set(set, index);
  }
  return index.get(name) ?? null;
}

/**
 * Unique across the whole set. The hero has to be part of it: every hero carries a weapon
 * called "Quick Melee", so the name alone is not an identity.
 */
export function weaponId(spec: Pick<WeaponSpec, "hero" | "name" | "mousebutton">): string {
  let id = `${spec.hero}|${spec.name}`;
  if (spec.mousebutton !== null && spec.mousebutton !== undefined) id += ` (${spec.mousebutton})`;
  return id;
}
