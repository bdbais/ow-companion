// The simulations the chart and the rankings run, off the main thread so dragging the aim or
// the distance stays smooth. One instance per core (see pool.ts). Each job carries a kind and
// a generation; a newer job of the same kind makes the older one stop at its next weapon,
// which is what cancelling the coroutine did on Android.

import { parseWeaponSet, type WeaponSet, type WeaponSpec } from "../../data/model";
import type { Target } from "../../sim/breakpoints";
import { DamageOptimizer } from "../../sim/damageOptimizer";
import { makeDefender, resolveDuel } from "../../sim/duel";
import { makeCrosshair } from "../../sim/enemy";
import { weaponId } from "../../sim/model";
import { Modifiers } from "../../sim/modifiers";
import { Simulator } from "../../sim/simulator";
import { WeaponModel } from "../../sim/weaponModel";
import { ModelCache, simulateRow, type ChartJob, type Flags } from "./chartModel";
import type { DuelResult, PeakResult, Task } from "./pool";

let set: WeaponSet | null = null;
let byId = new Map<string, WeaponSpec>();
const latest: Record<string, number> = {};
const simulator = new Simulator();
const chartModels = new ModelCache();
const optimizer = new DamageOptimizer();
let peakModels: { factor: number; models: Map<string, WeaponModel> } | null = null;

// A macrotask yield without setTimeout's 4 ms clamp, so a newer job's message can be read.
const channel = new MessageChannel();
const waiting: (() => void)[] = [];
channel.port1.onmessage = () => waiting.shift()?.();
const yieldNow = () =>
  new Promise<void>((resolve) => {
    waiting.push(resolve);
    channel.port2.postMessage(0);
  });

class Superseded extends Error {}

function peakModel(spec: WeaponSpec, factor: number): WeaponModel {
  if (!peakModels || peakModels.factor !== factor) peakModels = { factor, models: new Map() };
  const id = weaponId(spec);
  let model = peakModels.models.get(id);
  if (!model) {
    model = new WeaponModel(spec, factor);
    peakModels.models.set(id, model);
  }
  return model;
}

async function each<R>(kind: string, gen: number, ids: string[], work: (spec: WeaponSpec) => R): Promise<(R | null)[]> {
  const out: (R | null)[] = [];
  for (const id of ids) {
    await yieldNow();
    if (latest[kind] !== gen) throw new Superseded();
    const spec = byId.get(id);
    out.push(spec ? work(spec) : null);
  }
  return out;
}

async function run(kind: string, gen: number, task: Task): Promise<unknown> {
  switch (task.op) {
    case "chart": {
      const job: ChartJob = task;
      return each(kind, gen, job.ids, (spec) => simulateRow(simulator, chartModels, spec, job));
    }
    case "peaks": {
      const modifiers = new Modifiers(task.flags as Flags);
      return each(kind, gen, task.ids, (spec): PeakResult => {
        const { spec: _drop, ...peak } = optimizer.bestFor(peakModel(spec, modifiers.attackSpeedFactor), modifiers);
        return peak;
      });
    }
    case "dps": {
      const crosshair = makeCrosshair({ x: task.x, z: task.z, distance: task.distance });
      return each(kind, gen, task.ids, (spec) => simulator.simulateMean(new WeaponModel(spec), crosshair, Modifiers.NONE).dps);
    }
    case "duel": {
      await yieldNow();
      if (latest[kind] !== gen) throw new Superseded();
      const spec = byId.get(task.id);
      if (!spec) return null;
      const outcome = resolveDuel(
        spec,
        new WeaponModel(spec),
        makeDefender({ target: task.target as Target, healingPerSecond: task.healingPerSecond }),
      );
      const result: DuelResult = {
        shotsToKill: outcome.shotsToKill,
        headshotsToKill: outcome.headshotsToKill,
        damagePerSecond: outcome.damagePerSecond,
        healingPerSecond: outcome.healingPerSecond,
        secondsToKill: outcome.secondsToKill,
        verdict: outcome.verdict,
        shortfall: outcome.shortfall,
      };
      return result;
    }
  }
}

self.onmessage = (event: MessageEvent) => {
  const msg = event.data;
  if (msg.type === "init") {
    set = parseWeaponSet(msg.raw);
    byId = new Map(set.weapons.map((w) => [weaponId(w), w] as const));
    return;
  }
  if (msg.type === "job") {
    const { kind, gen, task } = msg as { kind: string; gen: number; task: Task };
    latest[kind] = gen;
    run(kind, gen, task).then(
      (results) => {
        // Packed shot arrays are moved rather than copied.
        const transfer: Transferable[] = [];
        if (Array.isArray(results)) {
          for (const r of results) {
            const shots = (r as { shots?: Float64Array } | null)?.shots;
            if (shots instanceof Float64Array) transfer.push(shots.buffer);
          }
        }
        (self as unknown as Worker).postMessage({ type: "done", kind, gen, results }, transfer);
      },
      (error: unknown) => {
        if (error instanceof Superseded) return;
        (self as unknown as Worker).postMessage({ type: "error", kind, gen, message: String(error) });
      },
    );
  }
};
