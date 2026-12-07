// Port of sim/WeaponModel.kt.

import { WeaponBehavior, type WeaponSpec } from "../data/model";
import { AREASCALE, TIMESCALE } from "./simulator";

/** Linear interpolation between two values over a range, flat outside it. */
class Ramp {
  private readonly r1: number;
  private readonly r2: number;
  private readonly v1: number;
  private readonly v2: number;

  constructor(values: readonly number[], args: readonly number[]) {
    // The range may be given high-to-low; normalise it, carrying the values along.
    if (args[0] > args[1]) {
      this.r1 = args[1];
      this.r2 = args[0];
      this.v1 = values[1];
      this.v2 = values[0];
    } else {
      this.r1 = args[0];
      this.r2 = args[1];
      this.v1 = values[0];
      this.v2 = values[1];
    }
  }

  at(r: number): number {
    if (r <= this.r1) return this.v1;
    if (r >= this.r2) return this.v2;
    return this.v1 + ((r - this.r1) / (this.r2 - this.r1)) * (this.v2 - this.v1);
  }
}

const tanDeg = (angle: number) => Math.tan((angle / 180) * Math.PI);
const cosDeg = (angle: number) => Math.cos((angle / 180) * Math.PI);
const sinDeg = (angle: number) => Math.sin((angle / 180) * Math.PI);
const clamp01 = (v: number) => Math.min(Math.max(v, 0.0), 1.0);

/** How a weapon's shots are turned into damage; see Simulator. */
export type DamageAccounting = "Standard" | "Beam" | "DamageOverTime" | "PhotonProjector";

const GRAVITY = 9.0; // m/s^2

/** Result of advancing the firing cycle by one shot. */
export interface ShotStep {
  readonly ammoLeft: number;
  readonly delay: number;
  readonly ammoConsumed: number;
}

/** Shared so the common no-pattern case does not allocate per pellet. */
const NO_SHIFT: readonly [number, number] = [0.0, 0.0];

/**
 * A WeaponSpec with its derived firing behaviour resolved: falloff curves, spread cones,
 * travel time and the ammo/reload cycle. Nothing depends on the shot being simulated, so
 * build once per weapon and reuse across distances.
 */
export class WeaponModel {
  readonly isBeam: boolean;
  readonly isMelee: boolean;
  readonly isBeamOrMelee: boolean;
  readonly isDamageOverTime: boolean;
  /** Magazine size; infinite for weapons that never reload. */
  readonly magazine: number;
  private readonly ammoPerShot: number;
  private readonly shotsPerMagazine: number;
  // Unscaled values first, so each derived timing is divided by the speed factor exactly once.
  private readonly baseShotTime: number;
  private readonly baseReloadTime: number;
  readonly fireRate: number;
  readonly shotTime: number;
  readonly reloadTime: number;
  readonly chargeDelay: number;
  readonly critFactor: number;
  /** Seconds between rounds inside a burst. */
  readonly burstDelay: number;
  /** Damage-over-time weapons apply their per-shot damage this many times. */
  readonly segmentsFactor: number;
  private readonly chargeDriven: boolean;
  /** Seconds of the firing cycle one shot accounts for, ignoring reload. */
  readonly dpsPeriodBase: number;
  /** Reload time amortised over the magazine. */
  readonly dpsPeriodAdd: number;
  readonly accounting: DamageAccounting;
  private readonly filling: number;
  private readonly shotSpacing: number;
  /** Drawing: widest a shot rectangle may be (the gap to the next shot times `filling`). */
  readonly maxShotWidth: number;
  /** Drawing: damage above which a shot is drawn as a tall rectangle rather than a square. */
  readonly maxSquareDamage: number;
  private readonly falloffRamp: Ramp | null;
  private readonly bloomRamp: Ramp | null;
  private readonly unitShifts: readonly (readonly [number, number])[];
  /** True when pellets follow a fixed pattern rather than all leaving on the crosshair. */
  readonly hasPelletPattern: boolean;

