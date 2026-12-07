// Sanity check of the numbers the chart shows at its default settings, computed the way
// ChartViewModel does (Crosshair(0, 1, 5), no modifiers, charge 0, maxTrials 32), against an
// independent call into the engine with those same arguments.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWeaponSet } from "../../src/data/model";
import { makeCrosshair } from "../../src/sim/enemy";
import { weaponId } from "../../src/sim/model";
import { Modifiers } from "../../src/sim/modifiers";
import { Simulator } from "../../src/sim/simulator";
import { WeaponModel } from "../../src/sim/weaponModel";
import {
  DEFAULT_SETTINGS,
  ModelCache,
  comparatorFor,
  flagsOf,
  simulateRow,
  visibleWeapons,
  type ChartRow,
} from "../../src/screens/chart/chartModel";
import { heroOf } from "../../src/sim/model";

const data = path.resolve(__dirname, "../..", "public/data");
const set = parseWeaponSet(JSON.parse(readFileSync(path.join(data, "weapons.json"), "utf8")));

const job = {
  distance: DEFAULT_SETTINGS.distance,
  aimX: DEFAULT_SETTINGS.aimX,
  aimZ: DEFAULT_SETTINGS.aimZ,
  flags: flagsOf(DEFAULT_SETTINGS.modifiers),
  energy: DEFAULT_SETTINGS.energy,
};

describe("chart at default settings", () => {
  const simulator = new Simulator();
  const models = new ModelCache();

  it("matches the engine called with the ViewModel's arguments", () => {
    const names = ["Soldier: 76|Heavy Pulse Rifle (M1)", "Reaper|Hellfire Shotguns (M1)", "Cassidy|Peacekeeper (M1)", "Zarya|Particle Cannon (M1)"];
    for (const name of names) {
      const spec = set.weapons.find((w) => weaponId(w) === name);
      expect(spec, name).toBeDefined();
      if (!spec) continue;
      const shown = simulateRow(simulator, models, spec, job).dps;
      const direct = new Simulator().simulateMean(
        new WeaponModel(spec, 1.0, 0.0),
        makeCrosshair({ x: 0, z: 1, distance: 5 }),
        Modifiers.NONE,
        { maxTrials: 32, charge: 0 },
      ).dps;
      console.log(`${weaponId(spec)}: ${shown.toFixed(2)} dps`);
      expect(shown).toBe(direct);
    }
  });

  it("simulates and ranks every visible weapon", () => {
    const started = performance.now();
    const rows: ChartRow[] = visibleWeapons(set, DEFAULT_SETTINGS).map((spec) => ({
      id: weaponId(spec),
      spec,
      hero: heroOf(set, spec.hero),
      train: simulateRow(simulator, models, spec, job),
    }));
    rows.sort(comparatorFor("Dps"));
    console.log(`${rows.length} weapons in ${Math.round(performance.now() - started)} ms`);
    console.log(rows.slice(0, 8).map((r) => `${r.id} ${r.train.dps.toFixed(1)}`).join("\n"));
    expect(rows.length).toBe(set.weapons.length);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].train.dps).toBeGreaterThanOrEqual(rows[i].train.dps);
  });
});
