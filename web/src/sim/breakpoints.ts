// Port of sim/Breakpoints.kt.
//
// How many shots it takes - the question a ranking of damage per second cannot answer. What
// decides a duel is whether a hero dies to two shots or three: a whole number that does not
// move with aim. Everything here is arithmetic on one shot landing; missing is the player's
// business.

import type { WeaponSpec } from "../data/model";
import { Modifiers } from "./modifiers";

const INT_MAX = 2147483647;

/** A target's three pools, in the order damage eats them. */
export interface Target {
  readonly name: string;
  readonly health: number;
  readonly armor: number;
  readonly shields: number;
}

export function makeTarget(init: { name: string; health: number; armor?: number; shields?: number }): Target {
  return { name: init.name, health: init.health, armor: init.armor ?? 0, shields: init.shields ?? 0 };
}

export function targetTotal(target: Target): number {
  return target.health + target.armor + target.shields;
}

export interface BreakpointResult {
  /** Shots to kill with every pellet on the body. */
  readonly body: number;
  /** Shots to kill with every pellet on the head, or null when it cannot crit. */
  readonly head: number | null;
  /** Damage one body shot actually does to this target, armour included. */
  readonly perBodyShot: number;
  readonly perHeadShot: number | null;
  /** Whether aiming at the head removes a shot, which is the only reason it matters. */
  readonly headSaves: boolean;
}

function result(body: number, head: number | null, perBodyShot: number, perHeadShot: number | null): BreakpointResult {
  return { body, head, perBodyShot, perHeadShot, headSaves: head !== null && head < body };
}

/**
 * Shots to kill, one weapon against one target.
 *
 * Armour applies per instance of damage - per pellet, not per trigger pull - which is why a
 * shotgun suffers against it and a sniper does not. Shields take damage plainly, so they are
 * spent before the armour is reached.
 *
 * @param atRange damage per pellet at the range being asked about; null means the first
 *   `dpshot` value.
 */
export function shotsToKill(
  weapon: WeaponSpec,
  target: Target,
  modifiers: Modifiers = Modifiers.NONE,
  atRange: number | null = null,
): BreakpointResult {
  const pellets = Math.max(toInt(weapon.pellets[0] ?? 1.0), 1);
  const perPellet = atRange ?? weapon.damage.dpshot[0] ?? null;
  if (perPellet === null) return result(0, null, 0.0, null);
  if (perPellet <= 0.0) return result(0, null, 0.0, null);

  // A beam is mitigated differently, and the buffs use their own multiplier for it.
  const beam = weapon.type.toLowerCase().includes("beam");
  const boosted = perPellet * (beam ? modifiers.factorMeleeBeam : modifiers.factor);
  const crit = weapon.critFactor !== null && weapon.critFactor > 1.0 ? weapon.critFactor : null;

  const body = damagePerShot(boosted, pellets, target, beam);
  const head = crit !== null ? damagePerShot(boosted * crit, pellets, target, beam) : null;

  return result(shots(target, body), head !== null ? shots(target, head) : null, body, head);
}

const ARMORED = new Modifiers({ armor: true });

/**
 * What one trigger pull removes. The pools are walked in order per pellet because armour only
 * mitigates what actually reaches it: a pellet landing while shields are up is not reduced.
 */
function damagePerShot(perPellet: number, pellets: number, target: Target, isBeam: boolean): number {
  let shields = target.shields;
  let armor = target.armor;
  let dealt = 0.0;

  for (let i = 0; i < pellets; i++) {
    let remaining = perPellet;
    if (shields > 0) {
      const taken = Math.min(shields, remaining);
      shields -= taken;
      remaining -= taken;
      dealt += taken;
    }
    if (remaining > 0 && armor > 0) {
      // Mitigation first, then see how much of the pool it covers.
      const mitigated = ARMORED.applyArmor(remaining, isBeam);
      const taken = Math.min(armor, mitigated);
      armor -= taken;
      // What is left of the pellet carries on at full strength.
      remaining = mitigated > taken ? remaining * (1 - taken / mitigated) : 0.0;
      dealt += taken;
    }
    dealt += remaining;
  }
  return dealt;
}

function shots(target: Target, perShot: number): number {
  return perShot <= 0.0 ? INT_MAX : toInt(Math.ceil(targetTotal(target) / perShot));
}

function toInt(v: number): number {
  if (Number.isNaN(v)) return 0;
  if (v >= INT_MAX) return INT_MAX;
  if (v <= -2147483648) return -2147483648;
  return Math.trunc(v);
}

/** The distinct pools worth checking a weapon against, commonest first. */
export function targetsFrom(heroes: readonly Target[]): Target[] {
  const groups = new Map<string, Target[]>();
  for (const t of heroes) {
    if (targetTotal(t) <= 0) continue;
    const key = `${t.health}|${t.armor}|${t.shields}`;
    const group = groups.get(key);
    if (group) group.push(t);
    else groups.set(key, [t]);
  }
  const picked = [...groups.values()].map((group) => {
    let best = group[0];
    for (const t of group) if (t.name.length < best.name.length) best = t;
    return best;
  });
  return picked.sort((a, b) => targetTotal(a) - targetTotal(b));
}
