// A small pool of simulation workers shared by the chart and the rankings. Android spread the
// weapons across every core with `async(Dispatchers.Default)`; this does the same with one
// worker per core (capped), and keeps only the newest job of each kind alive.

import type { DamagePeak } from "../../sim/damageOptimizer";
import type { Verdict } from "../../sim/duel";
import type { Target } from "../../sim/breakpoints";
import type { ChartJob, Flags, PackedTrain } from "./chartModel";

export type Task =
  | ({ op: "chart" } & ChartJob)
  | { op: "peaks"; ids: string[]; flags: Flags }
  | { op: "dps"; ids: string[]; x: number; z: number; distance: number }
  | { op: "duel"; id: string; target: Target; healingPerSecond: number };

export type PeakResult = Omit<DamagePeak, "spec">;

export interface DuelResult {
  shotsToKill: number | null;
  headshotsToKill: number | null;
  damagePerSecond: number;
  healingPerSecond: number;
  secondsToKill: number | null;
  verdict: Verdict;
  shortfall: number;
}

interface Pending {
  gen: number;
  remaining: number;
  parts: unknown[][];
  resolve: (value: unknown[][] | null) => void;
  reject: (error: Error) => void;
}

export class SimPool {
  private readonly workers: Worker[];
  private readonly gens: Record<string, number> = {};
  private readonly pending = new Map<string, Pending>();

  constructor(raw: unknown, size = SimPool.defaultSize()) {
    this.workers = Array.from({ length: size }, (_, index) => {
      const worker = new Worker(new URL("./simWorker.ts", import.meta.url), { type: "module" });
      worker.postMessage({ type: "init", raw });
      worker.onmessage = (event: MessageEvent) => this.receive(index, event.data);
      return worker;
    });
  }

  static defaultSize(): number {
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
    return Math.max(1, Math.min(4, cores - 1));
  }

  private receive(index: number, msg: { type: string; kind: string; gen: number; results?: unknown[]; message?: string }) {
    const job = this.pending.get(msg.kind);
    if (!job || job.gen !== msg.gen) return;
    if (msg.type === "error") {
      this.pending.delete(msg.kind);
      job.reject(new Error(msg.message));
      return;
    }
    job.parts[index] = msg.results as unknown[];
    job.remaining -= 1;
    if (job.remaining === 0) {
      this.pending.delete(msg.kind);
      job.resolve(job.parts);
    }
  }

  /** Starts a job, superseding any earlier job of the same kind (which resolves to null). */
  private start(kind: string, tasks: (Task | null)[]): Promise<unknown[][] | null> {
    const gen = (this.gens[kind] ?? 0) + 1;
    this.gens[kind] = gen;
    this.pending.get(kind)?.resolve(null);
    return new Promise((resolve, reject) => {
      const job: Pending = { gen, remaining: 0, parts: tasks.map(() => []), resolve, reject };
      tasks.forEach((task, index) => {
        if (!task) return;
        job.remaining += 1;
        this.workers[index].postMessage({ type: "job", kind, gen, task });
      });
      if (job.remaining === 0) resolve(job.parts);
      else this.pending.set(kind, job);
    });
  }

  /** Splits `ids` across the workers and returns one result per id; null when superseded. */
  async map<R>(kind: string, ids: string[], task: (ids: string[]) => Task): Promise<Map<string, R> | null> {
    const chunks: string[][] = this.workers.map(() => []);
    // Round robin, so the expensive weapons of one hero do not all land on one worker.
    ids.forEach((id, i) => chunks[i % chunks.length].push(id));
    const parts = await this.start(
      kind,
      chunks.map((chunk) => (chunk.length ? task(chunk) : null)),
    );
    if (!parts) return null;
    const out = new Map<string, R>();
    chunks.forEach((chunk, w) =>
      chunk.forEach((id, i) => {
        const value = parts[w][i];
        if (value !== null && value !== undefined) out.set(id, value as R);
      }),
    );
    return out;
  }

  /** Runs one task on the first worker; null when superseded. */
  async one<R>(kind: string, task: Task): Promise<R | null> {
    const parts = await this.start(kind, [task]);
    return parts ? ((parts[0] as unknown) as R) : null;
  }

  dispose(): void {
    for (const w of this.workers) w.terminate();
    for (const job of this.pending.values()) job.resolve(null);
    this.pending.clear();
  }
}

let shared: { raw: unknown; pool: SimPool } | null = null;

/** The pool for the loaded dataset, rebuilt if the dataset is replaced. */
export function poolFor(raw: unknown): SimPool {
  if (shared === null || shared.raw !== raw) {
    shared?.pool.dispose();
    shared = { raw, pool: new SimPool(raw) };
  }
  return shared.pool;
}

export type { PackedTrain };
