// Types and parsers for weapons.json and wiki.json.
//
// Port of the Android app's kotlinx.serialization data classes (sim/Model.kt,
// sim/StadiumBuild.kt, data/model/HeroWiki.kt) decoded with `Json { ignoreUnknownKeys = true }`.
// The parsers keep that decoder's contract: unknown keys are ignored, missing keys take the
// Kotlin default, a missing required key or an explicit null on a non-nullable field throws.
// Every nullable field comes out as `null` (never `undefined`), so callers test one value.
//
// Specs are expected to be *normalised* by the dataset pipeline: defaults resolved, beams
// converted from damage per second to damage per tick, `shotTime` derived from `fireRate`.
// Normalisation is a build-time concern so the engine never has to guess whether a value has
// been through it already.

// --- weapons.json --------------------------------------------------------------------------

/**
 * Weapons whose damage or timing cannot be expressed by the shared rules. An explicit field so
 * the dataset declares the exception rather than the engine pattern-matching on names.
 * Values are the JSON serial names.
 */
export const WeaponBehavior = {
  Standard: "standard",
  /** Roadhog's alt fire: a slug up close, a spread of pellets past `rangeBall`. */
  ScrapGunSecondary: "scrapGunSecondary",
  /** Zarya: damage scales with charge energy and cuts off hard at max range. */
  ParticleCannon: "particleCannon",
  /** Symmetra: damage steps up through charge levels while the beam is held. */
  PhotonProjector: "photonProjector",
  /** Doomfist: ammo regenerates one round at a time instead of reloading in full. */
  HandCannon: "handCannon",
  /** Damage rises with how long the trigger was held (Symmetra alt fire, Mizuki's glaive). */
  ChargeScaled: "chargeScaled",
} as const;
export type WeaponBehavior = (typeof WeaponBehavior)[keyof typeof WeaponBehavior];

const BEHAVIORS: ReadonlySet<string> = new Set(Object.values(WeaponBehavior));

/** An ultimate's headline damage: burst, not sustained fire, so ranked on its own. */
export interface UltimateSpec {
  hero: string;
  name: string;
  /** Damage one cast can deal, or null when the ultimate deals none. */
  damage: number | null;
  /** Every damage figure the wiki lists, verbatim. */
  detail: string | null;
  duration: number | null;
  radius: number | null;
  description: string;
  /** True when the figure is a channel total, not a burst. */
  sustained: boolean;
  /** True when the wiki's figure is not a single-cast total and cannot honestly be one. */
  unrankable: boolean;
}

/** A healing source. An ally being healed is not dodging, so the rate is arithmetic. */
export interface HealingSpec {
  hero: string;
  name: string;
  /** `weapon` or `ultimate`: the two are not comparable and are ranked apart. */
  kind: string;
  /** True when the rate is the wiki's own figure rather than one derived here. */
  statedHps: boolean;
  healPerShot: number | null;
  healPerSecond: number | null;
  fireRate: number | null;
  ammo: number | null;
  reloadTime: number | null;
  detail: string | null;
}

export interface DatasetMeta {
  source: string;
  patch: string;
  generatedBy: string;
  normalized: boolean;
}

export interface Hero {
  key: string;
  name: string;
  /** Hex string, e.g. `#718ab3`; the chart colours each weapon by its hero. */
  color: string;
  role: string;
  /** File name under `heroes/`. */
  portrait: string | null;
  health: number | null;
  shields: number | null;
  armor: number | null;
  /** Ability names, so a build can show which of them an item touches. */
  abilities: string[];
}

