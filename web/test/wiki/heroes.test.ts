// The roster: search, role filter, the four orders, route lookup and match-up ordering.

import { describe, expect, it } from "vitest";
import { comboTotalLabel, orderMatchups, stanceColour } from "../../src/screens/wiki/HeroDetail";
import {
  findHero,
  HERO_ROLES,
  isNarrowed,
  parseHeroColor,
  roleOf,
  shorthand,
  shortlist,
  visibleHeroes,
  type HeroRole,
} from "../../src/screens/wiki/heroes";
import { hero, patch, shippedWiki } from "./fixtures";

const ALL = new Set<HeroRole>(HERO_ROLES);

const roster = [
  hero({ key: "b", name: "Bravo", role: "tank", totalHitpoints: 600, releaseDate: "2016-05-24", patches: [patch("2020-01-01", { changes: [{ ability: "x", text: "" }] })] }),
  hero({ key: "a", name: "Alpha", role: "support", totalHitpoints: 250, releaseDate: "2024-01-01", abilities: [{ name: "Sleep Dart", description: "", icon: null, damage: null, cooldown: null, castTime: null, damageLines: [], damageUncertain: false }] }),
  hero({ key: "c", name: "Charlie", role: "healer", totalHitpoints: null, releaseDate: null, patches: [patch("2020-01-01", { changes: [{ ability: "x", text: "" }, { ability: "y", text: "" }] })] }),
  hero({ key: "d", name: "Delta", role: "mystery", totalHitpoints: 300 }),
];

const names = (list: { name: string }[]) => list.map((h) => h.name);

describe("visibleHeroes", () => {
  it("sorts by name, newest release, health and most changed", () => {
    expect(names(visibleHeroes(roster, { query: "", roles: ALL, sort: "Name" }))).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
    expect(names(visibleHeroes(roster, { query: "", roles: ALL, sort: "Release" }))).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
    expect(names(visibleHeroes(roster, { query: "", roles: ALL, sort: "Health" }))).toEqual(["Bravo", "Delta", "Alpha", "Charlie"]);
    expect(names(visibleHeroes(roster, { query: "", roles: ALL, sort: "Changes" }))).toEqual(["Charlie", "Bravo", "Alpha", "Delta"]);
  });

  it("filters by role, with healer counted as support and an unknown role always shown", () => {
    const supports = visibleHeroes(roster, { query: "", roles: new Set<HeroRole>(["Support"]), sort: "Name" });
    expect(names(supports)).toEqual(["Alpha", "Charlie", "Delta"]);
    expect(roleOf("Healer")).toBe("Support");
    expect(roleOf("mystery")).toBeNull();
  });

  it("matches hero names and ability names, ignoring case", () => {
    expect(names(visibleHeroes(roster, { query: "brav", roles: ALL, sort: "Name" }))).toEqual(["Bravo"]);
    expect(names(visibleHeroes(roster, { query: "sleep", roles: ALL, sort: "Name" }))).toEqual(["Alpha"]);
    expect(names(visibleHeroes(roster, { query: "   ", roles: ALL, sort: "Name" }))).toHaveLength(4);
  });

  it("also matches the name in the reader's language", () => {
    const local = (s: string | null) => (s === "Alpha" ? "Alfa" : s ?? "");
    expect(names(visibleHeroes(roster, { query: "alfa", roles: ALL, sort: "Name" }, local))).toEqual(["Alpha"]);
  });

  it("narrows to the shortlist, in its order, when the shorthand is typed in full", () => {
    const heroes = shippedWiki().heroes;
    const typed = `  ${shorthand().toUpperCase()} `;
    expect(isNarrowed(typed)).toBe(true);
    const visible = visibleHeroes(heroes, { query: typed, roles: new Set<HeroRole>(), sort: "Health" });
    expect(names(visible)).toEqual(shortlist());
    expect(visible).toHaveLength(3);
    // Nothing a real search reaches: no hero is called that.
    expect(heroes.some((h) => h.name.toLowerCase() === shorthand().toLowerCase())).toBe(false);
  });
});

describe("combo total", () => {
  it("fills the numbered decimal placeholder i18n's format() does not read", () => {
    expect(comboTotalLabel(2.5)).toBe("Total, over about 2.5 s of casting");
    expect(comboTotalLabel(2)).toContain("2.0 s");
  });
});

describe("route lookup", () => {
  it("finds a hero by key, then by name, ignoring case", () => {
    expect(findHero(roster, "c")?.name).toBe("Charlie");
    expect(findHero(roster, "BRAVO")?.key).toBe("b");
    expect(findHero(roster, "nobody")).toBeNull();
    expect(findHero(roster, undefined)).toBeNull();
  });
});

describe("colours and match-ups", () => {
  it("trusts only a #rrggbb colour", () => {
    expect(parseHeroColor("#718ab3", "x")).toBe("#718ab3");
    expect(parseHeroColor("718ab3", "x")).toBe("x");
    expect(parseHeroColor("#zzzzzz", "x")).toBe("x");
    expect(parseHeroColor(null, "x")).toBe("x");
  });

  it("orders hardest first, ungraded last, then by name", () => {
    const m = (opponent: string, stance: string | null) => ({
      opponent, key: opponent, role: "tank", matchup: "", synergy: "", rating: null, stance, priority: null, risk: null,
    });
    const ordered = orderMatchups([m("Zed", null), m("Bob", "strong"), m("Amy", "strong"), m("Cid", "very-weak")]);
    expect(ordered.map((x) => x.opponent)).toEqual(["Cid", "Amy", "Bob", "Zed"]);
    expect(stanceColour(null)).toBeNull();
    expect(stanceColour("even")).toBe("var(--steel)");
    // Every graded stance gets a colour of its own.
    const graded = ["very-weak", "weak", "even", "strong", "very-strong"].map(stanceColour);
    expect(new Set(graded).size).toBe(5);
  });
});
