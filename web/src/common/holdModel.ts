// Port of ui/common/HoldModel.kt: holding a point against movers that keep coming, stepped
// by elapsed seconds. Posts sit beside a path; movers follow it; anything that reaches the
// far end costs you. Nothing here touches the DOM.
import { SeededRandom } from "./seeded";

export interface Kind {
  readonly ordinal: number;
  readonly cost: number;
  readonly reach: number;
  readonly hit: number;
  /** Seconds between shots. */
  readonly interval: number;
}

export const Kinds = {
  /** Cheap, short, quick. */
  Quick: { ordinal: 0, cost: 40, reach: 0.2, hit: 9, interval: 0.28 },
  /** Twice the reach and four times the punch, at four times the price. */
  Heavy: { ordinal: 1, cost: 160, reach: 0.3, hit: 42, interval: 0.85 },
  /** Slows everything it touches instead of killing it. */
  Slowing: { ordinal: 2, cost: 90, reach: 0.24, hit: 3, interval: 0.5 },
} as const satisfies Record<string, Kind>;

export const KIND_ENTRIES: readonly Kind[] = [Kinds.Quick, Kinds.Heavy, Kinds.Slowing];

export interface Post {
  readonly id: number;
  readonly kind: Kind;
  readonly x: number;
  readonly y: number;
  cooldown: number;
  /** Seconds left of its muzzle flash. */
  flash: number;
}

export interface Mover {
  readonly id: number;
  /** How far along the path, 0 to 1. */
  along: number;
  health: number;
  readonly maxHealth: number;
  readonly speed: number;
  readonly heavy: boolean;
  slowed: number;
  flash: number;
  x: number;
  y: number;
}

export const HoldStage = { Placing: "Placing", Running: "Running", Lost: "Lost" } as const;
export type HoldStage = (typeof HoldStage)[keyof typeof HoldStage];

const FLASH = 0.12;
const SLOW_SECONDS = 0.8;
const SLOW_FACTOR = 0.55;
const LANE_WIDTH = 0.09;

type Point = readonly [number, number];

/**
 * Three lanes, each a different shape of problem: one doubles back, one is long and open,
 * one is a spiral that rewards a single strong corner.
 */
