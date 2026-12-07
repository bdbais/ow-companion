// Where Blizzard keep the comics, in the reader's own language where there is one.
// Port of ui/comics/OfficialComics.kt. The app hosts nothing: it opens Blizzard's gallery on
// its comics tab (`#tab=comics`), and falls back to English for the five languages Blizzard
// do not publish in (their addresses redirect away).

/** The app's language key -> the locale Blizzard serve the gallery under. */
const LOCALES: Record<string, string> = {
  it: "it-it",
  es: "es-es",
  pt: "pt-br",
  fr: "fr-fr",
  de: "de-de",
  ja: "ja-jp",
  ko: "ko-kr",
  zhTW: "zh-tw",
  ru: "ru-ru",
  pl: "pl-pl",
};

const FALLBACK = "en-us";
const COMICS_TAB = "#tab=comics";

/**
 * The key a language tag is filed under, as NamesRepository.key: Chinese needs the region
 * (Traditional for TW, HK, MO), everything else is the language alone.
 */
export function languageKey(tag: string): string {
  const [language, ...rest] = tag.replace(/_/g, "-").split("-");
  const lang = language.toLowerCase();
  if (lang === "zh") {
    const parts = rest.map((p) => p.toUpperCase());
    return parts.some((p) => p === "TW" || p === "HK" || p === "MO" || p === "HANT") ? "zhTW" : "zhCN";
  }
  return lang;
}

/** Whether Blizzard publish the stories in this reader's language at all. */
export function published(tag: string): boolean {
  return languageKey(tag) in LOCALES;
}

export function gallery(tag: string): string {
  const locale = LOCALES[languageKey(tag)] ?? FALLBACK;
  return `https://overwatch.blizzard.com/${locale}/media/${COMICS_TAB}`;
}
