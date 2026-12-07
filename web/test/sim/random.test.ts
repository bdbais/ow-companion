// Not a port: pins the XorWow generator to values printed by kotlin-stdlib 2.1.0's
// `kotlin.random.Random(seed).nextDouble()` (run through jshell), so a seeded run here samples
// exactly what the Android app samples.

import { describe, expect, it } from "vitest";
import { createRandom } from "../../src/sim/random";
import { DEFAULT_SEED } from "../../src/sim/simulator";

describe("Kotlin Random port", () => {
  it("reproduces Random(20200929).nextDouble()", () => {
    const r = createRandom(DEFAULT_SEED);
    const got = Array.from({ length: 5 }, () => r.nextDouble());
    expect(got).toEqual([
      0.4991607032500487, 0.23188838788735344, 0.13547417035273057, 0.05944183766244937, 0.6513311442610396,
    ]);
  });

  it("handles a negative seed", () => {
    expect(createRandom(-7).nextDouble()).toBe(0.11492016174825526);
  });
});
