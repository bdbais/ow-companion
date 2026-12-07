// Port of ui/common/RangeModel.kt: figures rise, hold, and drop again. Hit one before it goes
// and it counts; let it go and the streak breaks. Nothing here touches the DOM.
import { SeededRandom } from "./seeded";

export interface Preset {
  readonly name: string;
  /** Score for a clean hit. */
  readonly worth: number;
  /** Seconds the round is frozen after a miss. */
  readonly penalty: number;
  /** How much of a figure counts as hit. */
  readonly forgiveness: number;
}

export const Presets = {
  /** Slow, heavy, unforgiving. */
  Slow: { name: "Slow", worth: 300, penalty: 0.55, forgiveness: 0.9 },
  /** The middle: quicker, cheaper, steadier. */
  Middling: { name: "Middling", worth: 150, penalty: 0.3, forgiveness: 1.15 },
  /** Forgiving and fast, and worth the least. */
  Fast: { name: "Fast", worth: 100, penalty: 0.15, forgiveness: 1.45 },
} as const satisfies Record<string, Preset>;

export interface Mark {
  readonly id: number;
  /** 0 to 1 across the range. */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  age: number;
  readonly life: number;
  /** Which outline it wears; only the drawing cares. */
  readonly shape: number;
  /** A friendly figure costs you for shooting it. */
  readonly friendly: boolean;
  struck: boolean;
  flash: number;
}

export const RangeStage = { Running: "Running", Finished: "Finished" } as const;
export type RangeStage = (typeof RangeStage)[keyof typeof RangeStage];

export const ROUND_SECONDS = 90;
export const FLASH_SECONDS = 0.22;
/** How many backdrops a round moves through. */
export const STANDS = 5;
/** Distinct figures to draw. */
export const SHAPES = 6;
const FRIENDLY_SHARE = 0.18;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export class RangeModel {
  private readonly random: SeededRandom;
  private nextId = 0;
  private spawnIn = 0.6;
  private frozen = 0;

  stage: RangeStage = RangeStage.Running;
  marks: Mark[] = [];
  score = 0;
  /** Consecutive hits. Every fifth one doubles what the next is worth. */
  streak = 0;
  best = 0;
  missed = 0;
  remaining = ROUND_SECONDS;

  constructor(seed: number | bigint = 0, readonly preset: Preset = Presets.Slow) {
    this.random = new SeededRandom(seed);
  }

  /** Which board is showing, which is only ever a backdrop. */
  get stand(): number {
    return clamp(Math.trunc((ROUND_SECONDS - this.remaining) / (ROUND_SECONDS / STANDS)), 0, STANDS - 1);
  }

  /** The multiplier a hit is worth right now. */
  get multiplier(): number {
    return 1 + Math.trunc(this.streak / 5);
  }

  step(dt: number): void {
    if (this.stage === RangeStage.Finished) return;

    this.remaining -= dt;
    if (this.remaining <= 0) {
      this.remaining = 0;
      this.stage = RangeStage.Finished;
      return;
    }

    // A miss costs time rather than a life.
    if (this.frozen > 0) {
      this.frozen = Math.max(0, this.frozen - dt);
      return;
    }

    for (const mark of this.marks) {
      mark.age += dt;
      if (mark.flash > 0) mark.flash = Math.max(0, mark.flash - dt);
    }
    // A figure that drops unhit breaks the streak; letting a friendly go costs nothing.
    this.marks = this.marks.filter((mark) => {
      const gone = mark.age >= mark.life;
      if (gone && !mark.struck && !mark.friendly) {
        this.missed += 1;
        this.streak = 0;
      }
      return !(gone || (mark.struck && mark.flash <= 0));
    });

    this.spawnIn -= dt;
    if (this.spawnIn <= 0) this.release();
  }

  /** A tap in the same 0-to-1 space; the mark hit, or null for a miss. */
  shoot(x: number, y: number): Mark | null {
    if (this.stage === RangeStage.Finished || this.frozen > 0) return null;

    const hit = this.marks.find((mark) => {
      if (mark.struck) return false;
      const reach = mark.radius * this.preset.forgiveness;
      const dx = mark.x - x;
      const dy = mark.y - y;
      return dx * dx + dy * dy <= reach * reach;
    });

    if (!hit) {
      this.streak = 0;
      this.frozen = this.preset.penalty;
      return null;
    }

    hit.struck = true;
    hit.flash = FLASH_SECONDS;

    if (hit.friendly) {
      // Shooting one of your own is worse than missing: it takes the score back.
      this.score = Math.max(0, this.score - this.preset.worth);
      this.streak = 0;
      this.frozen = this.preset.penalty;
      return hit;
    }

    this.score += this.preset.worth * this.multiplier;
    this.streak += 1;
    this.best = Math.max(this.best, this.streak);
    return hit;
  }

  private release(): void {
    const progress = 1 - this.remaining / ROUND_SECONDS;
    this.spawnIn = Math.max(0.85 - progress * 0.45, 0.22);
    const life = Math.max(1.45 - progress * 0.65, 0.55);

    const friendly = progress > 0.15 && this.random.nextFloat() < FRIENDLY_SHARE;
    const x = 0.1 + this.random.nextFloat() * 0.8;
    const y = 0.18 + this.random.nextFloat() * 0.62;
    const radius = 0.075 + this.random.nextFloat() * 0.03;
    const shape = this.random.nextIntUntil(SHAPES);

    this.marks.push({ id: this.nextId++, x, y, radius, age: 0, life, shape, friendly, struck: false, flash: 0 });
  }
}
