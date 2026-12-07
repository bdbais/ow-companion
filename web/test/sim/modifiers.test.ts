// Port of ModifiersTest.kt: each expected number is the wiki's `damage_red` for that ability.

import { describe, it } from "vitest";
import { Modifiers } from "../../src/sim/modifiers";
import { assertNear } from "./helpers";

const kept = (m: Modifiers) => m.factorMeleeBeam;

function assertClose(expected: number, actual: number, what: string) {
  if (!(Math.abs(expected - actual) < 1e-9)) throw new Error(`${what}: expected ${expected} but was ${actual}`);
}

describe("ModifiersTest", () => {
  it("no modifiers leave damage alone", () => {
    assertNear(1.0, kept(Modifiers.NONE), 1e-9);
  });

  it("each mitigation uses the figure the wiki states", () => {
    assertClose(0.55, kept(new Modifiers({ fortify: true })), "Fortify is 45%");
    assertClose(0.6, kept(new Modifiers({ takeABreather: true })), "Take a Breather is 40%");
    assertClose(0.5, kept(new Modifiers({ nanoboostDefence: true })), "Nano Boost is 50%");
    assertClose(0.5, kept(new Modifiers({ overrun: true })), "Overrun is 50%");
    assertClose(0.6, kept(new Modifiers({ cardiacOverdrive: true })), "Cardiac Overdrive is 40%");
    assertClose(0.25, kept(new Modifiers({ powerBlock: true })), "Power Block is 75%");
    assertClose(0.25, kept(new Modifiers({ nemesisBlock: true })), "Ramattra's Block is 75%");
    assertClose(0.4, kept(new Modifiers({ spikeGuard: true })), "Spike Guard is 60%");
  });

  it("stacked buffs stop at half", () => {
    // 45% and 40% multiply out to 67% mitigation, which the wiki caps at 50%.
    assertClose(0.5, kept(new Modifiers({ fortify: true, takeABreather: true })), "two buffs are held to the 50% cap");
    const everything = new Modifiers({
      fortify: true,
      takeABreather: true,
      nanoboostDefence: true,
      overrun: true,
      cardiacOverdrive: true,
    });
    assertClose(0.5, kept(everything), "five buffs are still held to the cap");
  });

  it("a block ignores the cap and multiplies with what the buffs left", () => {
    const blocked = new Modifiers({ powerBlock: true, fortify: true });
    assertClose(0.55 * 0.25, kept(blocked), "Power Block stacks past the cap");
  });

  it("two blocks do not stack because no hero can hold both", () => {
    const impossible = new Modifiers({ powerBlock: true, spikeGuard: true });
    assertClose(0.25, kept(impossible), "the stronger block wins rather than compounding");
  });

  it("amplification still doubles shots and not beams", () => {
    const amplified = new Modifiers({ amplificationMatrix: true });
    assertNear(2.0, amplified.factor, 1e-9);
    assertNear(1.0, amplified.factorMeleeBeam, 1e-9);
  });
});