  /**
   * @param speedFactor multiplier on how fast the weapon cycles (Kitsune Rush, Stadium attack
   *   speed). Shots, bursts, reloads and windup scale; a shot's own effect duration does not.
   * @param charge how wound up the weapon is, 0 to 1. On the model rather than per call
   *   because it changes the firing cycle, not just the damage.
   */
  constructor(
    readonly spec: WeaponSpec,
    readonly speedFactor: number = 1.0,
    readonly charge: number = 0.0,
  ) {
    this.isBeam = spec.type === "beam";
    this.isMelee = spec.type === "melee";
    this.isBeamOrMelee = this.isBeam || this.isMelee;
    this.isDamageOverTime = spec.type.includes("EOT");

    this.magazine = spec.ammo ?? Number.POSITIVE_INFINITY;

    // Rounds one shot spends, which for a charged weapon grows with the charge.
    const ammoRamp = spec.chargeAmmoUsage;
    this.ammoPerShot =
      ammoRamp !== null && ammoRamp.length >= 2
        ? ammoRamp[0] + (ammoRamp[1] - ammoRamp[0]) * clamp01(charge)
        : (spec.ammoUsage ?? 1.0);

    this.shotsPerMagazine =
      this.magazine === Number.POSITIVE_INFINITY || this.magazine === Number.NEGATIVE_INFINITY
        ? Number.POSITIVE_INFINITY
        : Math.max(this.magazine / this.ammoPerShot, 1.0);

    const timeRamp = spec.chargeShotTime;
    this.baseShotTime =
      timeRamp !== null && timeRamp.length >= 2
        ? timeRamp[0] + (timeRamp[1] - timeRamp[0]) * clamp01(charge)
        : (spec.shotTime ?? 1.0 / (spec.fireRate ?? 1.0));
    this.baseReloadTime = spec.reloadTime ?? 0.0;

    this.fireRate =
      spec.chargeShotTime !== null ? speedFactor / this.baseShotTime : (spec.fireRate ?? 0.0) * speedFactor;
    this.shotTime = this.baseShotTime / speedFactor;
    this.reloadTime = this.baseReloadTime / speedFactor;
    this.chargeDelay = (spec.chargeDelay ?? 0.0) / speedFactor;
    this.critFactor = spec.critFactor ?? (this.isBeamOrMelee ? 1.0 : 2.0);
    this.burstDelay = (spec.burst?.delay ?? 0.0) / speedFactor;
    this.segmentsFactor = spec.damage.segments ?? 1.0;

    // A weapon whose cycle depends on charge cannot use the dataset's recorded periods: those
    // describe one charge level, and here the level is a setting.
    this.chargeDriven = spec.chargeShotTime !== null;
    const recordedBase = this.chargeDriven ? null : spec.dpsPeriodBase;
    this.dpsPeriodBase =
      (recordedBase ?? (spec.burst !== null ? this.baseShotTime / spec.burst.ammo : this.baseShotTime)) /
      speedFactor;
    const recordedAdd = this.chargeDriven ? null : spec.dpsPeriodAdd;
    this.dpsPeriodAdd =
      (recordedAdd ?? (isInfinite(this.magazine) ? 0.0 : this.baseReloadTime / this.shotsPerMagazine)) /
      speedFactor;

    if (spec.behavior === WeaponBehavior.PhotonProjector) this.accounting = "PhotonProjector";
    else if (this.isBeam) this.accounting = "Beam";
    else if (this.isDamageOverTime) this.accounting = "DamageOverTime";
    else this.accounting = "Standard";

    // A shot is drawn as a rectangle whose *area* is its damage, so a burst of small hits and
    // one big hit occupy the same ink. Width is capped at the gap to the next shot.
    this.filling = spec.filling ?? 0.5;
    this.shotSpacing = TIMESCALE * (spec.burst !== null ? this.burstDelay : this.shotTime);
    this.maxShotWidth = this.isBeam ? 0.0 : this.shotSpacing * this.filling;
    this.maxSquareDamage = this.isBeam ? 0.0 : (this.maxShotWidth * this.maxShotWidth) / AREASCALE;

    // A falloff range without a near/far damage pair is a dataset error; fall back to flat
    // damage rather than crashing on it.
    const falloff = spec.damage.falloff;
    const dpshot = spec.damage.dpshot;
    this.falloffRamp = falloff === null || dpshot.length < 2 || falloff.length < 2 ? null : new Ramp(dpshot, falloff);

    const spread = spec.spread;
    if (spread !== null && spread.maxAngle !== null && spread.spreadingAmmoRange !== null) {
      const range = spread.spreadingAmmoRange;
      const minAngleRad = ((spread.minAngle ?? 0.0) / 180) * Math.PI;
      this.bloomRamp = new Ramp(
        [(spread.maxAngle / 180) * Math.PI, minAngleRad],
        [this.magazine - range[1], this.magazine - range[0]],
      );
    } else {
      this.bloomRamp = null;
    }

    this.unitShifts = (spec.spread?.constantAngles ?? []).map((angles) => {
      const uy = cosDeg(angles[0]) * cosDeg(angles[1]);
      return [(sinDeg(angles[0]) * cosDeg(angles[1])) / uy, sinDeg(angles[1]) / uy] as const;
    });
    this.hasPelletPattern = this.unitShifts.length > 0;
  }

