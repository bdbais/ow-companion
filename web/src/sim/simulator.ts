// Port of sim/Simulator.kt.

import type { WeaponSpec } from "../data/model";
import { Enemy, Outcome, type Crosshair } from "./enemy";
import { Modifiers } from "./modifiers";
import { createRandom, type Random } from "./random";
import type { WeaponModel } from "./weaponModel";

/** Seconds of the timeline the chart draws. */
export const MAX_TIME = 17.5;
/** Seconds simulated: a little past the drawn window, so the last shot is complete. */
export const TOTAL_TIME = 1.2 * MAX_TIME;
/** Pixels per second on the time axis. */
export const TIMESCALE = 60.0;
/** Square pixels per point of damage. */
export const AREASCALE = 2.0;
/** Guards against a malformed spec producing an unbounded firing sequence. */
export const MAX_SHOTS = 4096;
/**
 * Pellet samples aimed for per weapon when averaging trials. At this many, the standard error
 * of a hit fraction is under 0.3% - far below what is visible in a bar or a rounded dps.
 */
export const TARGET_SAMPLES = 12_000;
export const DEFAULT_SEED = 20200929;

/** One shot in a firing sequence, with where its pellets landed and what it drew. */
export interface Shot {
  /** Seconds from opening fire until this shot lands. */
  readonly time: number;
  /** Spread cone radius in metres at the target. */
  readonly radius: number;
  /** How long the shot keeps dealing damage; null for instantaneous shots. */
  readonly duration: number | null;
  /** Rounds consumed, when a shot spends more than one. */
  readonly ammoMultiplier: number | null;
  readonly misses: number;
  readonly hits: number;
  readonly crits: number;
  readonly damage: number;
  /** Damage per second while this shot is landing; only meaningful when `duration` is set. */
  readonly dps: number;
  readonly width: number;
  readonly height: number;
}

/** Everything the chart needs to draw and rank one weapon at one distance. */
export interface ShotTrain {
  readonly weapon: WeaponSpec;
  readonly shots: readonly Shot[];
  /** Damage of one pellet at this distance, before modifiers. */
  readonly basicDamage: number;
  /** Damage of one landed pellet after modifiers and armour. */
  readonly hitDamage: number;
  readonly critDamage: number;
  readonly pellets: number;
  /** Mean damage per second, reload included. The headline number. */
  readonly dps: number;
  /** Mean damage per second while actually firing, ignoring reload. */
  readonly dpsWithoutReload: number;
  /** Damage actually dealt in this simulated sequence, divided by its length. */
  readonly dpsRaw: number;
  /** Fraction of pellets that landed anywhere. */
  readonly accuracy: number;
  /** Fraction of pellets that landed on the head. */
  readonly critAccuracy: number;
  /** Seconds to kill the target; Infinity when the weapon cannot reach it at all. */
  readonly timeToKill: number;
  /** Tallest drawn shot, in pixels, used to size the row. */
  readonly height: number;
}

/** Named arguments of `simulateMean`, as in Kotlin. */
export interface SimulateMeanOptions {
  maxTrials?: number;
  seed?: number;
  charge?: number;
  targetSamples?: number;
}

interface MutableShot {
  time: number;
  radius: number;
  duration: number | null;
  ammoMultiplier: number | null;
  misses: number;
  hits: number;
  crits: number;
  damage: number;
  dps: number;
  width: number;
  height: number;
}

/** Aggregate hit/crit/miss fractions across the whole sequence. */
interface Outcomes {
  miss: number;
  hit: number;
  crit: number;
}

/** Kotlin `Double.toInt()`: truncates, NaN is 0, saturates at the Int range. */
export function kotlinToInt(v: number): number {
  if (Number.isNaN(v)) return 0;
  if (v >= 2147483647) return 2147483647;
  if (v <= -2147483648) return -2147483648;
  return Math.trunc(v);
}

/**
 * Simulates a weapon firing at a target and reports what it actually achieves.
 *
 * The model is owdmgchart's (github.com/yfp/owdmgchart): fire for TOTAL_TIME seconds, place
 * every pellet of every shot against the target's hitboxes, and account the damage that
 * lands. Weapons with spread are stochastic, so a fixed seed is used by default - otherwise
 * the chart would flicker on every redraw.
 */
export class Simulator {
  static readonly MAX_TIME = MAX_TIME;
  static readonly TOTAL_TIME = TOTAL_TIME;
  static readonly TIMESCALE = TIMESCALE;
  static readonly AREASCALE = AREASCALE;
  static readonly MAX_SHOTS = MAX_SHOTS;
  static readonly TARGET_SAMPLES = TARGET_SAMPLES;
  static readonly DEFAULT_SEED = DEFAULT_SEED;

