// The pure half of ui/custom/CustomViewModel.kt and CustomScreen.kt: tuning a weapon spec
// and placing the result in the real ranking.
import type { WeaponSpec } from "../../data/model";

/** The stats a person can move. */
export type TunableStat = "Damage" | "FireRate" | "Ammo" | "Reload" | "Pellets";

export const SLIDERS: { stat: TunableStat; label: string }[] = [
  { stat: "Damage", label: "custom_stat_damage" },
  { stat: "FireRate", label: "custom_stat_fire_rate" },
  { stat: "Ammo", label: "custom_stat_ammo" },
  { stat: "Reload", label: "custom_stat_reload" },
  { stat: "Pellets", label: "custom_stat_pellets" },
];

/** Multipliers on the original values, one per stat. 1.0 means untouched. */
export type Tuning = Partial<Record<TunableStat, number>>;

export const factor = (tuning: Tuning, stat: TunableStat): number => tuning[stat] ?? 1;
export const isPristine = (tuning: Tuning): boolean => Object.values(tuning).every((f) => f === 1);

/**
 * Applies the tuning to a weapon. Everything derived from these values is recomputed by the
 * weapon model from the spec, so editing the spec is all that is needed.
 */
export function applyTuning(tuning: Tuning, spec: WeaponSpec): WeaponSpec {
  const damage = factor(tuning, "Damage");
  const fireRate = factor(tuning, "FireRate");
  const ammo = factor(tuning, "Ammo");
  const reload = factor(tuning, "Reload");
  const pellets = factor(tuning, "Pellets");

  const newFireRate = spec.fireRate === null ? null : spec.fireRate * fireRate;
  const newShotTime = spec.shotTime === null ? null : spec.shotTime / fireRate;
  const newAmmo = spec.ammo === null ? null : spec.ammo * ammo;
  const newReload = spec.reloadTime === null ? null : spec.reloadTime * reload;

  return {
    ...spec,
    damage: {
      ...spec.damage,
      dpshot: spec.damage.dpshot.map((it) => it * damage),
      dpshotBall: spec.damage.dpshotBall === null ? null : spec.damage.dpshotBall * damage,
      dps: spec.damage.dps === null ? null : spec.damage.dps * damage,
    },
    pellets: spec.pellets.map((it) => Math.max(it * pellets, 1)),
    fireRate: newFireRate,
    shotTime: newShotTime,
    ammo: newAmmo,
    reloadTime: newReload,
    dpsPeriodBase: spec.dpsPeriodBase === null ? null : spec.dpsPeriodBase / fireRate,
    dpsPeriodAdd:
      newAmmo !== null && newReload !== null && newAmmo > 0
        ? newReload / newAmmo
        : spec.dpsPeriodAdd === null
          ? null
          : (spec.dpsPeriodAdd * reload) / ammo,
  };
}

export interface RankedHero {
  name: string;
  weapon: string;
  dps: number;
  color: string;
}

/** Where a dps figure would land, with the hero's own entry taken out of the way. */
export function rankOf(baseline: RankedHero[], dps: number, hero: string): number {
  return baseline.filter((it) => it.name !== hero && it.dps > dps).length + 1;
}

export interface Neighbour {
  rank: number;
  name: string;
  dps: number;
  color: string;
}

/** A window of the real ranking around wherever the tuned weapon landed. */
export function neighbours(baseline: RankedHero[], selectedHero: string | null, tunedRank: number): Neighbour[] {
  const others = baseline.filter((it) => it.name !== selectedHero);
  const target = Math.min(Math.max(tunedRank - 1, 0), Math.max(0, others.length - 1));
  const from = Math.max(target - 3, 0);
  const to = Math.min(target + 3, others.length);
  return others.slice(from, to).map((h, i) => ({ rank: from + i + 1, name: h.name, dps: h.dps, color: h.color }));
}

export function originalValue(spec: WeaponSpec, stat: TunableStat): number | null {
  switch (stat) {
    case "Damage":
      return spec.damage.dpshot[0] ?? null;
    case "FireRate":
      return spec.fireRate;
    case "Ammo":
      return spec.ammo;
    case "Reload":
      return spec.reloadTime;
    case "Pellets":
      return spec.pellets[0] ?? null;
  }
}

/** Whole when it is nearly whole, otherwise two decimals. */
export function formatValue(value: number): string {
  return Math.abs(value - Math.round(value)) < 0.05 ? String(Math.round(value)) : value.toFixed(2);
}
