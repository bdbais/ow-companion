// Port of OfficialComicsTest.kt: which address the comics link opens.
import { describe, expect, it } from "vitest";
import { gallery, published } from "../../src/screens/comics/officialComics";

const EN = "https://overwatch.blizzard.com/en-us/media/#tab=comics";

describe("OfficialComics", () => {
  it("the link opens the comics, not the whole gallery", () => {
    expect(gallery("it").endsWith("#tab=comics")).toBe(true);
  });

  it("a published language gets its own gallery", () => {
    expect(gallery("it")).toBe("https://overwatch.blizzard.com/it-it/media/#tab=comics");
    expect(gallery("pt-BR")).toBe("https://overwatch.blizzard.com/pt-br/media/#tab=comics");
    expect(gallery("pl")).toBe("https://overwatch.blizzard.com/pl-pl/media/#tab=comics");
  });

  it("the two Chinese scripts are not the same language", () => {
    expect(gallery("zh-TW")).toBe("https://overwatch.blizzard.com/zh-tw/media/#tab=comics");
    expect(gallery("zh-CN")).toBe(EN);
  });

  it("the five unpublished languages fall back rather than redirect", () => {
    for (const tag of ["uk", "sv", "ar", "tr", "zh-CN"]) {
      expect(published(tag), tag).toBe(false);
      expect(gallery(tag), tag).toBe(EN);
    }
  });

  it("every published language is marked as published", () => {
    for (const tag of ["it", "es", "pt-BR", "fr", "de", "ja", "ko", "zh-TW", "ru", "pl"]) {
      expect(published(tag), tag).toBe(true);
    }
  });

  it("English is a real answer, not a missing one", () => {
    expect(gallery("en")).toBe(EN);
  });
});
