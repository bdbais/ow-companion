// Port of GoldenValueTest.kt.
//
// Holds this engine to the behaviour of the original JavaScript implementation:
// tools/js_oracle/generate_golden.js ran upstream's own code over a grid of distances,
// crosshairs and modifiers. RNG-independent quantities must match to floating-point
// precision; sampled ones must agree within a few standard errors of the recorded mean.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWeaponSet, type WeaponSet } from "../../src/data/model";
import { makeCrosshair, type Crosshair } from "../../src/sim/enemy";
import { weaponId } from "../../src/sim/model";
import { Modifiers } from "../../src/sim/modifiers";
import { createRandom } from "../../src/sim/random";
import { DEFAULT_SEED, Simulator, type ShotTrain } from "../../src/sim/simulator";
import { WeaponModel } from "../../src/sim/weaponModel";

interface GoldenConfig {
  name: string;
  distance: number;
  x: number;
  z: number;
  mods: string[];
}

interface GoldenCase {
  config: string;
  deterministic: boolean;
  basicDmg: number;
  hitDmg: number;
  critDmg?: number | null;
  pellets?: number | null;
  shotCount: number;
  shotTimes: number[];
  shotRadii: number[];
  shotDurations: (number | null)[];
  trials: number;
  dps: number;
  dpsStdErr: number;
  accuracy: number;
  accuracyStdErr: number;
  critAccuracy: number;
  critAccuracyStdErr: number;
  rhkt?: number | null;
  rhktInfiniteRatio: number;
}

interface GoldenWeapon {
  name: string;
  hero: string;
  mousebutton?: string | null;
  cases: GoldenCase[];
}

interface Golden {
  configs: GoldenConfig[];
  weapons: GoldenWeapon[];
}

const resources = path.resolve(__dirname, "../../..", "app/src/test/resources");
const load = (name: string): unknown => JSON.parse(readFileSync(path.join(resources, name), "utf8"));

const weaponSet: WeaponSet = parseWeaponSet(load("weapons-2020.json"));
const golden = load("golden-2020.json") as Golden;

function modifiersOf(names: string[]): Modifiers {
  return new Modifiers({
    armor: names.includes("armor"),
    nanoboostDefence: names.includes("nanoboost_def"),
    takeABreather: names.includes("take_a_breather"),
    fortify: names.includes("fortify"),
    damageBoost: names.includes("damage_boost"),
    supercharger: names.includes("supercharger"),
    nanoboostOffence: names.includes("nanoboost_off"),
    amplificationMatrix: names.includes("ampl_matrix"),
    discord: names.includes("discord"),
  });
}

/** Relative comparison, with an absolute floor so values near zero stay comparable. */
function assertClose(label: string, expected: number, actual: number, relative = 1e-9) {
  const tolerance = relative * Math.abs(expected) + 1e-9;
  if (!(Math.abs(expected - actual) <= tolerance)) {
    throw new Error(`${label}: expected ${expected} but was ${actual} (tolerance ${tolerance})`);
  }
}

/**
 * Both sides are means of `trials` samples, so their difference has roughly sqrt(2) times the
 * recorded standard error. Six of those keeps the suite quiet without hiding a regression.
 */
function assertWithinSamplingError(label: string, expected: number, actual: number, stdErr: number) {
  const tolerance = 6.0 * stdErr * Math.sqrt(2.0) + 1e-6 * Math.abs(expected) + 1e-9;
  if (!(Math.abs(expected - actual) <= tolerance)) {
    throw new Error(`${label}: expected ${expected} but was ${actual} (tolerance ${tolerance}, std err ${stdErr})`);
  }
}

function assertTrue(label: string, condition: boolean) {
  if (!condition) throw new Error(label);
}

/** Runs exactly `trials` simulations and averages the sampled quantities. */
function meanOf(
  simulator: Simulator,
  model: WeaponModel,
  crosshair: Crosshair,
  modifiers: Modifiers,
  trials: number,
): ShotTrain {
  const random = createRandom(DEFAULT_SEED);
  let first: ShotTrain | null = null;
  let dps = 0.0;
  let accuracy = 0.0;
  let critAccuracy = 0.0;
  let timeToKill = 0.0;
  let finiteKills = 0;

  for (let i = 0; i < trials; i++) {
    const train = simulator.simulate(model, crosshair, modifiers, random);
    if (first === null) first = train;
    dps += train.dps;
    accuracy += train.accuracy;
    critAccuracy += train.critAccuracy;
    if (Number.isFinite(train.timeToKill)) {
      timeToKill += train.timeToKill;
      finiteKills++;
    }
  }

  const n = trials;
  return {
    ...first!,
    dps: dps / n,
    accuracy: accuracy / n,
    critAccuracy: critAccuracy / n,
    timeToKill: finiteKills > 0 ? timeToKill / finiteKills : Number.POSITIVE_INFINITY,
  };
}

