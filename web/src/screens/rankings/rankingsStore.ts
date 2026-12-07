// Port of ui/leaderboard/LeaderboardViewModel.kt. Module-level signals, so the rankings keep
// their state across sections for the session; buffs start off at every launch, as on Android.

import { computed, effect, signal, untracked } from "@preact/signals";
import { raw, weaponSet, wikiData } from "../../store";
import type { DamagePeak } from "../../sim/damageOptimizer";
import { weaponId } from "../../sim/model";
import { flagsOf, type HeroRole } from "../chart/chartModel";
import { poolFor, type PeakResult } from "../chart/pool";
import {
  ALL_ROLES,
  NO_BUFFS,
  buffModifiers,
  rankCombos,
  rankHealing,
  rankPeaks,
  rankUltimates,
  releasedDates,
  type BuffSelection,
  type Era,
  type Filters,
  type LeaderboardEntry,
  type RankingMode,
} from "./rankingsModel";

export const mode = signal<RankingMode>("Weapons");
export const roles = signal<ReadonlySet<HeroRole>>(ALL_ROLES);
export const era = signal<Era>("All");
export const buffs = signal<BuffSelection>(NO_BUFFS);
export const loading = signal(true);
export const entries = signal<LeaderboardEntry[]>([]);
export const computeMillis = signal(0);

export const ultimates = computed(() => (weaponSet.value ? rankUltimates(weaponSet.value) : { entries: [], withoutDamage: 0 }));
export const healing = computed(() => (weaponSet.value ? rankHealing(weaponSet.value) : []));
export const released = computed(() => (wikiData.value ? releasedDates(wikiData.value.heroes) : new Map<string, string>()));
export const combos = computed(() =>
  weaponSet.value && wikiData.value ? rankCombos(weaponSet.value, wikiData.value.heroes) : [],
);
export const filters = computed<Filters>(() => ({ roles: roles.value, era: era.value, released: released.value }));

export const setMode = (m: RankingMode) => (mode.value = m);
export const setRoles = (r: Set<HeroRole>) => (roles.value = r);
export const setEra = (e: Era) => (era.value = e);
export function setBuffs(b: BuffSelection): void {
  buffs.value = b;
  loading.value = true;
  void recompute();
}

let sequence = 0;

/** Every weapon swept for its peak, across all workers; a newer request cancels an older one. */
async function recompute(): Promise<void> {
  const set = weaponSet.value;
  const data = raw.value;
  if (!set || !data) return;
  const token = ++sequence;
  const current = buffs.value;
  const started = performance.now();
  const flags = flagsOf(buffModifiers(current));
  const results = await poolFor(data.weapons).map<PeakResult>(
    "peaks",
    set.weapons.map(weaponId),
    (ids) => ({ op: "peaks", ids, flags }),
  );
  if (!results || token !== sequence) return;
  const peaks: DamagePeak[] = [];
  for (const spec of set.weapons) {
    const peak = results.get(weaponId(spec));
    if (peak) peaks.push({ ...peak, spec });
  }
  entries.value = rankPeaks(set, peaks);
  computeMillis.value = Math.round(performance.now() - started);
  loading.value = false;
}

effect(() => {
  if (!weaponSet.value) return;
  untracked(() => void recompute());
});
