// Port of FieldModelTest.kt: the segment geometry and the field itself, played out frame by
// frame at sixty per second.
import { describe, expect, it } from "vitest";
import {
  type Controls,
  FIELD_H,
  FIELD_W,
  FieldModel,
  Form,
  HEAVIES,
  Stage,
  Trace,
  controls,
  heavyFor,
} from "../../src/common/fieldModel";
import { HUB, SEGMENTS, pieceAt } from "../../src/common/segment";

const side = 900;
const middle = side / 2;

function onRing(degreesFromTop: number, fraction = 0.36): [number, number] {
  const r = ((degreesFromTop - 90) * Math.PI) / 180;
  return [middle + side * fraction * Math.cos(r), middle + side * fraction * Math.sin(r)];
}

describe("segment geometry", () => {
  it("the hub is the centre", () => {
    expect(pieceAt(middle, middle, side)).toBe(HUB);
  });

  it("pieces run clockwise from the top", () => {
    for (let i = 0; i < SEGMENTS; i++) {
      const centre = i * (360 / SEGMENTS) + 360 / SEGMENTS / 2;
      expect(pieceAt(...onRing(centre), side)).toBe(i);
    }
  });

  it("every piece is reachable, so the wheel can always be completed", () => {
    const reached = new Set<number | null>([pieceAt(middle, middle, side)]);
    for (let d = 0; d < 360; d++) reached.add(pieceAt(...onRing(d), side));
    reached.delete(null);
    expect([...reached].sort((a, b) => a! - b!)).toEqual(Array.from({ length: SEGMENTS + 1 }, (_, i) => i));
  });

  it("taps in the gap and outside are ignored", () => {
    expect(pieceAt(...onRing(45, 0.21), side)).toBeNull();
    expect(pieceAt(...onRing(45, 0.49), side)).toBeNull();
    expect(pieceAt(5, 5, side)).toBeNull();
  });
});

function run(model: FieldModel, seconds: number, input: Controls = controls()): void {
  const frames = Math.trunc(seconds * 60);
  for (let i = 0; i < frames; i++) model.step(input, 1 / 60);
}

/** Fire, and slide away from the nearest thing coming at her. */
function dodging(model: FieldModel): Controls {
  const incoming = model.motes
    .filter((m) => m.kind === Trace.Incoming && m.y < model.ownY && m.vy > 0)
    .sort((a, b) => Math.abs(a.x - model.ownX) - Math.abs(b.x - model.ownX))[0];
  let dx: number;
  if (incoming && Math.abs(incoming.x - model.ownX) < 9) dx = incoming.x > model.ownX ? -1 : 1;
  else {
    const target = [...model.markers].sort((a, b) => Math.abs(a.x - model.ownX) - Math.abs(b.x - model.ownX))[0];
    dx = !target ? 0 : target.x > model.ownX + 1 ? 1 : target.x < model.ownX - 1 ? -1 : 0;
  }
  return controls({ dx, primary: true });
}

function ejecting(seed: number): FieldModel {
  const model = new FieldModel(seed);
  let frames = 0;
  while (model.form !== Form.Ejecting && frames < 60 * 200) {
    model.step(controls(), 1 / 60);
    frames++;
  }
  if (model.form !== Form.Ejecting) throw new Error("the suit never gave out");
  return model;
}

