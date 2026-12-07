// The other common models: HoldModel, RangeModel, the dial ring, the tap order and the
// packed artwork, played out without a screen.
import { describe, expect, it } from "vitest";
import { unpack } from "../../src/common/fieldArt";
import { nodeFs } from "./_node";
import { HoldModel, HoldStage, Kinds } from "../../src/common/holdModel";
import { jformat } from "../../src/common/panelText";
import { RangeModel, RangeStage, Presets, ROUND_SECONDS } from "../../src/common/rangeModel";
import { SeededRandom } from "../../src/common/seeded";
import { SHORTLIST, TapOrder, narrowed, narrowedList, SHORTHAND } from "../../src/common/tapOrder";
import { ARMS, RING, answer, opens, reading, step, vaultLetters } from "../../src/common/vaultLetters";

describe("SeededRandom", () => {
  it("a seed plays out the same sequence", () => {
    const a = new SeededRandom(42);
    const b = new SeededRandom(42n);
    for (let i = 0; i < 20; i++) expect(a.nextFloat()).toBe(b.nextFloat());
  });

  it("stays within its bounds", () => {
    const r = new SeededRandom(7);
    for (let i = 0; i < 2000; i++) {
      const f = r.nextFloat();
      expect(f >= 0 && f < 1).toBe(true);
      const n = r.nextIntUntil(9);
      expect(n >= 0 && n < 9).toBe(true);
      expect(r.nextIntUntil(8)).toBeLessThan(8);
    }
  });

  it("a shuffle keeps every element", () => {
    const list = Array.from({ length: 23 }, (_, i) => i);
    expect([...new SeededRandom(3).shuffle([...list])].sort((x, y) => x - y)).toEqual(list);
  });
});

describe("HoldModel", () => {
  it("starts placing, with something to spend", () => {
    const model = new HoldModel(1, 0);
    expect(model.stage).toBe(HoldStage.Placing);
    expect(model.scrap).toBe(120);
    expect(model.integrity).toBe(5);
  });

  it("refuses the lane, a crowded spot, and what cannot be afforded", () => {
    const model = new HoldModel(1, 0);
    expect(model.place(Kinds.Quick, 0.35, 0.2)).toBe(false); // on the lane
    expect(model.place(Kinds.Quick, 0.45, 0.35)).toBe(true);
    expect(model.place(Kinds.Quick, 0.46, 0.35)).toBe(false); // on top of the first
    expect(model.place(Kinds.Heavy, 0.45, 0.65)).toBe(false); // 80 left, costs 160
    expect(model.scrap).toBe(80);
  });

  it("nothing walks until a wave is started", () => {
    const model = new HoldModel(2, 1);
    for (let i = 0; i < 120; i++) model.step(1 / 60);
    expect(model.movers).toHaveLength(0);
    model.advance();
    expect(model.stage).toBe(HoldStage.Running);
    for (let i = 0; i < 120; i++) model.step(1 / 60);
    expect(model.movers.length).toBeGreaterThan(0);
  });

  it("an undefended line is lost, and a lost line stays lost", () => {
    const model = new HoldModel(3, 2);
    for (let wave = 0; wave < 10 && model.stage !== HoldStage.Lost; wave++) {
      model.advance();
      for (let i = 0; i < 60 * 60 && model.stage === HoldStage.Running; i++) model.step(1 / 60);
    }
    expect(model.stage).toBe(HoldStage.Lost);
    expect(model.integrity).toBe(0);
    model.advance();
    expect(model.stage).toBe(HoldStage.Lost);
  });

  it("posts beside the lane down movers and earn their keep", () => {
    const model = new HoldModel(4, 0);
    model.place(Kinds.Quick, 0.45, 0.35);
    model.place(Kinds.Quick, 0.45, 0.65);
    model.advance();
    for (let i = 0; i < 60 * 40 && model.stage === HoldStage.Running; i++) model.step(1 / 60);
    expect(model.downed).toBeGreaterThan(0);
    expect(model.scrap).toBeGreaterThan(40);
  });
});

