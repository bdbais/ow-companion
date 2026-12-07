// Port of BreakpointsTest.kt (the arithmetic the "Shots to kill" section rests on), plus the
// section's own rules: one column per pool, no generic melee, nothing beyond thirty shots.

import { describe, expect, it } from "vitest";
import { makeTarget, shotsToKill, targetsFrom, targetTotal } from "../../src/sim/breakpoints";
import { Modifiers } from "../../src/sim/modifiers";
import { heroBreakpoints, rosterPools } from "../../src/screens/wiki/HeroBreakpoints";
import { shippedWeapons, shippedWiki, weapon as spec } from "./fixtures";
import { assertNear } from "../sim/helpers";

const weapon = (damage: number, pellets = 1, crit: number | null = 2.0, type = "hitscan") =>
  spec({ hero: "Test", name: "Test", type, damage: { dpshot: [damage] }, pellets: [pellets], critFactor: crit });

const squishy = makeTarget({ name: "250", health: 250 });

describe("Breakpoints", () => {
  it("a whole number of shots, rounded up", () => {
    expect(shotsToKill(weapon(60), squishy).body).toBe(5);
    expect(shotsToKill(weapon(50), squishy).body).toBe(5);
  });

  it("the head is worth aiming at only when it removes a shot", () => {
    const saves = shotsToKill(weapon(120), squishy);
    expect(saves.body).toBe(3);
    expect(saves.head).toBe(2);
    expect(saves.headSaves).toBe(true);
    const pointless = shotsToKill(weapon(250), squishy);
    expect(pointless.body).toBe(1);
    expect(pointless.head).toBe(1);
    expect(pointless.headSaves).toBe(false);
  });

  it("a weapon that cannot crit reports no head count at all", () => {
    const result = shotsToKill(weapon(60, 1, null), squishy);
    expect(result.head).toBeNull();
    expect(result.headSaves).toBe(false);
  });

  it("armour costs a shotgun far more than a sniper", () => {
    const armoured = makeTarget({ name: "armoured", health: 250, armor: 100 });
    const sniper = shotsToKill(weapon(120), armoured);
    const shotgun = shotsToKill(weapon(10, 12), armoured);
    expect(shotsToKill(weapon(120), squishy).body).toBe(shotsToKill(weapon(10, 12), squishy).body);
    expect(shotgun.body).toBeGreaterThan(sniper.body);
    expect(shotgun.perBodyShot).toBeLessThan(sniper.perBodyShot);
  });

  it("shields are spent before armour, and take damage plainly", () => {
    const shielded = makeTarget({ name: "shielded", health: 250, shields: 100 });
    assertNear(350, shotsToKill(weapon(350), shielded).perBodyShot, 0.001);
    const armoured = makeTarget({ name: "armoured", health: 250, armor: 100 });
    expect(shotsToKill(weapon(350), armoured).perBodyShot).toBeLessThan(350);
  });

  it("a buff can cross a threshold, which is the whole point", () => {
    expect(shotsToKill(weapon(100), squishy).body).toBe(3);
    expect(shotsToKill(weapon(100), squishy, new Modifiers({ damageBoost: true })).body).toBe(2);
  });

  it("every distinct pool is offered once, smallest first", () => {
    const targets = targetsFrom([
      makeTarget({ name: "Ana", health: 250 }),
      makeTarget({ name: "Ashe", health: 250 }),
      makeTarget({ name: "Reinhardt", health: 300, armor: 300 }),
      makeTarget({ name: "Nobody", health: 0 }),
    ]);
    expect(targets).toHaveLength(2);
    expect(targetTotal(targets[0])).toBe(250);
    expect(targetTotal(targets[1])).toBe(600);
  });
});

describe("the hero page's table", () => {
  const roster = shippedWiki().heroes;
  const weapons = shippedWeapons().weapons;
  const pools = rosterPools(roster);

  it("has fewer columns than heroes, and never the generic melee", () => {
    expect(pools.length).toBeGreaterThan(3);
    expect(pools.length).toBeLessThan(roster.length);
    const ana = heroBreakpoints("Ana", pools, weapons);
    expect(ana.length).toBeGreaterThan(0);
    expect(ana.some((w) => w.weapon.name === "Quick Melee")).toBe(false);
  });

  it("only shows counts a player could act on: one to thirty", () => {
    for (const h of roster) {
      for (const row of heroBreakpoints(h.name, pools, weapons)) {
        expect(row.counts.length).toBeGreaterThan(0);
        for (const { result } of row.counts) {
          expect(result.body).toBeGreaterThanOrEqual(1);
          expect(result.body).toBeLessThanOrEqual(30);
        }
      }
    }
  });
});