describe("FieldModel", () => {
  it("starts suited, on the first level, with nothing scored", () => {
    const model = new FieldModel(1);
    expect(model.stage).toBe(Stage.Running);
    expect(model.form).toBe(Form.Suit);
    expect(model.tier).toBe(1);
    expect(model.tally).toBe(0);
    expect(model.integrity).toBe(model.maxIntegrity);
    expect(model.lives).toBe(3);
  });

  it("never leaks past its own edges", () => {
    const model = new FieldModel(2);
    run(model, 6, controls({ dx: -1, dy: -1 }));
    expect(model.ownX >= 0 && model.ownX <= FIELD_W).toBe(true);
    expect(model.ownY).toBeGreaterThan(FIELD_H * 0.4);
  });

  it("holding fire produces shots that travel upwards", () => {
    const model = new FieldModel(3);
    run(model, 0.5, controls({ primary: true }));
    const own = model.motes.filter((m) => m.kind === Trace.Primary);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((m) => m.vy < 0)).toBe(true);
  });

  it("the second weapon has to recharge before it fires again", () => {
    const model = new FieldModel(4);
    run(model, 0.1, controls({ secondary: true }));
    const first = model.motes.filter((m) => m.kind === Trace.Secondary).length;
    expect(first).toBe(3);
    expect(model.secondaryReady).toBeLessThan(1);
    run(model, 0.3, controls({ secondary: true }));
    expect(model.motes.filter((m) => m.kind === Trace.Secondary).length).toBe(first);
  });

  it("the heavy arrives only once the wave is spent, and it is named", () => {
    const model = new FieldModel(5);
    run(model, 40);
    expect(model.heavyLabel).toBe(HEAVIES[0]);
  });

  it("gets harder as the levels go up", () => {
    const early = new FieldModel(6, 1);
    const late = new FieldModel(6, 8);
    run(early, 2);
    run(late, 2);
    expect(late.markers[0].vy).toBeGreaterThan(early.markers[0].vy);
    expect(late.markers.length).toBeGreaterThanOrEqual(early.markers.length);
    expect(late.tier).toBeGreaterThan(early.tier);
  });

  it("each level fields a different heavy, and the list wraps", () => {
    expect(HEAVIES.map((_, i) => heavyFor(i + 1))).toEqual(HEAVIES);
    expect(heavyFor(HEAVIES.length + 1)).toBe(HEAVIES[0]);
    expect(heavyFor(HEAVIES.length * 3 + 2)).toBe(HEAVIES[1]);
  });

  it("a spent suit opens the eject window rather than ending the run", () => {
    const model = ejecting(7);
    expect(model.form).toBe(Form.Ejecting);
    expect(model.integrity).toBe(0);
    expect(model.lives).toBe(3);
    expect(model.ejectIn).toBeGreaterThan(0);
  });

  it("taking the window blows the field up and costs nothing", () => {
    const model = ejecting(11);
    expect(model.markers.length).toBeGreaterThan(0);
    const livesBefore = model.lives;
    model.step(controls({ charge: true }), 1 / 60);
    expect(model.form).toBe(Form.Pilot);
    expect(model.lives).toBe(livesBefore);
    expect(model.markers.every((m) => m.heavy)).toBe(true);
    expect(model.motes.some((m) => m.kind === Trace.Incoming)).toBe(false);
  });

  it("letting the window close costs a life", () => {
    const model = ejecting(12);
    const livesBefore = model.lives;
    run(model, 1.5);
    expect(model.form).toBe(Form.Pilot);
    expect(model.lives).toBe(livesBefore - 1);
  });

  it("on foot there is the pistol but not the missiles", () => {
    const model = ejecting(13);
    run(model, 1.5);
    expect(model.form).toBe(Form.Pilot);
    const before = model.motes.filter((m) => m.kind === Trace.Secondary).length;
    run(model, 0.5, controls({ primary: true, secondary: true }));
    expect(model.motes.some((m) => m.kind === Trace.Primary)).toBe(true);
    expect(model.motes.filter((m) => m.kind === Trace.Secondary).length).toBe(before);
  });

  it("landing hits on foot fills the meter", () => {
    const model = ejecting(14);
    run(model, 1.5);
    expect(model.form).toBe(Form.Pilot);
    expect(model.charge).toBe(0);
    let frames = 0;
    while (model.charge === 0 && model.stage === Stage.Running && frames < 60 * 30) {
      model.step(dodging(model), 1 / 60);
      frames++;
    }
    expect(model.charge).toBeGreaterThan(0);
  });

  it("a full meter on foot buys a new suit", () => {
    let recovered = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const model = ejecting(seed);
      run(model, 1.5);
      if (model.form !== Form.Pilot) continue;
      let frames = 0;
      while (model.form === Form.Pilot && model.stage === Stage.Running && frames < 60 * 90) {
        model.step({ ...dodging(model), charge: model.charge >= 1 }, 1 / 60);
        frames++;
      }
      if ((model.form as Form) === Form.Suit && model.integrity === model.maxIntegrity) recovered++;
    }
    expect(recovered).toBeGreaterThan(0);
  });

  it("running out of lives ends it", () => {
    const model = new FieldModel(15);
    run(model, 400);
    expect(model.stage).toBe(Stage.Finished);
    expect(model.lives).toBe(0);
  });

  it("a finished field ignores further input", () => {
    const model = new FieldModel(8);
    run(model, 400);
    const before = model.tally;
    run(model, 5, controls({ primary: true, dx: 1 }));
    expect(model.tally).toBe(before);
  });

  it("reshaping keeps everything inside the new field", () => {
    const model = new FieldModel(9);
    run(model, 3, controls({ primary: true }));
    model.reshape(200, FIELD_H);
    expect(model.width).toBe(200);
    expect(model.ownX).toBeLessThanOrEqual(200);
  });
});
