// Port of DuelTest.kt: Reinhardt under Nano Boost swinging at a Mauga who is healing himself.

import { describe, expect, it } from "vitest";
import { parseWeaponSpec, type WeaponSpec } from "../../src/data/model";
import { makeTarget } from "../../src/sim/breakpoints";
import { Verdict, helpFor, makeDefender, resolveDuel, type Defender } from "../../src/sim/duel";
import { Modifiers } from "../../src/sim/modifiers";
import { WeaponModel } from "../../src/sim/weaponModel";

const hammer = parseWeaponSpec({
  name: "Rocket Hammer",
  hero: "Reinhardt",
  type: "melee",
  damage: { dpshot: [85.0], maxRange: 4.0 },
  fireRate: 0.9,
  critFactor: 1.0,
});

const mauga = makeDefender({ target: makeTarget({ name: "Mauga", health: 350, armor: 500 }) });

const resolve = (weapon: WeaponSpec = hammer, defender: Defender = mauga, buffs: Modifiers = Modifiers.NONE) =>
  resolveDuel(weapon, new WeaponModel(weapon), defender, buffs);

describe("DuelTest", () => {
  it("with nothing healing the fight is a breakpoint", () => {
    const outcome = resolve();
    expect(outcome.verdict).toBe(Verdict.Kills);
    expect(outcome.shotsToKill, "a hammer should kill eventually").not.toBeNull();
    expect(outcome.secondsToKill).not.toBeNull();
  });

  it("nano boost shortens the fight", () => {
    const plain = resolve().secondsToKill!;
    const nanoed = resolve(hammer, mauga, new Modifiers({ nanoboostOffence: true })).secondsToKill!;
    expect(nanoed < plain, `Nano should make it quicker, was ${plain} then ${nanoed}`).toBe(true);
  });

  it("healing that beats the damage means it never dies", () => {
    const outcome = resolve(hammer, { ...mauga, healingPerSecond: 400.0 });
    expect(outcome.verdict).toBe(Verdict.Outhealed);
    expect(outcome.secondsToKill, "an unwinnable fight has no time to kill").toBeNull();
    expect(outcome.shortfall > 0, "it should say how much more is needed").toBe(true);
  });

  it("the breakpoint survives even when the fight is unwinnable", () => {
    const outcome = resolve(hammer, { ...mauga, healingPerSecond: 400.0 });
    expect(outcome.shotsToKill).not.toBeNull();
  });

  it("a fight decided by nothing is called a stalemate rather than a slow win", () => {
    const damage = resolve().damagePerSecond;
    const outcome = resolve(hammer, { ...mauga, healingPerSecond: damage });
    expect(outcome.verdict).toBe(Verdict.Stalemate);
    expect(outcome.secondsToKill).toBeNull();
  });

  it("mitigation on the target lengthens the fight", () => {
    const open = resolve().secondsToKill!;
    const blocked = resolve(hammer, { ...mauga, mitigation: new Modifiers({ cardiacOverdrive: true }) }).secondsToKill!;
    expect(blocked > open, `40% off the damage should show, was ${open} then ${blocked}`).toBe(true);
  });

  it("help is ranked by what it does to this target, and says whether it is enough", () => {
    const losing = resolve(hammer, { ...mauga, healingPerSecond: 300.0 });
    const small = parseWeaponSpec({
      name: "Peashooter",
      hero: "Test",
      type: "hitscan",
      damage: { dpshot: [5.0] },
      fireRate: 2.0,
    });
    const big = parseWeaponSpec({
      name: "Cannon",
      hero: "Test",
      type: "hitscan",
      damage: { dpshot: [120.0] },
      fireRate: 4.0,
    });
    const help = helpFor(
      losing,
      [
        [small, new WeaponModel(small)],
        [big, new WeaponModel(big)],
      ],
      { ...mauga, healingPerSecond: 300.0 },
    );
    expect(help[0].weapon.name).toBe("Cannon");
    expect(help[0].enough, "the big one closes a 300 hps gap").toBe(true);
    expect(!help[help.length - 1].enough, "the small one does not").toBe(true);
  });
});
