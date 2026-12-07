// Port of data/OfficialNotes.kt: where Blizzard's own patch notes live, in the reader's
// language. Turkish, Swedish, Arabic and Ukrainian are not translated by Blizzard (they
// return the English page), so they go to English deliberately.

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
};

/** Whether Blizzard publish these notes in the given language at all. */
export function translated(language: string): boolean {
  return Object.hasOwn(LOCALES, language.toLowerCase());
}

/** The page carrying a patch, which Blizzard organise by month. `date` is ISO. */
export function urlFor(date: string, language: string): string | null {
  const parts = date.split("-");
  if (parts.length < 2) return null;
  const year = /^\d{4}$/.test(parts[0]) ? parts[0] : null;
  const month = /^\d{2}$/.test(parts[1]) ? parts[1] : null;
  if (!year || !month) return null;
  const locale = LOCALES[language.toLowerCase()] ?? ENGLISH;
  return `${BASE}/${locale}/news/patch-notes/live/${year}/${month}`;
}