  constructor(
    readonly enemy: Enemy = Enemy.roadhog(),
    private readonly totalTime: number = TOTAL_TIME,
  ) {}

  simulate(
    model: WeaponModel,
    crosshair: Crosshair,
    modifiers: Modifiers = Modifiers.NONE,
    random: Random = createRandom(DEFAULT_SEED),
    charge: number = 0.0,
  ): ShotTrain {
    const distance = crosshair.distance;
    const pellets = model.pelletsAt(distance);
    const basicDamage = model.basicDamage(distance, charge);
    const shots = this.initShots(model, distance);
    const outcomes = this.simulateOutcomes(model, shots, crosshair, distance, kotlinToInt(pellets), random);
    return this.accountDamage(model, shots, outcomes, basicDamage, pellets, modifiers);
  }

  /**
   * Averages repeated runs to settle the sampling noise of weapons with spread.
   *
   * `maxTrials` is a ceiling, not a target. What stabilises the mean is the number of
   * *pellets* sampled, and a minigun that fires six hundred times already averages six
   * hundred samples in one run, so the trial count is scaled down for weapons that sample
   * heavily on their own.
   */
  simulateMean(
    model: WeaponModel,
    crosshair: Crosshair,
    modifiers: Modifiers = Modifiers.NONE,
    options: SimulateMeanOptions = {},
  ): ShotTrain {
    const maxTrials = options.maxTrials ?? 64;
    const seed = options.seed ?? DEFAULT_SEED;
    const charge = options.charge ?? 0.0;
    const targetSamples = options.targetSamples ?? TARGET_SAMPLES;

    const random = createRandom(seed);
    const first = this.simulate(model, crosshair, modifiers, random, charge);
    if (this.isDeterministic(model)) return first;

    const samplesPerTrial = Math.max(kotlinToInt(first.shots.length * first.pellets), 1);
    if (maxTrials < 1) throw new Error(`Cannot coerce value to an empty range: maximum ${maxTrials} is less than minimum 1.`);
    const trials = Math.min(Math.max(Math.trunc(targetSamples / samplesPerTrial), 1), maxTrials);
    if (trials === 1) return first;

    let dps = first.dps;
    let dpsWithoutReload = first.dpsWithoutReload;
    let dpsRaw = first.dpsRaw;
    let accuracy = first.accuracy;
    let critAccuracy = first.critAccuracy;
    let timeToKill = Number.isFinite(first.timeToKill) ? first.timeToKill : 0.0;
    let finiteKills = Number.isFinite(first.timeToKill) ? 1 : 0;

    for (let i = 0; i < trials - 1; i++) {
      const train = this.simulate(model, crosshair, modifiers, random, charge);
      dps += train.dps;
      dpsWithoutReload += train.dpsWithoutReload;
      dpsRaw += train.dpsRaw;
      accuracy += train.accuracy;
      critAccuracy += train.critAccuracy;
      if (Number.isFinite(train.timeToKill)) {
        timeToKill += train.timeToKill;
        finiteKills++;
      }
    }

    const n = trials;
    return {
      ...first,
      dps: dps / n,
      dpsWithoutReload: dpsWithoutReload / n,
      dpsRaw: dpsRaw / n,
      accuracy: accuracy / n,
      critAccuracy: critAccuracy / n,
      timeToKill: finiteKills > 0 ? timeToKill / finiteKills : Number.POSITIVE_INFINITY,
    };
  }

  /** True when no randomness can affect where a pellet lands. */
  isDeterministic(model: WeaponModel): boolean {
    const spread = model.spec.spread;
    if (spread === null) return true;
    if (spread.randomlyRotated) return false;
    return spread.angle === null && spread.maxAngle === null;
  }

  // --- firing sequence ---------------------------------------------------------------------

  private initShots(model: WeaponModel, distance: number): MutableShot[] {
    const timeDelay = model.timeDelay(distance);
    const shots: MutableShot[] = [];
    let time = 0.0;
    let ammo = model.magazine;

    while (time < this.totalTime && shots.length < MAX_SHOTS) {
      const radius = model.spreadRadius(distance, ammo);
      const step = model.shotStep(ammo, time);
      const shot: MutableShot = {
        time: time + timeDelay,
        radius,
        duration: null,
        ammoMultiplier: null,
        misses: 0,
        hits: 0,
        crits: 0,
        damage: 0.0,
        dps: 0.0,
        width: 0.0,
        height: 0.0,
      };
      if (step.ammoConsumed > 1) shot.ammoMultiplier = step.ammoConsumed;
      if (model.isBeam) shot.duration = model.shotTime * step.ammoConsumed;
      // Damage-over-time shots keep ticking for a fixed window after they land.
      if (model.isDamageOverTime) shot.duration = model.spec.damage.duration;
      shots.push(shot);

      ammo = step.ammoLeft;
      // A zero-length step would spin forever; treat it as a broken spec and stop.
      if (step.delay <= 0.0) break;
      time += step.delay;
    }
    return shots;
  }

