// Port of FilterTapsTest.kt: the clock is a parameter so the double-tap window can be tested
// without waiting for it.

import { describe, expect, it } from "vitest";
import { FilterTaps } from "../../src/screens/wiki/filterTaps";

const all = new Set(["tank", "damage", "support"]);
const sorted = (s: Set<string>) => [...s].sort();

describe("FilterTaps", () => {
  it("one tap removes, another puts back", () => {
    const taps = new FilterTaps<string>();
    const without = taps.onTap("tank", all, all, 0);
    expect(sorted(without)).toEqual(["damage", "support"]);
    const restored = taps.onTap("tank", without, all, 5_000);
    expect(sorted(restored)).toEqual(sorted(all));
  });

  it("two quick taps narrow to that one alone", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", all, all, 1_000);
    expect(sorted(taps.onTap("tank", first, all, 1_150))).toEqual(["tank"]);
  });

  it("double tapping the only one left clears the filter", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", new Set(["tank"]), all, 0);
    expect(sorted(taps.onTap("tank", first, all, 120))).toEqual(sorted(all));
  });

  it("the second tap ignores what the first one did", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", new Set(["damage"]), all, 0);
    expect(sorted(first)).toEqual(["damage", "tank"]);
    expect(sorted(taps.onTap("tank", first, all, 100))).toEqual(["tank"]);
  });

  it("two quick taps on different chips are not a double tap", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", all, all, 0);
    expect(sorted(taps.onTap("damage", first, all, 80))).toEqual(["support"]);
  });

  it("turning off the last one shows everything rather than nothing", () => {
    const taps = new FilterTaps<string>();
    expect(sorted(taps.onTap("tank", new Set(["tank"]), all, 0))).toEqual(sorted(all));
  });
});
