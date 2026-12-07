// Ports of MetaRatesTest, OfficialNotesTest, ReleaseVersionTest, UpdateSafetyTest (the
// release half), SensitivityTest and FilterTapsTest, plus the player and custom logic.
import { describe, expect, it } from "vitest";
import { FilterTaps } from "../../src/common/filterTaps";
import { REPORTS, fixedCount, groupByPlatform, socialMatching, SOCIAL_PLATFORMS } from "../../src/screens/about/aboutData";
import {
  MAX_APK_BYTES,
  RELEASES,
  type ReleaseFile,
  apkOf,
  downloadsOf,
  isNewer,
  releaseOf,
  requiresReinstall,
  trustedUrl,
} from "../../src/screens/about/releaseChecker";
import { applyTuning, neighbours, rankOf, formatValue, isPristine } from "../../src/screens/custom/customModel";
import { DEFAULT_FOV, KNOWN, convert, fovFromMagnification, relative, format } from "../../src/screens/custom/sensitivity";
import {
  type HeroRate,
  MetaRepository,
  average,
  byRole,
  defaultFilters,
  isSliced,
  parse,
  proxiedUrl,
  url,
} from "../../src/screens/meta/metaRepository";
import { effectiveSort, sorts, summaryLabels } from "../../src/screens/meta/metaState";
import { translated, urlFor } from "../../src/screens/meta/officialNotes";
import { PlayerRepository, TAG, decodeRanks, hours } from "../../src/screens/player/playerRepository";

const page = `
  <blz-rates-table allrows="[{&quot;id&quot;:&quot;zarya&quot;,&quot;cells&quot;:
  {&quot;name&quot;:&quot;Zarya&quot;,&quot;winrate&quot;:49.4,&quot;pickrate&quot;:
  6.2,&quot;banrate&quot;:48.1},&quot;hero&quot;:{&quot;name&quot;:&quot;Zarya&quot;,
  &quot;portrait&quot;:&quot;https://example.invalid/z.png&quot;,&quot;subrole&quot;:
  &quot;bruiser&quot;,&quot;role&quot;:&quot;TANK&quot;}},{&quot;id&quot;:
  &quot;ana&quot;,&quot;cells&quot;:{&quot;name&quot;:&quot;Ana&quot;,
  &quot;winrate&quot;:47.7,&quot;pickrate&quot;:25.9,&quot;banrate&quot;:0},
  &quot;hero&quot;:{&quot;name&quot;:&quot;Ana&quot;,&quot;portrait&quot;:null,
  &quot;subrole&quot;:&quot;tactician&quot;,&quot;role&quot;:&quot;SUPPORT&quot;}}]">
  </blz-rates-table>`.replace(/\n/g, "");

const row = (slug: string, ban: number, pick: number, win: number): HeroRate => ({
  slug, name: slug, role: "tank", subrole: "", portrait: null, ban, pick, win,
});