export interface DamageSpec {
  /** One value, or `[near, far]` when `falloff` is set. */
  dpshot: number[];
  /** `[startRange, endRange]` in metres over which damage ramps from near to far. */
  falloff: number[] | null;
  /** Hard cutoff in metres: beyond it the weapon does nothing. */
  maxRange: number | null;
  /** Damage-over-time weapons deal `dpshot` this many times per shot. */
  segments: number | null;
  /** Seconds a single shot's effect lasts, for beams and damage-over-time weapons. */
  duration: number | null;
  /** Damage per second, before normalisation into per-tick damage. */
  dps: number | null;
  /** Multipliers per charge level, for PhotonProjector. */
  dpsFactors: number[] | null;
  /** Seconds of sustained fire needed to reach the next charge level. */
  levelChargingTime: number | null;
  /** Damage of the single close-range slug, for ScrapGunSecondary. */
  dpshotBall: number | null;
  /** Distance in metres within which the slug, rather than the spread, applies. */
  rangeBall: number | null;
  /** `[atMinimumCharge, atFullCharge]` for ChargeScaled. */
  chargeDamage: number[] | null;
  /** Seconds of holding the trigger to reach full charge. */
  chargeTime: number | null;
}

export interface SpreadSpec {
  /** Full cone angle in degrees, constant. */
  angle: number | null;
  /** Cone angle in degrees at its tightest, for weapons that bloom as they fire. */
  minAngle: number | null;
  /** Cone angle in degrees once fully bloomed. */
  maxAngle: number | null;
  /** `[from, to]` rounds spent over which the cone grows from min to max. */
  spreadingAmmoRange: number[] | null;
  /** Fixed per-pellet offsets as `[yaw, pitch]` degree pairs. */
  constantAngles: number[][] | null;
  /** Whether the fixed pattern is rotated by a random angle on every shot. */
  randomlyRotated: boolean;
  fixedAngle: number | null;
}

export interface BurstSpec {
  /** Rounds per burst. */
  ammo: number;
  /** Seconds between rounds within a burst. */
  delay: number;
}

export interface WeaponSpec {
  name: string;
  /** Hero display name; matches `Hero.name`. */
  hero: string;
  /** `M1` / `M2` when a hero has more than one firing mode. */
  mousebutton: string | null;
  /** The perk that has to be picked for this weapon to exist at all, if any. */
  perk: string | null;
  /** What the weapon is called without `perk`; null when there is no perk involved. */
  baseWeapon: string | null;
  /** Space-separated traits, e.g. `hitscan shotgun`, `arc projectile`, `projectile EOT`. */
  type: string;
  behavior: WeaponBehavior;
  /** One value, or `[near, far]` for ScrapGunSecondary. */
  pellets: number[];
  damage: DamageSpec;
  spread: SpreadSpec | null;
  /** Projectile speed in m/s; absent for hitscan weapons. */
  velocity: number | null;
  fireRate: number | null;
  shotTime: number | null;
  /**
   * `[atMinimumCharge, atFullCharge]` seconds per shot, for a weapon that fires slower the
   * more it is wound up (Symmetra's alt fire: 0.256 s uncharged, 1.25 s full).
   */
  chargeShotTime: number[] | null;
  tickRate: number | null;
  ammoUsage: number | null;
  /** `[atMinimumCharge, atFullCharge]` rounds spent per shot. */
  chargeAmmoUsage: number[] | null;
  /** Magazine size; null means unlimited. */
  ammo: number | null;
  reloadTime: number | null;
  /** Seconds between the trigger and the shot leaving the barrel. */
  chargeDelay: number | null;
  /** Headshot multiplier; 1.0 for weapons that cannot crit. */
  critFactor: number | null;
  burst: BurstSpec | null;
  /** Zarya's charge, 0-100. */
  energy: number | null;
  energyFactor: number | null;
  /** Seconds attributable to one shot, ignoring reload. */
  dpsPeriodBase: number | null;
  /** Reload time amortised across the magazine. */
  dpsPeriodAdd: number | null;
  /** Damage multiplier when the target is already burning (Mauga's Cha-Cha, Anran). */
  burningFactor: number | null;
  /** Damage per second added through fire once the target is alight. */
  burnDps: number | null;
  /** Fraction of the inter-shot gap a drawn shot may occupy. */
  filling: number | null;
}

export interface StadiumBuff {
  stat: string;
  value: number | null;
  percent: boolean;
  /** Name of the engine field this maps to, or null when the model cannot act on it. */
  simulated: string | null;
}

