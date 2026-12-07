// String resources with the full Android placeholder set. `t()` in i18n.ts handles `%1$s`,
// `%1$d` and `%.1f` but not the positional-with-precision form `%1$.1f` several of these
// screens use, so the template is read through `t(key)` and formatted here.
import { lang, t } from "../i18n";

/** `"%.Nf".format(value)` in the reader's locale, as Kotlin's String.format does. */
export function fixed(value: number, digits: number): string {
  return value.toLocaleString(lang.value, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
}

/** `"%,d".format(value)`. */
export function grouped(value: number): string {
  return Math.trunc(value).toLocaleString(lang.value);
}

/** Formats `%1$s`, `%2$d`, `%3$.1f`, `%s`, `%d`, `%.2f`; a lone `%` is left alone. */
export function formatAndroid(template: string, args: unknown[]): string {
  let next = 0;
  return template.replace(/%(?:(\d+)\$)?(?:\.(\d+))?([sdf])/g, (_, index: string | undefined, digits: string | undefined, kind: string) => {
    const value = args[index ? Number(index) - 1 : next++];
    if (kind === "f") return fixed(Number(value), digits ? Number(digits) : 6);
    // Android's %d does not group digits.
    if (kind === "d") return String(Math.trunc(Number(value)));
    return String(value ?? "");
  });
}

/** `stringResource(R.string.key, args...)` with every placeholder Android accepts. */
export function tr(key: string, ...args: unknown[]): string {
  // t() without arguments has already turned `%%` into `%`.
  return formatAndroid(t(key), args);
}