export const LANES: readonly (readonly Point[])[] = [
  [[0, 0.2], [0.7, 0.2], [0.7, 0.5], [0.2, 0.5], [0.2, 0.8], [1, 0.8]],
  [[0, 0.5], [0.3, 0.15], [0.6, 0.85], [0.85, 0.3], [1, 0.5]],
  [
    [0, 0.1], [0.85, 0.1], [0.85, 0.9], [0.15, 0.9],
    [0.15, 0.35], [0.6, 0.35], [0.6, 0.65], [1, 0.65],
  ],
];

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export class HoldModel {
  private readonly random: SeededRandom;
  private nextId = 0;
  private releaseIn = 1.2;
  private toRelease = 0;

  /** The lane, as points the movers cross in order. */
  readonly path: readonly Point[];
  readonly posts: Post[] = [];
  movers: Mover[] = [];

  stage: HoldStage = HoldStage.Placing;
  scrap = 120;
  wave = 0;
  /** How many may still get through before it is over. */
  integrity = 5;
  downed = 0;

  constructor(seed: number | bigint = 0, readonly ground = 0) {
    this.random = new SeededRandom(seed);
    this.path = LANES[ground % LANES.length];
  }

  place(kind: Kind, x: number, y: number): boolean {
    if (this.scrap < kind.cost) return false;
    // Not on the lane itself, and not on top of another post.
    if (this.distanceToPath(x, y) < LANE_WIDTH) return false;
    if (this.posts.some((it) => Math.hypot(it.x - x, it.y - y) < 0.06)) return false;

    this.posts.push({ id: this.nextId++, kind, x, y, cooldown: 0, flash: 0 });
    this.scrap -= kind.cost;
    return true;
  }

  /** Starts the next wave. Between waves nothing walks, which is when you build. */
  advance(): void {
    if (this.stage === HoldStage.Lost) return;
    this.wave += 1;
    this.toRelease = 4 + this.wave * 2;
    this.releaseIn = 0.4;
    this.stage = HoldStage.Running;
  }

  step(dt: number): void {
    if (this.stage !== HoldStage.Running) return;

    for (const post of this.posts) {
      post.cooldown -= dt;
      if (post.flash > 0) post.flash = Math.max(post.flash - dt, 0);
    }
    for (const mover of this.movers) {
      if (mover.flash > 0) mover.flash = Math.max(mover.flash - dt, 0);
      if (mover.slowed > 0) mover.slowed = Math.max(mover.slowed - dt, 0);
      const pace = mover.slowed > 0 ? mover.speed * SLOW_FACTOR : mover.speed;
      mover.along += pace * dt;
      this.locate(mover);
    }

    this.fire();

    // Anything that reaches the end costs a point of the line.
    this.movers = this.movers.filter((mover) => {
      const through = mover.along >= 1;
      if (through) this.integrity -= 1;
      return !through;
    });
    this.movers = this.movers.filter((mover) => {
      const dead = mover.health <= 0;
      if (dead) {
        this.downed += 1;
        this.scrap += mover.heavy ? 45 : 12;
      }
      return !dead;
    });

    if (this.integrity <= 0) {
      this.integrity = 0;
      this.stage = HoldStage.Lost;
      return;
    }

    if (this.toRelease > 0) {
      this.releaseIn -= dt;
      if (this.releaseIn <= 0) this.release();
    } else if (this.movers.length === 0) {
      // Wave cleared: back to building, and the pause is the reward.
      this.stage = HoldStage.Placing;
    }
  }

  private fire(): void {
    for (const post of this.posts) {
      if (post.cooldown > 0) continue;
      let target: Mover | null = null;
      for (const it of this.movers) {
        if (Math.hypot(it.x - post.x, it.y - post.y) > post.kind.reach) continue;
        // The one furthest along is the one about to cost you something.
        if (target === null || it.along > target.along) target = it;
      }
      if (!target) continue;

      target.health -= post.kind.hit;
      target.flash = FLASH;
      if (post.kind === Kinds.Slowing) target.slowed = SLOW_SECONDS;
      post.cooldown = post.kind.interval;
      post.flash = FLASH;
    }
  }

  private release(): void {
    this.toRelease -= 1;
    this.releaseIn = Math.max(0.9 - this.wave * 0.04, 0.3);
    // One in five is a heavy, from the third wave on.
    const heavy = this.wave >= 3 && this.random.nextFloat() < 0.2;
    const health = heavy ? 120 + this.wave * 30 : 34 + this.wave * 11;
    const mover: Mover = {
      id: this.nextId++,
      along: 0,
      health,
      maxHealth: health,
      speed: (heavy ? 0.035 : 0.055) + this.wave * 0.002,
      heavy,
      slowed: 0,
      flash: 0,
      x: 0,
      y: 0,
    };
    this.locate(mover);
    this.movers.push(mover);
  }

  /** Puts a mover where its progress says it is, between two points of the lane. */
  private locate(mover: Mover): void {
    const path = this.path;
    const clamped = clamp(mover.along, 0, 1);
    const span = 1 / (path.length - 1);
    const leg = clamp(Math.trunc(clamped / span), 0, path.length - 2);
    const within = (clamped - leg * span) / span;
    const [ax, ay] = path[leg];
    const [bx, by] = path[leg + 1];
    mover.x = ax + (bx - ax) * within;
    mover.y = ay + (by - ay) * within;
  }

  /** Distance from a point to the nearest leg of the lane, sampled a dozen points a leg. */
  distanceToPath(x: number, y: number): number {
    let best = Number.MAX_VALUE;
    for (let index = 0; index < this.path.length - 1; index++) {
      const [ax, ay] = this.path[index];
      const [bx, by] = this.path[index + 1];
      for (let s = 0; s < 12; s++) {
        const t = s / 11;
        const d = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y);
        if (d < best) best = d;
      }
    }
    return best;
  }
}
