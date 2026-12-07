// The comic workshop's rules (ComicViewModel.kt, ComicsScreen.nearest), the silhouette
// cutter and the balloon word-wrap.
import { describe, expect, it } from "vitest";
import * as M from "../../src/screens/comics/model";
import { wrap } from "../../src/screens/comics/painter";
import { cut } from "../../src/screens/comics/silhouette";

const hero = (key: string) => ({ key, name: key.toUpperCase(), portrait: `portrait_${key}.png` });

describe("comic model", () => {
  it("places two heroes facing each other, then a third in the middle", () => {
    let s = M.initialComicState();
    s = M.addActor(s, hero("ana"));
    s = M.addActor(s, hero("mercy"));
    s = M.addActor(s, hero("genji"));
    s = M.addActor(s, hero("tracer"));
    const a = M.currentPanel(s).actors;
    expect(a.map((x) => [x.x, x.y])).toEqual([[0.28, 0.55], [0.72, 0.55], [0.5, 0.72], [0.5, 0.5]]);
    expect(a.map((x) => x.flipped)).toEqual([false, true, false, false]);
  });

  it("figures stand lower, on their feet", () => {
    const s = M.addFigure(M.initialComicState(), "idb:f");
    expect(M.currentPanel(s).actors[0]).toMatchObject({ figure: "idb:f", portrait: null, x: 0.28, y: 0.78 });
  });

  it("scale is bounded, flip toggles, removing clears the selection", () => {
    let s = M.addActor(M.initialComicState(), hero("ana"));
    const id = M.currentPanel(s).actors[0].id;
    for (let i = 0; i < 20; i++) s = M.scaleActor(s, id, 1.18);
    expect(M.currentPanel(s).actors[0].scale).toBe(2.2);
    for (let i = 0; i < 20; i++) s = M.scaleActor(s, id, 0.85);
    expect(M.currentPanel(s).actors[0].scale).toBe(0.4);
    s = M.flipActor(M.pick(s, id), id);
    expect(M.currentPanel(s).actors[0].flipped).toBe(true);
    s = M.removeActor(s, id);
    expect(s.picked).toBeNull();
  });

  it("a new line stacks down the panel and is selected for editing", () => {
    let s = M.initialComicState();
    for (let i = 0; i < 8; i++) s = M.addLine(s, "Speech");
    const ys = M.currentPanel(s).lines.map((l) => l.y);
    expect(ys[0]).toBeCloseTo(0.15);
    expect(ys[1]).toBeCloseTo(0.28);
    expect(ys[7]).toBe(0.8);
    expect(s.editing).toBe(M.currentPanel(s).lines[7].id);
    expect(M.currentLine(s)?.kind).toBe("Speech");
    s = M.removeLine(s, s.editing!);
    expect(s.editing).toBeNull();
  });

  it("a new panel starts empty, at the end; the last cannot be removed", () => {
    let s = M.addActor(M.initialComicState(), hero("ana"));
    s = M.addPanel(s);
    expect(s.panelIndex).toBe(1);
    expect(M.currentPanel(s).actors).toHaveLength(0);
    s = M.removePanel(s);
    expect(s.panelIndex).toBe(0);
    expect(M.removePanel(s).strip.panels).toHaveLength(1);
  });

  it("balloons win ties against characters", () => {
    let s = M.addActor(M.initialComicState(), hero("ana"));
    s = M.addLine(s, "Speech");
    const line = M.currentPanel(s).lines[0];
    s = M.moveLine(s, line.id, 0.28, 0.55);
    const panel = M.currentPanel(s);
    expect(M.nearest(panel, 0.3, 0.56)).toBe(line.id);
    expect(M.nearest(panel, 0.95, 0.95)).toBeNull();
    const onlyActor = { ...panel, lines: [] };
    expect(M.nearest(onlyActor, 0.3, 0.56)).toBe(panel.actors[0].id);
  });

  it("a saved strip reads back with defaults", () => {
    const parsed = M.parseStrip({ name: "s", panels: [{ id: "1", lines: [{ id: "l1", kind: "Nope" }] }] });
    expect(parsed?.panels[0].lines[0]).toMatchObject({ kind: "Speech", y: 0.18, text: "" });
    expect(M.saveInto(M.saveInto([], { name: "A", panels: [] }), { name: "a", panels: [] })).toHaveLength(1);
  });
});

/** RGBA buffer filled with one grey, with an optional dark rectangle. */
function image(w: number, h: number, ground: number, dark?: { x0: number; y0: number; x1: number; y1: number; v: number }) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = dark && x >= dark.x0 && x < dark.x1 && y >= dark.y0 && y < dark.y1;
      const v = inside ? dark!.v : ground;
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
  return d;
}

describe("Silhouette.cut", () => {
  it("keeps a dark figure on a clean light ground, transparent around it", () => {
    const out = cut(image(100, 100, 250, { x0: 40, y0: 20, x1: 60, y1: 90, v: 10 }), 100, 100)!;
    expect(out).not.toBeNull();
    expect(out[3]).toBe(0); // corner transparent
    const i = (50 * 100 + 50) * 4;
    expect([out[i], out[i + 1], out[i + 2], out[i + 3]]).toEqual([18, 19, 26, 255]);
  });

  it("refuses a dirty border, an empty frame, a frame that is all figure, and tiny pictures", () => {
    expect(cut(image(100, 100, 90, { x0: 40, y0: 20, x1: 60, y1: 90, v: 10 }), 100, 100)).toBeNull();
    expect(cut(image(100, 100, 250), 100, 100)).toBeNull();
    expect(cut(image(100, 100, 250, { x0: 2, y0: 2, x1: 98, y1: 98, v: 10 }), 100, 100)).toBeNull();
    expect(cut(image(32, 32, 250, { x0: 10, y0: 10, x1: 20, y1: 20, v: 0 }), 32, 32)).toBeNull();
  });
});

describe("balloon wrap", () => {
  const measure = (s: string) => s.length * 10;
  it("breaks on spaces and keeps the reader's own line breaks", () => {
    expect(wrap(measure, "one two three four", 100)).toEqual(["one two", "three four"]);
    expect(wrap(measure, "hi\nthere", 1000)).toEqual(["hi", "there"]);
  });
  it("breaks a word wider than the balloon", () => {
    expect(wrap(measure, "abcdefghij", 40)).toEqual(["abcd", "efgh", "ij"]);
  });
});
