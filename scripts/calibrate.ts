import { Sim, fmtClock } from '../src/engine/sim';
import { ZONE_INDEX } from '../src/engine/world';

const scen = process.argv[2] ?? 'shahi-snan';
const mode = process.argv[3] ?? 'none';
const sim = new Sim({ scenarioId: scen, seed: 7 });
const t0 = performance.now();
const watch = ['harsiddhi', 'bazaar', 'forecourt', 'promenade', 'ramghat', 'narsingh', 'penH2', 'mahakal'];
console.log('clock    pop    ' + watch.map((w) => w.slice(0, 8).padStart(9)).join(''));
let steps = 0;
for (let m = 0; m <= 62; m++) {
  if (mode === 'plan' && m === 33) {
    sim.applyControls({ meter: [Number(process.argv[9] ?? Infinity), Number(process.argv[4] ?? 400), Infinity], divert: Number(process.argv[5] ?? 0.35), e3Open: process.argv[6] !== '0', quickSnan: process.argv[7] !== '0' });
  }
  if (mode === 'plan' && m === Number(process.argv[8] ?? 99)) sim.applyControls({ meter: [Infinity, Infinity, Infinity], divert: 0 });
  const zs = sim.zoneStats();
  const line =
    fmtClock(sim.clock, false) +
    '  ' +
    String(Math.round(sim.population())).padStart(6) +
    ' ' +
    watch.map((w) => zs[ZONE_INDEX[w]].peak.toFixed(2).padStart(9)).join('') +
    `  held=${Math.round(sim.heldCount(1))} crit=${Math.round(sim.critExposure / 60)}pm agents=${sim.active}`;
  console.log(line);
  sim.run(60, 0.5);
  steps += 120;
}
const el = performance.now() - t0;
console.log(`\n${steps} steps in ${el.toFixed(0)} ms → ${(el / steps).toFixed(3)} ms/step; exited=${Math.round(sim.exited)} bathed=${Math.round(sim.bathed)}`);
