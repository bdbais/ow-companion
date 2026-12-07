// The Android app's own strings, converted by scripts/prepare.mjs. Same keys, same
// translations, same fallback rule: a key missing from a language shows the English one.
import { signal } from "@preact/signals";
import en from "./i18n/en.json";
import languages from "./i18n/languages.json";

type Entry = string | Record<string, string> | string[];
type Table = Record<string, Entry>;

const loaders = import.meta.glob<{ default: Table }>("./i18n/*.json");

export const LANGUAGES: string[] = languages;
const STORAGE = "owc.lang";

function pick(): string {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE);
  } catch {
    // Private windows can refuse storage; the browser language is still right.
  }
  if (saved && LANGUAGES.includes(saved)) return saved;
  for (const wanted of navigator.languages ?? [navigator.language]) {
    if (LANGUAGES.includes(wanted)) return wanted;
    const base = wanted.split("-")[0];
    if (base === "zh") return /TW|HK|Hant/i.test(wanted) ? "zh-TW" : "zh-CN";
    if (base === "pt") return "pt-BR";
    if (LANGUAGES.includes(base)) return base;
  }
  return "en";
}

export const lang = signal<string>("en");
const table = signal<Table>(en as Table);

export async function setLanguage(tag: string): Promise<void> {
  const file = `./i18n/${tag}.json`;
  const next = tag === "en" ? (en as Table) : ((await loaders[file]?.())?.default ?? (en as Table));
  table.value = next;
  lang.value = tag;
  document.documentElement.lang = tag;
  document.documentElement.dir = tag === "ar" ? "rtl" : "ltr";
  try {
    localStorage.setItem(STORAGE, tag);
  } catch {
    // Not remembered, still applied.
  }
}

export function initLanguage(): Promise<void> {
  return setLanguage(pick());
}

/** Android's `%1$s` / `%2$d` / `%%`, and the unnumbered `%s` / `%d`. */
export function format(template: string, args: unknown[]): string {
  let next = 0;
  return template.replace(/%(?:(\d+)\$)?(?:\.(\d))?([sdf%])/g, (_, index, decimals, kind) => {
    if (kind === "%") return "%";
    const value = args[index ? Number(index) - 1 : next++];
    if (decimals !== undefined || kind === "f") {
      const digits = decimals === undefined ? 6 : Number(decimals);
      // Java formats in the reader's locale (1,5 in Italian), so this does too.
      return Number(value).toLocaleString(lang.value, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    }
    // Android's %d does not group thousands: "2917 ms", not "2,917 ms".
    if (kind === "d") return String(Math.trunc(Number(value)));
    return String(value ?? "");
  });
}

function lookup(key: string): Entry | undefined {
  return table.value[key] ?? (en as Table)[key];
}

/** `stringResource(R.string.key, args...)`. Reading `table` keeps components reactive. */
export function t(key: string, ...args: unknown[]): string {
  const entry = lookup(key);
  if (typeof entry !== "string") return key;
  return args.length ? format(entry, args) : entry.replace(/%%/g, "%");
}

/** `pluralStringResource(R.plurals.key, count, args...)`, with CLDR categories. */
export function plural(key: string, count: number, ...args: unknown[]): string {
  const entry = lookup(key);
  if (!entry || typeof entry === "string" || Array.isArray(entry)) return key;
  const category = new Intl.PluralRules(lang.value).select(count);
  const form = entry[category] ?? entry.other ?? Object.values(entry)[0];
  return format(form, args.length ? args : [count]);
}

/** `stringArrayResource`. */
export function array(key: string): string[] {
  const entry = lookup(key);
  return Array.isArray(entry) ? entry : [];
}
