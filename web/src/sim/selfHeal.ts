// Port of sim/SelfHeal.kt.
//
// What a hero can put back into themselves, without anybody helping. Two shapes, because the
// game has two:
// - a rate (Roadhog breathes for a fixed amount a second);
// - a share of their own damage (Mauga's Cardiac Overdrive, Reaper's passive). These depend on
//   what the healer is shooting, so the app works them out from that hero's own weapon rather
//   than pretending a constant exists. The favourable reading is the right one: the question
//   is whether they can be killed *anyway*.
// Every figure is the wiki's `heal` field. Abilities that heal only allies are absent.

/** Healing a second while it is running. */
export interface PerSecond {
  readonly kind: "perSecond";
  readonly hero: string;
  readonly ability: string;
  readonly rate: number;
}

/** A fraction of the damage this hero is dealing, returned to them. */
export interface ShareOfOwnDamage {
  readonly kind: "shareOfOwnDamage";
  readonly hero: string;
  readonly ability: string;
  readonly share: number;
}

export type SelfHeal = PerSecond | ShareOfOwnDamage;

export function perSecond(hero: string, ability: string, rate: number): PerSecond {
  return { kind: "perSecond", hero, ability, rate };
}

export function shareOfOwnDamage(hero: string, ability: string, share: number): ShareOfOwnDamage {
  return { kind: "shareOfOwnDamage", hero, ability, share };
}

/**
 * Every self-heal the wiki states a figure for, by hero. Abilities with a duration and a
 * cooldown are listed at their full rate: this answers "can it survive while the ability is
 * up", which is when the fight is actually decided.
 */
export const ALL_SELF_HEALS: readonly SelfHeal[] = [
  // Flat rates, straight from the wiki's heal field.
  perSecond("Roadhog", "Take a Breather", 200.0),
  perSecond("Ramattra", "Nanite Repair", 100.0),
  perSecond("Bastion", "Self-Repair", 90.0),
  perSecond("Mei", "Cryo-Freeze", 62.5),
  perSecond("Junker Queen", "Rampage", 50.0),
  perSecond("Mei", "Skating Rink", 50.0),
  perSecond("Soldier: 76", "Biotic Field", 40.0),
  perSecond("Junker Queen", "Carnage", 33.3),
  perSecond("Moira", "Biotic Grasp Alt Fire", 30.0),

  // Proportional to what they are dealing.
  shareOfOwnDamage("Mauga", "Cardiac Overdrive", 1.0),
  shareOfOwnDamage("Hazard", "Anarchic Zeal", 0.4),
  shareOfOwnDamage("Reaper", "The Reaping", 0.3),
];

/** What this hero can do for themselves, best first (case-insensitive name match). */
export function selfHealsFor(hero: string): SelfHeal[] {
  const wanted = hero.toLowerCase();
  return ALL_SELF_HEALS.filter((h) => h.hero.toLowerCase() === wanted);
}

/**
 * The rate this works out to, given what the hero is capable of dealing.
 * @param ownDamagePerSecond that hero's own output; ignored by the flat rates.
 */
export function selfHealRate(heal: SelfHeal, ownDamagePerSecond: number): number {
  switch (heal.kind) {
    case "perSecond":
      return heal.rate;
    case "shareOfOwnDamage":
      return heal.share * ownDamagePerSecond;
  }
}