  /**
   * Damage a single pellet deals at `distance`, before modifiers. `charge` (0 to 1) means
   * different things to different weapons - Zarya's energy, how long Symmetra held - but
   * always how wound up the weapon is.
   */
  basicDamage(distance: number, charge: number = 0.0): number {
    const spec = this.spec;
    if (spec.behavior === WeaponBehavior.ChargeScaled) {
      const range = spec.damage.chargeDamage;
      if (range !== null && range.length >= 2) {
        const scaled = range[0] + (range[1] - range[0]) * clamp01(charge);
        const maxRange = spec.damage.maxRange;
        if (maxRange !== null && distance > maxRange) return 0.0;
        // Charged and subject to falloff (Sojourn's railgun): charge sets the shot's power,
        // distance then takes its share of it.
        const ramp = this.falloffRamp;
        if (ramp === null) return scaled;
        const atMuzzle = ramp.at(0.0);
        return atMuzzle <= 0.0 ? scaled : (scaled * ramp.at(distance)) / atMuzzle;
      }
    }
    const energy = clamp01(charge) * 100.0;
    switch (spec.behavior) {
      case WeaponBehavior.ScrapGunSecondary: {
        const rangeBall = spec.damage.rangeBall ?? 0.0;
        if (distance < rangeBall) return spec.damage.dpshotBall ?? 0.0;
        return this.falloffRamp?.at(distance - rangeBall) ?? first(spec.damage.dpshot);
      }
      case WeaponBehavior.ParticleCannon: {
        const maxRange = spec.damage.maxRange;
        if (maxRange !== null && distance > maxRange) return 0.0;
        return first(spec.damage.dpshot) * (1 + ((spec.energyFactor ?? 0.0) * energy) / 100);
      }
      default:
        if (this.falloffRamp !== null) return this.falloffRamp.at(distance);
        if (spec.damage.maxRange !== null) {
          return distance <= spec.damage.maxRange ? first(spec.damage.dpshot) : 0.0;
        }
        return first(spec.damage.dpshot);
    }
  }

  /** Pellets fired per shot; shotguns that fire a slug up close vary this with range. */
  pelletsAt(distance: number): number {
    if (this.spec.behavior === WeaponBehavior.ScrapGunSecondary) {
      return distance < (this.spec.damage.rangeBall ?? 0.0) ? first(this.spec.pellets) : last(this.spec.pellets);
    }
    return first(this.spec.pellets);
  }

  /** Radius in metres of the spread cone at the target. `ammo` matters for weapons that bloom. */
  spreadRadius(distance: number, ammo: number): number {
    const spec = this.spec;
    if (spec.behavior === WeaponBehavior.ScrapGunSecondary) {
      const rangeBall = spec.damage.rangeBall ?? 0.0;
      if (distance < rangeBall) return 0.0;
      const angle = spec.spread?.angle ?? null;
      if (angle === null) return 0.0;
      return tanDeg(angle / 2) * (distance - rangeBall);
    }
    const spread = spec.spread;
    if (spread === null) return 0.0;
    if (spread.angle !== null) return distance * tanDeg(spread.angle / 2);
    if (this.bloomRamp !== null) return distance * Math.tan(this.bloomRamp.at(ammo) / 2);
    // Blooms but never says over how many rounds: hold the cone at its widest rather than at
    // nothing, which would hand it perfect accuracy it never has.
    if (spread.maxAngle !== null) return distance * tanDeg(spread.maxAngle / 2);
    return 0.0;
  }