export interface StadiumItem {
  name: string;
  hero: string;
  /** `Weapon`, `Ability`, `Survival` or `Gadget`. */
  category: string;
  rarity: string;
  cost: number | null;
  buffs: StadiumBuff[];
  description: string;
}

export interface WeaponSet {
  meta: DatasetMeta;
  heroes: Hero[];
  weapons: WeaponSpec[];
  ultimates: UltimateSpec[];
  healing: HealingSpec[];
  stadiumItems: StadiumItem[];
}

// --- wiki.json -----------------------------------------------------------------------------

export interface AbilityWiki {
  name: string | null;
  description: string;
  /** File name under `heroes/`. */
  icon: string | null;
  /**
   * Most damage one cast does to one enemy. Never a sum of the lines below; when
   * `damageUncertain` is set this is the largest single line rather than a stated total.
   */
  damage: number | null;
  cooldown: number | null;
  castTime: number | null;
  damageLines: string[];
  damageUncertain: boolean;
}

export interface ExtraAbility {
  name: string;
  /** `ability` or `perk`; a perk is only true of players who picked it. */
  kind: string;
  damage: number | null;
  cooldown: number | null;
  castTime: number | null;
  lines: string[];
  uncertain: boolean;
}

/** How this hero fares against one opponent, written from the perspective of playing as it. */
export interface MatchupWiki {
  opponent: string;
  /** The opponent's dataset key, for looking up their portrait. */
  key: string;
  /** `tank`, `damage` or `support`. */
  role: string;
  matchup: string;
  synergy: string;
  /** The wiki's verbatim grade, e.g. `EVEN -> WEAK MATCHUP`. */
  rating: string | null;
  /** `very-weak`, `weak`, `even`, `strong`, `very-strong`. */
  stance: string | null;
  /** How urgently to shoot them - a separate axis from who wins the duel. */
  priority: string | null;
  /** `low`, `medium`, `high`, `extreme`. */
  risk: string | null;
}

/** A perk picked mid-match: documented, not simulated. */
export interface PerkWiki {
  name: string;
  /** `minor` or `major`. */
  tier: string;
  description: string;
}

export interface PatchChange {
  ability: string;
  text: string;
}

export interface StatChange {
  ability: string;
  stat: string;
  from: number;
  to: number;
  unit: string | null;
  /** `buff`, `nerf` or `neutral`, judged per stat - a rising cooldown is a nerf. */
  direction: string;
}

export interface PatchEntry {
  date: string;
  /** `owpvp`, `owstadium`, and so on. */
  mode: string;
  changes: PatchChange[];
  stats: StatChange[];
  /** Blizzard's own explanation of the change, when they gave one. */
  comments: string[];
}

export interface HeroWiki {
  key: string;
  name: string;
  color: string;
  role: string;
  subrole: string | null;
  description: string | null;
  location: string | null;
  age: number | null;
  birthday: string | null;
  health: number | null;
  shields: number | null;
  armor: number | null;
  totalHitpoints: number | null;
  portrait: string | null;
  abilities: AbilityWiki[];
  /** ISO date the hero became permanently playable. */
  releaseDate: string | null;
  /** Position in the roster's arrival order; absent for the launch heroes. */
  heroNumber: number | null;
  perks: PerkWiki[];
  patches: PatchEntry[];
  matchups: MatchupWiki[];
  /** Damaging abilities Blizzard's own roster does not list, chiefly perks. */
  extraAbilities: ExtraAbility[];
}

export interface WikiData {
  heroes: HeroWiki[];
}

// --- decoding helpers ----------------------------------------------------------------------

type Obj = Record<string, unknown>;

class DecodeError extends Error {}

function obj(raw: unknown, where: string): Obj {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new DecodeError(`${where}: expected an object`);
  }
  return raw as Obj;
}

function present(o: Obj, k: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && !Number.isNaN(v);
}

function reqStr(o: Obj, k: string, where: string): string {
  const v = o[k];
  if (typeof v !== "string") throw new DecodeError(`${where}.${k}: required string`);
  return v;
}