describe("meta rates", () => {
  it("reads rates out of the allrows attribute", () => {
    const heroes = parse(page);
    expect(heroes).toHaveLength(2);
    const zarya = heroes.find((h) => h.slug === "zarya")!;
    expect(zarya).toMatchObject({ name: "Zarya", ban: 48.1, pick: 6.2, win: 49.4, role: "tank", subrole: "bruiser", portrait: "https://example.invalid/z.png" });
    expect(heroes.find((h) => h.slug === "ana")!.ban).toBe(0);
  });

  it("a page without the attribute yields nothing rather than zeroes", () => {
    expect(parse("<html><body>maintenance</body></html>")).toEqual([]);
    expect(parse('<div allrows="not json at all">')).toEqual([]);
  });

  it("the role is applied here, because the site ignores it", () => {
    const heroes = parse(page);
    expect(byRole(heroes, "tank").map((h) => h.name)).toEqual(["Zarya"]);
    expect(byRole(heroes, "support").map((h) => h.name)).toEqual(["Ana"]);
    expect(byRole(heroes, "damage")).toEqual([]);
    expect(byRole(heroes, "All")).toHaveLength(2);
    expect(byRole(heroes, "TANK")).toHaveLength(1);
  });

  it("World averages the regions, and does not treat a missing hero as a zero", () => {
    const world = new Map(
      average([
        [row("zarya", 48, 5, 49), row("mauga", 27, 7, 50)],
        [row("zarya", 54, 6, 50), row("mauga", 21, 5, 52)],
        [row("zarya", 66, 7, 54)],
      ]).map((h) => [h.slug, h]),
    );
    expect(world.get("zarya")!.ban).toBeCloseTo(56, 9);
    expect(world.get("zarya")!.pick).toBeCloseTo(6, 9);
    expect(world.get("zarya")!.win).toBeCloseTo(51, 9);
    expect(world.get("mauga")!.ban).toBeCloseTo(24, 9);
    expect(world.get("mauga")!.win).toBeCloseTo(51, 9);
  });

  it("filters go into the query string the site expects", () => {
    const address = url({ ...defaultFilters(), region: "Asia", tier: "Master", queue: "1", role: "tank" });
    expect(address.startsWith("https://overwatch.blizzard.com/en-us/rates/")).toBe(true);
    for (const part of ["&region=Asia", "&tier=Master", "&rq=1", "&role=tank"]) expect(address).toContain(part);
    expect(proxiedUrl(defaultFilters(), "/app/api").startsWith("/app/api/rates?input=PC")).toBe(true);
  });

  it("a slice is only asked of the competitive queue", () => {
    expect(isSliced(defaultFilters())).toBe(false);
    expect(isSliced({ ...defaultFilters(), map: "busan" })).toBe(true);
    expect(isSliced({ ...defaultFilters(), map: "busan", queue: "0" })).toBe(false);
  });

  it("without bans the sort falls back and the ban sort is not offered", () => {
    const heroes = [row("a", 0, 5, 50)];
    expect(effectiveSort("Ban", heroes)).toBe("Pick");
    expect(sorts(heroes)).toEqual(["Pick", "Win"]);
    expect(sorts([row("a", 3, 5, 50)])).toEqual(["Ban", "Pick", "Win"]);
    expect(summaryLabels({ ...defaultFilters(), queue: "0" })).not.toContain("meta_tier_all");
  });

  it("World fetches the three regions through the proxy and averages them", async () => {
    const seen: string[] = [];
    const repo = new MetaRepository(async (u) => {
      seen.push(u);
      return new Response(page);
    }, "/app/api");
    const result = await repo.rates({ ...defaultFilters(), region: "World" });
    expect(result.kind).toBe("loaded");
    expect(seen.filter((u) => u.startsWith("/app/api/rates")).length).toBe(3);
  });

  it("a failed page is reported as a failure, not as an empty table", async () => {
    const repo = new MetaRepository(async () => new Response("down", { status: 502 }), "/app/api");
    const result = await repo.rates(defaultFilters());
    expect(result).toEqual({ kind: "failed", cause: "HTTP 502" });
  });
});

describe("official notes", () => {
  it("the address carries the language and the month", () => {
    expect(urlFor("2026-07-14", "it")).toBe("https://overwatch.blizzard.com/it-it/news/patch-notes/live/2026/07");
    expect(urlFor("2016-05-24", "ja")).toBe("https://overwatch.blizzard.com/ja-jp/news/patch-notes/live/2016/05");
  });

  it("a language Blizzard does not translate goes to English, deliberately", () => {
    for (const l of ["sv", "tr", "ar", "uk"]) {
      expect(translated(l)).toBe(false);
      expect(urlFor("2026-07-14", l)).toContain("/en-us/");
    }
    for (const l of ["it", "de", "ja", "zh"]) expect(translated(l)).toBe(true);
  });

  it("a date it cannot read yields no link rather than a broken one", () => {
    expect(urlFor("", "it")).toBeNull();
    expect(urlFor("2026", "it")).toBeNull();
    expect(urlFor("soon-ish", "it")).toBeNull();
  });
});

