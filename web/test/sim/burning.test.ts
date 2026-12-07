// Port of BurningTest.kt: the two weapons built around setting a target alight, checked
// against the wiki's own damage-per-second figures. Point blank at the body, no spread luck.

import { describe, expect, it } from "vitest";
import { parseWeaponSpec, type WeaponSpec } from "../../src/data/model";
import { makeCrosshair } from "../../src/sim/enemy";
import { Modifiers } from "../../src/sim/modifiers";
import { Simulator } from "../../src/sim/simulator";
import { WeaponModel } from "../../src/sim/weaponModel";
import { assertNear } from "./helpers";

const simulator = new Simulator();
const pointBlank = makeCrosshair({ x: 0.0, z: 1.0, distance: 1.0 });

const dps = (spec: WeaponSpec, modifiers: Modifiers) =>
  simulator.simulateMean(new WeaponModel(spec), pointBlank, modifiers).dpsWithoutReload;

/** Mauga's chainguns: 4 a shot at 17.36 shots a second. */
const chaingun = (name: string, burningFactor: number | null = null, burnDps: number | null = null) =>
  parseWeaponSpec({
    name,
    hero: "Mauga",
    type: "hitscan",
    damage: { dpshot: [4.0] },
    fireRate: 17.36,
    ammo: 300.0,
    reloadTime: 2.0,
    critFactor: 2.0,
    burningFactor,
    burnDps,
  });

describe("BurningTest", () => {
  it("Gunny alone matches the wiki's 69 point 44", () => {
    assertNear(69.44, dps(chaingun("Incendiary Chaingun", null, 15.0), Modifiers.NONE), 0.5);
  });

  it("Gunny with its own burn matches the wiki's 84 point 44", () => {
    assertNear(84.44, dps(chaingun("Incendiary Chaingun", null, 15.0), new Modifiers({ burning: true })), 0.5);
  });

  it("Cha-Cha doubles on a burning target and leaves everything else alone", () => {
    const chacha = chaingun("Volatile Chaingun", 2.0);
    const cold = dps(chacha, Modifiers.NONE);
    const alight = dps(chacha, new Modifiers({ burning: true }));
    assertNear(2.0, alight / cold, 0.01);
  });

  it("Fan the Flames matches both figures the wiki gives", () => {
    const fan = parseWeaponSpec({
      name: "Fan the Flames",
      hero: "Anran",
      type: "beam",
      damage: { dpshot: [6.0] },
      pellets: [6.0],
      fireRate: 1.66667,
      ammo: 10.0,
      reloadTime: 1.5,
      critFactor: 1.0,
      burningFactor: 2.0,
      burnDps: 20.0,
    });
    // 36 a volley at 1.667 volleys a second.
    assertNear(60.0, dps(fan, Modifiers.NONE), 1.0);
    // 72 a volley, plus the burn it has lifted from 10 a second to 20.
    assertNear(140.0, dps(fan, new Modifiers({ burning: true })), 1.0);
  });

  it("a weapon that has nothing to do with fire is untouched", () => {
    const plain = chaingun("Plain");
    assertNear(dps(plain, Modifiers.NONE), dps(plain, new Modifiers({ burning: true })), 1e-9);
  });

  it("burning stacks with a damage buff rather than replacing it", () => {
    const chacha = chaingun("Volatile Chaingun", 2.0);
    const both = dps(chacha, new Modifiers({ burning: true, damageBoost: true }));
    const onlyBurning = dps(chacha, new Modifiers({ burning: true }));
    expect(both > onlyBurning * 1.25, "damage boost should still add its 30%").toBe(true);
  });

  // Report 3: both barrels at once, which is how he is actually played.
  it("both chainguns together match all three of the wiki's figures", () => {
    const both = parseWeaponSpec({
      name: "Both Chainguns",
      hero: "Mauga",
      type: "hitscan",
      damage: { dpshot: [8.0] },
      fireRate: 17.36,
      ammo: 300.0,
      ammoUsage: 2.0,
      reloadTime: 2.0,
      critFactor: 2.0,
      burningFactor: 1.5,
      burnDps: 15.0,
    });
    assertNear(138.88, dps(both, Modifiers.NONE), 1.0);
    // Only Cha-Cha crits on a lit target, so the pair gains half again, not double.
    assertNear(208.32, dps(both, new Modifiers({ burning: true })) - 15.0, 1.5);
    assertNear(223.32, dps(both, new Modifiers({ burning: true })), 1.5);
  });
});
