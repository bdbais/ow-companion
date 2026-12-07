// Port of ui/chart/ChartState.kt plus the pure parts of ChartViewModel.kt: the filters, the
// sort orders, the inputs a simulated row depends on, and the simulation of one row. Kept
// free of the DOM so the worker and the tests can both use it.

import type { Hero, WeaponSet, WeaponSpec } from "../../data/model";
import { makeCrosshair } from "../../sim/enemy";
import { heroOf, isChargeScaled, weaponId } from "../../sim/model";
import { MODIFIER_KEYS, Modifiers, type ModifierFlags } from "../../sim/modifiers";
import { MAX_TIME, Simulator, TIMESCALE } from "../../sim/simulator";
import { WeaponModel } from "../../sim/weaponModel";

// --- filters ----------------------------------------------------------------------------

/** Broad weapon families, used for filtering. A weapon can belong to more than one. */
export const WEAPON_CATEGORIES = ["Hitscan", "Projectile", "Shotgun", "Beam", "Melee"] as const;
export type WeaponCategory = (typeof WEAPON_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<WeaponCategory, string> = {
  Hitscan: "weapon_hitscan",
  Projectile: "weapon_projectile",
  Shotgun: "weapon_shotgun",
  Beam: "weapon_beam",
  Melee: "weapon_melee",
};

export function categoriesOf(spec: WeaponSpec): Set<WeaponCategory> {
  const type = spec.type;
  const out = new Set<WeaponCategory>();
  if (type.includes("melee")) out.add("Melee");
  if (type.includes("beam")) out.add("Beam");
  if (type.includes("shotgun")) out.add("Shotgun");
  if (type.includes("hitscan")) out.add("Hitscan");
  if (type.includes("projectile")) out.add("Projectile");
  return out;
}

/** Which mouse button fires a weapon. Unlabelled weapons (melee, transforms) are primary. */
export const FIRE_MODES = ["Primary", "Secondary"] as const;
export type FireMode = (typeof FIRE_MODES)[number];
export const FIRE_MODE_LABEL: Record<FireMode, string> = { Primary: "fire_primary", Secondary: "fire_secondary" };

export function fireModeOf(spec: WeaponSpec): FireMode {
  return spec.mousebutton === "M2" ? "Secondary" : "Primary";
}

export const HERO_ROLES = ["Tank", "Damage", "Support"] as const;
export type HeroRole = (typeof HERO_ROLES)[number];
export const ROLE_LABEL: Record<HeroRole, string> = { Tank: "role_tank", Damage: "role_damage", Support: "role_support" };
// The reference dataset says "healer"; Blizzard's own roster says "support".
const ROLE_KEYS: Record<HeroRole, string[]> = { Tank: ["tank"], Damage: ["damage"], Support: ["support", "healer"] };

export function roleOf(role: string | null | undefined): HeroRole | null {
  if (role == null) return null;
  const lower = role.toLowerCase();
  return HERO_ROLES.find((r) => ROLE_KEYS[r].includes(lower)) ?? null;
}

export const SORT_ORDERS = ["Dps", "DpsWithoutReload", "Accuracy", "CritAccuracy", "TimeToKill", "Hero"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];
export const SORT_LABEL: Record<SortOrder, string> = {
  Dps: "sort_dps",
  DpsWithoutReload: "sort_dps_no_reload",
  Accuracy: "sort_accuracy",
  CritAccuracy: "sort_crit_accuracy",
  TimeToKill: "sort_time_to_kill",
  Hero: "sort_hero",
};

// --- modifiers --------------------------------------------------------------------------

/** The chart's modifier chips, in the Android order. */
export const MODIFIER_TOGGLES: readonly { label: string; key: keyof ModifierFlags }[] = [
  { label: "modifier_armor", key: "armor" },
  { label: "modifier_damage_boost", key: "damageBoost" },
  { label: "modifier_discord", key: "discord" },
  { label: "modifier_nano_damage", key: "nanoboostOffence" },
  { label: "modifier_nano_defence", key: "nanoboostDefence" },
  { label: "modifier_supercharger", key: "supercharger" },
  { label: "modifier_amplification_matrix", key: "amplificationMatrix" },
  { label: "modifier_fortify", key: "fortify" },
  { label: "modifier_breather", key: "takeABreather" },
  { label: "modifier_power_block", key: "powerBlock" },
  { label: "modifier_nemesis_block", key: "nemesisBlock" },
  { label: "modifier_spike_guard", key: "spikeGuard" },
  { label: "modifier_overrun", key: "overrun" },
  { label: "modifier_cardiac", key: "cardiacOverdrive" },
  { label: "modifier_burning", key: "burning" },
  { label: "modifier_kitsune_rush", key: "kitsuneRush" },
];

export type Flags = Partial<ModifierFlags>;

/** Plain flags (what crosses to the worker and into storage) from a Modifiers. */
export function flagsOf(m: Modifiers): ModifierFlags {
  const out = {} as ModifierFlags;
  for (const k of MODIFIER_KEYS) out[k] = m[k];
  return out;
}

export function flagsKey(f: Flags): string {
  return MODIFIER_KEYS.map((k) => (f[k] ? "1" : "0")).join("");
}

// --- state ------------------------------------------------------------------------------

/** One weapon's simulated result, packed for the trip back from the worker. */
export interface PackedTrain {
  readonly dps: number;
  readonly dpsWithoutReload: number;
  readonly accuracy: number;
  readonly critAccuracy: number;
  readonly timeToKill: number;
  readonly height: number;
  /** Five numbers per shot: time, duration (NaN when instantaneous), damage, width, height. */
  readonly shots: Float64Array;
}
export const SHOT_STRIDE = 5;

/** A weapon paired with its simulated result and the hero it belongs to. */
export interface ChartRow {
  readonly id: string;
  readonly spec: WeaponSpec;
  readonly hero: Hero | null;
  readonly train: PackedTrain;
}

export interface ChartSettings {
  distance: number;
  aimX: number;
  aimZ: number;
  modifiers: Modifiers;
  roles: ReadonlySet<HeroRole>;
  categories: ReadonlySet<WeaponCategory>;
  fireModes: ReadonlySet<FireMode>;
  sortOrder: SortOrder;
  /** Zarya's charge, 0-100. Only her Particle Cannon reads it. */
  energy: number;
}

export const DEFAULT_SETTINGS: ChartSettings = {
  distance: 5,
  aimX: 0,
  aimZ: 1,
  modifiers: Modifiers.NONE,
  roles: new Set(HERO_ROLES),
  categories: new Set(WEAPON_CATEGORIES),
  fireModes: new Set(FIRE_MODES),
  sortOrder: "Dps",
  energy: 0,
};

/** Ceiling on averaging passes; the simulator scales down from here per weapon. */
export const MAX_TRIALS = 32;
export const DEBOUNCE_MILLIS = 60;
export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 4;
export const MAX_DISTANCE = 60;

/**
 * Everything a simulated row depends on. Filters and sort order are deliberately absent:
 * narrowing a filter hides rows, it does not change what the remaining ones say.
 */
export function simInputsKey(s: Pick<ChartSettings, "distance" | "aimX" | "aimZ" | "modifiers" | "energy">): string {
  return [s.distance, s.aimX, s.aimZ, flagsKey(s.modifiers), s.energy].join("|");
}

/** The weapons the filters let through, in dataset order. */
export function visibleWeapons(set: WeaponSet, s: Pick<ChartSettings, "roles" | "categories" | "fireModes">): WeaponSpec[] {
  return set.weapons.filter((spec) => {
    const role = roleOf(heroOf(set, spec.hero)?.role);
    const roleVisible = role === null || s.roles.has(role);
    if (!roleVisible) return false;
    let anyCategory = false;
    for (const c of categoriesOf(spec)) if (s.categories.has(c)) anyCategory = true;
    return anyCategory && s.fireModes.has(fireModeOf(spec));
  });
}

const byDesc = (f: (r: ChartRow) => number) => (a: ChartRow, b: ChartRow) => cmp(f(b), f(a));
const byAsc = (f: (r: ChartRow) => number) => (a: ChartRow, b: ChartRow) => cmp(f(a), f(b));
/** Kotlin's Double.compareTo: NaN above everything, so it sorts consistently. */
function cmp(a: number, b: number): number {
  if (Number.isNaN(a)) return Number.isNaN(b) ? 0 : 1;
  if (Number.isNaN(b)) return -1;
  return a < b ? -1 : a > b ? 1 : 0;
}
const str = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function comparatorFor(order: SortOrder): (a: ChartRow, b: ChartRow) => number {
  switch (order) {
    case "Dps":
      return byDesc((r) => r.train.dps);
    case "DpsWithoutReload":
      return byDesc((r) => r.train.dpsWithoutReload);
    case "Accuracy":
      return byDesc((r) => r.train.accuracy);
    // Weapons that cannot crit sort last rather than tying at zero with those that miss.
    case "CritAccuracy":
      return byDesc((r) => (r.spec.critFactor === 1.0 ? -1.0 : r.train.critAccuracy));
    case "TimeToKill":
      return byAsc((r) => r.train.timeToKill);
    case "Hero":
      return (a, b) => str(a.spec.hero, b.spec.hero) || str(a.spec.name, b.spec.name);
  }
}

/** Whether anything on screen actually cares about the charge setting. */
export function anyChargeScaled(rows: readonly ChartRow[]): boolean {
  return rows.some((r) => isChargeScaled(r.spec.behavior));
}

// --- simulation (runs in the worker) ------------------------------------------------------

export interface ChartJob {
  ids: string[];
  distance: number;
  aimX: number;
  aimZ: number;
  flags: Flags;
  energy: number;
}

/**
 * Rate-of-fire buffs and the charge are baked into a weapon's timing, so models are rebuilt
 * when either changes and cached otherwise.
 */
export class ModelCache {
  private key: string | null = null;
  private models = new Map<string, WeaponModel>();

  get(spec: WeaponSpec, speedFactor: number, charge = 0.0): WeaponModel {
    const key = `${speedFactor}|${charge}`;
    if (key !== this.key) {
      this.key = key;
      this.models = new Map();
    }
    const id = weaponId(spec);
    let model = this.models.get(id);
    if (!model) {
      model = new WeaponModel(spec, speedFactor, charge);
      this.models.set(id, model);
    }
    return model;
  }
}

export function packTrain(train: import("../../sim/simulator").ShotTrain): PackedTrain {
  const shots = new Float64Array(train.shots.length * SHOT_STRIDE);
  train.shots.forEach((s, i) => {
    const o = i * SHOT_STRIDE;
    shots[o] = s.time;
    shots[o + 1] = s.duration ?? Number.NaN;
    shots[o + 2] = s.damage;
    shots[o + 3] = s.width;
    shots[o + 4] = s.height;
  });
  return {
    dps: train.dps,
    dpsWithoutReload: train.dpsWithoutReload,
    accuracy: train.accuracy,
    critAccuracy: train.critAccuracy,
    timeToKill: train.timeToKill,
    height: train.height,
    shots,
  };
}

/** One row exactly as ChartViewModel.simulate does it. */
export function simulateRow(
  simulator: Simulator,
  models: ModelCache,
  spec: WeaponSpec,
  job: Omit<ChartJob, "ids">,
): PackedTrain {
  const modifiers = new Modifiers(job.flags);
  const charge = job.energy / 100.0;
  const model = models.get(spec, modifiers.attackSpeedFactor, charge);
  const crosshair = makeCrosshair({ x: job.aimX, z: job.aimZ, distance: job.distance });
  return packTrain(simulator.simulateMean(model, crosshair, modifiers, { maxTrials: MAX_TRIALS, charge }));
}

// --- drawing geometry (ChartRowView.kt) ---------------------------------------------------

/** Width of the fixed label column that stays put while the timeline scrolls. */
export const LABEL_COLUMN = 176;
/** Left gutter before t=0, shared by the rows and the time axis. */
export const CHART_PADDING_LEFT = 8;
/** Minimum row height, so short-lived weapons still get a legible strip. */
export const MIN_ROW_HEIGHT = 46;
/** A perked weapon needs a third line to say which perk. */
export const PERK_ROW_HEIGHT = 60;

/** Timeline width in px at the given zoom. */
export function chartWidth(zoom: number): number {
  return CHART_PADDING_LEFT * 2 + MAX_TIME * TIMESCALE * zoom;
}

export function timeToPx(time: number, zoom: number): number {
  return CHART_PADDING_LEFT + time * TIMESCALE * zoom;
}

export function rowHeightOf(row: ChartRow): number {
  const floor = row.spec.perk !== null ? PERK_ROW_HEIGHT : MIN_ROW_HEIGHT;
  return Math.max(floor, row.train.height);
}

/** A weapon that cannot reach the target at this distance. */
export function isOutOfRange(spec: WeaponSpec, distance: number): boolean {
  const range = spec.damage.maxRange;
  return range !== null && distance > range;
}

/** Label every second when there is room, otherwise thin them out. */
export function labelStep(zoom: number): number {
  return zoom >= 0.8 ? 1 : zoom >= 0.5 ? 2 : 5;
}
