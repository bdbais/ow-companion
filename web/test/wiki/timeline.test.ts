// The balance history: what the chart plots, what the filter offers, and how a value reads.

import { describe, expect, it } from "vitest";
import {
  damageSeries,
  filterPatches,
  historyAbilities,
  parseDate,
  seriesChanges,
  seriesFirst,
  seriesLast,
  trimValue,
  yearOf,
} from "../../src/screens/wiki/timeline";
import { hero, patch, shippedWiki } from "./fixtures";

const stat = (s: string, from: number, to: number, unit: string | null = null, direction = "buff") => ({
  ability: "Gun",
  stat: s,
  from,
  to,
  unit,
  direction,
});

describe("damageSeries", () => {
  it("chains the stated values, oldest first, starting from the earliest from", () => {
    const h = hero({
      patches: [
        // Newest first, the way the dataset stores them.
        patch("2020-03-01", { stats: [stat("Damage", 70, 75)] }),
        patch("2018-06-01", { stats: [stat("Damage", 65, 70)] }),
        patch("2017-01-01", { stats: [stat("Damage", 60, 65)] }),
      ],
    });
    const [series] = damageSeries(h);
    expect(series.stat).toBe("Damage");
    expect(series.points.map((p) => p.value)).toEqual([60, 65, 70, 75]);
    expect(seriesChanges(series)).toBe(3);
    expect(seriesFirst(series)).toBe(60);
    expect(seriesLast(series)).toBe(75);
    expect(yearOf(series.points[0].date)).toBe(2017);
  });

  it("leaves out defence, ratios and anything moved fewer than twice", () => {
    const h = hero({
      patches: [
        patch("2020-01-01", {
          stats: [
            stat("Damage reduction", 30, 40),
            stat("Damage taken", 1, 2),
            stat("Critical damage multiplier", 2, 2.5),
            stat("Damage", 10, 20, "%"),
            stat("Beam damage", 50, 60, "x"),
            stat("Healing", 50, 60),
            stat("Once damage", 1, 2),
            stat("Twice damage", 5, 6),
          ],
        }),
        patch("2021-01-01", { stats: [stat("Twice damage", 6, 7), stat("Damage reduction", 40, 50)] }),
      ],
    });
    expect(damageSeries(h).map((s) => s.stat)).toEqual(["Twice damage"]);
  });

  it("skips a patch whose date it cannot read and orders by most changed", () => {
    const h = hero({
      patches: [
        patch("soon", { stats: [stat("A damage", 1, 2)] }),
        patch("2020-01-01", { stats: [stat("A damage", 2, 3), stat("B damage", 1, 2)] }),
        patch("2021-01-01", { stats: [stat("A damage", 3, 4), stat("B damage", 2, 3)] }),
        patch("2022-01-01", { stats: [stat("B damage", 3, 4)] }),
      ],
    });
    expect(damageSeries(h).map((s) => [s.stat, seriesChanges(s)])).toEqual([
      ["B damage", 3],
      ["A damage", 2],
    ]);
  });

  it("finds something to plot for a hero with a long history", () => {
    const roadhog = shippedWiki().heroes.find((h) => h.name === "Roadhog")!;
    expect(roadhog.patches.length).toBeGreaterThan(20);
    expect(damageSeries(roadhog).length).toBeGreaterThan(0);
  });
});

describe("the ability filter", () => {
  const h = hero({
    patches: [
      patch("2021-01-01", { changes: [{ ability: "Hook", text: "a" }, { ability: "Gun", text: "b" }] }),
      patch("2020-01-01", { changes: [{ ability: "Gun", text: "c" }, { ability: " ", text: "d" }] }),
    ],
  });

  it("offers the most changed abilities first and never a blank one", () => {
    expect(historyAbilities(h)).toEqual(["Gun", "Hook"]);
  });

  it("narrows each patch to that ability and drops the patches left empty", () => {
    expect(filterPatches(h, "Hook").map((p) => p.changes.map((c) => c.text))).toEqual([["a"]]);
    expect(filterPatches(h, "Gun").map((p) => p.date)).toEqual(["2021-01-01", "2020-01-01"]);
    expect(filterPatches(h, null)).toBe(h.patches);
    expect(filterPatches(h, "Nothing")).toEqual([]);
  });
});

describe("small readings", () => {
  it("parses only real ISO dates", () => {
    expect(parseDate("2016-05-24")).toBe(Date.UTC(2016, 4, 24) / 86_400_000);
    expect(parseDate("2016-02-30")).toBeNull();
    expect(parseDate("2016-5-24")).toBeNull();
    expect(parseDate("")).toBeNull();
  });

  it("drops the decimals of a whole number and keeps two otherwise", () => {
    expect(trimValue(75, "en")).toBe("75");
    expect(trimValue(1.5, "en")).toBe("1.50");
    // Java formats in the reader's locale, and so does this.
    expect(trimValue(1.5, "it")).toBe("1,50");
  });
});