function str(o: Obj, k: string, def: string, where: string): string {
  if (!present(o, k)) return def;
  const v = o[k];
  if (typeof v !== "string") throw new DecodeError(`${where}.${k}: expected string`);
  return v;
}

function optStr(o: Obj, k: string, where: string): string | null {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new DecodeError(`${where}.${k}: expected string or null`);
  return v;
}

function reqNum(o: Obj, k: string, where: string): number {
  const v = o[k];
  if (!isNum(v)) throw new DecodeError(`${where}.${k}: required number`);
  return v;
}

function num(o: Obj, k: string, def: number, where: string): number {
  if (!present(o, k)) return def;
  const v = o[k];
  if (!isNum(v)) throw new DecodeError(`${where}.${k}: expected number`);
  return v;
}

function optNum(o: Obj, k: string, where: string): number | null {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (!isNum(v)) throw new DecodeError(`${where}.${k}: expected number or null`);
  return v;
}

/** Kotlin `Int?`: a JSON number with no fractional part. */
function optInt(o: Obj, k: string, where: string): number | null {
  const v = optNum(o, k, where);
  if (v !== null && !Number.isInteger(v)) throw new DecodeError(`${where}.${k}: expected integer`);
  return v;
}

function bool(o: Obj, k: string, def: boolean, where: string): boolean {
  if (!present(o, k)) return def;
  const v = o[k];
  if (typeof v !== "boolean") throw new DecodeError(`${where}.${k}: expected boolean`);
  return v;
}

function arr(o: Obj, k: string, where: string): unknown[] | undefined {
  if (!present(o, k)) return undefined;
  const v = o[k];
  if (!Array.isArray(v)) throw new DecodeError(`${where}.${k}: expected array`);
  return v;
}

function list<T>(o: Obj, k: string, where: string, item: (raw: unknown, where: string) => T): T[] {
  const a = arr(o, k, where);
  return a ? a.map((v, i) => item(v, `${where}.${k}[${i}]`)) : [];
}

function numItem(v: unknown, where: string): number {
  if (!isNum(v)) throw new DecodeError(`${where}: expected number`);
  return v;
}

function strItem(v: unknown, where: string): string {
  if (typeof v !== "string") throw new DecodeError(`${where}: expected string`);
  return v;
}

function numList(o: Obj, k: string, def: number[], where: string): number[] {
  return present(o, k) ? list(o, k, where, numItem) : def;
}

function optNumList(o: Obj, k: string, where: string): number[] | null {
  if (o[k] === undefined || o[k] === null) return null;
  return list(o, k, where, numItem);
}

function optNested<T>(o: Obj, k: string, where: string, parse: (raw: unknown, where: string) => T): T | null {
  const v = o[k];
  if (v === undefined || v === null) return null;
  return parse(v, `${where}.${k}`);
}

function nested<T>(o: Obj, k: string, def: () => T, where: string, parse: (raw: unknown, where: string) => T): T {
  if (!present(o, k)) return def();
  return parse(o[k], `${where}.${k}`);
}

// --- weapons.json parsers ------------------------------------------------------------------

export function parseUltimateSpec(raw: unknown, where = "ultimate"): UltimateSpec {
  const o = obj(raw, where);
  return {
    hero: reqStr(o, "hero", where),
    name: reqStr(o, "name", where),
    damage: optNum(o, "damage", where),
    detail: optStr(o, "detail", where),
    duration: optNum(o, "duration", where),
    radius: optNum(o, "radius", where),
    description: str(o, "description", "", where),
    sustained: bool(o, "sustained", false, where),
    unrankable: bool(o, "unrankable", false, where),
  };
}

export function parseHealingSpec(raw: unknown, where = "healing"): HealingSpec {
  const o = obj(raw, where);
  return {
    hero: reqStr(o, "hero", where),
    name: reqStr(o, "name", where),
    kind: str(o, "kind", "weapon", where),
    statedHps: bool(o, "statedHps", false, where),
    healPerShot: optNum(o, "healPerShot", where),
    healPerSecond: optNum(o, "healPerSecond", where),
    fireRate: optNum(o, "fireRate", where),
    ammo: optNum(o, "ammo", where),
    reloadTime: optNum(o, "reloadTime", where),
    detail: optStr(o, "detail", where),
  };
}

