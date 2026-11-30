/**
 * Benchmark: forecast skill and crush-detection lead time vs. baselines.
 *
 *   npx tsx scripts/benchmark.ts > docs/benchmark-raw.json
 *
 * For each (scenario, start time, seed) the "true" world is run 15 minutes ahead with no
 * intervention. Three predictors are scored against it, per non-pen zone:
 *   - JanPravah: 4-member ensemble, noisy sensors, 12-min upstream demand preview
 *   - Gate counters only: same physics, demand held at the last 2 minutes' gate counts
 *   - Persistence: "density stays as it is now" (what a counting-only CCTV system offers)
 */
import { Sim, RHO_CRIT } from '../src/engine/sim';
import { forecast, FORECAST_STEP } from '../src/engine/forecast';
import { ZONES } from '../src/engine/world';
import { writeFileSync, mkdirSync } from 'node:fs';

const HORIZON = 900;
const HS = [300, 600, 900];
const cases: { scen: string; starts: number[]; seeds: number[] }[] = [
  { scen: 'shahi-snan', starts: [1380, 1440, 1560, 1680, 1800, 2040, 2400], seeds: [7, 21] },
  { scen: 'vip-block', starts: [1500, 1620, 1800], seeds: [7] },
  { scen: 'rain', starts: [1440, 1560, 1800], seeds: [7] },
];
const zonesIdx = ZONES.map((z, i) => [z, i] as const)
  .filter(([z]) => z.kind !== 'pen')
  .map(([, i]) => i);

type Pred = 'janpravah' | 'counters' | 'persistence';
const PREDS: Pred[] = ['janpravah', 'counters', 'persistence'];
const err: Record<Pred, Record<number, number[]>> = { janpravah: {}, counters: {}, persistence: {} };
const errHot: Record<Pred, Record<number, number[]>> = { janpravah: {}, counters: {}, persistence: {} };
for (const p of PREDS) for (const h of HS) {
  err[p][h] = [];
  errHot[p][h] = [];
}
const det: Record<Pred, { tp: number; fp: number; fn: number; tn: number; lead: number[] }> = {
  janpravah: { tp: 0, fp: 0, fn: 0, tn: 0, lead: [] },
  counters: { tp: 0, fp: 0, fn: 0, tn: 0, lead: [] },
  persistence: { tp: 0, fp: 0, fn: 0, tn: 0, lead: [] },
};
const timing = { forecastMs: [] as number[], truthStepMs: [] as number[], agents: [] as number[] };

const t0 = performance.now();
let nCases = 0;
for (const c of cases) {
  for (const seed of c.seeds) {
    const base = new Sim({ scenarioId: c.scen, seed });
    for (const start of c.starts) {
      base.run(start - base.t, 0.5);
      const snap = base.snapshot();
      const now = base.zoneStats();
      // truth
      const truth = base.clone();
      const series: number[][] = zonesIdx.map(() => []);
      const ts = performance.now();
      let steps = 0;
      for (let k = 0; k <= HORIZON / FORECAST_STEP; k++) {
        if (k > 0) {
          truth.run(FORECAST_STEP, 0.5);
          steps += FORECAST_STEP / 0.5;
        }
        const zs = truth.zoneStats();
        zonesIdx.forEach((z, j) => series[j].push(zs[z].peak));
      }
      timing.truthStepMs.push((performance.now() - ts) / steps);
      timing.agents.push(base.active);
      const fJ = forecast({ snap, horizon: HORIZON, members: 4, seed: seed * 101 + start });
      timing.forecastMs.push(fJ.computeMs);
      const fC = forecast({ snap, horizon: HORIZON, members: 4, seed: seed * 101 + start, demand: { preview: 0, noise: 0.08 } });
      zonesIdx.forEach((z, j) => {
        const truthSeries = series[j];
        const truthCrit = truthSeries.findIndex((v) => v >= RHO_CRIT);
        const nowCrit = truthSeries[0] >= RHO_CRIT;
        for (const p of PREDS) {
          for (const h of HS) {
            const k = h / FORECAST_STEP;
            const pred = p === 'persistence' ? now[z].peak : (p === 'janpravah' ? fJ : fC).zones[z].median[k];
            const e = Math.abs(pred - truthSeries[k]);
            err[p][h].push(e);
            if (truthSeries[k] >= 2.5 || pred >= 2.5) errHot[p][h].push(e);
          }
          // detection of a *new* crush within the horizon (skip zones already critical now)
          if (nowCrit) continue;
          const predicted = p === 'persistence' ? now[z].peak >= RHO_CRIT : (p === 'janpravah' ? fJ : fC).zones[z].probCrit >= 0.5;
          const actual = truthCrit >= 0;
          const d = det[p];
          if (predicted && actual) {
            d.tp++;
            d.lead.push(truthCrit * FORECAST_STEP);
          } else if (predicted && !actual) d.fp++;
          else if (!predicted && actual) d.fn++;
          else d.tn++;
        }
      });
      nCases++;
      process.stderr.write(`case ${nCases} ${c.scen} seed ${seed} start ${start} done (${((performance.now() - t0) / 1000).toFixed(0)} s)\n`);
    }
  }
}

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};
const out = {
  cases: nCases,
  zonesPerCase: zonesIdx.length,
  mae: Object.fromEntries(PREDS.map((p) => [p, Object.fromEntries(HS.map((h) => [h, mean(err[p][h])]))])),
  maeBusy: Object.fromEntries(PREDS.map((p) => [p, Object.fromEntries(HS.map((h) => [h, mean(errHot[p][h])]))])),
  detection: Object.fromEntries(
    PREDS.map((p) => {
      const d = det[p];
      const precision = d.tp + d.fp ? d.tp / (d.tp + d.fp) : NaN;
      const recall = d.tp + d.fn ? d.tp / (d.tp + d.fn) : NaN;
      return [p, { ...d, lead: undefined, precision, recall, medianLeadMin: median(d.lead) / 60, meanLeadMin: mean(d.lead) / 60 }];
    }),
  ),
  timing: {
    forecastMembers4Ms: mean(timing.forecastMs),
    truthStepMs: mean(timing.truthStepMs),
    meanAgents: mean(timing.agents),
  },
  wallSeconds: (performance.now() - t0) / 1000,
};
mkdirSync('docs', { recursive: true });
writeFileSync('docs/benchmark.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
