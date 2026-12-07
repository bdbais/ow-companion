// Port of ui/meta/MetaViewModel.kt (enums and derived state) and ui/meta/MetaMaps.kt.
import { type Filters, type HeroRate, WORLD } from "./metaRepository";

export type MetaSort = "Ban" | "Pick" | "Win";
export const META_SORTS: { id: MetaSort; label: string }[] = [
  { id: "Ban", label: "meta_sort_ban" },
  { id: "Pick", label: "meta_sort_pick" },
  { id: "Win", label: "meta_sort_win" },
];

export function valueOf(sort: MetaSort, hero: HeroRate): number {
  return sort === "Ban" ? hero.ban : sort === "Pick" ? hero.pick : hero.win;
}

/** A win rate is not a bigger-is-better bar like the others, so it has its own colour. */
export function tint(sort: MetaSort): string {
  return sort === "Ban" ? "#E0645C" : sort === "Pick" ? "#F99E1A" : "#7BC96F";
}

type Option = { value: string; label: string };

export const QUEUES: Option[] = [
  { value: "1", label: "meta_queue_comp" },
  { value: "0", label: "meta_queue_qp" },
];
export const TIERS: Option[] = [
  { value: "All", label: "meta_tier_all" },
  { value: "Bronze", label: "meta_tier_bronze" },
  { value: "Silver", label: "meta_tier_silver" },
  { value: "Gold", label: "meta_tier_gold" },
  { value: "Platinum", label: "meta_tier_platinum" },
  { value: "Diamond", label: "meta_tier_diamond" },
  { value: "Master", label: "meta_tier_master" },
  { value: "Grandmaster", label: "meta_tier_grandmaster" },
];
export const REGION_OPTIONS: Option[] = [
  // Not one of Blizzard's: the three below are fetched together and averaged.
  { value: WORLD, label: "meta_region_world" },
  { value: "Europe", label: "meta_region_europe" },
  { value: "Americas", label: "meta_region_americas" },
  { value: "Asia", label: "meta_region_asia" },
];
export const INPUTS: Option[] = [
  { value: "PC", label: "meta_input_pc" },
  { value: "Console", label: "meta_input_console" },
];
/** Only the three top-level roles; fourteen subroles would swamp the chip row. */
export const ROLES: Option[] = [
  { value: "All", label: "meta_role_all" },
  { value: "tank", label: "role_tank" },
  { value: "damage", label: "role_damage" },
  { value: "support", label: "role_support" },
];

/** Whether ban rates are worth offering at all, decided from the data. */
export function hasBans(heroes: HeroRate[]): boolean {
  return heroes.some((h) => h.ban > 0);
}

export function sorts(heroes: HeroRate[]): MetaSort[] {
  const bans = hasBans(heroes);
  return META_SORTS.map((s) => s.id).filter((s) => s !== "Ban" || bans);
}

/** Falls back rather than showing a ranking of zeroes if the chosen sort has emptied. */
export function effectiveSort(sort: MetaSort, heroes: HeroRate[]): MetaSort {
  return sort === "Ban" && !hasBans(heroes) ? "Pick" : sort;
}

export function sorted(sort: MetaSort, heroes: HeroRate[]): HeroRate[] {
  const by = effectiveSort(sort, heroes);
  return [...heroes].sort((a, b) => valueOf(by, b) - valueOf(by, a));
}

/** The labels the folded filter row shows, so collapsing does not hide the selection. */
export function summaryLabels(filters: Filters): string[] {
  return [
    QUEUES.find((q) => q.value === filters.queue)?.label,
    filters.queue === "1" ? TIERS.find((t) => t.value === filters.tier)?.label : undefined,
    REGION_OPTIONS.find((r) => r.value === filters.region)?.label,
    INPUTS.find((i) => i.value === filters.input)?.label,
    ROLES.find((r) => r.value === filters.role)?.label,
  ].filter((it): it is string => it !== undefined);
}

export interface MetaMap {
  slug: string;
  label: string;
  mode: string;
}

/** Every map the rates page will filter by, grouped by mode in the order shown. */
export const META_MAPS: MetaMap[] = [
  { slug: "antarctic-peninsula", label: "Antarctic Peninsula", mode: "control" },
  { slug: "busan", label: "Busan", mode: "control" },
  { slug: "ilios", label: "Ilios", mode: "control" },
  { slug: "lijiang-tower", label: "Lijiang Tower", mode: "control" },
  { slug: "nepal", label: "Nepal", mode: "control" },
  { slug: "oasis", label: "Oasis", mode: "control" },
  { slug: "samoa", label: "Samoa", mode: "control" },
  { slug: "circuit-royal", label: "Circuit royal", mode: "escort" },
  { slug: "dorado", label: "Dorado", mode: "escort" },
  { slug: "havana", label: "Havana", mode: "escort" },
  { slug: "junkertown", label: "Junkertown", mode: "escort" },
  { slug: "rialto", label: "Rialto", mode: "escort" },
  { slug: "route-66", label: "Route 66", mode: "escort" },
  { slug: "shambali-monastery", label: "Shambali Monastery", mode: "escort" },
  { slug: "watchpoint-gibraltar", label: "Watchpoint: Gibraltar", mode: "escort" },
  { slug: "blizzard-world", label: "Blizzard World", mode: "hybrid" },
  { slug: "eichenwalde", label: "Eichenwalde", mode: "hybrid" },
  { slug: "hollywood", label: "Hollywood", mode: "hybrid" },
  { slug: "kings-row", label: "King's Row", mode: "hybrid" },
  { slug: "midtown", label: "Midtown", mode: "hybrid" },
  { slug: "neon-junction", label: "NEON JUNCTION", mode: "hybrid" },
  { slug: "numbani", label: "Numbani", mode: "hybrid" },
  { slug: "paraiso", label: "Paraíso", mode: "hybrid" },
  { slug: "colosseo", label: "Colosseo", mode: "push" },
  { slug: "esperanca", label: "Esperança", mode: "push" },
  { slug: "new-queen-street", label: "New Queen Street", mode: "push" },
  { slug: "runasapi", label: "Runasapi", mode: "push" },
  { slug: "aatlis", label: "Aatlis", mode: "flashpoint" },
  { slug: "new-junk-city", label: "New Junk City", mode: "flashpoint" },
  { slug: "suravasa", label: "Suravasa", mode: "flashpoint" },
];