describe("GoldenValueTest", () => {
  it("every weapon in the golden file is present in the dataset", () => {
    const datasetIds = new Set(weaponSet.weapons.map(weaponId));
    const goldenIds = new Set(
      golden.weapons.map((w) => `${w.hero}|${w.name}${w.mousebutton != null ? ` (${w.mousebutton})` : ""}`),
    );
    expect([...goldenIds].sort()).toEqual([...datasetIds].sort());
    expect(weaponSet.weapons.length).toBe(46);
    expect(weaponSet.heroes.length).toBe(32);
  });

  it("engine reproduces the reference implementation", { timeout: 300_000 }, () => {
    const configs = new Map(golden.configs.map((c) => [c.name, c]));
    const simulator = new Simulator();
    let comparisons = 0;

    for (const goldenWeapon of golden.weapons) {
      const matches = weaponSet.weapons.filter(
        (w) => w.name === goldenWeapon.name && w.mousebutton === (goldenWeapon.mousebutton ?? null),
      );
      expect(matches.length, `${goldenWeapon.name}: single match`).toBe(1);
      const spec = matches[0];
      const model = new WeaponModel(spec);

      for (const c of goldenWeapon.cases) {
        const config = configs.get(c.config);
        if (!config) throw new Error(`unknown config ${c.config}`);
        const label = `${weaponId(spec)} @ ${c.config}`;
        const crosshair = makeCrosshair({ x: config.x, z: config.z, distance: config.distance });
        const modifiers = modifiersOf(config.mods);

        expect(simulator.isDeterministic(model), `${label}: determinism classification`).toBe(c.deterministic);

        // Averaged here rather than through simulateMean, which scales its trial count to the
        // weapon: the recorded standard errors assume exactly `c.trials` samples.
        const train = meanOf(simulator, model, crosshair, modifiers, c.trials);

        // RNG-independent: must match exactly.
        assertClose(`${label} basicDamage`, c.basicDmg, train.basicDamage);
        assertClose(`${label} hitDamage`, c.hitDmg, train.hitDamage);
        if (c.critDmg != null) assertClose(`${label} critDamage`, c.critDmg, train.critDamage);
        if (c.pellets != null) assertClose(`${label} pellets`, c.pellets, train.pellets);
        expect(train.shots.length, `${label} shot count`).toBe(c.shotCount);

        c.shotTimes.forEach((expected, i) => assertClose(`${label} shot[${i}].time`, expected, train.shots[i].time));
        c.shotRadii.forEach((expected, i) =>
          assertClose(`${label} shot[${i}].radius`, expected, train.shots[i].radius),
        );
        c.shotDurations.forEach((expected, i) => {
          const actual = train.shots[i].duration;
          assertTrue(`${label} shot[${i}].duration presence`, (expected !== null) === (actual !== null));
          if (expected !== null) assertClose(`${label} shot[${i}].duration`, expected, actual!);
        });

        // Sampled: exact when deterministic, statistical otherwise.
        if (c.deterministic) {
          assertClose(`${label} dps`, c.dps, train.dps);
          assertClose(`${label} accuracy`, c.accuracy, train.accuracy);
          assertClose(`${label} critAccuracy`, c.critAccuracy, train.critAccuracy);
        } else {
          assertWithinSamplingError(`${label} dps`, c.dps, train.dps, c.dpsStdErr);
          assertWithinSamplingError(`${label} accuracy`, c.accuracy, train.accuracy, c.accuracyStdErr);
          assertWithinSamplingError(`${label} critAccuracy`, c.critAccuracy, train.critAccuracy, c.critAccuracyStdErr);
        }

        // Time to kill is nonlinear, so it only gets a loose bound when sampled; what matters
        // most is agreeing on whether a kill happens at all.
        const expectedKill = c.rhkt ?? null;
        if (expectedKill === null) {
          assertTrue(`${label} expected no kill but was ${train.timeToKill}`, !Number.isFinite(train.timeToKill));
        } else if (c.rhktInfiniteRatio === 0.0) {
          assertTrue(`${label} expected a kill but was infinite`, Number.isFinite(train.timeToKill));
          if (c.deterministic) assertClose(`${label} timeToKill`, expectedKill, train.timeToKill);
          else assertClose(`${label} timeToKill`, expectedKill, train.timeToKill, 0.05);
        }

        comparisons++;
      }
    }

    expect(comparisons, "expected every weapon x config pair to be checked").toBe(46 * 11);
  });
});
