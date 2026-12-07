// Port of ArmouryVocabTest.kt. Runs against the shipped dataset rather than a fixture,
// because the failure guarded against is a dataset update introducing a word nobody
// translated - which a fixture would keep passing through.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWeaponSet } from "../../src/data/model";
import en from "../../src/i18n/en.json";
import { vocabId } from "../../src/screens/stadium/vocab";

const weapons = parseWeaponSet(
  JSON.parse(readFileSync(path.resolve(__dirname, "../../../app/src/main/assets/weapons.json"), "utf8")),
);

describe("ArmouryVocab", () => {
  it("the dataset is actually loaded", () => {
    // Without this, an empty parse would make every other test in here vacuously green.
    expect(weapons.stadiumItems.length).toBeGreaterThan(50);
  });

  it("every armoury stat has a translation", () => {
    const unknown = [...new Set(weapons.stadiumItems.flatMap((i) => i.buffs).map((b) => b.stat))]
      .filter((s) => vocabId(s) === null)
      .sort();
    expect(unknown, "add these to vocabId in vocab.ts").toEqual([]);
  });

  it("every rarity and category has a translation", () => {
    const unknown = [...new Set(weapons.stadiumItems.flatMap((i) => [i.rarity, i.category]))]
      .filter((w) => w.trim() !== "")
      .filter((w) => vocabId(w) === null)
      .sort();
    expect(unknown, "add these to vocabId in vocab.ts").toEqual([]);
  });

  it("capitalisation in the data does not decide the language", () => {
    expect(vocabId("Shields")).toBe(vocabId("shields"));
    expect(vocabId("shields")).not.toBeNull();
  });

  it("points only at strings that exist", () => {
    const table = en as Record<string, unknown>;
    const words = ["weapon", "ability", "survival", "gadget", "common", "rare", "epic", "legendary", "health", "armor", "shields",
      "weapon power", "attack speed", "ability power", "move speed", "weapon lifesteal", "ability lifesteal", "max ammo", "cooldown reduction"];
    for (const w of words) {
      const id = vocabId(w);
      expect(id, w).not.toBeNull();
      expect(typeof table[id!], `${w} -> ${id}`).toBe("string");
    }
    expect(vocabId("constructor")).toBeNull();
  });
});
