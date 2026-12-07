// Kotlin's `Random(seed: Long)` with the members the models use: nextFloat, nextInt(until)
// and shuffle. Built on the bit-exact XorWow port, so a seed plays out the same sequence of
// draws as on Android.
import { XorWowRandom } from "../sim/random";

export class SeededRandom {
  private readonly source: XorWowRandom;

  /** `Random(seed: Long)` = XorWow(seed.toInt(), (seed shr 32).toInt()). */
  constructor(seed: number | bigint = 0) {
    const big = BigInt.asIntN(64, typeof seed === "bigint" ? seed : BigInt(Math.trunc(seed)));
    const low = Number(BigInt.asIntN(32, big));
    const high = Number(BigInt.asIntN(32, big >> 32n));
    this.source = new XorWowRandom(low, high);
  }

  nextInt(): number {
    return this.source.nextInt();
  }

  /** Uniform in [0, 1): 24 random bits, as Kotlin's nextFloat. */
  nextFloat(): number {
    return this.source.nextBits(24) / 16777216;
  }

  /** Uniform in [0, until), Kotlin's `nextInt(until)`. */
  nextIntUntil(until: number): number {
    if (until <= 0) throw new Error("bound must be positive");
    const n = until | 0;
    if ((n & -n) === n) {
      const bitCount = 31 - Math.clz32(n);
      // Even a bound of 1 draws once, as Kotlin's does.
      return this.source.nextBits(bitCount);
    }
    let bits: number;
    let v: number;
    do {
      bits = this.source.nextInt() >>> 1;
      v = bits % n;
    } while (((bits - v + (n - 1)) | 0) < 0);
    return v;
  }

  /** `MutableList.shuffle(random)`, in place. */
  shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i >= 1; i--) {
      const j = this.nextIntUntil(i + 1);
      const held = list[i];
      list[i] = list[j];
      list[j] = held;
    }
    return list;
  }
}

/** A fresh seed per opening, as `System.nanoTime()` gives on Android. */
export function freshSeed(): bigint {
  const words = new Uint32Array(2);
  try {
    crypto.getRandomValues(words);
  } catch {
    words[0] = (Math.random() * 2 ** 32) >>> 0;
    words[1] = Date.now() >>> 0;
  }
  return (BigInt(words[1]) << 32n) | BigInt(words[0]);
}
