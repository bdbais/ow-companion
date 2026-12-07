// Port of FilterTapsTest.kt. The clock is a parameter so the double-tap window can be tested
// without waiting for it.

import { describe, expect, it } from "vitest";
import { FilterTaps } from "../../src/screens/chart/filterTaps";

const all = new Set(["tank", "damage", "support"]);

describe("FilterTaps", () => {
  it("one tap removes, another puts back", () => {
    const taps = new FilterTaps<string>();
    const without = taps.onTap("tank", all, all, 0);
    expect(without).toEqual(new Set(["damage", "support"]));
    const restored = taps.onTap("tank", without, all, 5_000);
    expect(restored).toEqual(all);
  });

  it("two quick taps narrow to that one alone", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", all, all, 1_000);
    const second = taps.onTap("tank", first, all, 1_150);
    expect(second).toEqual(new Set(["tank"]));
  });

  it("double tapping the only one left clears the filter", () => {
    const taps = new FilterTaps<string>();
    const alone = new Set(["tank"]);
    const first = taps.onTap("tank", alone, all, 0);
    const second = taps.onTap("tank", first, all, 120);
    expect(second).toEqual(all);
  });

  it("the second tap ignores what the first one did", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", new Set(["damage"]), all, 0);
    expect(first).toEqual(new Set(["damage", "tank"]));
    const second = taps.onTap("tank", first, all, 100);
    expect(second).toEqual(new Set(["tank"]));
  });

  it("two quick taps on different chips are not a double tap", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", all, all, 0);
    const second = taps.onTap("damage", first, all, 80);
    expect(second).toEqual(new Set(["support"]));
  });

  it("turning off the last one shows everything rather than nothing", () => {
    const taps = new FilterTaps<string>();
    expect(taps.onTap("tank", new Set(["tank"]), all, 0)).toEqual(all);
  });
});
