// Port of PanelsTest.kt: the splitter must be right about the boring cases first.
import { describe, expect, it } from "vitest";
import { panelWidth, split } from "../../src/screens/board/panels";

/** A picture 1000 columns wide, flat everywhere except the given inclusive spans. */
function picture(...content: [number, number][]): Float32Array {
  const variance = new Float32Array(1000);
  for (const [a, b] of content) for (let i = a; i <= b; i++) variance[i] = 0.7;
  return variance;
}

describe("Panels.split", () => {
  it("one map comes back as one panel", () => {
    const panels = split(picture([20, 980]));
    expect(panels).toHaveLength(1);
    expect(panels[0].start).toBeCloseTo(0.02, 3);
  });

  it("three maps side by side come back as three", () => {
    const panels = split(picture([10, 320], [350, 660], [690, 990]));
    expect(panels).toHaveLength(3);
    expect(panels[0].end).toBeLessThanOrEqual(panels[1].start);
    expect(panels[1].end).toBeLessThanOrEqual(panels[2].start);
    panels.forEach((p) => expect(panelWidth(p)).toBeGreaterThan(0.2));
  });

  it("two maps come back as two", () => {
    expect(split(picture([10, 480], [520, 990]))).toHaveLength(2);
  });

  it("a thin line inside a diagram is not a gutter", () => {
    expect(split(picture([20, 500], [505, 980]))).toHaveLength(1);
  });

  it("a caption strip is not a map", () => {
    const panels = split(picture([10, 700], [800, 850]));
    expect(panels).toHaveLength(1);
    expect(panelWidth(panels[0])).toBeGreaterThan(0.6);
  });

  it("an empty or blank picture is still one panel", () => {
    expect(split(new Float32Array(0))).toEqual([{ start: 0, end: 1 }]);
    expect(split(new Float32Array(500))).toEqual([{ start: 0, end: 1 }]);
  });

  it("panels never overlap and stay inside the picture", () => {
    const panels = split(picture([5, 300], [340, 640], [680, 995]));
    for (let i = 1; i < panels.length; i++) expect(panels[i - 1].end).toBeLessThanOrEqual(panels[i].start);
    expect(panels[0].start).toBeGreaterThanOrEqual(0);
    expect(panels[panels.length - 1].end).toBeLessThanOrEqual(1);
  });
});
