// The panels' wording, packed rather than written out: the bundle is minified, but string
// literals survive minification intact. Same constants as HoldPanel.kt and RangePanel.kt.
import { lazy, maskedList } from "./masked";

const holdAll = lazy(() =>
  maskedList(
    "CeZugjmJDeRqhnbaE+t53CXTG/N53DrTFOEclyHTevJ9lSyJDu154yXfFOAcgTvZ" +
      "EeAc46sheoUZ81vyevJ9lSzFRfRpiirdRe15gj/PRfZwjD7fFOI=",
  ),
);

export const holdText = {
  bank: () => holdAll()[0],
  round: () => holdAll()[1],
  line: () => holdAll()[2],
  leave: () => holdAll()[3],
  begin: () => holdAll()[4],
  over: () => holdAll()[5],
  /** One label per kind, in declaration order. */
  kind: (ordinal: number) => holdAll()[6 + ordinal],
};

const rangeAll = lazy(() =>
  maskedList(
    "CeZzkSyJCfFuhijdRfF1jiyJHupyhnbEFfByh0nZDOBu3DrVFfd540m2f5ULp3bU" +
      "H/Zo4zrCCOB9iEm2eoAM8Q2JHvdzkznTHoUc40ymaMEjgknYH/IcgSzFDrp+hjrCeoUc5lmhPg==",
  ),
);

export const rangeText = {
  score: () => rangeAll()[0],
  streak: () => rangeAll()[1],
  time: () => rangeAll()[2],
  done: () => rangeAll()[3],
  over: () => rangeAll()[4],
  scoreLine: () => rangeAll()[5],
  streakLine: () => rangeAll()[6],
  missedLine: () => rangeAll()[7],
  improved: () => rangeAll()[8],
  previousLine: () => rangeAll()[9],
};

/** Java's String.format for the %d / %s / %02d / %05d / %07d the labels carry. */
export function jformat(template: string, ...args: unknown[]): string {
  let next = 0;
  return template.replace(/%(0?)(\d*)([ds%])/g, (_, zero: string, width: string, kind: string) => {
    if (kind === "%") return "%";
    const value = args[next++];
    const text = kind === "d" ? String(Math.trunc(Number(value))) : String(value);
    const w = width ? Number(width) : 0;
    return text.padStart(w, zero ? "0" : " ");
  });
}
