/**
 * Model-predictive intervention planner.
 *
 * Enumerates combinations of "zero-manpower" levers (gate metering, upstream diversion via
 * signage / app push / cell broadcast, opening a return lane, quick-snan PA advisories),
 * simulates the next 15 minutes under each one with common random numbers, and ranks them
 * by a safety-first objective: crush exposure dominates, then disruption to pilgrims.
 * Re-planned every few minutes in autopilot (receding horizon).
 */
import { Sim, RHO_CRIT, type Controls, type SimSnapshot } from './sim';
import { ZONES, GATE_SHORT, PEN_NAMES } from './world';
import { makeDemandFn, DEFAULT_DEMAND, type DemandModelOpts } from './forecast';
import { Rng } from './rng';

export interface Levers {
  g1: number; // persons/min, Infinity = open
  g2: number;
  divert: number;
  e3: boolean;
  quick: boolean;
}

export const G2_LEVELS = [Infinity, 520, 400];
export const G1_LEVELS = [Infinity, 520];
export const DIVERT_LEVELS = [0, 0.35];

export function candidateLevers(): Levers[] {
  const out: Levers[] = [];
  for (const g2 of G2_LEVELS)
    for (const g1 of G1_LEVELS)
      for (const divert of DIVERT_LEVELS)
        for (const e3 of [false, true]) for (const quick of [false, true]) out.push({ g1, g2, divert, e3, quick });
  return out;
}

export const leversFromControls = (c: Controls): Levers => ({
  g1: c.meter[0],
  g2: c.meter[1],
  divert: c.divert,
  e3: c.e3Open,
  quick: c.quickSnan,
});

export const controlsFromLevers = (l: Levers, base: Controls): Controls => ({
  ...base,
  meter: [l.g1, l.g2, base.meter[2]],
  divert: l.divert,
  e3Open: l.e3,
  quickSnan: l.quick,
});

export const leverKey = (l: Levers) => `${l.g1}|${l.g2}|${l.divert}|${+l.e3}|${+l.quick}`;

export interface PlanEval {
  levers: Levers;
  key: string;
  peak: number; // worst zone peak density over horizon (excl. pens)
  peakZone: number;
  penPeak: number;
  critPM: number; // person-minutes at ≥ 5 p/m²
  highPM: number; // person-minutes at ≥ 4 p/m²
  heldPM: number; // person-minutes waiting in holding pens
  diverted: number; // persons redirected
  bathed: number; // holy dips completed
  score: number;
  worstSeries: number[]; // worst non-pen zone peak every 30 s
  zoneMax: number[];
}

export interface PlanRequest {
  snap: SimSnapshot;
  levers: Levers;
  horizon: number;
  seed: number;
  subsample?: number;
  demand?: DemandModelOpts;
}

export const LEVER_COST = { e3: 60, quick: 40, divert: 80, meter: 30 };
/**
 * Switching costs vs. what is running now: prevents flip-flopping, and makes de-escalation
 * conservative — standing a safety measure down costs 3× more than switching one on.
 */
export const SWITCH_ON = 90;
export const SWITCH_OFF = 270;

/** Rank of how restrictive a lever setting is (higher = more protective). */
const strength = (l: Levers) => [
  Number.isFinite(l.g1) ? 1000 - l.g1 : 0,
  Number.isFinite(l.g2) ? 1000 - l.g2 : 0,
  l.divert,
  l.e3 ? 1 : 0,
  l.quick ? 1 : 0,
];

export function switchingCost(next: Levers, cur: Levers): number {
  const a = strength(next);
  const b = strength(cur);
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > b[i]) c += SWITCH_ON;
    else if (a[i] < b[i]) c += SWITCH_OFF;
  }
  return c;
}

export function leverChanges(a: Levers, b: Levers): number {
  return (
    (a.g1 !== b.g1 ? 1 : 0) + (a.g2 !== b.g2 ? 1 : 0) + (a.divert !== b.divert ? 1 : 0) + (a.e3 !== b.e3 ? 1 : 0) + (a.quick !== b.quick ? 1 : 0)
  );
}

export function scorePlan(e: Omit<PlanEval, 'score'>, current?: Levers): number {
  let s = 40 * e.critPM + 4 * e.highPM + 1500 * Math.max(0, e.peak - 4.5) + 0.15 * e.heldPM + 0.02 * e.diverted - 0.01 * e.bathed;
  if (e.levers.e3) s += LEVER_COST.e3;
  if (e.levers.quick) s += LEVER_COST.quick;
  if (e.levers.divert > 0) s += LEVER_COST.divert;
  if (Number.isFinite(e.levers.g1)) s += LEVER_COST.meter;
  if (Number.isFinite(e.levers.g2)) s += LEVER_COST.meter;
  if (current) s += switchingCost(e.levers, current);
  return s;
}

