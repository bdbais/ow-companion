// Port of ui/meta/MetaViewModel.kt. Module-level signals, so the state survives switching
// between the two halves of the tab as the Android view model does.
import { signal } from "@preact/signals";
import { type Filters, type HeroRate, MetaRepository, defaultFilters } from "./metaRepository";
import type { MetaMap, MetaSort } from "./metaState";

export const filters = signal<Filters>(defaultFilters());
export const sort = signal<MetaSort>("Pick");
export const heroes = signal<HeroRate[]>([]);
export const loading = signal(true);
export const error = signal<string | null>(null);

const repository = new MetaRepository();
let inFlight: AbortController | null = null;
let started = false;

/** Every chip cancels the request the previous chip started; the last tap wins. */
export function reload(): void {
  inFlight?.abort();
  const ctrl = new AbortController();
  inFlight = ctrl;
  loading.value = true;
  error.value = null;
  repository
    .rates(filters.value, ctrl.signal)
    .then((result) => {
      if (ctrl.signal.aborted) return;
      if (result.kind === "loaded") {
        heroes.value = result.heroes;
        loading.value = false;
      } else {
        loading.value = false;
        error.value = result.cause;
      }
    })
    .catch(() => {
      // Aborted by a newer request.
    });
}

export function ensureStarted(): void {
  if (started) return;
  started = true;
  reload();
}

export function sortBy(next: MetaSort): void {
  sort.value = next;
}

export function refilter(change: Partial<Filters>): void {
  const next = { ...filters.value, ...change };
  const same = (Object.keys(next) as (keyof Filters)[]).every((k) => next[k] === filters.value[k]);
  if (same) return;
  filters.value = next;
  reload();
}

/** `null` is every map at once, which is what the rates page calls `all-maps`. */
export function chooseMap(map: MetaMap | null): void {
  refilter({ map: map?.slug ?? "all-maps" });
}
