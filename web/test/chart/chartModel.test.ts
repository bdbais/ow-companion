// The chart's filters, sort orders and row geometry (ChartState.kt, ChartViewModel.kt,
// ChartRowView.kt), against the real dataset.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWeaponSet, type WeaponSpec } from "../../src/data/model";
import { Modifiers } from "../../src/sim/modifiers";
import { heroOf, weaponId } from "../../src/sim/model";
import {
  DEFAULT_SETTINGS,
  MIN_ROW_HEIGHT,
  PERK_ROW_HEIGHT,
  anyChargeScaled,
  categoriesOf,
  chartWidth,
  comparatorFor,
  fireModeOf,
  isOutOfRange,
  labelStep,
  roleOf,
  rowHeightOf,
  simInputsKey,
  timeToPx,
  visibleWeapons,
  type ChartRow,
  type PackedTrain,
} from "../../src/screens/chart/chartModel";

const data = path.resolve(__dirname, "../..", "public/data");
const set = parseWeaponSet(JSON.parse(readFileSync(path.join(data, "weapons.json"), "utf8")));
const find = (hero: string, name: string): WeaponSpec => {
  const spec = set.weapons.find((w) => w.hero === hero && w.name === name);
  if (!spec) throw new Error(`${hero} ${name} missing`);
  return spec;
};

const train = (over: Partial<PackedTrain> = {}): PackedTrain => ({
  dps: 0,
  dpsWithoutReload: 0,
  accuracy: 0,
  critAccuracy: 0,
  timeToKill: Infinity,
  height: 0,
  shots: new Float64Array(),
  ...over,
});
const row = (spec: WeaponSpec, t: Partial<PackedTrain>): ChartRow => ({ id: weaponId(spec), spec, hero: heroOf(set, spec.hero), train: train(t) });

describe("filters", () => {
  it("reads categories from the weapon type, a weapon can be in several", () => {
    expect(categoriesOf(find("Reaper", "Hellfire Shotguns"))).toEqual(new Set(["Shotgun", "Hitscan"]));
    expect(categoriesOf(find("Reaper", "Quick Melee")).has("Melee")).toBe(true);
  });

  it("treats an unlabelled weapon as primary", () => {
    expect(fireModeOf(find("Reaper", "Quick Melee"))).toBe("Primary");
    expect(set.weapons.some((w) => fireModeOf(w) === "Secondary")).toBe(true);
  });

  it("accepts both names for supports", () => {
    expect(roleOf("healer")).toBe("Support");
    expect(roleOf("Support")).toBe("Support");
    expect(roleOf("TANK")).toBe("Tank");
    expect(roleOf("mystery")).toBeNull();
    expect(roleOf(null)).toBeNull();
  });

  it("shows everything by default and narrows by role, type and fire mode", () => {
    expect(visibleWeapons(set, DEFAULT_SETTINGS)).toHaveLength(set.weapons.length);
    const tanks = visibleWeapons(set, { ...DEFAULT_SETTINGS, roles: new Set(["Tank"]) });
    expect(tanks.length).toBeGreaterThan(0);
    expect(tanks.every((w) => roleOf(heroOf(set, w.hero)?.role) !== "Damage")).toBe(true);
    const beams = visibleWeapons(set, { ...DEFAULT_SETTINGS, categories: new Set(["Beam"]) });
    expect(beams.every((w) => w.type.includes("beam"))).toBe(true);
    const secondary = visibleWeapons(set, { ...DEFAULT_SETTINGS, fireModes: new Set(["Secondary"]) });
    expect(secondary.every((w) => w.mousebutton === "M2")).toBe(true);
  });

  it("keeps filters and sort order out of what a simulated row depends on", () => {
    const base = simInputsKey(DEFAULT_SETTINGS);
    expect(simInputsKey({ ...DEFAULT_SETTINGS, roles: new Set(["Tank"]), sortOrder: "Hero" } as typeof DEFAULT_SETTINGS)).toBe(base);
    expect(simInputsKey({ ...DEFAULT_SETTINGS, distance: 6 })).not.toBe(base);
    expect(simInputsKey({ ...DEFAULT_SETTINGS, modifiers: Modifiers.NONE.copy({ armor: true }) })).not.toBe(base);
    expect(simInputsKey({ ...DEFAULT_SETTINGS, energy: 50 })).not.toBe(base);
  });
});

describe("sorting", () => {
  const a = find("Reaper", "Hellfire Shotguns");
  const b = find("Reaper", "Quick Melee");

  it("puts weapons that cannot crit last on crit accuracy", () => {
    const noCrit = set.weapons.find((w) => w.critFactor === 1.0);
    if (!noCrit) return;
    const rows = [row(noCrit, { critAccuracy: 0.9 }), row(a, { critAccuracy: 0 })].sort(comparatorFor("CritAccuracy"));
    expect(rows[0].spec).toBe(a);
  });

  it("sorts time to kill ascending with unreachable last", () => {
    const rows = [row(a, { timeToKill: Infinity }), row(b, { timeToKill: 2 })].sort(comparatorFor("TimeToKill"));
    expect(rows[0].spec).toBe(b);
  });

  it("sorts by hero then weapon name", () => {
    const rows = [row(b, {}), row(a, {})].sort(comparatorFor("Hero"));
    expect(rows.map((r) => r.spec.name)).toEqual(["Hellfire Shotguns", "Quick Melee"]);
  });

  it("is stable on ties, as Kotlin's sortedWith", () => {
    const rows = [row(b, { dps: 10 }), row(a, { dps: 10 })].sort(comparatorFor("Dps"));
    expect(rows[0].spec).toBe(b);
  });
});

describe("drawing", () => {
  it("matches ChartRowView's geometry", () => {
    expect(chartWidth(1)).toBe(16 + 17.5 * 60);
    expect(timeToPx(2, 0.5)).toBe(8 + 60);
    expect(labelStep(1)).toBe(1);
    expect(labelStep(0.6)).toBe(2);
    expect(labelStep(0.4)).toBe(5);
  });

  it("gives a perked weapon room for its third line", () => {
    const perked = set.weapons.find((w) => w.perk !== null);
    const plain = find("Reaper", "Hellfire Shotguns");
    if (perked) expect(rowHeightOf(row(perked, { height: 10 }))).toBe(PERK_ROW_HEIGHT);
    expect(rowHeightOf(row(plain, { height: 10 }))).toBe(MIN_ROW_HEIGHT);
    expect(rowHeightOf(row(plain, { height: 90 }))).toBe(90);
  });

  it("greys out a weapon past its range", () => {
    const melee = find("Reaper", "Quick Melee");
    expect(isOutOfRange(melee, 5)).toBe(melee.damage.maxRange !== null && melee.damage.maxRange < 5);
    expect(isOutOfRange(find("Reaper", "Hellfire Shotguns"), 5)).toBe(false);
  });

  it("shows the charge slider only when a charge-scaled weapon is on screen", () => {
    expect(anyChargeScaled([row(find("Reaper", "Hellfire Shotguns"), {})])).toBe(false);
    const zarya = set.weapons.find((w) => w.hero === "Zarya" && w.name === "Particle Cannon");
    if (zarya) expect(anyChargeScaled([row(zarya, {})])).toBe(true);
  });
});
