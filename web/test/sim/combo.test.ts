// The burst combo: abilities hardest first, then melee, then one shot (or one second of a beam).

import { describe, expect, it } from "vitest";
import { comboSteps, contribution } from "../../src/sim/combo";
import { hero, shippedWeapons, shippedWiki, weapon } from "../wiki/fixtures";

const ability = (name: string, damage: number | null, castTime: number | null = null) => ({
  name,
  description: "",
  icon: null,
  damage,
  cooldown: null,
  castTime,
  damageLines: [],
  damageUncertain: false,
});

describe("comboSteps", () => {
  it("is every ability once, then melee, then the hardest-hitting gun - Roadhog's 240", () => {
    const hog = hero({ name: "Hog", abilities: [ability("Chain Hook", 30, 0.5), ability("Take a Breather", null)] });
    const weapons = [
      weapon({ name: "Quick Melee", hero: "Hog", type: "melee", damage: { dpshot: [40] }, shotTime: 1 }),
      weapon({ name: "Scrap Gun", hero: "Hog", type: "hitscan shotgun", damage: { dpshot: [6.8] }, pellets: [25], shotTime: 1 }),
      weapon({ name: "Scrap Gun Alt", hero: "Hog", type: "projectile", damage: { dpshot: [50] } }),
      weapon({ name: "Other", hero: "Somebody", type: "hitscan", damage: { dpshot: [999] } }),
    ];
    const steps = comboSteps(hog, weapons);
    expect(steps.map((s) => s.name)).toEqual(["Chain Hook", "Quick Melee", "Scrap Gun"]);
    expect(steps.reduce((t, s) => t + s.damage, 0)).toBeCloseTo(240, 6);
    expect(steps.reduce((t, s) => t + s.seconds, 0)).toBeCloseTo(2.5, 6);
  });

  it("counts a beam as a second of fire, and says so", () => {
    const moira = hero({ name: "M" });
    const beam = weapon({ name: "Drain", hero: "M", type: "beam", damage: { dpshot: [3] }, tickRate: 20 });
    expect(contribution(beam)).toBe(60);
    const [step] = comboSteps(moira, [beam]);
    expect(step).toEqual({ name: "Drain", damage: 60, seconds: 1, perSecond: true });
  });

  it("ignores a gun that only exists with a perk", () => {
    const h = hero({ name: "P" });
    const steps = comboSteps(h, [
      weapon({ name: "Plain", hero: "P", type: "hitscan", damage: { dpshot: [50] } }),
      weapon({ name: "Perked", hero: "P", type: "hitscan", damage: { dpshot: [90] }, perk: "Bigger" }),
    ]);
    expect(steps.map((s) => s.name)).toEqual(["Plain"]);
  });

  it("gives every shipped hero with guns a combo of real numbers", () => {
    const weapons = shippedWeapons().weapons;
    for (const h of shippedWiki().heroes) {
      for (const step of comboSteps(h, weapons)) {
        expect(Number.isFinite(step.damage), `${h.name} ${step.name}`).toBe(true);
        expect(step.damage).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("builds Roadhog's opening: abilities, then melee, then the hardest shot", () => {
    const hog = shippedWiki().heroes.find((h) => h.name === "Roadhog")!;
    const steps = comboSteps(hog, shippedWeapons().weapons);
    const melee = steps.findIndex((s) => s.name === "Quick Melee");
    expect(melee).toBeGreaterThan(0);
    expect(steps[melee + 1]?.name).toBe("Scrap Gun");
    console.log(steps.map((s) => `${s.name} ${s.damage}`).join(" + "));
  });

  it("counts a beam as one second of fire", () => {
    const moira = shippedWiki().heroes.find((h) => h.name === "Moira");
    if (!moira) return;
    const last = comboSteps(moira, shippedWeapons().weapons).at(-1)!;
    if (last.perSecond) expect(last.seconds).toBe(1);
  });
});
