// Port of ui/player/PlayerViewModel.kt, as module-level signals.
import { computed, signal } from "@preact/signals";
import { mediaUrl } from "../../data/dataset";
import { raw } from "../../store";
import { type Hit, type Mode, PlayerRepository, type Ranks, type StatGroup, type Summary } from "./playerRepository";

/** One hero's line on the profile, already sorted and trimmed for display. */
export interface HeroStat {
  key: string;
  name: string;
  role: string;
  portrait: string | null;
  games: number;
  winrate: number;
  kda: number;
  seconds: number;
}

export type PlayerRole = "tank" | "damage" | "support";
export const PLAYER_ROLES: { key: PlayerRole; label: string }[] = [
  { key: "tank", label: "role_tank" },
  { key: "damage", label: "role_damage" },
  { key: "support", label: "role_support" },
];
export const ALL_ROLES: ReadonlySet<PlayerRole> = new Set(PLAYER_ROLES.map((r) => r.key));

type RosterHero = { key: string; name: string; role: string; portrait: string | null };

const repository = new PlayerRepository();

export const query = signal("");
export const searching = signal(false);
export const results = signal<Hit[]>([]);
export const selected = signal<Hit | null>(null);
export const favourites = signal<Hit[]>([]);
/** True once a search has actually run, so "nobody by that name" is not shown while typing. */
export const searched = signal(false);
export const loading = signal(false);
export const summary = signal<Summary | null>(null);
export const isPrivate = signal(false);
export const isGone = signal(false);
export const error = signal<string | null>(null);
export const openHero = signal<HeroStat | null>(null);
export const heroStats = signal<StatGroup[]>([]);
export const heroStatsLoading = signal(false);
export const ranks = signal<Ranks | null>(null);
export const mode = signal<Mode>("Everything");
export const roles = signal<ReadonlySet<PlayerRole>>(ALL_ROLES);

/** Portrait and role for every hero the dataset knows, keyed as OverFast keys them. */
const roster = computed<Map<string, RosterHero>>(() => {
  const wiki = raw.value?.wiki as { heroes?: RosterHero[] } | undefined;
  return new Map((wiki?.heroes ?? []).map((h) => [h.key, h]));
});

export const isFavourite = computed(() => {
  const s = selected.value;
  return s !== null && favourites.value.some((f) => f.id === s.id);
});

/** Heroes worth showing, most played first, narrowed to the chosen roles. */
export function heroesOf(s: Summary | null, table: Map<string, RosterHero>, chosen: ReadonlySet<PlayerRole>): HeroStat[] {
  return Object.entries(s?.heroes ?? {})
    .map(([key, b]) => {
      const hero = table.get(key);
      return {
        key,
        // Falling back to the slug keeps a hero newer than the dataset, without a face.
        name: hero?.name ?? key.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
        role: hero?.role ?? "",
        portrait: mediaUrl(hero?.portrait) ?? null,
        games: b.games,
        winrate: b.winrate,
        kda: b.kda,
        seconds: b.seconds,
      };
    })
    .filter((it) => it.games > 0)
    .filter((stat) => [...chosen].some((r) => r.toLowerCase() === stat.role.toLowerCase()) || stat.role.trim() === "")
    .sort((a, b) => b.seconds - a.seconds);
}

export const heroes = computed(() => heroesOf(summary.value, roster.value, roles.value));

let started = false;
let inFlight = 0;

/** Someone who has already said who they are should not have to say it every time. */
export function ensureStarted(): void {
  if (started) return;
  started = true;
  favourites.value = repository.favourites();
  const first = favourites.value[0];
  if (first) select(first);
}

export function setQuery(next: string): void {
  query.value = next;
  searched.value = false;
}

/** Empties the field and the stale results under it, ready for a different name. */
export function clearQuery(): void {
  query.value = "";
  searched.value = false;
  results.value = [];
  error.value = null;
}

export async function search(): Promise<void> {
  const name = query.value;
  if (!name.trim()) return;
  const ticket = ++inFlight;
  searching.value = true;
  error.value = null;
  results.value = [];
  // A whole BattleTag addresses one profile directly.
  const direct = await repository.lookup(name);
  if (ticket !== inFlight) return;
  if (direct) {
    searching.value = false;
    select(direct);
    return;
  }
  const result = await repository.search(name);
  if (ticket !== inFlight) return;
  searching.value = false;
  searched.value = true;
  if (result.kind === "ok") results.value = result.value;
  else if (result.kind === "failed") error.value = result.cause;
}

/** Opening a profile does not star it; that is a separate, deliberate act. */
export function select(hit: Hit): void {
  const ticket = ++inFlight;
  selected.value = hit;
  loading.value = true;
  summary.value = null;
  ranks.value = null;
  isPrivate.value = false;
  isGone.value = false;
  error.value = null;
  // The placements come from another endpoint; whichever arrives first is shown.
  repository.ranks(hit.id).then((r) => {
    if (selected.value?.id === hit.id) ranks.value = r;
  });
  repository.summary(hit.id, mode.value).then((result) => {
    if (ticket !== inFlight) return;
    loading.value = false;
    if (result.kind === "ok") summary.value = result.value;
    else if (result.kind === "private") isPrivate.value = true;
    else if (result.kind === "gone") isGone.value = true;
    else error.value = result.cause;
  });
}

/** Reloads the open profile for a different queue. */
export function setMode(next: Mode): void {
  if (next === mode.value) return;
  mode.value = next;
  if (selected.value) select(selected.value);
}

export function showHero(hero: HeroStat): void {
  const player = selected.value;
  if (!player) return;
  openHero.value = hero;
  heroStats.value = [];
  heroStatsLoading.value = true;
  repository.heroStats(player.id, hero.key, mode.value).then((groups) => {
    if (openHero.value?.key === hero.key) {
      heroStats.value = groups;
      heroStatsLoading.value = false;
    }
  });
}

export function closeHero(): void {
  openHero.value = null;
  heroStats.value = [];
  heroStatsLoading.value = false;
}

/** Back to whatever was on screen before this profile was opened. */
export function back(): void {
  inFlight++;
  selected.value = null;
  summary.value = null;
  isPrivate.value = false;
  isGone.value = false;
  error.value = null;
}

export function toggleFavourite(): void {
  const hit = selected.value;
  if (!hit) return;
  if (isFavourite.value) repository.removeFavourite(hit);
  else repository.addFavourite(hit);
  favourites.value = repository.favourites();
}

export function setRoles(next: ReadonlySet<PlayerRole>): void {
  roles.value = next;
}

export function removeFavourite(hit: Hit): void {
  repository.removeFavourite(hit);
  favourites.value = repository.favourites();
}
