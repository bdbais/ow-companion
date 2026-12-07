// Where the numbers come from, in the same order of preference as the Android app.
//
// The dataset is republished every morning at six from the wiki (see
// .github/workflows/refresh-dataset.yml). The page asks for that copy first and uses it when
// it is newer than the one bundled with this build; any failure falls back to the bundled
// copy, so the app always opens with numbers, at worst a day old.
const PUBLISHED = "https://raw.githubusercontent.com/bdbais/ow-companion/dataset-published";
const BUNDLED = `${import.meta.env.BASE_URL}data`;

type Manifest = { version: number; weapons: string; wiki: string; publishedAt?: string };

export type Source = { version: number; publishedAt?: string; online: boolean };

async function json<T>(url: string, timeoutMs = 8000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-cache" });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

let loading: Promise<{ weapons: unknown; wiki: unknown; source: Source }> | null = null;

/** The raw weapons.json and wiki.json, whichever copy is newest and readable. */
export function loadRawDataset() {
  loading ??= (async () => {
    const bundled = await json<{ version: number }>(`${BUNDLED}/version.json`).catch(() => ({ version: 0 }));
    try {
      const manifest = await json<Manifest>(`${PUBLISHED}/manifest.json`, 5000);
      if (manifest.version > bundled.version && !/[/:]/.test(manifest.weapons + manifest.wiki)) {
        const [weapons, wiki] = await Promise.all([
          json(`${PUBLISHED}/${manifest.weapons}`, 20000),
          json(`${PUBLISHED}/${manifest.wiki}`, 20000),
        ]);
        return { weapons, wiki, source: { version: manifest.version, publishedAt: manifest.publishedAt, online: true } };
      }
    } catch {
      // Offline, rate-limited or GitHub having a bad day: the bundled copy is fine.
    }
    const [weapons, wiki] = await Promise.all([json(`${BUNDLED}/weapons.json`), json(`${BUNDLED}/wiki.json`)]);
    return { weapons, wiki, source: { version: bundled.version, online: false } };
  })();
  return loading;
}

/** Blizzard's own translations of hero, ability and item names, English -> this language. */
export function loadNames(lang: string): Promise<Record<string, string>> {
  const key = lang === "zh-TW" ? "zhTW" : lang === "zh-CN" ? "zhCN" : lang.split("-")[0];
  if (key === "en") return Promise.resolve({});
  return json<Record<string, string>>(`${BUNDLED}/names-${key}.json`).catch(() => ({}));
}

export function loadMaps(): Promise<unknown> {
  return json(`${BUNDLED}/maps.json`);
}

/** Portraits and ability icons, by the file name the dataset records. */
export function mediaUrl(file: string | null | undefined): string | undefined {
  return file ? `${import.meta.env.BASE_URL}heroes/${file}` : undefined;
}

export function mapUrl(file: string | null | undefined): string | undefined {
  return file ? `${import.meta.env.BASE_URL}maps/${file}` : undefined;
}