export function defaultDatasetMeta(): DatasetMeta {
  return { source: "", patch: "", generatedBy: "", normalized: true };
}

export function parseDatasetMeta(raw: unknown, where = "meta"): DatasetMeta {
  const o = obj(raw, where);
  return {
    source: str(o, "source", "", where),
    patch: str(o, "patch", "", where),
    generatedBy: str(o, "generatedBy", "", where),
    normalized: bool(o, "normalized", true, where),
  };
}

export function parseHero(raw: unknown, where = "hero"): Hero {
  const o = obj(raw, where);
  return {
    key: reqStr(o, "key", where),
    name: reqStr(o, "name", where),
    color: reqStr(o, "color", where),
    role: reqStr(o, "role", where),
    portrait: optStr(o, "portrait", where),
    health: optInt(o, "health", where),
    shields: optInt(o, "shields", where),
    armor: optInt(o, "armor", where),
    abilities: list(o, "abilities", where, strItem),
  };
}

/** Accepts anything shaped like a DamageSpec; missing fields take the Kotlin defaults. */
export function parseDamageSpec(raw: unknown = {}, where = "damage"): DamageSpec {
  const o = obj(raw, where);
  return {
    dpshot: numList(o, "dpshot", [], where),
    falloff: optNumList(o, "falloff", where),
    maxRange: optNum(o, "maxRange", where),
    segments: optNum(o, "segments", where),
    duration: optNum(o, "duration", where),
    dps: optNum(o, "dps", where),
    dpsFactors: optNumList(o, "dpsFactors", where),
    levelChargingTime: optNum(o, "levelChargingTime", where),
    dpshotBall: optNum(o, "dpshotBall", where),
    rangeBall: optNum(o, "rangeBall", where),
    chargeDamage: optNumList(o, "chargeDamage", where),
    chargeTime: optNum(o, "chargeTime", where),
  };
}

export function parseSpreadSpec(raw: unknown = {}, where = "spread"): SpreadSpec {
  const o = obj(raw, where);
  const angles = o.constantAngles;
  return {
    angle: optNum(o, "angle", where),
    minAngle: optNum(o, "minAngle", where),
    maxAngle: optNum(o, "maxAngle", where),
    spreadingAmmoRange: optNumList(o, "spreadingAmmoRange", where),
    constantAngles:
      angles === undefined || angles === null
        ? null
        : list(o, "constantAngles", where, (v, w) => {
            if (!Array.isArray(v)) throw new DecodeError(`${w}: expected array`);
            return v.map((n, i) => numItem(n, `${w}[${i}]`));
          }),
    randomlyRotated: bool(o, "randomlyRotated", false, where),
    fixedAngle: optNum(o, "fixedAngle", where),
  };
}

export function parseBurstSpec(raw: unknown, where = "burst"): BurstSpec {
  const o = obj(raw, where);
  return { ammo: reqNum(o, "ammo", where), delay: reqNum(o, "delay", where) };
}

/** Loose input for building a WeaponSpec by hand (tests, the Stadium screen). */
export type WeaponSpecInput = { name: string; hero: string; type: string } & Partial<
  Omit<WeaponSpec, "name" | "hero" | "type" | "damage" | "spread" | "burst">
> & {
    damage?: Partial<DamageSpec>;
    spread?: Partial<SpreadSpec> | null;
    burst?: BurstSpec | null;
  };

