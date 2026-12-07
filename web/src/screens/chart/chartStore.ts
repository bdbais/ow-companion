// Port of ui/chart/ChartViewModel.kt. Module-level signals rather than component state, so the
// chart keeps its settings while the reader visits other sections, as the Android ViewModel
// did; like it, nothing here outlives the session.

import { effect, signal, untracked } from "@preact/signals";
import { raw, weaponSet } from "../../store";
import { heroOf, weaponId } from "../../sim/model";
import type { Modifiers } from "../../sim/modifiers";
import {
  DEBOUNCE_MILLIS,
  DEFAULT_SETTINGS,
  MAX_ZOOM,
  MIN_ZOOM,
  comparatorFor,
  flagsOf,
  simInputsKey,
  visibleWeapons,
  type ChartRow,
  type ChartSettings,
  type FireMode,
  type HeroRole,
  type PackedTrain,
  type SortOrder,
  type WeaponCategory,
} from "./chartModel";
import { poolFor } from "./pool";

export const settings = signal<ChartSettings>(DEFAULT_SETTINGS);
export const rows = signal<ChartRow[]>([]);
export const loading = signal(true);
/** Milliseconds the last full recompute took; surfaced so slow devices are noticeable. */
export const lastComputeMillis = signal(0);
/** A pure drawing concern, so it never triggers a recompute. */
export const zoom = signal(1);

let timer: ReturnType<typeof setTimeout> | undefined;
let sequence = 0;
/** Rows already simulated for one set of inputs. Only one set is kept. */
let rowCache: { key: string; rows: Map<string, ChartRow> } | null = null;

// Values from Android's sliders are Floats; rounding the same way keeps the crosshair, and so
// every sampled number, identical to the app's.
const f32 = Math.fround;

function edit(change: Partial<ChartSettings>): void {
  settings.value = { ...settings.value, ...change };
  recompute(false);
}

export const setDistance = (distance: number) => edit({ distance: f32(distance) });
export const setAim = (x: number, z: number) => edit({ aimX: f32(x), aimZ: f32(z) });
export const setModifiers = (modifiers: Modifiers) => edit({ modifiers });
export const setEnergy = (energy: number) => edit({ energy: f32(Math.min(100, Math.max(0, energy))) });
export const setRoles = (roles: Set<HeroRole>) => edit({ roles });
export const setCategories = (categories: Set<WeaponCategory>) => edit({ categories });
export const setFireModes = (fireModes: Set<FireMode>) => edit({ fireModes });

/** Reordering never changes a number, so it must not pay for a simulation. */
export function setSortOrder(order: SortOrder): void {
  settings.value = { ...settings.value, sortOrder: order };
  rows.value = [...rows.value].sort(comparatorFor(order));
}

export function setZoom(value: number): void {
  zoom.value = f32(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)));
}

/**
 * Recomputes every visible weapon. Dragging a slider fires this continuously, so a short
 * debounce keeps one simulation pass per gesture rather than one per pixel, and a newer pass
 * cancels an older one still running.
 */
function recompute(immediate: boolean): void {
  clearTimeout(timer);
  const token = ++sequence;
  const go = () => void simulate(token);
  if (immediate) go();
  else timer = setTimeout(go, DEBOUNCE_MILLIS);
}

async function simulate(token: number): Promise<void> {
  const set = weaponSet.value;
  const data = raw.value;
  if (!set || !data) return;
  const current = settings.value;
  const started = performance.now();

  const key = simInputsKey(current);
  if (rowCache?.key !== key) rowCache = { key, rows: new Map() };
  const cached = rowCache.rows;

  const visible = visibleWeapons(set, current);
  const missing = visible.filter((spec) => !cached.has(weaponId(spec)));
  if (missing.length > 0) {
    const flags = flagsOf(current.modifiers);
    const results = await poolFor(data.weapons).map<PackedTrain>("chart", missing.map(weaponId), (ids) => ({
      op: "chart",
      ids,
      distance: current.distance,
      aimX: current.aimX,
      aimZ: current.aimZ,
      flags,
      energy: current.energy,
    }));
    if (!results || token !== sequence) return;
    for (const spec of missing) {
      const id = weaponId(spec);
      const train = results.get(id);
      if (train) cached.set(id, { id, spec, hero: heroOf(set, spec.hero), train });
    }
  }
  if (token !== sequence) return;

  rows.value = visible
    .map((spec) => cached.get(weaponId(spec)))
    .filter((row): row is ChartRow => row !== undefined)
    .sort(comparatorFor(settings.value.sortOrder));
  loading.value = false;
  lastComputeMillis.value = Math.round(performance.now() - started);
}

// The first pass, and a fresh one whenever the dataset is replaced (an online update).
effect(() => {
  if (!weaponSet.value) return;
  untracked(() => {
    rowCache = null;
    recompute(true);
  });
});
