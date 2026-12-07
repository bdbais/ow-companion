// What every screen shares: the dataset, the source it came from, and the localised names.
import { signal, computed, effect } from "@preact/signals";
import { lang } from "./i18n";
import { loadNames, loadRawDataset, type Source } from "./data/dataset";
import { parseWeaponSet, parseWikiData, type WeaponSet, type WikiData } from "./data/model";

export const raw = signal<{ weapons: unknown; wiki: unknown } | null>(null);
export const source = signal<Source | null>(null);
export const loadError = signal<string | null>(null);

export function startLoading(): void {
  loadRawDataset()
    .then(({ weapons, wiki, source: from }) => {
      raw.value = { weapons, wiki };
      source.value = from;
    })
    .catch((e: unknown) => {
      loadError.value = e instanceof Error ? e.message : String(e);
    });
}

const names = signal<Record<string, string>>({});
effect(() => {
  const current = lang.value;
  loadNames(current).then((table) => {
    if (lang.value === current) names.value = table;
  });
});

/** A hero, ability or item name in the reader's language, English when Blizzard has none. */
export function localName(english: string | null | undefined): string {
  if (!english) return "";
  return names.value[english] ?? english;
}

export const namesReady = computed(() => names.value);

/** The typed dataset, parsed once and shared by every screen. Null until loaded. */
export const weaponSet = computed<WeaponSet | null>(() => (raw.value ? parseWeaponSet(raw.value.weapons) : null));
export const wikiData = computed<WikiData | null>(() => (raw.value ? parseWikiData(raw.value.wiki) : null));