export function parseWeaponSpec(raw: WeaponSpecInput | unknown, where = "weapon"): WeaponSpec {
  const o = obj(raw, where);
  const behavior = str(o, "behavior", WeaponBehavior.Standard, where);
  if (!BEHAVIORS.has(behavior)) throw new DecodeError(`${where}.behavior: unknown value "${behavior}"`);
  return {
    name: reqStr(o, "name", where),
    hero: reqStr(o, "hero", where),
    mousebutton: optStr(o, "mousebutton", where),
    perk: optStr(o, "perk", where),
    baseWeapon: optStr(o, "baseWeapon", where),
    type: reqStr(o, "type", where),
    behavior: behavior as WeaponBehavior,
    pellets: numList(o, "pellets", [1.0], where),
    damage: nested(o, "damage", () => parseDamageSpec({}), where, parseDamageSpec),
    spread: optNested(o, "spread", where, parseSpreadSpec),
    velocity: optNum(o, "velocity", where),
    fireRate: optNum(o, "fireRate", where),
    shotTime: optNum(o, "shotTime", where),
    chargeShotTime: optNumList(o, "chargeShotTime", where),
    tickRate: optNum(o, "tickRate", where),
    ammoUsage: optNum(o, "ammoUsage", where),
    chargeAmmoUsage: optNumList(o, "chargeAmmoUsage", where),
    ammo: optNum(o, "ammo", where),
    reloadTime: optNum(o, "reloadTime", where),
    chargeDelay: optNum(o, "chargeDelay", where),
    critFactor: optNum(o, "critFactor", where),
    burst: optNested(o, "burst", where, parseBurstSpec),
    energy: optNum(o, "energy", where),
    energyFactor: optNum(o, "energyFactor", where),
    dpsPeriodBase: optNum(o, "dpsPeriodBase", where),
    dpsPeriodAdd: optNum(o, "dpsPeriodAdd", where),
    burningFactor: optNum(o, "burningFactor", where),
    burnDps: optNum(o, "burnDps", where),
    filling: optNum(o, "filling", where),
  };
}

export function parseStadiumBuff(raw: unknown, where = "buff"): StadiumBuff {
  const o = obj(raw, where);
  return {
    stat: reqStr(o, "stat", where),
    value: optNum(o, "value", where),
    percent: bool(o, "percent", false, where),
    simulated: optStr(o, "simulated", where),
  };
}

export function parseStadiumItem(raw: unknown, where = "stadiumItem"): StadiumItem {
  const o = obj(raw, where);
  return {
    name: reqStr(o, "name", where),
    hero: str(o, "hero", "All heroes", where),
    category: str(o, "category", "", where),
    rarity: str(o, "rarity", "", where),
    cost: optNum(o, "cost", where),
    buffs: list(o, "buffs", where, parseStadiumBuff),
    description: str(o, "description", "", where),
  };
}

/** Decodes weapons.json. Throws on a malformed file, like the Android decoder. */
export function parseWeaponSet(raw: unknown): WeaponSet {
  const where = "weapons.json";
  const o = obj(raw, where);
  return {
    meta: nested(o, "meta", defaultDatasetMeta, where, parseDatasetMeta),
    heroes: list(o, "heroes", where, parseHero),
    weapons: list(o, "weapons", where, parseWeaponSpec),
    ultimates: list(o, "ultimates", where, parseUltimateSpec),
    healing: list(o, "healing", where, parseHealingSpec),
    stadiumItems: list(o, "stadiumItems", where, parseStadiumItem),
  };
}

// --- wiki.json parsers ---------------------------------------------------------------------

export function parseAbilityWiki(raw: unknown, where = "ability"): AbilityWiki {
  const o = obj(raw, where);
  return {
    name: optStr(o, "name", where),
    description: str(o, "description", "", where),
    icon: optStr(o, "icon", where),
    damage: optNum(o, "damage", where),
    cooldown: optNum(o, "cooldown", where),
    castTime: optNum(o, "castTime", where),
    damageLines: list(o, "damageLines", where, strItem),
    damageUncertain: bool(o, "damageUncertain", false, where),
  };
}

export function parseExtraAbility(raw: unknown, where = "extraAbility"): ExtraAbility {
  const o = obj(raw, where);
  return {
    name: str(o, "name", "", where),
    kind: str(o, "kind", "ability", where),
    damage: optNum(o, "damage", where),
    cooldown: optNum(o, "cooldown", where),
    castTime: optNum(o, "castTime", where),
    lines: list(o, "lines", where, strItem),
    uncertain: bool(o, "uncertain", false, where),
  };
}

