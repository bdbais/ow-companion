// Port of sim/Duel.kt.
//
// One hero shooting another, with everything both have switched on. People do not ask "how
// much damage does this weapon do" but "can I kill this", and the honest answer has two halves:
// - the breakpoint: shots to kill if every one lands and nothing heals;
// - the race: whether the damage out-paces what is coming back. A tank being healed is a rate
//   against a rate, and a weapon that cannot beat it never kills however long you fire.

import type { WeaponSpec } from "../data/model";
import { shotsToKill, targetTotal, type Target } from "./breakpoints";
import { makeCrosshair, type Crosshair } from "./enemy";
import { MODIFIER_KEYS, Modifiers, type ModifierFlags } from "./modifiers";
import { Simulator } from "./simulator";
import type { WeaponModel } from "./weaponModel";

/** What a fight can end as. */
export const Verdict = {
  /** The damage beats the healing, and the target dies. */
  Kills: "Kills",
  /** Damage and healing are within a hair of each other; nothing decides. */
  Stalemate: "Stalemate",
  /** The healing wins. Firing longer will not change it. */
  Outhealed: "Outhealed",
} as const;
export type Verdict = (typeof Verdict)[keyof typeof Verdict];

export class DuelOutcome {
  constructor(
    /** Shots to kill with nothing healing, from Breakpoints. */
    readonly shotsToKill: number | null,
    readonly headshotsToKill: number | null,
    /** Damage a second the attacker actually lands, everything applied. */
    readonly damagePerSecond: number,
    /** Healing a second reaching the target. */
    readonly healingPerSecond: number,
    /** Seconds to kill against that healing; null when it never happens. */
    readonly secondsToKill: number | null,
    readonly verdict: Verdict,
  ) {}

  get netPerSecond(): number {
    return this.damagePerSecond - this.healingPerSecond;
  }

  /** How much more damage a second is needed to win; 0 when the fight is already won. */
  get shortfall(): number {
    return this.verdict === Verdict.Kills ? 0.0 : -this.netPerSecond;
  }
}

/**
 * Everything a duel needs from the defending side. Mitigation lives here because that is where
 * a reader looks for it: Fortify is something the target did, not the shooter.
 */
export interface Defender {
  readonly target: Target;
  readonly mitigation: Modifiers;
  /** Healing a second from anywhere - a support, a self-heal, lifesteal. Taken as given. */
  readonly healingPerSecond: number;
}

export function makeDefender(init: {
  target: Target;
  mitigation?: Modifiers;
  healingPerSecond?: number;
}): Defender {
  return {
    target: init.target,
    mitigation: init.mitigation ?? Modifiers.NONE,
    healingPerSecond: init.healingPerSecond ?? 0.0,
  };
}

/**
 * The margin inside which neither side is winning: a fight decided by a fifth of a point a
 * second is not decided at all.
 */
const STALEMATE = 1.0;

/** Beyond this the answer is "it does not", and a count would only look precise. */
const MAX_SHOTS = 60;

const pointBlank = (): Crosshair => makeCrosshair({ x: 0.0, z: 1.0, distance: 1.0 });

export function resolveDuel(
  weapon: WeaponSpec,
  model: WeaponModel,
  defender: Defender,
  attackerBuffs: Modifiers = Modifiers.NONE,
  crosshair: Crosshair = pointBlank(),
  simulator: Simulator = new Simulator(),
): DuelOutcome {
  // One bag: the simulator multiplies amplification and mitigation together, which is what
  // actually happens to a bullet.
  const combined = mergeModifiers(attackerBuffs, defender.mitigation);
  const train = simulator.simulateMean(model, crosshair, combined);

  const breakpoint = shotsToKill(weapon, defender.target, combined, model.basicDamage(crosshair.distance));

  const damage = train.dps;
  const healing = defender.healingPerSecond;
  const net = damage - healing;

  const verdict = net > STALEMATE ? Verdict.Kills : net < -STALEMATE ? Verdict.Outhealed : Verdict.Stalemate;

  const inRange = (n: number | null) => (n !== null && n >= 1 && n <= MAX_SHOTS ? n : null);

  return new DuelOutcome(
    inRange(breakpoint.body),
    inRange(breakpoint.head),
    damage,
    healing,
    verdict === Verdict.Kills ? targetTotal(defender.target) / net : null,
    verdict,
  );
}

/** A weapon offered as help, with what it brings to a fight already going badly. */
export interface Contributor {
  readonly weapon: WeaponSpec;
  readonly damagePerSecond: number;
  /** Whether this one alone closes the gap. */
  readonly enough: boolean;
}

/**
 * Who could turn this fight around, best first - ranked by damage against this target, since
 * a weapon that shreds a squishy can be the wrong answer against armour.
 */
export function helpFor(
  outcome: DuelOutcome,
  candidates: readonly (readonly [WeaponSpec, WeaponModel])[],
  defender: Defender,
  crosshair: Crosshair = pointBlank(),
  simulator: Simulator = new Simulator(),
  limit: number = 8,
): Contributor[] {
  const needed = outcome.shortfall;
  return candidates
    .map(([spec, model]): Contributor => {
      const dps = simulator.simulateMean(model, crosshair, defender.mitigation).dps;
      return { weapon: spec, damagePerSecond: dps, enough: dps >= needed };
    })
    .filter((c) => c.damagePerSecond > 0)
    .sort((a, b) => b.damagePerSecond - a.damagePerSecond)
    .slice(0, Math.max(limit, 0));
}

/** The least healing a second that would save this target - the mirror of `helpFor`. */
export function healingNeededToSurvive(outcome: DuelOutcome): number {
  return Math.max(outcome.damagePerSecond - outcome.healingPerSecond, 0.0);
}

/** Both sides' switches in one bag, since a bullet meets all of them at once. */
export function mergeModifiers(a: Modifiers, b: Modifiers): Modifiers {
  const merged = {} as ModifierFlags;
  for (const k of MODIFIER_KEYS) merged[k] = a[k] || b[k];
  return new Modifiers(merged);
}
