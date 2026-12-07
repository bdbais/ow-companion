// Not a port: checks the parsers accept the real bundled data, and keep the decoder's
// contract (defaults filled, nullable fields as null, malformed input rejected).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { damagingAbilities, parseWeaponSet, parseWeaponSpec, parseWikiData } from "../../src/data/model";
import { healingPerSecond, heroOf, weaponId } from "../../src/sim/model";
import { Simulator } from "../../src/sim/simulator";
import { WeaponModel } from "../../src/sim/weaponModel";
import { makeCrosshair } from "../../src/sim/enemy";

const data = path.resolve(__dirname, "../..", "public/data");
const load = (name: string): unknown => JSON.parse(readFileSync(path.join(data, name), "utf8"));

describe("data model parsers", () => {
  it("parses the bundled weapons.json and every weapon simulates", () => {
    const set = parseWeaponSet(load("weapons.json"));
    expect(set.weapons.length).toBeGreaterThan(0);
    expect(set.heroes.length).toBeGreaterThan(0);
    expect(new Set(set.weapons.map(weaponId)).size).toBe(set.weapons.length);
    for (const w of set.weapons) expect(heroOf(set, w.hero), w.hero).not.toBeNull();
    for (const h of set.healing) {
      const hps = healingPerSecond(h);
      expect(hps === null || Number.isFinite(hps)).toBe(true);
    }
    const sim = new Simulator();
    for (const w of set.weapons) {
      const train = sim.simulateMean(new WeaponModel(w), makeCrosshair(), undefined, { maxTrials: 2 });
      expect(Number.isNaN(train.dps), weaponId(w)).toBe(false);
    }
  });

  it("parses the bundled wiki.json", () => {
    const wiki = parseWikiData(load("wiki.json"));
    expect(wiki.heroes.length).toBeGreaterThan(0);
    const all = wiki.heroes.flatMap(damagingAbilities);
    expect(all.every((a) => a.damage !== null)).toBe(true);
  });

  it("fills Kotlin defaults and rejects what kotlinx would reject", () => {
    const spec = parseWeaponSpec({ name: "X", hero: "Y", type: "hitscan" });
    expect(spec.behavior).toBe("standard");
    expect(spec.pellets).toEqual([1.0]);
    expect(spec.damage.dpshot).toEqual([]);
    expect(spec.spread).toBeNull();
    expect(spec.mousebutton).toBeNull();
    expect(() => parseWeaponSpec({ name: "X", hero: "Y" })).toThrow();
    expect(() => parseWeaponSpec({ name: "X", hero: "Y", type: "t", behavior: "nope" })).toThrow();
    expect(() => parseWeaponSpec({ name: "X", hero: "Y", type: "t", pellets: null })).toThrow();
  });
});
