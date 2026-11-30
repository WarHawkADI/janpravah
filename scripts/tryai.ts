import { Sim, fmtClock } from '../src/engine/sim';
import { forecast } from '../src/engine/forecast';
import { plan, describeActions, leversFromControls, controlsFromLevers } from '../src/engine/planner';
import { ZONES } from '../src/engine/world';

const at = Number(process.argv[2] ?? 1680);
const sim = new Sim({ scenarioId: process.argv[3] ?? 'shahi-snan', seed: 7 });
sim.run(at, 0.5);
console.log('state at', fmtClock(sim.clock), 'pop', Math.round(sim.population()));
const snap = sim.snapshot();
const f = forecast({ snap, horizon: 900, members: 6, seed: 1 });
console.log(`forecast ${f.computeMs.toFixed(0)} ms`);
f.zones.forEach((z, i) => {
  if (z.maxMedian > 3) console.log(`  ${ZONES[i].name.padEnd(22)} max ${z.maxMedian.toFixed(2)} P(crit) ${z.probCrit.toFixed(2)} tCrit ${z.tCrit === null ? '-' : (z.tCrit / 60).toFixed(1) + ' min'}`);
});
const p = plan(snap, 900, 42);
console.log(`plan: ${p.futures} futures in ${p.computeMs.toFixed(0)} ms`);
for (const e of p.evals.slice(0, 6))
  console.log(`  ${e.key.padEnd(28)} score ${e.score.toFixed(0).padStart(8)} peak ${e.peak.toFixed(2)} (${ZONES[e.peakZone].name}) crit ${e.critPM.toFixed(0)} high ${e.highPM.toFixed(0)} held ${e.heldPM.toFixed(0)} pen ${e.penPeak.toFixed(2)}`);
const c = p.current;
console.log(`  CURRENT ${c.key} score ${c.score.toFixed(0)} peak ${c.peak.toFixed(2)} crit ${c.critPM.toFixed(0)}`);
console.log(describeActions(leversFromControls(snap.controls), p.best.levers).map((a) => '  - ' + a.title).join('\n'));

// verify in the "true" world
const truthA = sim.clone();
const truthB = sim.clone();
truthB.applyControls(controlsFromLevers(p.best.levers, truthB.controls));
truthA.run(900, 0.5);
truthB.run(900, 0.5);
const pk = (s: Sim) => Math.max(...s.zoneStats().filter((_, i) => ZONES[i].kind !== 'pen').map((z) => z.peak));
console.log(`truth after 15 min: no-action crit=${((truthA.critExposure - snap.counters.critExposure) / 60).toFixed(0)}pm peakNow=${pk(truthA).toFixed(2)} | plan crit=${((truthB.critExposure - snap.counters.critExposure) / 60).toFixed(0)}pm peakNow=${pk(truthB).toFixed(2)} peakSeen=${truthB.peakSeen.toFixed(2)}`);