describe("RangeModel", () => {
  it("runs for its ninety seconds and then stops", () => {
    const model = new RangeModel(1, Presets.Slow);
    for (let i = 0; i < ROUND_SECONDS * 60 + 10; i++) model.step(1 / 60);
    expect(model.stage).toBe(RangeStage.Finished);
    expect(model.remaining).toBe(0);
    expect(model.shoot(0.5, 0.5)).toBeNull();
  });

  it("a hit scores and builds the streak; a miss breaks it and freezes", () => {
    const model = new RangeModel(2, Presets.Fast);
    for (let i = 0; i < 60 && model.marks.length === 0; i++) model.step(1 / 60);
    const mark = model.marks.find((m) => !m.friendly)!;
    expect(model.shoot(mark.x, mark.y)).toBe(mark);
    expect(model.score).toBe(Presets.Fast.worth);
    expect(model.streak).toBe(1);
    expect(model.shoot(-5, -5)).toBeNull();
    expect(model.streak).toBe(0);
    // Frozen: the next shot cannot land.
    expect(model.shoot(mark.x, mark.y)).toBeNull();
  });

  it("every fifth hit raises the multiplier", () => {
    const model = new RangeModel(3, Presets.Middling);
    let hits = 0;
    for (let i = 0; i < 60 * 30 && hits < 6; i++) {
      model.step(1 / 60);
      const mark = model.marks.find((m) => !m.struck && !m.friendly);
      if (mark && model.shoot(mark.x, mark.y)) hits++;
    }
    expect(model.best).toBeGreaterThanOrEqual(5);
    expect(model.multiplier).toBe(1 + Math.trunc(model.streak / 5));
  });

  it("the backdrop moves through its five boards", () => {
    const model = new RangeModel(4);
    expect(model.stand).toBe(0);
    for (let i = 0; i < 89 * 60; i++) model.step(1 / 60);
    expect(model.stand).toBe(4);
  });
});

describe("the dial", () => {
  it("is shuffled every time and always opens at exactly one notch", () => {
    for (let seed = 0; seed < 50; seed++) {
      const letters = vaultLetters(seed);
      expect(letters).toHaveLength(RING);
      expect(new Set(letters).size).toBe(RING);
      const opening = letters.map((_, notch) => opens(letters, notch)).filter(Boolean);
      expect(opening).toHaveLength(1);
    }
  });

  it("reads three arms three notches apart and steps round", () => {
    const letters = vaultLetters(5);
    expect(ARMS).toEqual([0, 3, 6]);
    expect(reading(letters, 0)).toEqual([letters[0], letters[3], letters[6]]);
    expect(step(0, -1, RING)).toBe(8);
    expect(step(8, 1, RING)).toBe(0);
    expect(answer()).toHaveLength(3);
  });
});

describe("TapOrder", () => {
  const list = () => SHORTLIST();

  it("opens only for the whole sequence in order", () => {
    const order = new TapOrder();
    list().slice(0, -1).forEach((name) => expect(order.tap(name)).toBe(false));
    expect(order.tap(list()[list().length - 1])).toBe(true);
  });

  it("a wrong tap starts over, and can begin a fresh attempt", () => {
    const order = new TapOrder();
    order.tap(list()[0]);
    order.tap("nobody");
    list().slice(1).forEach((name) => order.tap(name));
    expect(order.opened).toBe(false);
    order.tap(list()[1]);
    order.tap(list()[0]);
    list().slice(1).forEach((name) => order.tap(name));
    expect(order.opened).toBe(true);
    order.close();
    expect(order.opened).toBe(false);
  });

  it("the narrowed query ignores case and padding, and lists in order", () => {
    expect(narrowed(`  ${SHORTHAND().toUpperCase()} `)).toBe(true);
    expect(narrowed("ana")).toBe(false);
    const heroes = [...list()].reverse().map((name) => ({ name }));
    expect(narrowedList(heroes).map((h) => h.name)).toEqual(list());
  });
});

describe("panel text", () => {
  it("formats the Java placeholders the labels carry", () => {
    expect(jformat("%07d", 42)).toBe("0000042");
    expect(jformat("x %02d y", 3)).toBe("x 03 y");
    expect(jformat("%d%%", 5)).toBe("5%");
  });
});

describe("packed artwork", () => {
  it("unmasks, inflates and splits into a header and a PNG", async () => {
    const fs = await nodeFs();
    const bytes = new Uint8Array(fs.readFileSync(new URL("../../../app/src/main/assets/field.bin", import.meta.url)));
    const { boxes, image } = await unpack(bytes);
    expect(Array.from(image.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of ["ship", "drone", "fighter", "boss", "burst", "blast", "eject_2", "flier"]) {
      const box = boxes[name];
      expect(box, name).toBeDefined();
      expect(box.width).toBeGreaterThan(0);
      expect(box.height).toBeGreaterThan(0);
    }
  });
});