describe("releases", () => {
  it("a higher version is newer, compared as numbers", () => {
    expect(isNewer("v0.2.0", "0.1.0")).toBe(true);
    expect(isNewer("0.1.1", "0.1.0")).toBe(true);
    expect(isNewer("v1.0.0", "0.9.9")).toBe(true);
    expect(isNewer("0.10.0", "0.9.0")).toBe(true);
    expect(isNewer("0.2.10", "0.2.9")).toBe(true);
    expect(isNewer("v0.2.0", "0.2.0")).toBe(false);
    expect(isNewer("0.1.0", "0.2.0")).toBe(false);
    expect(isNewer("v0.9.0", "0.10.0")).toBe(false);
  });

  it("an unparseable tag is not newer", () => {
    expect(isNewer("nightly", "0.2.0")).toBe(false);
    expect(isNewer("", "0.2.0")).toBe(false);
    expect(isNewer("1.0", "1.0.0")).toBe(false);
  });

  it("the reinstall marker is recognised, the word alone is not", () => {
    expect(requiresReinstall("<!-- reinstall -->")).toBe(true);
    expect(requiresReinstall("New numbers.\n\n<!-- reinstall -->\n")).toBe(true);
    expect(requiresReinstall("<!--reinstall-->")).toBe(true);
    expect(requiresReinstall("<!--   Reinstall   -->")).toBe(true);
    expect(requiresReinstall("")).toBe(false);
    expect(requiresReinstall("Fixed Ana's damage falloff.")).toBe(false);
    expect(requiresReinstall("You may have to reinstall the app.")).toBe(false);
  });

  it("the release link only opens this project's own pages", () => {
    const own = "https://github.com/bdbais/ow-companion/releases/tag/v1.12.0";
    expect(trustedUrl(own)).toBe(own);
    expect(trustedUrl("https://github.com/bdbais/ow-companion")).toBe("https://github.com/bdbais/ow-companion");
    for (const c of [
      "https://example.com/download.apk",
      "https://github.com/somebody-else/ow-companion/releases",
      "https://github.com/bdbais/ow-companion.evil.example.com/x",
      "http://github.com/bdbais/ow-companion/releases",
      "",
    ]) expect(trustedUrl(c)).toBe(RELEASES);
  });

  const sha = "516afee8cb83da47160de209d79a1e50746fba1a4a5ba4f9d420eb1cebaf0b08";
  const own = "https://github.com/bdbais/ow-companion/releases/download/v1.13.0/ow-companion-v1.13.0.apk";
  const file = (o: Partial<ReleaseFile> = {}): ReleaseFile => ({ url: own, name: "ow-companion-v1.13.0.apk", size: 37_212_609, digest: `sha256:${sha}`, ...o });

  it("a download link comes only from this project's own releases", () => {
    expect(apkOf([file()])).toEqual({ url: own, size: 37_212_609, sha256: sha });
    expect(apkOf([file({ url: own.replace("bdbais", "attacker") })])).toBeNull();
    expect(apkOf([file({ url: "https://github.com/bdbais/ow-companion.evil/x.apk" })])).toBeNull();
    expect(apkOf([file({ url: own.replace("https", "http") })])).toBeNull();
  });

  it("without a stated hash there is no download link", () => {
    expect(apkOf([file({ digest: null })])).toBeNull();
    expect(apkOf([file({ digest: "md5:0123" })])).toBeNull();
    expect(apkOf([file({ digest: "sha256:short" })])).toBeNull();
  });

  it("two APKs or none means the release page, not a guess", () => {
    expect(apkOf([])).toBeNull();
    expect(apkOf([file(), file({ name: "other.apk" })])).toBeNull();
    expect(apkOf([file(), file({ name: "SHA256SUMS.txt" })])?.sha256).toBe(sha);
    expect(apkOf([file({ size: 0 })])).toBeNull();
    expect(apkOf([file({ size: MAX_APK_BYTES + 1 })])).toBeNull();
  });

  it("drafts and prereleases are not offered; downloads skip drafts", () => {
    expect(releaseOf({ tag_name: "v2.0.0", prerelease: true })).toBeNull();
    expect(releaseOf({ tag_name: "v2.0.0", html_url: "https://evil.example/x" })).toMatchObject({ version: "2.0.0", url: RELEASES, apk: null });
    expect(downloadsOf([{ assets: [{ download_count: 3 }, { download_count: 4 }] }, { draft: true, assets: [{ download_count: 100 }] }])).toBe(7);
  });
});

