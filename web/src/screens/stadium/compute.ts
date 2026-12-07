// The two heavy questions the Armory asks - a damage sweep with and without the build, and
// the optimiser's suggestion - answered in a Web Worker so dragging the budget or tapping
// items never stalls the page. The same function runs in place when workers are unavailable.

import type { StadiumItem, WeaponSpec } from "../../data/model";
import { StadiumOptimizer } from "../../sim/stadiumBuild";

export type ComputeRequest =
  | { id: number; kind: "dps"; weapon: WeaponSpec; chosen: StadiumItem[] }
  | { id: number; kind: "suggest"; weapon: WeaponSpec; items: StadiumItem[]; budget: number };

export type ComputeResponse =
  | { id: number; kind: "dps"; base: number; dps: number }
  | { id: number; kind: "suggest"; names: string[] }
  | { id: number; kind: "error"; message: string };

let optimizer: StadiumOptimizer | null = null;

export function compute(request: ComputeRequest): ComputeResponse {
  optimizer ??= new StadiumOptimizer();
  try {
    if (request.kind === "dps") {
      return {
        id: request.id,
        kind: "dps",
        base: optimizer.dpsWith(request.weapon, []),
        dps: optimizer.dpsWith(request.weapon, request.chosen),
      };
    }
    const build = optimizer.bestBuild(request.weapon, request.items, request.budget);
    return { id: request.id, kind: "suggest", names: build.steps.map((s) => s.item.name) };
  } catch (e) {
    return { id: request.id, kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
