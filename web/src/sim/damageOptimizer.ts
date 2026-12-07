// Port of sim/DamageOptimizer.kt.

import type { WeaponSpec } from "../data/model";
import { CircleHitBox, Enemy, RectHitBox, makeCrosshair, type Crosshair } from "./enemy";
import { Modifiers } from "./modifiers";
import { Simulator, type ShotTrain } from "./simulator";
import type { WeaponModel } from "./weaponModel";

/** The best a weapon can do, and the conditions that get it there. */
export interface DamagePeak {
  readonly spec: WeaponSpec;
  readonly dps: number;
  /** What the same weapon does under the same conditions with no buffs at all. */
  readonly unbuffedDps: number;
  /** Metres from the target. */
  readonly distance: number;
  /** Height aimed at, in metres from the target's feet. */
  readonly aimZ: number;
  /** Whether the winning aim point is the head. */
  readonly onHead: boolean;
  readonly accuracy: number;
  readonly critAccuracy: number;
  readonly timeToKill: number;
}

const MAX_DISTANCE = 60.0;

/**
 * Denser up close, where falloff curves start and spread cones are tight, sparser past the
 * range where most weapons have already given up.
 */
const COARSE_DISTANCES: readonly number[] = [
  0.25, 0.5, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 12.0, 15.0, 18.0, 22.0, 26.0, 30.0, 35.0, 40.0, 50.0, 60.0,
];

const REFINE_STEPS = 3;
const REFINE_PASSES = 2;
/** Lower precision than the chart: enough to rank, cheap enough to sweep. */
const SEARCH_SAMPLES = 3_000;
const FULL_CHARGE = 1.0;

/**
 * Finds the distance and aim point at which a weapon deals the most damage per second.
 *
 * Sweeps range coarsely, then narrows around whatever won. Only amplifying modifiers are worth
 * considering: each is strictly positive, so the maximum has all the allowed ones on and there
 * is nothing to search over.
 */
export class DamageOptimizer {
  constructor(
    private readonly simulator: Simulator = new Simulator(),
    private readonly enemy: Enemy = Enemy.roadhog(),
  ) {}

  bestFor(model: WeaponModel, modifiers: Modifiers): DamagePeak {
    const aimPoints = this.aimPoints();
    // A holder rather than a `let`, so the closure's writes are visible to the type checker.
    const search: { best: { crosshair: Crosshair; train: ShotTrain } | null } = { best: null };
    const winner = () => {
      if (search.best === null) throw new Error("no candidate considered");
      return search.best;
    };

    const consider = (distance: number) => {
      for (const aimZ of aimPoints) {
        const crosshair = makeCrosshair({ x: 0.0, z: aimZ, distance });
        const train = this.simulator.simulateMean(model, crosshair, modifiers, {
          targetSamples: SEARCH_SAMPLES,
          // A hunt for the maximum, so every weapon that can be wound up is wound up.
          charge: FULL_CHARGE,
        });
        if (search.best === null || train.dps > search.best.train.dps) search.best = { crosshair, train };
      }
    };

    COARSE_DISTANCES.forEach((d) => consider(d));

    // Narrow in on the winning range: falloff curves and cutoffs make the peak a sharp one,
    // and the coarse grid can land either side of it.
    const coarseBest = winner().crosshair.distance;
    const window = this.refineWindow(coarseBest);
    let step = window / REFINE_STEPS;
    let centre = coarseBest;
    for (let pass = 0; pass < REFINE_PASSES; pass++) {
      for (let i = -REFINE_STEPS; i <= REFINE_STEPS; i++) {
        const distance = centre + i * step;
        if (distance >= 0.0 && distance <= MAX_DISTANCE) consider(distance);
      }
      centre = winner().crosshair.distance;
      step /= REFINE_STEPS;
    }

    const { crosshair } = winner();
    // Re-measure the winner properly: the search runs at reduced precision, fine for ranking
    // but not for a number shown to the reader.
    const finalTrain = this.simulator.simulateMean(model, crosshair, modifiers, { charge: FULL_CHARGE });
    const baseline = this.simulator.simulateMean(model, crosshair, Modifiers.NONE, { charge: FULL_CHARGE });
    const head = this.enemy.head;
    const headTop = head instanceof CircleHitBox ? head.centerZ + head.radius : 0.0;
    const headBottom = head instanceof CircleHitBox ? head.centerZ - head.radius : 0.0;

    return {
      spec: model.spec,
      dps: finalTrain.dps,
      unbuffedDps: baseline.dps,
      distance: crosshair.distance,
      aimZ: crosshair.z,
      onHead: crosshair.z >= headBottom && crosshair.z <= headTop,
      accuracy: finalTrain.accuracy,
      critAccuracy: finalTrain.critAccuracy,
      timeToKill: finalTrain.timeToKill,
    };
  }

  /** Head centre, upper chest and centre mass: the three placements worth trying. */
  private aimPoints(): number[] {
    const head = this.enemy.head instanceof CircleHitBox ? this.enemy.head.centerZ : 2.0;
    const body = this.enemy.body instanceof RectHitBox ? this.enemy.body.centerZ : 1.05;
    return [head, (head + body) / 2, body];
  }

  private refineWindow(distance: number): number {
    const index = Math.max(
      COARSE_DISTANCES.findIndex((d) => d >= distance),
      0,
    );
    const below = COARSE_DISTANCES[index - 1] ?? 0.0;
    const above = COARSE_DISTANCES[index + 1] ?? MAX_DISTANCE;
    return (above - below) / 2;
  }
}