describe("sensitivity", () => {
  const scope = 50.94;
  it("a measured scope reproduces the figures players use", () => {
    expect(relative(DEFAULT_FOV, scope, "Centre")).toBeCloseTo(37.89, 2);
    expect(relative(DEFAULT_FOV, scope, "Ratio")).toBeCloseTo(49.46, 2);
  });
  it("a narrower view needs a higher setting", () => {
    expect(relative(90, scope, "Centre")).toBeGreaterThan(relative(103, scope, "Centre"));
    expect(relative(80, scope, "Centre")).toBeGreaterThan(relative(90, scope, "Centre"));
  });
  it("no zoom means no change, and identical scopes convert to themselves", () => {
    expect(relative(DEFAULT_FOV, DEFAULT_FOV, "Centre")).toBeCloseTo(100, 9);
    expect(relative(DEFAULT_FOV, DEFAULT_FOV, "Ratio")).toBeCloseTo(100, 9);
    expect(convert(37.89, scope, scope, "Centre")).toBeCloseTo(37.89, 9);
    expect(convert(37.89, scope, scope, "Ratio")).toBeCloseTo(37.89, 9);
  });
  it("converting does not depend on the view slider", () => {
    const looser = 68.7;
    const converted = convert(37.89, scope, looser, "Centre");
    expect(converted).toBeGreaterThan(37.89);
    const via = (fov: number) => (37.89 * relative(fov, looser, "Centre")) / relative(fov, scope, "Centre");
    expect(via(103)).toBeCloseTo(converted, 9);
    expect(via(80)).toBeCloseTo(converted, 9);
  });
  it("a magnification is read the way players quote it, and only measured scopes ship", () => {
    expect(DEFAULT_FOV / scope).toBeCloseTo(2.02, 2);
    expect(fovFromMagnification(DEFAULT_FOV, DEFAULT_FOV / scope)).toBeCloseTo(scope, 9);
    expect(KNOWN.map((k) => k.hero)).toEqual(["Ana", "Widowmaker"]);
    expect(format(37.8912)).toBe("37.89");
    expect(format(50)).toBe("50.0");
  });
});

describe("filter taps", () => {
  const all = new Set(["tank", "damage", "support"]);
  it("one tap removes, another puts back", () => {
    const taps = new FilterTaps<string>();
    const without = taps.onTap("tank", all, all, 0);
    expect([...without].sort()).toEqual(["damage", "support"]);
    expect(taps.onTap("tank", without, all, 5000)).toEqual(all);
  });
  it("two quick taps narrow to that one alone; again clears", () => {
    const taps = new FilterTaps<string>();
    expect(taps.onTap("tank", taps.onTap("tank", all, all, 1000), all, 1150)).toEqual(new Set(["tank"]));
    const t2 = new FilterTaps<string>();
    expect(t2.onTap("tank", t2.onTap("tank", new Set(["tank"]), all, 0), all, 120)).toEqual(all);
  });
  it("the second tap ignores what the first one did; different chips are not a double", () => {
    const taps = new FilterTaps<string>();
    const first = taps.onTap("tank", new Set(["damage"]), all, 0);
    expect(first).toEqual(new Set(["damage", "tank"]));
    expect(taps.onTap("tank", first, all, 100)).toEqual(new Set(["tank"]));
    const t2 = new FilterTaps<string>();
    expect(t2.onTap("damage", t2.onTap("tank", all, all, 0), all, 80)).toEqual(new Set(["support"]));
    expect(new FilterTaps<string>().onTap("tank", new Set(["tank"]), all, 0)).toEqual(all);
  });
});

