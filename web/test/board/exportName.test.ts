// Port of ExportNameTest.kt: what an exported plan or strip is called.
import { describe, expect, it } from "vitest";
import { exportName } from "../../src/common/export";

describe("exportName", () => {
  it("a plain name comes through", () => {
    expect(exportName("Busan attack")).toBe("Busan-attack");
  });

  it("every script the app speaks survives", () => {
    expect(exportName("釜山の攻め")).toBe("釜山の攻め");
    expect(exportName("Атака на Пусан")).toBe("Атака-на-Пусан");
    expect(exportName("هجوم بوسان")).toBe("هجوم-بوسان");
    expect(exportName("부산 공격")).toBe("부산-공격");
  });

  it("accents are letters too", () => {
    expect(exportName("Difesa Paraíso")).toBe("Difesa-Paraíso");
  });

  it("a name that is all punctuation falls back", () => {
    expect(exportName("!!!")).toBe("board");
    expect(exportName("   ")).toBe("board");
    expect(exportName("")).toBe("board");
  });

  it("the caller chooses what to fall back to", () => {
    expect(exportName("", "strip")).toBe("strip");
    expect(exportName("???", "strip")).toBe("strip");
  });

  it("dashes do not pile up at the ends", () => {
    expect(exportName(" plan ")).toBe("plan");
    expect(exportName("a / b")).toBe("a-b");
  });
});
