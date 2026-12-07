// Port of data/MetaRepository.kt: ban, pick and win rates, straight from Blizzard.
//
// overwatch.blizzard.com/rates puts the whole table into an `allrows` attribute as JSON, so a
// GET and one attribute read is the whole job. The page sends no CORS header, so the browser
// reaches it through the site's own proxy (site/proxy.js); OverFast does send one and is
// called directly. Nothing is cached here: a ban rate from last month is just wrong.

/** Where the proxy lives. Same origin in production; the deployed one while developing. */
export const API_BASE = import.meta.env?.DEV ? "https://owcompanion.bais.info/app/api" : "/app/api";

/** One hero's row. Rates are percentages, 0-100. */
export interface HeroRate {
  slug: string;
  name: string;
  role: string;
  subrole: string;
  portrait: string | null;
  ban: number;
  pick: number;
  win: number;
}

export interface Filters {
  region: string;
  tier: string;
  input: string;
  /** "1" is Competitive, the only queue with a ban phase; "0" is Quick Play. */
  queue: string;
  role: string;
  map: string;
}

/** The value that stands for every region at once; not one the site knows. */
export const WORLD = "World";
export const ALL_MAPS = "all-maps";
export const ALL_TIERS = "All";
/** Ranks exist in one queue, so a slice by rank only means anything there. */
const COMPETITIVE = "1";
/** The regions the site does know, and the ones "World" is built from. */
export const REGIONS = ["Europe", "Americas", "Asia"];
const OVERFAST = "https://overfast-api.tekrop.fr";

export function defaultFilters(): Filters {
  return { region: "Europe", tier: "All", input: "PC", queue: "1", role: "All", map: ALL_MAPS };
}

/** Whether this asks for a slice Blizzard's own page will not cut. */
export function isSliced(filters: Filters): boolean {
  return (filters.map !== ALL_MAPS || filters.tier !== ALL_TIERS) && filters.queue === COMPETITIVE;
}

export type Result = { kind: "loaded"; heroes: HeroRate[] } | { kind: "failed"; cause: string };

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

function query(filters: Filters): string {
  return (
    `?input=${filters.input}&map=${filters.map}&region=${filters.region}` +
    `&role=${filters.role}&rq=${filters.queue}&tier=${filters.tier}`
  );
}

/** The official page, for the reader to open. */
export function url(filters: Filters): string {
  return "https://overwatch.blizzard.com/en-us/rates/" + query(filters);
}

/** The same page through the proxy, for the app to read. */
export function proxiedUrl(filters: Filters, base = API_BASE): string {
  return `${base}/rates` + query(filters);
}

/**
 * The JSON lives inside an HTML attribute, so every quote arrives as `&quot;`. Only the
 * five predefined entities can appear there; anything else is a literal.
 */
export function unescape(value: string): string {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

const ALL_ROWS = /allrows="([^"]*)"/;