export function parseMatchupWiki(raw: unknown, where = "matchup"): MatchupWiki {
  const o = obj(raw, where);
  return {
    opponent: str(o, "opponent", "", where),
    key: str(o, "key", "", where),
    role: str(o, "role", "", where),
    matchup: str(o, "matchup", "", where),
    synergy: str(o, "synergy", "", where),
    rating: optStr(o, "rating", where),
    stance: optStr(o, "stance", where),
    priority: optStr(o, "priority", where),
    risk: optStr(o, "risk", where),
  };
}

export function parsePerkWiki(raw: unknown, where = "perk"): PerkWiki {
  const o = obj(raw, where);
  return {
    name: reqStr(o, "name", where),
    tier: str(o, "tier", "minor", where),
    description: str(o, "description", "", where),
  };
}

export function parsePatchChange(raw: unknown, where = "change"): PatchChange {
  const o = obj(raw, where);
  return { ability: str(o, "ability", "", where), text: str(o, "text", "", where) };
}

export function parseStatChange(raw: unknown, where = "stat"): StatChange {
  const o = obj(raw, where);
  return {
    ability: str(o, "ability", "", where),
    stat: str(o, "stat", "", where),
    from: num(o, "from", 0, where),
    to: num(o, "to", 0, where),
    unit: optStr(o, "unit", where),
    direction: str(o, "direction", "neutral", where),
  };
}

export function parsePatchEntry(raw: unknown, where = "patch"): PatchEntry {
  const o = obj(raw, where);
  return {
    date: str(o, "date", "", where),
    mode: str(o, "mode", "owpvp", where),
    changes: list(o, "changes", where, parsePatchChange),
    stats: list(o, "stats", where, parseStatChange),
    comments: list(o, "comments", where, strItem),
  };
}

export function parseHeroWiki(raw: unknown, where = "heroWiki"): HeroWiki {
  const o = obj(raw, where);
  return {
    key: reqStr(o, "key", where),
    name: reqStr(o, "name", where),
    color: str(o, "color", "#9aa4b2", where),
    role: str(o, "role", "", where),
    subrole: optStr(o, "subrole", where),
    description: optStr(o, "description", where),
    location: optStr(o, "location", where),
    age: optInt(o, "age", where),
    birthday: optStr(o, "birthday", where),
    health: optInt(o, "health", where),
    shields: optInt(o, "shields", where),
    armor: optInt(o, "armor", where),
    totalHitpoints: optInt(o, "totalHitpoints", where),
    portrait: optStr(o, "portrait", where),
    abilities: list(o, "abilities", where, parseAbilityWiki),
    releaseDate: optStr(o, "releaseDate", where),
    heroNumber: optInt(o, "heroNumber", where),
    perks: list(o, "perks", where, parsePerkWiki),
    patches: list(o, "patches", where, parsePatchEntry),
    matchups: list(o, "matchups", where, parseMatchupWiki),
    extraAbilities: list(o, "extraAbilities", where, parseExtraAbility),
  };
}

/** Decodes wiki.json. Throws on a malformed file, like the Android decoder. */
export function parseWikiData(raw: unknown): WikiData {
  const where = "wiki.json";
  const o = obj(raw, where);
  return { heroes: list(o, "heroes", where, parseHeroWiki) };
}

/** Everything this hero can do damage with, other than a weapon. Perks are left out. */
export function damagingAbilities(hero: HeroWiki): AbilityWiki[] {
  return [
    ...hero.abilities.filter((a) => a.damage !== null),
    ...hero.extraAbilities
      .filter((e) => e.damage !== null && e.kind !== "perk")
      .map(
        (e): AbilityWiki => ({
          name: e.name,
          description: "",
          icon: null,
          damage: e.damage,
          cooldown: e.cooldown,
          castTime: e.castTime,
          damageLines: e.lines,
          damageUncertain: e.uncertain,
        }),
      ),
  ];
}
