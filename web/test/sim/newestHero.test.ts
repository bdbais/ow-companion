// Port of NewestHeroTest.kt: the season's newest hero's three weapons against the figures
// their wiki publishes. Point blank at the body, so the result is the deterministic best case.

import { describe, expect, it } from "vitest";
import { parseWeaponSpec, type WeaponSpec } from "../../src/data/model";
import { makeCrosshair } from "../../src/sim/enemy";
import { Modifiers } from "../../src/sim/modifiers";
import { Simulator } from "../../src/sim/simulator";
import { WeaponModel } from "../../src/sim/weaponModel";
import { assertNear } from "./helpers";

const simulator = new Simulator();
const pointBlank = makeCrosshair({ x: 0.0, z: 1.0, distance: 1.0 });

const train = (spec: WeaponSpec) => simulator.simulateMean(new WeaponModel(spec), pointBlank, Modifiers.NONE);

/** 12 a shot at 7.813 a second, 30 rounds, 1.5 s to reload. */
const pilotGun = parseWeaponSpec({
  name: "Portable Fusion Repeater",
  hero: "D.Mon",
  type: "hitscan",
  damage: { dpshot: [12.0, 3.6], falloff: [30.0, 40.0] },
  fireRate: 7.813,
  ammo: 30.0,
  reloadTime: 1.5,
  critFactor: 2.0,
});

/** 16 a shot at 8.9 a second, for the four seconds the mech's gun runs. */
const mechGun = parseWeaponSpec({
  name: "Fusion Repeater",
  hero: "D.Mon",
  type: "hitscan",
  damage: { dpshot: [16.0, 4.8], falloff: [30.0, 40.0] },
  fireRate: 8.9,
  ammo: 35.0,
  reloadTime: 0.288,
  critFactor: 2.0,
});

/** 65 a swing, alternating 0.72 s and 0.592 s: 0.656 s on average. */
const saber = parseWeaponSpec({
  name: "Plasma Saber",
  hero: "D.Mon",
  type: "melee",
  damage: { dpshot: [65.0], maxRange: 4.0 },
  fireRate: 1.5244,
  critFactor: 1.0,
});

describe("NewestHeroTest", () => {
  it("the pilot's gun matches the published 93 point 75 firing", () => {
    assertNear(93.75, train(pilotGun).dpsWithoutReload, 0.5);
  });

  it("and the published 67 point 42 once reloading counts", () => {
    assertNear(67.42, train(pilotGun).dps, 0.5);
  });

  it("the mech's gun matches the published 142 point 86", () => {
    assertNear(142.86, train(mechGun).dpsWithoutReload, 0.5);
  });

  it("the saber matches the published 99 point 09", () => {
    assertNear(99.09, train(saber).dpsWithoutReload, 0.5);
  });

  it("the saber cannot crit and the guns can", () => {
    expect(saber.critFactor).toBe(1.0);
    expect(pilotGun.critFactor).toBe(2.0);
    expect(mechGun.critFactor).toBe(2.0);
  });

  it("falloff takes both guns down to the game's floor", () => {
    const ratio = (s: WeaponSpec) => s.damage.dpshot[s.damage.dpshot.length - 1] / s.damage.dpshot[0];
    assertNear(0.3, ratio(pilotGun), 0.001);
    assertNear(0.3, ratio(mechGun), 0.001);
  });
});
