// Kotlin's `kotlin.random.Random(seed)` (XorWowRandom), bit for bit.
//
// Not one of the Kotlin sim files, but the simulator's default seeded sequence comes from it:
// porting the generator exactly means a seeded run here samples the same pellets as on
// Android, so the two apps show the same stochastic figures, not merely similar ones.
// Verified against kotlin-stdlib 2.1.0 (see test/sim/random.test.ts).

export interface Random {
  /** Uniform in [0, 1). */
  nextDouble(): number;
}

export class XorWowRandom implements Random {
  private x: number;
  private y: number;
  private z: number;
  private w: number;
  private v: number;
  private addend: number;

  constructor(seed1: number, seed2: number) {
    this.x = seed1 | 0;
    this.y = seed2 | 0;
    this.z = 0;
    this.w = 0;
    this.v = ~seed1 | 0;
    this.addend = ((seed1 << 10) ^ (seed2 >>> 4)) | 0;
    if ((this.x | this.y | this.z | this.w | this.v) === 0) {
      throw new Error("Initial state must have at least one non-zero element.");
    }
    // Some trivial seeds can produce several values with zeroes in upper bits; discard them.
    for (let i = 0; i < 64; i++) this.nextInt();
  }

  nextInt(): number {
    let t = this.x;
    t = t ^ (t >>> 2);
    this.x = this.y;
    this.y = this.z;
    this.z = this.w;
    const v0 = this.v;
    this.w = v0;
    t = (t ^ (t << 1) ^ v0 ^ (v0 << 4)) | 0;
    this.v = t;
    this.addend = (this.addend + 362437) | 0;
    return (t + this.addend) | 0;
  }

  nextBits(bitCount: number): number {
    return (this.nextInt() >>> (32 - bitCount)) & (-bitCount >> 31);
  }

  nextDouble(): number {
    const hi26 = this.nextBits(26);
    const low27 = this.nextBits(27);
    return (hi26 * 134217728 + low27) / 9007199254740992;
  }
}

/** Equivalent of Kotlin's `Random(seed: Int)`. */
export function createRandom(seed: number): XorWowRandom {
  const s = seed | 0;
  return new XorWowRandom(s, s >> 31);
}