  /** Fixed pattern offset in metres at `distance`; `pellet` is 1-based, as authored. */
  pelletShift(distance: number, pellet: number): readonly [number, number] {
    if (this.unitShifts.length === 0) return NO_SHIFT;
    const shift = this.unitShifts[pellet - 1];
    if (shift === undefined) throw new RangeError(`pellet ${pellet} outside the pattern`);
    return [shift[0] * distance, shift[1] * distance];
  }

  /** Seconds between pulling the trigger and the shot arriving at `distance`. */
  timeDelay(distance: number): number {
    const velocity = this.spec.velocity;
    if (velocity === null) return this.chargeDelay;
    if (this.spec.type === "arc projectile") {
      // Launch angle for a ballistic shot that lands at `distance`; the flatter of the arcs.
      const sinValue = Math.min((GRAVITY * distance) / (velocity * velocity), 1.0);
      const phi = Math.asin(sinValue) / 2;
      return this.chargeDelay + distance / (velocity * Math.cos(phi));
    }
    return this.chargeDelay + distance / velocity;
  }

  /** Ammo left, seconds until the next shot, and rounds this shot consumed. */
  shotStep(ammo: number, time: number): ShotStep {
    const spec = this.spec;
    if (spec.behavior === WeaponBehavior.PhotonProjector) {
      const chargingTime = spec.damage.levelChargingTime ?? this.shotTime;
      const levels = (spec.damage.dpsFactors ?? []).length;
      if (time < (levels - 1) * chargingTime) {
        const consumed = chargingTime * this.fireRate;
        return { ammoLeft: ammo - consumed, delay: chargingTime, ammoConsumed: consumed };
      }
      return { ammoLeft: this.magazine, delay: ammo * this.shotTime + this.reloadTime, ammoConsumed: ammo };
    }
    if (spec.behavior === WeaponBehavior.HandCannon) {
      // Doomfist's cannon trickles one round back at a time; it never reloads in full.
      return ammo <= 1
        ? { ammoLeft: 1.0, delay: this.shotTime + this.reloadTime, ammoConsumed: 1.0 }
        : { ammoLeft: ammo - 1, delay: this.shotTime, ammoConsumed: 1.0 };
    }

    if (this.isBeam) {
      // A beam is modelled as one long "shot" that drains the whole magazine.
      return {
        ammoLeft: this.magazine,
        delay: this.magazine * this.shotTime + this.reloadTime,
        ammoConsumed: this.magazine,
      };
    }

    const burst = spec.burst;
    if (burst !== null) {
      let remaining = ammo - 1;
      // The gap after the last round of a burst absorbs the whole burst's recovery.
      let delay =
        (this.magazine - remaining) % burst.ammo === 0.0
          ? this.shotTime - this.burstDelay * (burst.ammo - 1)
          : this.burstDelay;
      if (remaining === 0.0) {
        delay += this.reloadTime;
        remaining = this.magazine;
      }
      return { ammoLeft: remaining, delay, ammoConsumed: 1.0 };
    }

    return ammo <= 1
      ? { ammoLeft: this.magazine, delay: this.shotTime + this.reloadTime, ammoConsumed: 1.0 }
      : { ammoLeft: ammo - 1, delay: this.shotTime, ammoConsumed: 1.0 };
  }
}

function isInfinite(v: number): boolean {
  return v === Number.POSITIVE_INFINITY || v === Number.NEGATIVE_INFINITY;
}

/** Kotlin `List.first()`: throws on an empty list rather than yielding undefined. */
function first(values: readonly number[]): number {
  if (values.length === 0) throw new Error("List is empty.");
  return values[0];
}

function last(values: readonly number[]): number {
  if (values.length === 0) throw new Error("List is empty.");
  return values[values.length - 1];
}
