// Port of sim/Modifiers.kt.
//
// Mitigations carry the figure the wiki states for each ability (`damage_red`). Two rules come
// with them, both from the wiki:
// - damage reduction *buffs* stop stacking at 50% in total;
// - "strong reduction" abilities (Power Block, Ramattra's Block, Spike Guard) override that
//   cap. They are self-applied and mutually exclusive, so the strongest active one is used
//   rather than a product of all three.

export interface ModifierFlags {
  // Mitigation
  armor: boolean;
  nanoboostDefence: boolean;
  takeABreather: boolean;
  fortify: boolean;
  /** Mauga's Overrun: 50% while he is charging. */
  overrun: boolean;
  /** Mauga's Cardiac Overdrive: 40% to himself. */
  cardiacOverdrive: boolean;
  /** Doomfist's Power Block: 75%, ignores the 50% cap. */
  powerBlock: boolean;
  /** Ramattra's Block in Nemesis Form: 75%, likewise uncapped. */
  nemesisBlock: boolean;
  /** Hazard's Spike Guard: 60%, likewise uncapped. */
  spikeGuard: boolean;
  /**
   * Whether the target is already alight. A state of the fight, not a buff on the shooter,
   * which is why it lives here rather than baked into the two weapons that care.
   */
  burning: boolean;
  // Amplification
  damageBoost: boolean;
  supercharger: boolean;
  nanoboostOffence: boolean;
  amplificationMatrix: boolean;
  discord: boolean;
  /**
   * Rate of fire. Raises damage by compressing the firing cycle rather than scaling each hit,
   * so it is applied to the weapon's timing (see `attackSpeedFactor`).
   */
  kitsuneRush: boolean;
}

/** Every flag, in declaration order: handy for building toggles. */
export const MODIFIER_KEYS: readonly (keyof ModifierFlags)[] = [
  "armor",
  "nanoboostDefence",
  "takeABreather",
  "fortify",
  "overrun",
  "cardiacOverdrive",
  "powerBlock",
  "nemesisBlock",
  "spikeGuard",
  "burning",
  "damageBoost",
  "supercharger",
  "nanoboostOffence",
  "amplificationMatrix",
  "discord",
  "kitsuneRush",
];

/** The wiki: "Damage reduction buff stacking is capped at 50%." */
const BUFF_CAP = 0.5;

export class Modifiers implements Readonly<ModifierFlags> {
  readonly armor: boolean;
  readonly nanoboostDefence: boolean;
  readonly takeABreather: boolean;
  readonly fortify: boolean;
  readonly overrun: boolean;
  readonly cardiacOverdrive: boolean;
  readonly powerBlock: boolean;
  readonly nemesisBlock: boolean;
  readonly spikeGuard: boolean;
  readonly burning: boolean;
  readonly damageBoost: boolean;
  readonly supercharger: boolean;
  readonly nanoboostOffence: boolean;
  readonly amplificationMatrix: boolean;
  readonly discord: boolean;
  readonly kitsuneRush: boolean;

  /**
   * Multiplier for weapons that fire discrete shots. Amplification Matrix doubles a
   * projectile's damage by letting it pass through twice, which is why it only lands here.
   */
  readonly factor: number;
  /** Multiplier for beams and melee, which Amplification Matrix does not double. */
  readonly factorMeleeBeam: number;

  static readonly NONE: Modifiers = new Modifiers();

  constructor(init: Partial<ModifierFlags> = {}) {
    this.armor = init.armor ?? false;
    this.nanoboostDefence = init.nanoboostDefence ?? false;
    this.takeABreather = init.takeABreather ?? false;
    this.fortify = init.fortify ?? false;
    this.overrun = init.overrun ?? false;
    this.cardiacOverdrive = init.cardiacOverdrive ?? false;
    this.powerBlock = init.powerBlock ?? false;
    this.nemesisBlock = init.nemesisBlock ?? false;
    this.spikeGuard = init.spikeGuard ?? false;
    this.burning = init.burning ?? false;
    this.damageBoost = init.damageBoost ?? false;
    this.supercharger = init.supercharger ?? false;
    this.nanoboostOffence = init.nanoboostOffence ?? false;
    this.amplificationMatrix = init.amplificationMatrix ?? false;
    this.discord = init.discord ?? false;
    this.kitsuneRush = init.kitsuneRush ?? false;

    let percent = 100.0;
    if (this.damageBoost) percent += 30.0;
    if (this.supercharger) percent += 50.0;
    if (this.nanoboostOffence) percent += 50.0;

    let percentShots = percent;
    if (this.amplificationMatrix) percentShots *= 2;

    if (this.discord) {
      percent *= 1.3;
      percentShots *= 1.3;
    }
    const kept = 1.0 - this.mitigation();
    percent *= kept;
    percentShots *= kept;

    this.factor = percentShots / 100;
    this.factorMeleeBeam = percent / 100;
  }

  /** The flags alone, as a plain object. */
  flags(): ModifierFlags {
    const out = {} as ModifierFlags;
    for (const k of MODIFIER_KEYS) out[k] = this[k];
    return out;
  }

  /** Kotlin's data-class `copy`. */
  copy(changes: Partial<ModifierFlags>): Modifiers {
    return new Modifiers({ ...this.flags(), ...changes });
  }

  /**
   * How much faster the weapon cycles. Kitsune Rush speeds up attacks, reloads and cooldowns
   * by half, which is why a weapon can climb the ranking on timing alone.
   */
  get attackSpeedFactor(): number {
    return this.kitsuneRush ? 1.5 : 1.0;
  }

  /**
   * Armour mitigation, applied per instance of damage: beams lose a flat 20%, everything else
   * loses 3 points, or half the damage when that would be more forgiving. Small fast-hitting
   * weapons suffer disproportionately, which is the whole point of armour.
   */
  applyArmor(damage: number, isBeam: boolean): number {
    if (!this.armor) return damage;
    if (isBeam) return damage * 0.8;
    if (damage > 6) return damage - 3;
    return damage / 2;
  }

  /**
   * Share of incoming damage removed, 0 to 1. Buffs combine multiplicatively (two 40%
   * reductions leave 36% through) and are then held to the 50% ceiling; the strongest block
   * then multiplies with whatever the buffs left.
   */
  private mitigation(): number {
    let throughBuffs = 1.0;
    if (this.nanoboostDefence) throughBuffs *= 1 - 0.5;
    if (this.takeABreather) throughBuffs *= 1 - 0.4;
    if (this.fortify) throughBuffs *= 1 - 0.45;
    if (this.overrun) throughBuffs *= 1 - 0.5;
    if (this.cardiacOverdrive) throughBuffs *= 1 - 0.4;
    // The cap is on the buffs' combined effect, not on each of them.
    const fromBuffs = Math.min(1.0 - throughBuffs, BUFF_CAP);

    const blocks: number[] = [];
    if (this.powerBlock) blocks.push(0.75);
    if (this.nemesisBlock) blocks.push(0.75);
    if (this.spikeGuard) blocks.push(0.6);
    const strongest = blocks.length > 0 ? Math.max(...blocks) : 0.0;

    return 1.0 - (1.0 - fromBuffs) * (1.0 - strongest);
  }
}
