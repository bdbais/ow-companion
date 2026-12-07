// Port of data/OfficialNotes.kt.
//
// Where Blizzard's own patch notes live, in the reader's language. Turkish, Swedish, Arabic
// and Ukrainian all return the English page byte for byte, so they are sent to English
// deliberately instead of looking like they worked.

const BASE = "https://overwatch.blizzard.com";
const ENGLISH = "en-us";

const LOCALES: Record<string, string> = {
  it: "it-it",
  es: "es-es",
  pt: "pt-br",
  fr: "fr-fr",
  de: "de-de",
  pl: "pl-pl",
  ru: "ru-ru",
  ja: "ja-jp",
  ko: "ko-kr",
  zh: "zh-tw",
  // Not translated by Blizzard: tr, sv, ar, uk. They fall through to English below.
};

/** The language part of a tag, as Android's `Locale.language` gives it: "pt-BR" -> "pt". */
export function languageOf(tag: string): string {
  return tag.split("-")[0].toLowerCase();
}

/** Whether Blizzard publish these notes in the given language at all. */
export function translated(language: string): boolean {
  return Object.prototype.hasOwnProperty.call(LOCALES, language.toLowerCase());
}

/** The page carrying a patch, which Blizzard organise by month rather than by patch. */
export function officialNotesUrl(date: string, language: string): string | null {
  const parts = date.split("-");
  if (parts.length < 2) return null;
  const year = /^\d{4}$/.test(parts[0]) ? parts[0] : null;
  if (year === null) return null;
  const month = /^\d{2}$/.test(parts[1]) ? parts[1] : null;
  if (month === null) return null;
  const locale = translated(language) ? LOCALES[language.toLowerCase()] : ENGLISH;
  return `${BASE}/${locale}/news/patch-notes/live/${year}/${month}`;
}
