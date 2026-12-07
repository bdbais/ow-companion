// Port of data/ReleaseChecker.kt for the web. There is no installed build to compare against,
// so instead of an update banner the About screen shows the newest Android release with a
// link to download it; the same guards decide which links may be shown. GitHub's API sends
// CORS headers and is called directly.

const REPO = "https://github.com/bdbais/ow-companion";
export const RELEASES = `${REPO}/releases`;
const DOWNLOADS = `${REPO}/releases/download/`;
const API = "https://api.github.com/repos/bdbais/ow-companion/releases/latest";
const ALL_RELEASES = "https://api.github.com/repos/bdbais/ow-companion/releases?per_page=100";

const PREFS = "releases";
const KEY_DOWNLOADS = `${PREFS}.downloads_total`;
const KEY_DOWNLOADS_AT = `${PREFS}.downloads_fetched_at`;
const CACHE_MILLIS = 6 * 60 * 60 * 1000;
/** Two release lists with a hundred entries each fit in a fraction of this. */
const MAX_BODY_BYTES = 2_000_000;
export const MAX_APK_BYTES = 150 * 1024 * 1024;
const SHA256 = /^[0-9a-f]{64}$/;

export interface ReleaseFile {
  name: string;
  url: string;
  size: number;
  digest: string | null;
}

export interface Apk {
  url: string;
  size: number;
  sha256: string;
}

export interface Release {
  version: string;
  url: string;
  needsReinstall: boolean;
  apk: Apk | null;
}

/** The release page opens this project's own pages and nothing else. */
export function trustedUrl(candidate: string): string {
  return candidate === REPO || candidate.startsWith(`${REPO}/`) ? candidate : RELEASES;
}

/**
 * The one APK of a release, or null: it must come from this project's own downloads, carry a
 * stated SHA-256, and be the only APK.
 */
export function apkOf(files: ReleaseFile[]): Apk | null {
  const apks = files.filter((f) => f.name.toLowerCase().endsWith(".apk"));
  if (apks.length !== 1) return null;
  const apk = apks[0];
  if (!apk.url.startsWith(DOWNLOADS)) return null;
  if (!(apk.size >= 1 && apk.size <= MAX_APK_BYTES)) return null;
  if (apk.digest === null) return null;
  const sha = (apk.digest.startsWith("sha256:") ? apk.digest.slice("sha256:".length) : apk.digest).toLowerCase();
  if (!SHA256.test(sha)) return null;
  return { url: apk.url, size: apk.size, sha256: sha };
}

export const REINSTALL_MARKER = "<!-- reinstall -->";
const REINSTALL_PATTERN = /<!--\s*reinstall\s*-->/i;

/** Whether a release says it cannot be installed over the previous one. */
export function requiresReinstall(body: string): boolean {
  return REINSTALL_PATTERN.test(body);
}

export function normalise(tag: string): string {
  let out = tag.trim();
  if (out.startsWith("v")) out = out.slice(1);
  if (out.startsWith("V")) out = out.slice(1);
  return out;
}

function parts(version: string): number[] {
  return normalise(version)
    .split(/[.\-+]/)
    .map((piece) => {
      const digits = /^\d+/.exec(piece)?.[0];
      return digits ? Number.parseInt(digits, 10) : 0;
    });
}

/** Compares dotted versions numerically; anything unparseable sorts as zero. */
export function isNewer(candidate: string, installed: string): boolean {
  const left = parts(candidate);
  const right = parts(installed);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const a = left[i] ?? 0;
    const b = right[i] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});

function file(raw: unknown): ReleaseFile {
  const o = obj(raw);
  return {
    name: typeof o.name === "string" ? o.name : "",
    url: typeof o.browser_download_url === "string" ? o.browser_download_url : "",
    size: typeof o.size === "number" ? o.size : 0,
    digest: typeof o.digest === "string" ? o.digest : null,
  };
}

/** Turns the API's latest release into what the page may show, or null. */
export function releaseOf(raw: unknown): Release | null {
  const o = obj(raw);
  if (o.draft === true || o.prerelease === true) return null;
  const tag = typeof o.tag_name === "string" ? o.tag_name : "";
  if (!tag.trim()) return null;
  return {
    version: normalise(tag),
    url: trustedUrl(typeof o.html_url === "string" ? o.html_url : ""),
    needsReinstall: requiresReinstall(typeof o.body === "string" ? o.body : ""),
    apk: apkOf(Array.isArray(o.assets) ? o.assets.map(file) : []),
  };
}

/** Download counts across every non-draft release. */
export function downloadsOf(raw: unknown): number {
  if (!Array.isArray(raw)) return 0;
  return raw
    .filter((r) => obj(r).draft !== true)
    .reduce((sum: number, r) => {
      const assets = obj(r).assets;
      return sum + (Array.isArray(assets) ? assets.reduce((s: number, a) => s + (typeof obj(a).download_count === "number" ? (obj(a).download_count as number) : 0), 0) : 0);
    }, 0);
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > MAX_BODY_BYTES) throw new Error("too large");
  return JSON.parse(text);
}

/** The newest published Android release, or null on any failure (silence, as on Android). */
export async function latestRelease(): Promise<Release | null> {
  try {
    return releaseOf(await getJson(API));
  } catch {
    return null;
  }
}

function store(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Downloads from GitHub, cached for six hours to spare the unauthenticated rate limit. */
export async function downloads(): Promise<number | null> {
  const s = store();
  let cached: number | null = null;
  let age = Number.POSITIVE_INFINITY;
  try {
    const value = Number.parseInt(s?.getItem(KEY_DOWNLOADS) ?? "-1", 10);
    cached = value >= 0 ? value : null;
    age = Date.now() - Number.parseInt(s?.getItem(KEY_DOWNLOADS_AT) ?? "0", 10);
  } catch {
    // No storage: fetch.
  }
  if (cached !== null && age >= 0 && age < CACHE_MILLIS) return cached;
  try {
    const fetched = downloadsOf(await getJson(ALL_RELEASES));
    try {
      s?.setItem(KEY_DOWNLOADS, String(fetched));
      s?.setItem(KEY_DOWNLOADS_AT, String(Date.now()));
    } catch {
      // Not cached.
    }
    return fetched;
  } catch {
    return cached;
  }
}
