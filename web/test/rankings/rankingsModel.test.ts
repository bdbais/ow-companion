// The rankings' filters and the lists that need no simulation (LeaderboardViewModel.kt,
// Combo.kt), plus a sanity check of the peak search the Weapons tab runs in its workers.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWeaponSet, parseWikiData, type Hero } from "../../src/data/model";
import { DamageOptimizer } from "../../src/sim/damageOptimizer";
import { heroOf, weaponId } from "../../src/sim/model";
import { WeaponModel } from "../../src/sim/weaponModel";
import {
  ALL_ROLES,
  NO_BUFFS,
  arrivedInEra,
  buffModifiers,
  comboSteps,
  rankCombos,
  rankHealing,
  rankPeaks,
  rankUltimates,
  releasedDates,
  visible,
  visibleCombos,
  type Filters,
} from "../../src/screens/rankings/rankingsModel";
import { attackersOf, targetsOf } from "../../src/screens/rankings/targets";

const data = path.resolve(__dirname, "../..", "public/data");
const load = (name: string): unknown => JSON.parse(readFileSync(path.join(data, name), "utf8"));
const set = parseWeaponSet(load("weapons.json"));
const wiki = parseWikiData(load("wiki.json"));
const released = releasedDates(wiki.heroes);
const all: Filters = { roles: ALL_ROLES, era: "All", released };

describe("filters", () => {
  it("keeps heroes with no known release date", () => {
    expect(arrivedInEra({ ...all, era: "Newest" }, "Nobody we know")).toBe(true);
  });

  it("narrows by release date", () => {
    const newest = { ...all, era: "Newest" as const };
    for (const [name, date] of released) expect(arrivedInEra(newest, name)).toBe(date >= "2025-01-01");
    expect(arrivedInEra(all, "Reaper")).toBe(true);
  });

  it("applies role and era to any list, and keeps items without a hero", () => {
    const items: (Hero | null)[] = [...set.heroes, null];
    const tanks = visible({ ...all, roles: new Set(["Tank"]) }, items, (h) => h);
    expect(tanks).toContain(null);
    expect(tanks.filter((h) => h !== null).every((h) => /tank/i.test(h!.role))).toBe(true);
  });
});

describe("lists without simulation", () => {
  it("ranks ultimates by single-cast damage and counts the rest", () => {
    const { entries, withoutDamage } = rankUltimates(set);
    expect(entries.length + withoutDamage).toBe(set.ultimates.length);
    entries.forEach((e, i) => {
      expect(e.rank).toBe(i + 1);
      if (i > 0) expect(entries[i - 1].ultimate.damage!).toBeGreaterThanOrEqual(e.ultimate.damage!);
    });
  });

  it("ranks weapon healing only", () => {
    const healing = rankHealing(set);
    expect(healing.length).toBeGreaterThan(0);
    expect(healing.every((h) => h.source.kind === "weapon")).toBe(true);
    for (let i = 1; i < healing.length; i++) expect(healing[i - 1].healingPerSecond).toBeGreaterThanOrEqual(healing[i].healingPerSecond);
  });

  it("builds Roadhog's opening: abilities, then melee, then the hardest shot", () => {
    const hog = wiki.heroes.find((h) => h.name === "Roadhog")!;
    const steps = comboSteps(hog, set.weapons);
    const melee = steps.findIndex((s) => s.name === "Quick Melee");
    expect(melee).toBeGreaterThan(0);
    expect(steps[melee + 1]?.name).toBe("Scrap Gun");
    console.log(steps.map((s) => `${s.name} ${s.damage}`).join(" + "));
  });

  it("counts a beam as one second of fire", () => {
    const moira = wiki.heroes.find((h) => h.name === "Moira");
    if (!moira) return;
    const last = comboSteps(moira, set.weapons).at(-1)!;
    if (last.perSecond) expect(last.seconds).toBe(1);
  });

  it("ranks combos by total and filters them like the rest", () => {
    const combos = rankCombos(set, wiki.heroes);
    for (let i = 1; i < combos.length; i++) expect(combos[i - 1].total).toBeGreaterThanOrEqual(combos[i].total);
    expect(combos.every((c) => c.steps.length > 1)).toBe(true);
    const supports = visibleCombos({ ...all, roles: new Set(["Support"]) }, combos);
    expect(supports.length).toBeLessThan(combos.length);
  });

  it("offers duel attackers without quick melee, sorted by hero and name", () => {
    const attackers = attackersOf(set);
    expect(attackers.some((w) => w.name === "Quick Melee")).toBe(false);
    const keys = attackers.map((w) => w.hero + w.name);
    expect([...keys].sort()).toEqual(keys);
    expect(targetsOf(set).length).toBeGreaterThan(3);
  });
});

describe("peaks", () => {
  it("keeps each hero's best weapon only", () => {
    const optimizer = new DamageOptimizer();
    const modifiers = buffModifiers(NO_BUFFS);
    const picked = set.weapons.filter((w) => ["Reaper", "Cassidy", "Soldier: 76"].includes(w.hero));
    const started = performance.now();
    const peaks = picked.map((spec) => optimizer.bestFor(new WeaponModel(spec, modifiers.attackSpeedFactor), modifiers));
    const ms = performance.now() - started;
    const ranked = rankPeaks(set, peaks);
    expect(new Set(ranked.map((e) => e.peak.spec.hero)).size).toBe(ranked.length);
    expect(ranked).toHaveLength(3);
    for (const e of ranked) {
      const best = Math.max(...peaks.filter((p) => p.spec.hero === e.peak.spec.hero).map((p) => p.dps));
      expect(e.peak.dps).toBe(best);
      expect(e.hero).toBe(heroOf(set, e.peak.spec.hero));
    }
    console.log(`${picked.length} weapons swept in ${Math.round(ms)} ms`);
    console.log(ranked.map((e) => `${e.rank}. ${weaponId(e.peak.spec)} ${e.peak.dps.toFixed(1)} @ ${e.peak.distance} m`).join("\n"));
  });

  it("turns buffs into the modifiers the search may use", () => {
    const m = buffModifiers({ ...NO_BUFFS, nanoboost: true, kitsuneRush: true });
    expect(m.nanoboostOffence).toBe(true);
    expect(m.kitsuneRush).toBe(true);
    expect(m.armor).toBe(false);
    expect(m.attackSpeedFactor).toBeGreaterThan(1);
  });
});
