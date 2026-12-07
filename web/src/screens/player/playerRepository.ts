// Port of data/PlayerRepository.kt: a player's own career statistics, looked up by BattleTag
// through the OverFast API, which sends CORS headers and is called directly. No sign-in: a
// public profile needs only the name, and a private one returns nothing.

const API = "https://overfast-api.tekrop.fr";
const PREFS = "player";
const KEY_SAVED = "saved_players";
const STORAGE = `${PREFS}.${KEY_SAVED}`;
/** Enough for a main, a couple of alts and a few friends. */
export const MAX_SAVED = 10;
/** Each one costs a request, and nobody scrolls past the first handful. */
const MAX_ENRICHED = 6;
const MAX_TEXT = 8_000_000;

/** `Name-1234`, which is how the career profile is addressed. */
export const TAG = /^[^\s#-]{2,32}-\d{3,8}$/;

/** One result from a name search. */
export interface Hit {
  id: string;
  name: string;
  avatar: string | null;
  title: string | null;
  isPublic: boolean;
  lastUpdated: number | null;
  /** Filled in after the fact, so one "byz" can be told from another. */
  games: number | null;
  winrate: number | null;
}

export interface Rank {
  role: string;
  division: string;
  tier: number;
  icon: string | null;
  tierIcon: string | null;
}

export interface Ranks {
  season: number | null;
  console: boolean;
  roles: Rank[];
}

export interface Totals {
  eliminations: number;
  assists: number;
  deaths: number;
  damage: number;
  healing: number;
}

export interface Block {
  games: number;
  won: number;
  lost: number;
  seconds: number;
  winrate: number;
  kda: number;
  total: Totals;
  average: Totals;
}

export interface Summary {
  general: Block | null;
  roles: Record<string, Block>;
  heroes: Record<string, Block>;
}

export interface StatGroup {
  label: string;
  stats: { label: string; value: number }[];
}

export type Result<T> =
  | { kind: "ok"; value: T }
  /** The profile exists but Blizzard is not publishing it. */
  | { kind: "private" }
  /** No profile under that BattleTag: renamed, or saved with a typo. */
  | { kind: "gone" }
  | { kind: "failed"; cause: string };

/** Only these two: the career profile separates quick play from competitive and nothing else. */
export type Mode = "Everything" | "QuickPlay" | "Competitive";
export const MODES: Mode[] = ["Everything", "QuickPlay", "Competitive"];
export function modeSlug(mode: Mode): string | null {
  return mode === "QuickPlay" ? "quickplay" : mode === "Competitive" ? "competitive" : null;
}

/** Thrown for the one status that means "no such player" rather than "not now". */
export class NoSuchPlayer extends Error {
  constructor() {
    super("no such player");
  }
}

/** `579942` seconds of Ana is not a fact anyone can read; `161 h` is. */
export function hours(seconds: number): string {
  return seconds >= 3600 ? `${Math.trunc(seconds / 3600)} h` : `${Math.trunc(seconds / 60)} min`;
}

// --- decoding, tolerant of missing fields like kotlinx with ignoreUnknownKeys ---------

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const strOrNull = (v: unknown) => (typeof v === "string" ? v : null);

function totals(raw: unknown): Totals {
  const o = obj(raw);
  return {
    eliminations: num(o.eliminations),
    assists: num(o.assists),
    deaths: num(o.deaths),
    damage: num(o.damage),
    healing: num(o.healing),
  };
}

export function block(raw: unknown): Block {
  const o = obj(raw);
  return {
    games: num(o.games_played),
    won: num(o.games_won),
    lost: num(o.games_lost),
    seconds: num(o.time_played),
    winrate: num(o.winrate),
    kda: num(o.kda),
    total: totals(o.total),
    average: totals(o.average),
  };
}

export function decodeSummary(raw: unknown): Summary {
  const o = obj(raw);
  const map = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).map(([k, b]) => [k, block(b)]));
  return { general: o.general ? block(o.general) : null, roles: map(o.roles), heroes: map(o.heroes) };
}

function decodeHit(raw: unknown): Hit {
  const o = obj(raw);
  return {
    id: str(o.player_id),
    name: str(o.name),
    avatar: strOrNull(o.avatar),
    title: strOrNull(o.title),
    isPublic: o.is_public === true,
    lastUpdated: typeof o.last_updated_at === "number" ? o.last_updated_at : null,
    games: typeof o.games === "number" ? o.games : null,
    winrate: typeof o.winrate === "number" ? o.winrate : null,
  };
}

