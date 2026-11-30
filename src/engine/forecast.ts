/**
 * Ensemble crowd forecaster.
 *
 * The forecaster never sees the true state. It rebuilds the crowd from noisy "sensor"
 * observations (CCTV density analytics miss / double-count ~6% of people and localise
 * them to ±1 m), runs the same physics forward at 1 s steps with half the agents, and
 * repeats this for several ensemble members with different noise draws — like a weather
 * forecast. Arrivals come from an upstream demand preview (approach-corridor counters +
 * telecom density give ~12 minutes of look-ahead), perturbed per member; beyond the
 * preview window demand is held flat.
 */
import { Sim, RHO_CRIT, type SimSnapshot, type Controls } from './sim';
import { ZONES, DW, DH } from './world';
import { curveAt, scenarioById } from './scenario';
import { Rng } from './rng';

export const FORECAST_STEP = 30; // seconds between forecast samples

export interface DemandModelOpts {
  /** Seconds of upstream look-ahead. 0 = gate counters only (persistence). */
  preview: number;
  /** Relative noise on the preview (per gate, per member). */
  noise: number;
}

export const DEFAULT_DEMAND: DemandModelOpts = { preview: 720, noise: 0.08 };

/** Build the demand function a forecast member is allowed to use. */
export function makeDemandFn(snap: SimSnapshot, opts: DemandModelOpts, rng: Rng) {
  const sc = scenarioById(snap.scenarioId);
  const t0 = snap.t;
  const eps = [0, 1, 2].map(() => rng.normal(0, opts.noise));
  if (opts.preview <= 0) {
    // persistence: last 2 minutes as measured at the gates
    const probe = Sim.fromSnapshot(snap, { subsample: 8, capacity: 4000 });
    const rates = [0, 1, 2].map((g) => probe.observedDemand(g, 120));
    return (g: number) => rates[g] * (1 + eps[g]);
  }
  return (g: number, t: number) => curveAt(sc.demand[g], Math.min(t, t0 + opts.preview)) * (1 + eps[g]);
}

export interface ZoneForecast {
  median: number[];
  p10: number[];
  p90: number[];
  maxMedian: number;
  /** Fraction of members in which the zone reaches RHO_CRIT within the horizon. */
  probCrit: number;
  /** Seconds from now until the median member first reaches RHO_CRIT (null if never). */
  tCrit: number | null;
}

export interface ForecastResult {
  t0: number;
  times: number[]; // seconds from now
  zones: ZoneForecast[];
  /** Max metric density per cell over the horizon, averaged over members. */
  hotspot: Float32Array;
  members: number;
  computeMs: number;
}

export interface ForecastRequest {
  snap: SimSnapshot;
  horizon: number;
  members: number;
  seed: number;
  demand?: DemandModelOpts;
  controls?: Controls;
  subsample?: number;
  noise?: number;
}

export function runMember(req: ForecastRequest, m: number) {
  const rng = new Rng(req.seed * 7919 + m * 104729 + 13);
  const sim = Sim.fromSnapshot(req.snap, {
    seed: req.seed * 31 + m * 17 + 1,
    subsample: req.subsample ?? 2,
    noise: req.noise ?? 0.06,
  });
  if (req.controls) sim.applyControls(req.controls);
  sim.demandOverride = makeDemandFn(req.snap, req.demand ?? DEFAULT_DEMAND, rng);
  const nz = ZONES.length;
  const steps = Math.round(req.horizon / FORECAST_STEP);
  const series: number[][] = Array.from({ length: nz }, () => []);
  const hot = new Float32Array(DW * DH);
  const record = () => {
    const zs = sim.zoneStats();
    for (let z = 0; z < nz; z++) series[z].push(zs[z].peak);
    const r = sim.rhoM;
    for (let k = 0; k < hot.length; k++) if (r[k] > hot[k]) hot[k] = r[k];
  };
  record();
  for (let s = 0; s < steps; s++) {
    sim.run(FORECAST_STEP, 1.0);
    record();
  }
  return { series, hot, crit: sim.critExposure - req.snap.counters.critExposure };
}

const quantile = (arr: number[], q: number) => {
  const a = [...arr].sort((x, y) => x - y);
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
};

export function aggregate(req: ForecastRequest, members: ReturnType<typeof runMember>[], computeMs: number): ForecastResult {
  const nz = ZONES.length;
  const nT = members[0].series[0].length;
  const times = Array.from({ length: nT }, (_, i) => i * FORECAST_STEP);
  const zones: ZoneForecast[] = [];
  for (let z = 0; z < nz; z++) {
    const median: number[] = [];
    const p10: number[] = [];
    const p90: number[] = [];
    for (let i = 0; i < nT; i++) {
      const vals = members.map((m) => m.series[z][i]);
      median.push(quantile(vals, 0.5));
      p10.push(quantile(vals, 0.1));
      p90.push(quantile(vals, 0.9));
    }
    const hits = members.filter((m) => m.series[z].some((v) => v >= RHO_CRIT)).length;
    const idx = median.findIndex((v) => v >= RHO_CRIT);
    zones.push({
      median,
      p10,
      p90,
      maxMedian: Math.max(...median),
      probCrit: hits / members.length,
      tCrit: idx >= 0 ? times[idx] : null,
    });
  }
  const hotspot = new Float32Array(DW * DH);
  for (const m of members) for (let k = 0; k < hotspot.length; k++) hotspot[k] += m.hot[k] / members.length;
  return { t0: req.snap.t, times, zones, hotspot, members: members.length, computeMs };
}

/** Synchronous forecast (Node / benchmarks). In the browser this runs inside Web Workers. */
export function forecast(req: ForecastRequest): ForecastResult {
  const t = performance.now();
  const members = Array.from({ length: req.members }, (_, m) => runMember(req, m));
  return aggregate(req, members, performance.now() - t);
}