  private simulateOutcomes(
    model: WeaponModel,
    shots: MutableShot[],
    crosshair: Crosshair,
    distance: number,
    pellets: number,
    random: Random,
  ): Outcomes {
    let totalMiss = 0;
    let totalHit = 0;
    let totalCrit = 0;

    // Without a fixed pellet pattern every pellet starts on the crosshair, so there is no
    // offset to rotate and none to look up per pellet.
    const hasPattern = model.hasPelletPattern;

    for (const shot of shots) {
      let rotationSin = 0.0;
      let rotationCos = 1.0;
      if (hasPattern && model.spec.spread?.randomlyRotated === true) {
        const angle = 2 * Math.PI * random.nextDouble();
        rotationSin = Math.sin(angle);
        rotationCos = Math.cos(angle);
      }

      for (let pellet = 1; pellet <= pellets; pellet++) {
        let shiftX = 0.0;
        let shiftZ = 0.0;
        if (hasPattern) {
          const [patternX, patternZ] = model.pelletShift(distance, pellet);
          shiftX = rotationCos * patternX - rotationSin * patternZ;
          shiftZ = rotationCos * patternZ + rotationSin * patternX;
        }
        const outcome = this.enemy.shoot(crosshair, shot.radius, shiftX, shiftZ, random);
        if (outcome === Outcome.Miss) shot.misses++;
        else if (outcome === Outcome.Hit) shot.hits++;
        else shot.crits++;
      }

      // Weapons that cannot crit still hit; fold those pellets back into plain hits.
      if (model.critFactor === 1.0) {
        shot.hits += shot.crits;
        shot.crits = 0;
      }

      totalMiss += shot.misses;
      totalHit += shot.hits;
      totalCrit += shot.crits;
    }

    const total = totalMiss + totalHit + totalCrit;
    if (total === 0) return { miss: 0.0, hit: 0.0, crit: 0.0 };
    return { miss: totalMiss / total, hit: totalHit / total, crit: totalCrit / total };
  }

  // --- damage accounting -------------------------------------------------------------------

  private accountDamage(
    model: WeaponModel,
    shots: MutableShot[],
    outcomes: Outcomes,
    basicDamage: number,
    pellets: number,
    modifiers: Modifiers,
  ): ShotTrain {
    if (shots.length === 0) return this.emptyTrain(model, basicDamage, pellets);
    if (model.accounting === "PhotonProjector") {
      return this.accountPhotonProjector(model, shots, outcomes, basicDamage, pellets, modifiers);
    }

    // A target already alight takes more from the two weapons built around that, and nothing
    // extra from the rest.
    const burning = modifiers.burning ? (model.spec.burningFactor ?? 1.0) : 1.0;
    const amplification = (model.isBeamOrMelee ? modifiers.factorMeleeBeam : modifiers.factor) * burning;
    const hitDamage = modifiers.applyArmor(basicDamage * amplification, model.isBeam);
    const critDamage = modifiers.applyArmor(basicDamage * amplification * model.critFactor, model.isBeam);

    let totalDamage = 0.0;
    let height = 0.0;
    let timeToKill: number | null = null;

    for (const shot of shots) {
      shot.damage = (shot.hits * hitDamage + shot.crits * critDamage) * model.segmentsFactor;
      const shotHeight = this.shotDimensions(model, shot);
      totalDamage += shot.damage;
      if (totalDamage >= this.enemy.hp && timeToKill === null) {
        // Within a shot that spans time, interpolate to the moment the target drops.
        const duration = shot.duration;
        timeToKill =
          shot.time +
          (duration !== null && shot.damage > 0
            ? (duration * (this.enemy.hp + shot.damage - totalDamage)) / shot.damage
            : 0.0);
      }
      if (shotHeight > height) height = shotHeight;
    }

    const last = shots[shots.length - 1];
    const elapsed = last.time + (last.duration ?? 0.0);
    const meanDamage = (hitDamage * outcomes.hit + critDamage * outcomes.crit) * pellets * model.segmentsFactor;
    // Fire keeps burning between shots, so it is a rate added to the result rather than to
    // the damage of each round; only counted when the target is alight.
    const burn = modifiers.burning ? (model.spec.burnDps ?? 0.0) : 0.0;
    const dps = meanDamage / (model.dpsPeriodBase + model.dpsPeriodAdd) + burn;

    return {
      weapon: model.spec,
      shots: shots.map(toShot),
      basicDamage,
      hitDamage,
      critDamage,
      pellets,
      dps,
      dpsWithoutReload: meanDamage / model.dpsPeriodBase + burn,
      dpsRaw: totalDamage / elapsed,
      accuracy: totalDamage > 0 ? outcomes.hit + outcomes.crit : 0.0,
      critAccuracy: totalDamage > 0 ? outcomes.crit : 0.0,
      timeToKill: timeToKill ?? (dps > 0 ? this.enemy.hp / dps : Number.POSITIVE_INFINITY),
      height: 2 * Math.ceil(height / 2),
    };
  }

