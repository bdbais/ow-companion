// Port of SelfHealTest.kt.

import { describe, expect, it } from "vitest";
import { parseWeaponSpec } from "../../src/data/model";
import { makeTarget } from "../../src/sim/breakpoints";
import { Verdict, makeDefender, resolveDuel } from "../../src/sim/duel";
import { ALL_SELF_HEALS, selfHealRate, selfHealsFor } from "../../src/sim/selfHeal";
import { WeaponModel } from "../../src/sim/weaponModel";
import { assertNear } from "./helpers";

describe("SelfHealTest", () => {
  it("a flat rate ignores what the hero is dealing", () => {
    const breather = selfHealsFor("Roadhog")[0];
    assertNear(200.0, selfHealRate(breather, 0.0), 1e-9);
    assertNear(200.0, selfHealRate(breather, 400.0), 1e-9);
  });

  it("a share scales with what the hero is dealing", () => {
    const overdrive = selfHealsFor("Mauga")[0];
    expect(overdrive.kind).toBe("shareOfOwnDamage");
    // Cardiac Overdrive returns all of it, so his own output is his healing.
    assertNear(139.0, selfHealRate(overdrive, 139.0), 1e-9);
    assertNear(0.0, selfHealRate(overdrive, 0.0), 1e-9);
  });

  it("Reaper gets a third of his back", () => {
    const reaping = selfHealsFor("Reaper")[0];
    assertNear(60.0, selfHealRate(reaping, 200.0), 1e-9);
  });

  it("a hero with nothing of their own gets an empty list", () => {
    expect(selfHealsFor("Widowmaker")).toEqual([]);
  });

  it("every entry names a real hero and a positive figure", () => {
    for (const heal of ALL_SELF_HEALS) {
      expect(heal.hero.trim().length > 0, `${heal.hero} has no name`).toBe(true);
      expect(heal.ability.trim().length > 0, `${heal.ability} has no name`).toBe(true);
      expect(selfHealRate(heal, 100.0) > 0.0, `${heal.hero} ${heal.ability} heals nothing`).toBe(true);
    }
  });

  it("a Mauga healing himself survives what kills him otherwise", () => {
    const hammer = parseWeaponSpec({
      name: "Rocket Hammer",
      hero: "Reinhardt",
      type: "melee",
      damage: { dpshot: [85.0], maxRange: 4.0 },
      fireRate: 0.9,
      critFactor: 1.0,
    });
    const mauga = makeTarget({ name: "Mauga", health: 350, armor: 500 });

    const open = resolveDuel(hammer, new WeaponModel(hammer), makeDefender({ target: mauga }));
    expect(open.verdict).toBe(Verdict.Kills);

    // Cardiac Overdrive returns everything he deals, and his chainguns deal a lot.
    const overdrive = selfHealsFor("Mauga")[0];
    const healing = selfHealRate(overdrive, 138.88);
    const healed = resolveDuel(
      hammer,
      new WeaponModel(hammer),
      makeDefender({ target: mauga, healingPerSecond: healing }),
    );
    expect(healed.verdict).toBe(Verdict.Outhealed);
    expect(healed.shortfall > 0, "it should say how much more is needed").toBe(true);
  });
});
