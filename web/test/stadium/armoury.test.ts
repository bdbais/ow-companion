// The Armory's arithmetic: which items a hero sees, what can be afforded, what a tap does,
// the saved builds, and the off-thread computation the screen hands to its worker.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWeaponSet, type StadiumItem } from "../../src/data/model";
import { applyStadiumItems } from "../../src/sim/stadiumStats";
import { heroOf } from "../../src/sim/model";
import {
  canAfford,
  categoriesOf,
  defaultBuildName,
  heroItems,
  heroWeapon,
  percentStats,
  spentOn,
  toggle,
  visibleItems,
} from "../../src/screens/stadium/armoury";
import { BUILDS_KEY, BuildRepository, type BuildStore } from "../../src/screens/stadium/builds";
import { compute } from "../../src/screens/stadium/compute";

const set = parseWeaponSet(JSON.parse(readFileSync(path.resolve(__dirname, "../../../app/src/main/assets/weapons.json"), "utf8")));

const item = (name: string, cost: number, category = "Weapon"): StadiumItem => ({
  name, hero: "All heroes", category, rarity: "Common", cost, buffs: [], description: "",
});

describe("a hero's Armory", () => {
  const hero = set.heroes[0].name;
  const items = heroItems(set, hero);

  it("holds the general items plus this hero's own, cheapest first", () => {
    expect(items.length).toBeGreaterThan(20);
    expect(items.every((i) => i.hero === "All heroes" || i.hero === hero)).toBe(true);
    for (let i = 1; i < items.length; i++) expect(items[i].cost ?? 0).toBeGreaterThanOrEqual(items[i - 1].cost ?? 0);
  });

  it("offers each category once, and the first one is what opens", () => {
    const cats = categoriesOf(items);
    expect(new Set(cats).size).toBe(cats.length);
    expect(visibleItems(items, cats[0]).every((i) => i.category === cats[0])).toBe(true);
    expect(visibleItems(items, "")).toHaveLength(items.length);
  });

  it("measures the hardest-hitting gun, never the generic melee", () => {
    const w = heroWeapon(set, hero)!;
    expect(w.hero).toBe(hero);
    expect(w.name).not.toBe("Quick Melee");
  });
});

describe("the budget", () => {
  const items = [item("A", 3000), item("B", 4000), item("C", 5000)];

  it("refuses an item that would overspend, and always lets one go", () => {
    let selected: Set<string> = new Set();
    selected = toggle("A", items, selected, 8000);
    selected = toggle("B", items, selected, 8000);
    expect(spentOn(items, selected)).toBe(7000);
    expect(canAfford(items[2], items, selected, 8000)).toBe(false);
    expect([...toggle("C", items, selected, 8000)].sort()).toEqual(["A", "B"]);
    // A chosen item stays affordable even after the budget drops below what was spent.
    expect(canAfford(items[0], items, selected, 1000)).toBe(true);
    expect([...toggle("A", items, selected, 1000)]).toEqual(["B"]);
  });

  it("reports only the percentages a build moved", () => {
    const hero = heroOf(set, set.heroes[0].name);
    expect(percentStats(applyStadiumItems(hero, []))).toEqual([]);
    const power = set.stadiumItems.find((i) => i.buffs.some((b) => b.stat.toLowerCase() === "weapon power" && b.percent))!;
    const keys = percentStats(applyStadiumItems(hero, [power])).map(([k]) => k);
    expect(keys).toContain("stat_weapon_power");
  });
});

describe("saved builds", () => {
  const memory = (): BuildStore & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  };
  const build = (id: string, hero = "Ana") => ({ id, name: `n${id}`, hero, weapon: "w", items: ["x"], savedAt: 1 });

  it("saves, replaces by id, clones under a new id and deletes", () => {
    const store = memory();
    const repo = new BuildRepository(store);
    expect(repo.all()).toEqual([]);
    repo.save(build("1"));
    repo.save({ ...build("1"), name: "renamed" });
    expect(repo.all().map((b) => b.name)).toEqual(["renamed"]);
    const cloned = repo.clone("1", 99);
    expect(cloned).toHaveLength(2);
    expect(cloned[1].name).toBe("renamed (copy)");
    expect(cloned[1].id).not.toBe("1");
    expect(cloned[1].savedAt).toBe(99);
    expect(repo.delete("1").map((b) => b.name)).toEqual(["renamed (copy)"]);
    expect(JSON.parse(store.data.get(BUILDS_KEY)!).builds).toHaveLength(1);
  });

  it("survives a broken or missing store", () => {
    const store = memory();
    store.data.set(BUILDS_KEY, "{not json");
    expect(new BuildRepository(store).all()).toEqual([]);
    const none = new BuildRepository(null);
    expect(none.save(build("2"))).toHaveLength(1);
    const throwing: BuildStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(new BuildRepository(throwing).all()).toEqual([]);
  });

  it("names a new build after the hero and how many it already has", () => {
    expect(defaultBuildName("Ana", 2)).toBe("Ana build 3");
  });
});

describe("the worker's computation", () => {
  const hero = set.heroes.find((h) => heroWeapon(set, h.name) && set.weapons.some((w) => w.hero === h.name))!.name;
  const weapon = heroWeapon(set, hero)!;

  it("finds a build that is worth more than nothing, within budget", () => {
    const started = performance.now();
    const suggestion = compute({ id: 1, kind: "suggest", weapon, items: set.stadiumItems, budget: 10_000 });
    const elapsed = performance.now() - started;
    expect(suggestion.kind).toBe("suggest");
    if (suggestion.kind !== "suggest") return;
    const chosen = set.stadiumItems.filter((i) => suggestion.names.includes(i.name));
    expect(chosen.reduce((s, i) => s + (i.cost ?? 0), 0)).toBeLessThanOrEqual(10_000);
    const dps = compute({ id: 2, kind: "dps", weapon, chosen });
    expect(dps.kind).toBe("dps");
    if (dps.kind === "dps" && chosen.length > 0) expect(dps.dps).toBeGreaterThan(dps.base);
    // Recorded so the choice of a worker stays justified: well over a frame.
    console.info(`suggest for ${hero}: ${elapsed.toFixed(0)} ms`);
  });
});