/** Placements for whichever platform the account actually plays on. */
export function decodeRanks(rawSummary: unknown): Ranks | null {
  const competitive = obj(rawSummary).competitive;
  if (!competitive || typeof competitive !== "object") return null;
  const c = obj(competitive);
  const placements = (platform: unknown): Rank[] => {
    const p = obj(platform);
    return (["tank", "damage", "support", "open"] as const).flatMap((role) => {
      if (!p[role] || typeof p[role] !== "object") return [];
      const r = obj(p[role]);
      return [{ role, division: str(r.division), tier: num(r.tier), icon: strOrNull(r.rank_icon), tierIcon: strOrNull(r.tier_icon) }];
    });
  };
  const seasonOf = (platform: unknown) => (typeof obj(platform).season === "number" ? (obj(platform).season as number) : null);
  const pc = placements(c.pc);
  const consoleRanks = placements(c.console);
  if (pc.length) return { season: seasonOf(c.pc), console: false, roles: pc };
  if (consoleRanks.length) return { season: seasonOf(c.console), console: true, roles: consoleRanks };
  return null;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export class PlayerRepository {
  constructor(
    private readonly fetcher: Fetcher = (u, i) => fetch(u, i),
    private readonly storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage(),
  ) {}

  /** The whole BattleTag, if one was typed: `BYZ#2201` addresses a profile directly. */
  async lookup(tag: string): Promise<Hit | null> {
    const slug = tag.trim().replace(/#/g, "-");
    if (!TAG.test(slug)) return null;
    try {
      const profile = obj(JSON.parse(await this.fetch(`${API}/players/${slug}`)));
      const summary = obj(profile.summary);
      return {
        id: slug,
        name: str(summary.username) || tag.split("#")[0],
        avatar: strOrNull(summary.avatar),
        title: strOrNull(summary.title),
        isPublic: true,
        lastUpdated: null,
        games: null,
        winrate: null,
      };
    } catch {
      return null;
    }
  }

  async search(name: string): Promise<Result<Hit[]>> {
    const typed = name.split("#")[0].trim();
    if (!typed) return { kind: "ok", value: [] };
    try {
      // The search matches case exactly, so both spellings are tried.
      let hits = await this.hitsFor(typed);
      if (hits.length === 0 && typed !== typed.toLowerCase()) hits = await this.hitsFor(typed.toLowerCase());
      // Games and win rate tell several people with the same name apart.
      const enriched = await Promise.all(
        hits.slice(0, MAX_ENRICHED).map(async (hit) => {
          try {
            const general = decodeSummary(JSON.parse(await this.fetch(`${API}/players/${hit.id}/stats/summary`))).general;
            return { ...hit, games: general?.games ?? null, winrate: general?.winrate ?? null };
          } catch {
            return { ...hit, games: null, winrate: null };
          }
        }),
      );
      return { kind: "ok", value: enriched };
    } catch (e) {
      if (e instanceof NoSuchPlayer) return { kind: "gone" };
      return { kind: "failed", cause: e instanceof Error ? e.message : "search failed" };
    }
  }

  private async hitsFor(query: string): Promise<Hit[]> {
    const body = obj(JSON.parse(await this.fetch(`${API}/players?name=${encodeURIComponent(query)}`)));
    return Array.isArray(body.results) ? body.results.map(decodeHit) : [];
  }

  /** Everything the profile records about one hero; "all queues" asks for quick play. */
  async heroStats(playerId: string, heroKey: string, mode: Mode = "Everything"): Promise<StatGroup[]> {
    try {
      const queue = modeSlug(mode) ?? "quickplay";
      const all = obj(JSON.parse(await this.fetch(`${API}/players/${playerId}/stats?gamemode=${queue}&platform=pc&hero=${heroKey}`)));
      const groups = Array.isArray(all[heroKey]) ? (all[heroKey] as unknown[]) : [];
      return groups.map((g) => {
        const group = obj(g);
        const stats = Array.isArray(group.stats) ? group.stats : [];
        return {
          label: str(group.label) || str(group.category),
          stats: stats.map((s) => ({ label: str(obj(s).label), value: num(obj(s).value) })),
        };
      });
    } catch {
      return [];
    }
  }

  /** Competitive placements per role, from /players/{id}/summary (not the wrapped profile). */
  async ranks(playerId: string): Promise<Ranks | null> {
    try {
      return decodeRanks(JSON.parse(await this.fetch(`${API}/players/${playerId}/summary`)));
    } catch {
      return null;
    }
  }

  async summary(playerId: string, mode: Mode = "Everything"): Promise<Result<Summary>> {
    try {
      // The id arrives percent-encoded from the search, so it is pasted in as it came.
      const slug = modeSlug(mode);
      const summary = decodeSummary(JSON.parse(await this.fetch(`${API}/players/${playerId}/stats/summary${slug ? `?gamemode=${slug}` : ""}`)));
      if (summary.general === null || summary.general.games === 0) return { kind: "private" };
      return { kind: "ok", value: summary };
    } catch (e) {
      if (e instanceof NoSuchPlayer) return { kind: "gone" };
      return { kind: "failed", cause: e instanceof Error ? e.message : "lookup failed" };
    }
  }

  /** The accounts the reader has starred, most recently added first. */
  favourites(): Hit[] {
    try {
      const text = this.storage?.getItem(STORAGE);
      if (!text) return [];
      const list = JSON.parse(text);
      return Array.isArray(list) ? list.map(decodeHit).filter((h) => h.id) : [];
    } catch {
      return [];
    }
  }

  addFavourite(hit: Hit): void {
    this.write([hit, ...this.favourites().filter((it) => it.id !== hit.id)].slice(0, MAX_SAVED));
  }

  removeFavourite(hit: Hit): void {
    this.write(this.favourites().filter((it) => it.id !== hit.id));
  }

  private write(hits: Hit[]): void {
    const encoded = hits.map((h) => ({
      player_id: h.id,
      name: h.name,
      avatar: h.avatar,
      title: h.title,
      is_public: h.isPublic,
      last_updated_at: h.lastUpdated,
      games: h.games,
      winrate: h.winrate,
    }));
    try {
      this.storage?.setItem(STORAGE, JSON.stringify(encoded));
    } catch {
      // Not kept.
    }
  }

  private async fetch(url: string): Promise<string> {
    const response = await this.fetcher(url, { headers: { Accept: "application/json" } });
    // A 404 is an answer, not a failure: the BattleTag is gone.
    if (response.status === 404) throw new NoSuchPlayer();
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_TEXT) throw new Error("response too large");
    return text;
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
