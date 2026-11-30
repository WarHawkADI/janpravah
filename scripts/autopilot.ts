/**
 * Closed-loop test: the planner re-plans every `every` seconds from `start` and its best plan
 * is applied to the "true" world. Compares against the no-action world.
 *   npx tsx scripts/autopilot.ts [start=1470] [every=180] [end=3900]
 */
import { Sim, fmtClock } from '../src/engine/sim';
import { plan, controlsFromLevers, describeActions, leversFromControls } from '../src/engine/planner';
import { ZONES } from '../src/engine/world';

const start = Number(process.argv[2] ?? 1470);
const every = Number(process.argv[3] ?? 180);
const end = Number(process.argv[4] ?? 3900);
const live = new Sim({ scenarioId: 'shahi-snan', seed: 7 });
live.run(start, 0.5);
const shadow = live.clone();
const worst = (s: Sim) => {
  const zs = s.zoneStats();
  let best = 0;
  let name = '';
  zs.forEach((z, i) => {
    if (ZONES[i].kind !== 'pen' && z.peak > best) {
      best = z.peak;
      name = ZONES[i].name;
    }
  });
  return `${best.toFixed(2)} ${name}`;
};
const c0 = live.critExposure;
let nextPlan = live.t;
while (live.t < end) {
  if (live.t >= nextPlan) {
    const p = plan(live.snapshot(), 900, 42);
    const acts = describeActions(leversFromControls(live.controls), p.best.levers);
    live.applyControls(controlsFromLevers(p.best.levers, live.controls));
    console.log(`${fmtClock(live.clock)} PLAN (${(p.computeMs / 1000).toFixed(1)}s) best=${p.best.key} pk=${p.best.peak.toFixed(2)} vs cur=${p.current.peak.toFixed(2)} :: ${acts.map((a) => a.title).join(' | ') || 'no change'}`);
    nextPlan = live.t + every;
  }
  live.run(60, 0.5);
  shadow.run(60, 0.5);
  console.log(`${fmtClock(live.clock)} live ${worst(live)} | pen ${live.zoneStats()[ZONES.findIndex((z) => z.id === 'penH2')].peak.toFixed(2)} held ${Math.round(live.heldCount(1) + live.heldCount(0))} || shadow ${worst(shadow)}`);
}
console.log(`crit exposure: live ${((live.critExposure - c0) / 60).toFixed(0)} pm, shadow ${((shadow.critExposure - c0) / 60).toFixed(0)} pm; bathed live ${Math.round(live.bathed)} shadow ${Math.round(shadow.bathed)}`);