export function evaluatePlan(req: PlanRequest): PlanEval {
  const sub = req.subsample ?? 3;
  const sim = Sim.fromSnapshot(req.snap, { seed: req.seed, subsample: sub, noise: 0.04 });
  sim.applyControls(controlsFromLevers(req.levers, sim.controls));
  // planning uses the central (noise-free) demand preview so all plans face the same future
  sim.demandOverride = makeDemandFn(req.snap, { ...(req.demand ?? DEFAULT_DEMAND), noise: 0 }, new Rng(1));
  const c0 = { ...req.snap.counters };
  const nz = ZONES.length;
  const zoneMax = new Array(nz).fill(0);
  const worstSeries: number[] = [];
  let peak = 0;
  let peakZone = 0;
  let penPeak = 0;
  const steps = Math.round(req.horizon / 30);
  for (let s = 0; s <= steps; s++) {
    if (s > 0) sim.run(30, 1.0);
    const zs = sim.zoneStats();
    let worst = 0;
    for (let z = 0; z < nz; z++) {
      const v = zs[z].peak;
      if (v > zoneMax[z]) zoneMax[z] = v;
      if (ZONES[z].kind === 'pen') {
        if (v > penPeak) penPeak = v;
        continue;
      }
      if (v > worst) worst = v;
      if (v > peak) {
        peak = v;
        peakZone = z;
      }
    }
    worstSeries.push(worst);
  }
  const base = {
    levers: req.levers,
    key: leverKey(req.levers),
    peak,
    peakZone,
    penPeak,
    critPM: (sim.critExposure - c0.critExposure) / 60,
    highPM: (sim.highExposure - c0.highExposure) / 60,
    heldPM: (sim.heldSeconds - c0.heldSeconds) / 60,
    diverted: sim.diverted - c0.diverted,
    bathed: sim.bathed - c0.bathed,
    worstSeries,
    zoneMax,
  };
  return { ...base, score: scorePlan(base, leversFromControls(req.snap.controls)) };
}

export interface PlanResult {
  t0: number;
  evals: PlanEval[]; // sorted best → worst
  best: PlanEval;
  current: PlanEval; // keep current controls (the "do nothing new" counterfactual)
  computeMs: number;
  futures: number;
}

export function rankPlans(t0: number, evals: PlanEval[], currentKey: string, computeMs: number): PlanResult {
  const sorted = [...evals].sort((a, b) => a.score - b.score);
  const current = evals.find((e) => e.key === currentKey) ?? sorted[sorted.length - 1];
  return { t0, evals: sorted, best: sorted[0], current, computeMs, futures: evals.length };
}

/** Synchronous planner (Node / benchmarks). Browser uses the worker pool. */
export function plan(snap: SimSnapshot, horizon = 900, seed = 42): PlanResult {
  const t = performance.now();
  const cands = candidateLevers();
  const cur = leversFromControls(snap.controls);
  if (!cands.some((c) => leverKey(c) === leverKey(cur))) cands.push(cur);
  const evals = cands.map((levers) => evaluatePlan({ snap, levers, horizon, seed }));
  return rankPlans(snap.t, evals, leverKey(cur), performance.now() - t);
}

/* ---------------- human-readable actions ---------------- */

export interface Action {
  id: string;
  lever: 'meter' | 'divert' | 'e3' | 'quick';
  title: string;
  detail: string;
  channel: string;
  on: boolean;
}

const fmtRate = (v: number) => (Number.isFinite(v) ? `${Math.round(v)}/min` : 'open');

/** Diff between current and proposed levers, as operator-facing actions. */
export function describeActions(cur: Levers, next: Levers): Action[] {
  const out: Action[] = [];
  const gate = (idx: 0 | 1, from: number, to: number) => {
    if (from === to) return;
    const name = GATE_SHORT[idx];
    const pen = PEN_NAMES[idx];
    if (Number.isFinite(to))
      out.push({
        id: `meter-${name}`,
        lever: 'meter',
        title: `Meter ${name} at ${fmtRate(to)}`,
        detail: `Automated barrier releases pilgrims in small batches; excess waits in ${pen} (water, shade, PA).`,
        channel: 'Smart barrier · VMS board',
        on: true,
      });
    else
      out.push({
        id: `meter-${name}`,
        lever: 'meter',
        title: `Lift metering at ${name}`,
        detail: `Drain ${pen} at a controlled 720/min — no sudden release.`,
        channel: 'Smart barrier · VMS board',
        on: false,
      });
  };
  gate(1, cur.g2, next.g2);
  gate(0, cur.g1, next.g1);
  if (cur.divert !== next.divert)
    out.push({
      id: 'divert',
      lever: 'divert',
      title: next.divert > 0 ? `Divert ${Math.round(next.divert * 100)}% of Harsiddhi-bound pilgrims` : 'End upstream diversion',
      detail:
        next.divert > 0
          ? 'Redirect to Narsingh Ghat & New West Ghat via G1/G3 — same Shipra, 6 min away.'
          : 'Signage returns to normal routing.',
      channel: 'Signage · App push · Cell broadcast',
      on: next.divert > 0,
    });
  if (cur.e3 !== next.e3)
    out.push({
      id: 'e3',
      lever: 'e3',
      title: next.e3 ? 'Open Return Lane E3 (one-way out)' : 'Close Return Lane E3',
      detail: next.e3 ? 'Adds exit capacity next to Ram Ghat; separates outflow from inflow.' : 'Return lane back to standby.',
      channel: 'Barrier gate · 2 marshals',
      on: next.e3,
    });
  if (cur.quick !== next.quick)
    out.push({
      id: 'quick',
      lever: 'quick',
      title: next.quick ? 'Quick-snan advisory at the ghats' : 'End quick-snan advisory',
      detail: next.quick ? 'Multilingual PA asks for a ~2-minute dip; frees bathing space ~45% faster.' : 'Normal dip duration.',
      channel: 'PA speakers · Ghat volunteers',
      on: next.quick,
    });
  return out;
}

export const zoneName = (z: number) => ZONES[z].name;
export { RHO_CRIT };