type Row = {
  id?: string;
  cells?: { name?: string; winrate?: number; pickrate?: number; banrate?: number };
  hero?: { name?: string; portrait?: string | null; role?: string; subrole?: string };
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

export function parse(html: string): HeroRate[] {
  const raw = ALL_ROWS.exec(html)?.[1];
  if (raw === undefined) return [];
  let rows: Row[];
  try {
    const decoded = JSON.parse(unescape(raw));
    if (!Array.isArray(decoded)) return [];
    rows = decoded as Row[];
  } catch {
    return [];
  }
  return rows.map((row) => {
    const id = str(row.id);
    const cells = row.cells ?? {};
    const hero = row.hero ?? {};
    return {
      slug: id,
      name: str(cells.name) || str(hero.name) || id,
      role: str(hero.role).toLowerCase(),
      subrole: str(hero.subrole),
      portrait: typeof hero.portrait === "string" ? hero.portrait : null,
      ban: num(cells.banrate),
      pick: num(cells.pickrate),
      win: num(cells.winrate),
    };
  });
}

/**
 * One row per hero, each rate the mean of the regions that hero appears in. A hero missing
 * from one region is averaged over the ones that have it rather than counted as zero.
 */
export function average(regions: HeroRate[][]): HeroRate[] {
  const groups = new Map<string, HeroRate[]>();
  for (const row of regions.flat()) {
    const list = groups.get(row.slug);
    if (list) list.push(row);
    else groups.set(row.slug, [row]);
  }
  return [...groups.values()].map((rows) => ({
    ...rows[0],
    ban: rows.reduce((s, r) => s + r.ban, 0) / rows.length,
    pick: rows.reduce((s, r) => s + r.pick, 0) / rows.length,
    win: rows.reduce((s, r) => s + r.win, 0) / rows.length,
  }));
}

/** The page returns every hero whatever role is asked for, so the role is applied here. */
export function byRole(heroes: HeroRate[], role: string): HeroRate[] {
  return role.toLowerCase() === "all" ? heroes : heroes.filter((h) => h.role.toLowerCase() === role.toLowerCase());
}

/** OverFast's slice URL: platform, competitive, a region, and the map or division asked for. */
export function sliceUrl(filters: Filters): string {
  let out = `${OVERFAST}/heroes/stats`;
  out += "?platform=" + (filters.input === "PC" ? "pc" : "console");
  out += "&gamemode=competitive";
  // No worldwide there either; Europe is the same default the rest of the screen uses.
  out += "&region=" + (filters.region === WORLD ? "europe" : filters.region.toLowerCase());
  if (filters.map !== ALL_MAPS) out += "&map=" + filters.map;
  if (filters.tier !== ALL_TIERS) out += "&competitive_division=" + filters.tier.toLowerCase();
  return out;
}

const MAX_TEXT = 12_000_000;

export class MetaRepository {
  constructor(
    private readonly fetcher: Fetcher = (u, i) => fetch(u, i),
    private readonly base = API_BASE,
  ) {}

  async rates(filters: Filters, signal?: AbortSignal): Promise<Result> {
    try {
      let heroes: HeroRate[];
      if (isSliced(filters)) heroes = await this.sliced(filters, signal);
      else if (filters.region === WORLD) heroes = await this.worldwide(filters, signal);
      else heroes = parse(await this.fetchText(proxiedUrl(filters, this.base), signal));
      if (heroes.length === 0) return { kind: "failed", cause: "the page carried no rates" };
      return { kind: "loaded", heroes: byRole(heroes, filters.role) };
    } catch (e) {
      if (signal?.aborted) throw e;
      return { kind: "failed", cause: e instanceof Error ? e.message : String(e) };
    }
  }

  /** All three regions at once, averaged (unweighted: Blizzard publish no populations). */
  private async worldwide(filters: Filters, signal?: AbortSignal): Promise<HeroRate[]> {
    const regions = await Promise.all(
      REGIONS.map((region) =>
        this.fetchText(proxiedUrl({ ...filters, region }, this.base), signal)
          .then(parse)
          .catch(() => null),
      ),
    );
    const usable = regions.filter((r): r is HeroRate[] => r !== null && r.length > 0);
    return usable.length === 0 ? [] : average(usable);
  }

  /**
   * One map, or one rank, from OverFast, which honours both. Names, portraits and roles still
   * come from Blizzard's unfiltered table; a slice has no ban figures.
   */
  private async sliced(filters: Filters, signal?: AbortSignal): Promise<HeroRate[]> {
    const [known, numbers] = await Promise.all([
      this.fetchText(proxiedUrl({ ...filters, map: ALL_MAPS, tier: ALL_TIERS }, this.base), signal).then(parse),
      this.fetchSlice(filters, signal),
    ]);
    if (numbers.size === 0) return [];
    return known.flatMap((hero) => {
      const n = numbers.get(hero.slug);
      return n ? [{ ...hero, ban: 0, pick: n[0], win: n[1] }] : [];
    });
  }

  private async fetchSlice(filters: Filters, signal?: AbortSignal): Promise<Map<string, [number, number]>> {
    try {
      const rows = JSON.parse(await this.fetchText(sliceUrl(filters), signal)) as { hero?: string; pickrate?: number; winrate?: number }[];
      return new Map(rows.map((r) => [str(r.hero), [num(r.pickrate), num(r.winrate)]]));
    } catch {
      return new Map();
    }
  }

  private async fetchText(address: string, signal?: AbortSignal): Promise<string> {
    const response = await this.fetcher(address, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_TEXT) throw new Error("response too large");
    return text;
  }
}
