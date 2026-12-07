// Port of sim/Enemy.kt.

import type { Random } from "./random";

/** Where a single pellet or projectile ended up. */
export const Outcome = { Miss: "Miss", Hit: "Hit", Crit: "Crit" } as const;
export type Outcome = (typeof Outcome)[keyof typeof Outcome];

/**
 * Aim point, in metres. `x` and `z` are in the target's plane, with z rising from its feet;
 * `distance` is how far away the shooter stands.
 */
export interface Crosshair {
  readonly x: number;
  readonly z: number;
  readonly distance: number;
}

/** Defaults as in Kotlin: centred, 1 m up, 5 m away. */
export function makeCrosshair(init: Partial<Crosshair> = {}): Crosshair {
  return { x: init.x ?? 0.0, z: init.z ?? 1.0, distance: init.distance ?? 5.0 };
}

export interface HitBox {
  contains(x: number, z: number): boolean;
}

export class RectHitBox implements HitBox {
  private readonly x1: number;
  private readonly x2: number;
  private readonly z1: number;
  private readonly z2: number;

  constructor(
    readonly centerX: number,
    readonly centerZ: number,
    readonly width: number,
    readonly height: number,
  ) {
    this.x1 = centerX - width / 2;
    this.x2 = centerX + width / 2;
    this.z1 = centerZ - height / 2;
    this.z2 = centerZ + height / 2;
  }

  contains(x: number, z: number): boolean {
    return x >= this.x1 && x <= this.x2 && z >= this.z1 && z <= this.z2;
  }
}

export class CircleHitBox implements HitBox {
  private readonly radiusSquared: number;

  constructor(
    readonly centerX: number,
    readonly centerZ: number,
    readonly radius: number,
  ) {
    this.radiusSquared = radius * radius;
  }

  contains(x: number, z: number): boolean {
    const dx = x - this.centerX;
    const dz = z - this.centerZ;
    return dx * dx + dz * dz <= this.radiusSquared;
  }
}

/**
 * The target being shot at. The chart uses a stationary Roadhog: the largest and best-known
 * hitbox in the game, which makes "how long to kill one" a legible yardstick.
 */
export class Enemy {
  constructor(
    readonly body: HitBox,
    readonly head: HitBox,
    readonly hp: number,
  ) {}

  registerHit(x: number, z: number): Outcome {
    if (this.head.contains(x, z)) return Outcome.Crit;
    if (this.body.contains(x, z)) return Outcome.Hit;
    return Outcome.Miss;
  }

  /**
   * Fires one pellet. `radius` is the spread cone's radius at the target's distance; the
   * pellet lands at a uniformly sampled angle and radius within it (two draws, angle first,
   * only when radius > 0). `shiftX`/`shiftZ` are a fixed pattern offset applied on top.
   */
  shoot(crosshair: Crosshair, radius: number, shiftX: number, shiftZ: number, random: Random): Outcome {
    let cx = 0.0;
    let cz = 0.0;
    if (radius > 0) {
      const phi = 2 * Math.PI * random.nextDouble();
      const r = radius * random.nextDouble();
      cx = r * Math.cos(phi);
      cz = r * Math.sin(phi);
    }
    return this.registerHit(crosshair.x + cx + shiftX, crosshair.z + cz + shiftZ);
  }

  /** Roadhog: 1.4 x 2.1 m body, a 0.6 m wide head centred 2.0 m up, 600 hp. */
  static roadhog(): Enemy {
    const bodyWidth = 1.4;
    const bodyHeight = 2.1;
    const headHeight = 2.0;
    const headWidth = 0.6;
    return new Enemy(
      new RectHitBox(0.0, bodyHeight / 2, bodyWidth, bodyHeight),
      new CircleHitBox(0.0, headHeight, headWidth / 2),
      600.0,
    );
  }
}
