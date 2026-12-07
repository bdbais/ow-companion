// Shared builders for the wiki tests: the shipped dataset, read from the Android module the
// same way the sim tests do, and small hand-made heroes for the rules.

import { readFileSync } from "node:fs";
import path from "node:path";
import { parseWeaponSet, parseWikiData, parseWeaponSpec, type HeroWiki, type PatchEntry, type WeaponSet, type WikiData } from "../../src/data/model";

const ASSETS = path.resolve(__dirname, "../../../app/src/main/assets");

let weapons: WeaponSet | null = null;
let wiki: WikiData | null = null;

export function shippedWeapons(): WeaponSet {
  return (weapons ??= parseWeaponSet(JSON.parse(readFileSync(path.join(ASSETS, "weapons.json"), "utf8"))));
}

export function shippedWiki(): WikiData {
  return (wiki ??= parseWikiData(JSON.parse(readFileSync(path.join(ASSETS, "wiki.json"), "utf8"))));
}

export function hero(overrides: Partial<HeroWiki> = {}): HeroWiki {
  return {
    key: "test",
    name: "Test",
    color: "#ff8800",
    role: "damage",
    subrole: null,
    description: null,
    location: null,
    age: null,
    birthday: null,
    health: 250,
    shields: 0,
    armor: 0,
    totalHitpoints: 250,
    portrait: null,
    abilities: [],
    releaseDate: null,
    heroNumber: null,
    perks: [],
    patches: [],
    matchups: [],
    extraAbilities: [],
    ...overrides,
  };
}

export function patch(date: string, overrides: Partial<PatchEntry> = {}): PatchEntry {
  return { date, mode: "owpvp", changes: [], stats: [], comments: [], ...overrides };
}

export function weapon(init: Parameters<typeof parseWeaponSpec>[0]) {
  return parseWeaponSpec(init);
}