describe("player", () => {
  it("hours read as hours, minutes below one", () => {
    expect(hours(579942)).toBe("161 h");
    expect(hours(1800)).toBe("30 min");
  });

  it("a BattleTag addresses a profile directly", () => {
    expect(TAG.test("BYZ-2201")).toBe(true);
    expect(TAG.test("byz")).toBe(false);
    expect(TAG.test("a b-1234")).toBe(false);
  });

  it("placements come from whichever platform has them", () => {
    expect(decodeRanks({ competitive: { pc: { season: 9, tank: { division: "gold", tier: 3, rank_icon: "r", tier_icon: "t" } }, console: null } })).toEqual({
      season: 9, console: false, roles: [{ role: "tank", division: "gold", tier: 3, icon: "r", tierIcon: "t" }],
    });
    expect(decodeRanks({ competitive: { pc: {}, console: { season: 3, support: { division: "master", tier: 1 } } } })?.console).toBe(true);
    expect(decodeRanks({ competitive: null })).toBeNull();
  });

  it("a 404 means gone, an empty career means private", async () => {
    const gone = new PlayerRepository(async () => new Response("", { status: 404 }), null);
    expect(await gone.summary("x-1234")).toEqual({ kind: "gone" });
    const hidden = new PlayerRepository(async () => new Response(JSON.stringify({ general: { games_played: 0 } })), null);
    expect(await hidden.summary("x-1234")).toEqual({ kind: "private" });
    const busy = new PlayerRepository(async () => new Response("", { status: 503 }), null);
    expect(await busy.summary("x-1234")).toEqual({ kind: "failed", cause: "HTTP 503" });
  });

  it("the name search retries in lower case and tells namesakes apart", async () => {
    const asked: string[] = [];
    const repo = new PlayerRepository(async (u) => {
      asked.push(u);
      if (u.includes("players?name=BYZ")) return new Response(JSON.stringify({ results: [] }));
      if (u.includes("players?name=byz")) return new Response(JSON.stringify({ results: [{ player_id: "byz-1", name: "byz", is_public: true }] }));
      return new Response(JSON.stringify({ general: { games_played: 12, winrate: 55.5 } }));
    }, null);
    const result = await repo.search("BYZ");
    expect(result).toMatchObject({ kind: "ok", value: [{ id: "byz-1", games: 12, winrate: 55.5 }] });
  });

  it("favourites are most recent first, without duplicates, at most ten", () => {
    const memory = new Map<string, string>();
    const repo = new PlayerRepository(async () => new Response(""), {
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => void memory.set(k, v),
    });
    const hit = (id: string) => ({ id, name: id, avatar: null, title: null, isPublic: true, lastUpdated: null, games: null, winrate: null });
    for (let i = 0; i < 12; i++) repo.addFavourite(hit(`p-${i}`));
    repo.addFavourite(hit("p-5"));
    const ids = repo.favourites().map((h) => h.id);
    expect(ids).toHaveLength(10);
    expect(ids[0]).toBe("p-5");
    expect(new Set(ids).size).toBe(10);
    repo.removeFavourite(hit("p-5"));
    expect(repo.favourites().map((h) => h.id)).not.toContain("p-5");
  });
});

describe("custom bench", () => {
  const spec = {
    damage: { dpshot: [10, 5], dpshotBall: null, dps: null },
    pellets: [2],
    fireRate: 2,
    shotTime: 0.5,
    ammo: 10,
    reloadTime: 1.5,
    dpsPeriodBase: 0.5,
    dpsPeriodAdd: 0.15,
  } as unknown as import("../../src/data/model").WeaponSpec;

  it("tuning scales the spec and re-amortises the reload", () => {
    const tuned = applyTuning({ Damage: 2, FireRate: 2, Ammo: 2, Reload: 0.5, Pellets: 0.1 }, spec);
    expect(tuned.damage.dpshot).toEqual([20, 10]);
    expect(tuned.fireRate).toBe(4);
    expect(tuned.shotTime).toBe(0.25);
    expect(tuned.ammo).toBe(20);
    expect(tuned.reloadTime).toBe(0.75);
    expect(tuned.pellets).toEqual([1]);
    expect(tuned.dpsPeriodBase).toBe(0.25);
    expect(tuned.dpsPeriodAdd).toBeCloseTo(0.75 / 20, 12);
    expect(isPristine({})).toBe(true);
    expect(isPristine({ Damage: 1 })).toBe(true);
    expect(isPristine({ Damage: 1.2 })).toBe(false);
  });

  it("ranks without the hero's own entry, with a window of neighbours", () => {
    const baseline = ["A", "B", "C", "D", "E", "F", "G", "H"].map((name, i) => ({ name, weapon: "", dps: 800 - i * 100, color: "#fff" }));
    expect(rankOf(baseline, 450, "C")).toBe(4);
    expect(rankOf(baseline, 1000, "A")).toBe(1);
    const window = neighbours(baseline, "C", 4);
    expect(window.map((n) => n.name)).toEqual(["A", "B", "D", "E", "F", "G"]);
    expect(window[0].rank).toBe(1);
    expect(formatValue(3.02)).toBe("3");
    expect(formatValue(1.5)).toBe("1.50");
  });
});

describe("about", () => {
  it("social search is over names, and a platform narrows it", () => {
    expect(socialMatching("zero hour", null).map((l) => l.name)).toEqual(["Zero Hour Community"]);
    expect(socialMatching("", "Reddit")).toHaveLength(3);
    expect(socialMatching("nothing like it", null)).toEqual([]);
    expect(SOCIAL_PLATFORMS).not.toContain("Telegram");
    expect(groupByPlatform(socialMatching("", null)).map(([p]) => p)).toEqual(["Twitch", "Discord", "Reddit", "Web"]);
  });

  it("the reports count what was fixed", () => {
    expect(REPORTS).toHaveLength(12);
    expect(fixedCount()).toBe(11);
  });
});
