// The board's view-model rules (BoardViewModel.kt), plus the PDF writer and map videos.
import { describe, expect, it } from "vitest";
import { buildPdf } from "../../src/common/export";
import { videoFor, videoUrl } from "../../src/screens/board/mapVideos";
import * as M from "../../src/screens/board/model";

const ana = { key: "ana", name: "Ana", portrait: "portrait_ana.png" };
const reaper = { key: "reaper", name: "Reaper", portrait: "portrait_reaper.png" };

describe("board model", () => {
  it("a team cannot field the same hero twice, the other team can", () => {
    let s = M.addHero(M.initialState(), ana);
    s = M.addHero(s, ana);
    expect(M.currentFrame(s).tokens).toHaveLength(1);
    expect(M.alreadyPlaced(s).has("ana")).toBe(true);
    s = { ...s, adding: "Theirs" };
    expect(M.alreadyPlaced(s).has("ana")).toBe(false);
    s = M.addHero(s, ana);
    expect(M.currentFrame(s).tokens.map((t) => t.side)).toEqual(["Ours", "Theirs"]);
  });

  it("new tokens are laid out from the top left, six to a row", () => {
    let s = M.initialState();
    const heroes = Array.from({ length: 7 }, (_, i) => ({ key: `h${i}`, name: `H${i}`, portrait: null }));
    for (const h of heroes) s = M.addHero(s, h);
    const tokens = M.currentFrame(s).tokens;
    expect(tokens[0].x).toBeCloseTo(0.12);
    expect(tokens[1].x).toBeCloseTo(0.25);
    expect(tokens[6].x).toBeCloseTo(0.12);
    expect(tokens[6].y).toBeCloseTo(0.24);
  });

  it("moves and arrows are clamped to the board", () => {
    let s = M.addHero(M.initialState(), reaper);
    const id = M.currentFrame(s).tokens[0].id;
    s = M.moveToken(s, id, 1.4, -0.2);
    expect(M.currentFrame(s).tokens[0]).toMatchObject({ x: 1, y: 0 });
    s = M.addArrow(s, -1, 0.5, 2, 0.5);
    expect(M.currentFrame(s).arrows[0]).toMatchObject({ fromX: 0, toX: 1, side: "Ours" });
    s = M.undoArrow(s);
    expect(M.currentFrame(s).arrows).toHaveLength(0);
  });

  it("a new phase copies the current one, without its caption, right after it", () => {
    let s = M.addHero(M.initialState(), ana);
    s = M.setCaption(s, "hold");
    s = M.addFrame(s);
    expect(s.frameIndex).toBe(1);
    expect(s.board.frames).toHaveLength(2);
    expect(M.currentFrame(s).caption).toBe("");
    expect(M.currentFrame(s).tokens).toHaveLength(1);
    s = M.selectFrame(s, 0);
    s = M.addFrame(s);
    expect(s.frameIndex).toBe(1);
    expect(s.board.frames).toHaveLength(3);
  });

  it("the last phase cannot be removed, and the index stays in range", () => {
    let s = M.removeFrame(M.initialState());
    expect(s.board.frames).toHaveLength(1);
    s = M.addFrame(s);
    s = M.removeFrame(s);
    expect(s.frameIndex).toBe(0);
    expect(M.selectFrame(s, 9).frameIndex).toBe(0);
  });

  it("saving under an existing name replaces it, ignoring case", () => {
    const a = { ...M.emptyBoard(), name: "Busan" };
    const b = { ...M.emptyBoard(), name: "busan", background: "x" };
    const list = M.saveInto(M.saveInto([], a), b);
    expect(list).toHaveLength(1);
    expect(list[0].background).toBe("x");
    expect(M.deleteFrom(list, "BUSAN")).toHaveLength(0);
  });

  it("a saved board reads back with defaults for what is missing", () => {
    const parsed = M.parseBoard({ name: "x", frames: [{ id: "1", tokens: [{ heroKey: "ana" }], extra: 1 }] });
    expect(parsed?.frames[0].tokens[0]).toMatchObject({ heroKey: "ana", side: "Ours", x: 0.5, y: 0.5 });
    expect(M.parseBoard({})?.frames).toHaveLength(1);
    expect(M.parseBoard(null)).toBeNull();
  });
});

describe("map videos", () => {
  it("names the author and builds the plain address", () => {
    const v = videoFor("kings-row")!;
    expect(v.author).toBe("Kajor");
    expect(videoUrl(v)).toBe("https://www.youtube.com/watch?v=JP0_CwskQUM");
    expect(videoUrl(v, 90)).toBe("https://www.youtube.com/watch?v=JP0_CwskQUM&t=90s");
    expect(videoFor("busan")).toBeNull();
  });
});

describe("buildPdf", () => {
  it("writes one page per JPEG with a valid cross-reference table", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const page = { jpeg, pixelWidth: 2, pixelHeight: 2, width: 1280, height: 720 };
    const bytes = buildPdf([page, page]);
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Count 2");
    expect(text).toContain("/MediaBox [0 0 1280 720]");
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    // Every xref offset points at the object it names.
    const xref = text.slice(text.lastIndexOf("xref"));
    const offsets = [...xref.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((offset, i) => expect(text.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
    const startxref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(startxref).startsWith("xref")).toBe(true);
  });
});
