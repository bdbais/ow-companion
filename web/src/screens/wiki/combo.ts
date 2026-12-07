// Port of Combo.kt.
//
// The most damage a hero can put on one target in a single opening: every ability once, then
// a melee, then one shot of the hero's hardest-hitting weapon. Computed rather than copied -
// the wiki only ever describes combos in prose. The total and the time are facts; whether it
// kills is not, so it never claims a kill.

import { damagingAbilities, type HeroWiki, type WeaponSpec } from "../../data/model";

/** One thing you press, and what it is worth. */
export interface ComboStep {
  name: string;
  damage: number;
  /** Seconds this step takes before the next one can start. */
  seconds: number;
  /** True when the figure is a second of sustained fire rather than one trigger pull. */
  perSecond: boolean;
}

/** Abilities first, because they are what opens a fight, then melee, then the shot. */
export function comboSteps(hero: HeroWiki, weapons: readonly WeaponSpec[]): ComboStep[] {
  const steps: ComboStep[] = [];

  damagingAbilities(hero)
    .filter((a) => (a.damage ?? 0) > 0)
    // Stable, like sortedByDescending.
    .sort((a, b) => (b.damage ?? 0) - (a.damage ?? 0))
    .forEach((ability) =>
      steps.push({ name: ability.name ?? "", damage: ability.damage ?? 0, seconds: ability.castTime ?? 0, perSecond: false }),
    );

  const mine = weapons.filter((w) => w.hero === hero.name);
  const melee = mine.find((w) => w.name === "Quick Melee");
  if (melee) {
    steps.push({ name: melee.name, damage: contribution(melee), seconds: melee.shotTime ?? 1.0, perSecond: false });
  }

  // One shot of whichever gun hits hardest - not a burst. A beam contributes a second of fire,
  // and says so. A perked gun is not the one every player of this hero starts with.
  let best: WeaponSpec | null = null;
  for (const w of mine) {
    if (w.name === "Quick Melee" || w.perk !== null) continue;
    // maxByOrNull keeps the first of equals.
    if (best === null || contribution(w) > contribution(best)) best = w;
  }
  if (best) {
    const beam = best.type.includes("beam");
    steps.push({
      name: best.name,
      damage: contribution(best),
      seconds: beam ? 1.0 : best.shotTime ?? 0.0,
      perSecond: beam,
    });
  }

  return steps;
}

/** What one weapon adds to an opening, at point-blank range before falloff. */
export function contribution(spec: WeaponSpec): number {
  const perPellet = spec.damage.dpshot[0] ?? 0.0;
  const pellets = spec.pellets[0] ?? 1.0;
  const perShot = perPellet * pellets;
  if (!spec.type.includes("beam")) return perShot;
  const ticks = spec.tickRate ?? spec.fireRate ?? 1.0;
  return perShot * ticks;
}