  /**
   * Symmetra's beam charges through fixed damage levels the longer it stays on a target, so
   * its damage comes from the charge level rather than from falloff, and it cannot crit.
   */
  private accountPhotonProjector(
    model: WeaponModel,
    shots: MutableShot[],
    outcomes: Outcomes,
    basicDamage: number,
    pellets: number,
    modifiers: Modifiers,
  ): ShotTrain {
    const hitDamage = basicDamage * modifiers.factorMeleeBeam;
    // Charge levels are armour-checked as discrete hits, not as a beam.
    const levels = (model.spec.damage.dpsFactors ?? []).map((f) => modifiers.applyArmor(hitDamage * f, false));
    if (levels.length === 0) return this.emptyTrain(model, basicDamage, pellets);

    let totalDamage = 0.0;
    let height = 30.0;
    let timeToKill: number | null = null;

    shots.forEach((shot, index) => {
      shot.damage = shot.hits * levels[Math.min(index, levels.length - 1)];
      const shotHeight = this.shotDimensions(model, shot);
      totalDamage += shot.damage;
      if (totalDamage >= this.enemy.hp && timeToKill === null && shot.damage > 0) {
        timeToKill = shot.time + ((totalDamage - this.enemy.hp) / shot.damage) * (shot.duration ?? 0.0);
      }
      if (shotHeight > height) height = shotHeight;
    });

    const last = shots[shots.length - 1];
    const elapsed = last.time + (last.duration ?? 0.0);
    const meanDamage = outcomes.hit * levels[levels.length - 1];

    return {
      weapon: model.spec,
      shots: shots.map(toShot),
      basicDamage,
      hitDamage,
      critDamage: hitDamage,
      pellets,
      dps: meanDamage / (model.dpsPeriodBase + model.dpsPeriodAdd),
      dpsWithoutReload: meanDamage / model.dpsPeriodBase,
      dpsRaw: totalDamage / elapsed,
      accuracy: totalDamage > 0 ? 1.0 : 0.0,
      critAccuracy: 0.0,
      // No analytic fallback here: if the simulated beam never dropped the target, it does
      // not get a time to kill.
      timeToKill: (timeToKill as number | null) ?? Number.POSITIVE_INFINITY,
      height: 2 * Math.ceil(height / 2),
    };
  }

  /**
   * Sizes a shot for drawing and returns its height. Beams fold their duration back into
   * `shot.damage` here, so this must run before the damage is accumulated.
   */
  private shotDimensions(model: WeaponModel, shot: MutableShot): number {
    switch (model.accounting) {
      case "Beam":
      case "PhotonProjector": {
        const duration = shot.duration ?? 0.0;
        shot.damage *= duration * model.fireRate;
        shot.dps = duration > 0 ? shot.damage / duration : 0.0;
        shot.height = (shot.dps * AREASCALE) / TIMESCALE;
        return shot.height;
      }
      case "DamageOverTime": {
        const duration = shot.duration ?? 0.0;
        shot.dps = duration > 0 ? shot.damage / duration : 0.0;
        shot.height = (shot.dps * AREASCALE) / TIMESCALE;
        return shot.height;
      }
      case "Standard":
        if (shot.damage > model.maxSquareDamage) {
          shot.width = model.maxShotWidth;
          shot.height = (AREASCALE * shot.damage) / shot.width;
        } else {
          shot.width = Math.sqrt(AREASCALE * shot.damage);
          shot.height = shot.width;
        }
        return shot.height;
    }
  }

  private emptyTrain(model: WeaponModel, basicDamage: number, pellets: number): ShotTrain {
    return {
      weapon: model.spec,
      shots: [],
      basicDamage,
      hitDamage: 0.0,
      critDamage: 0.0,
      pellets,
      dps: 0.0,
      dpsWithoutReload: 0.0,
      dpsRaw: 0.0,
      accuracy: 0.0,
      critAccuracy: 0.0,
      timeToKill: Number.POSITIVE_INFINITY,
      height: 0.0,
    };
  }
}

function toShot(s: MutableShot): Shot {
  return {
    time: s.time,
    radius: s.radius,
    duration: s.duration,
    ammoMultiplier: s.ammoMultiplier,
    misses: s.misses,
    hits: s.hits,
    crits: s.crits,
    damage: s.damage,
    dps: s.dps,
    width: s.width,
    height: s.height,
  };
}
