/**
 * Parallel AI runtime: spreads forecast ensemble members and plan rollouts over a pool of
 * Web Workers (one per spare CPU core). Falls back to the main thread if workers fail.
 */
import { aggregate, runMember, type ForecastRequest, type ForecastResult } from '../engine/forecast';
import {
  candidateLevers,
  evaluatePlan,
  leverKey,
  leversFromControls,
  rankPlans,
  type Levers,
  type PlanEval,
  type PlanResult,
} from '../engine/planner';
import type { SimSnapshot } from '../engine/sim';

type Job = { msg: Record<string, unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void };

export class AIPool {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: Job[] = [];
  private pending = new Map<number, Job>();
  private nextId = 1;
  private snapKey = 0;
  readonly size: number;
  ok = true;

  constructor(size?: number) {
    const hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    this.size = size ?? Math.max(2, Math.min(8, hc - 1));
    try {
      for (let i = 0; i < this.size; i++) {
        const w = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e) => this.onMessage(w, e.data);
        w.onerror = () => {
          this.ok = false;
        };
        this.workers.push(w);
        this.idle.push(w);
      }
    } catch {
      this.ok = false;
    }
  }

  private onMessage(w: Worker, data: { id: number; result?: unknown; error?: string }) {
    const job = this.pending.get(data.id);
    this.pending.delete(data.id);
    this.idle.push(w);
    if (job) {
      if (data.error) job.reject(new Error(data.error));
      else job.resolve(data.result);
    }
    this.pump();
  }

  private pump() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!;
      const job = this.queue.shift()!;
      const id = job.msg.id as number;
      this.pending.set(id, job);
      w.postMessage(job.msg);
    }
  }

  private run<T>(msg: Record<string, unknown>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ msg: { ...msg, id: this.nextId++ }, resolve: resolve as (v: unknown) => void, reject });
      this.pump();
    });
  }

  private broadcastSnap(snap: SimSnapshot): number {
    const key = ++this.snapKey;
    for (const w of this.workers) w.postMessage({ type: 'snap', key, snap });
    return key;
  }

  async forecast(
    snap: SimSnapshot,
    opts: Omit<ForecastRequest, 'snap'>,
    onProgress?: (done: number, total: number) => void,
  ): Promise<ForecastResult> {
    const t0 = performance.now();
    const req: ForecastRequest = { ...opts, snap };
    let done = 0;
    if (!this.ok || !this.workers.length) {
      const members = [];
      for (let m = 0; m < opts.members; m++) {
        members.push(runMember(req, m));
        onProgress?.(++done, opts.members);
        await new Promise((r) => setTimeout(r, 0));
      }
      return aggregate(req, members, performance.now() - t0);
    }
    const key = this.broadcastSnap(snap);
    const members = await Promise.all(
      Array.from({ length: opts.members }, (_, m) =>
        this.run<ReturnType<typeof runMember>>({ type: 'member', key, req: opts, m }).then((r) => {
          onProgress?.(++done, opts.members);
          return r;
        }),
      ),
    );
    return aggregate(req, members, performance.now() - t0);
  }

  async plan(
    snap: SimSnapshot,
    opts: { horizon: number; seed: number; candidates?: Levers[] },
    onProgress?: (done: number, total: number, last: PlanEval) => void,
  ): Promise<PlanResult> {
    const t0 = performance.now();
    const cands = [...(opts.candidates ?? candidateLevers())];
    const cur = leversFromControls(snap.controls);
    if (!cands.some((c) => leverKey(c) === leverKey(cur))) cands.push(cur);
    let done = 0;
    let evals: PlanEval[];
    if (!this.ok || !this.workers.length) {
      evals = [];
      for (const levers of cands) {
        const e = evaluatePlan({ snap, levers, horizon: opts.horizon, seed: opts.seed });
        evals.push(e);
        onProgress?.(++done, cands.length, e);
        await new Promise((r) => setTimeout(r, 0));
      }
    } else {
      const key = this.broadcastSnap(snap);
      evals = await Promise.all(
        cands.map((levers) =>
          this.run<PlanEval>({ type: 'plan', key, levers, horizon: opts.horizon, seed: opts.seed }).then((e) => {
            onProgress?.(++done, cands.length, e);
            return e;
          }),
        ),
      );
    }
    return rankPlans(snap.t, evals, leverKey(cur), performance.now() - t0);
  }
}
