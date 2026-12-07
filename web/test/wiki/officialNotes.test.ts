// Port of OfficialNotesTest.kt, plus the guides list it sits beside.

import { describe, expect, it } from "vitest";
import { guidesFor, guideUrl } from "../../src/screens/wiki/guides";
import { languageOf, officialNotesUrl, translated } from "../../src/screens/wiki/officialNotes";

describe("officialNotesUrl", () => {
  it("carries the language and the month", () => {
    expect(officialNotesUrl("2026-07-14", "it")).toBe("https://overwatch.blizzard.com/it-it/news/patch-notes/live/2026/07");
    expect(officialNotesUrl("2016-05-24", "ja")).toBe("https://overwatch.blizzard.com/ja-jp/news/patch-notes/live/2016/05");
  });

  it("sends a language Blizzard does not translate to English, deliberately", () => {
    for (const language of ["sv", "tr", "ar", "uk"]) {
      expect(translated(language), language).toBe(false);
      expect(officialNotesUrl("2026-07-14", language)).toContain("/en-us/");
    }
    for (const language of ["it", "de", "ja", "zh"]) expect(translated(language), language).toBe(true);
  });

  it("yields no link for a date it cannot read rather than a broken one", () => {
    expect(officialNotesUrl("", "it")).toBeNull();
    expect(officialNotesUrl("2026", "it")).toBeNull();
    expect(officialNotesUrl("soon-ish", "it")).toBeNull();
  });

  it("reads the language the way Android's Locale.language does", () => {
    expect(languageOf("pt-BR")).toBe("pt");
    expect(languageOf("zh-TW")).toBe("zh");
    expect(officialNotesUrl("2026-07-14", languageOf("pt-BR"))).toContain("/pt-br/");
  });
});

describe("guidesFor", () => {
  it("lists basics before deeper, and nothing for a hero without guides", () => {
    expect(guidesFor("Ana").map((g) => g.level)).toEqual(["Basics", "Deeper"]);
    expect(guidesFor("Reinhardt")).toHaveLength(2);
    expect(guidesFor("Nobody")).toEqual([]);
    expect(guideUrl(guidesFor("Ana")[0])).toBe("https://www.youtube.com/watch?v=Br9QUAoGcP4");
  });
});
