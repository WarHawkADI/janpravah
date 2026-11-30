import { describe, it, expect } from 'vitest';
import { Sim, speedAt, RHO_CRIT, PHASE } from '../src/engine/sim';
import { getFieldSet, ZONE_INDEX, ZONES, W, H, EXITS } from '../src/engine/world';
import { forecast } from '../src/engine/forecast';
import { candidateLevers, evaluatePlan, leversFromControls, describeActions, controlsFromLevers } from '../src/engine/planner';
import { messagesFor, LANGS } from '../src/engine/comms';

const peakOf = (s: Sim, id: string) => s.zoneStats()[ZONE_INDEX[id]].peak;

describe('crowd physics', () => {
  it('fundamental diagram: speed falls monotonically with density', () => {
    let prev = 1.01;
    for (let r = 0; r <= 9; r += 0.25) {
      const v = speedAt(r);
      expect(v).toBeLessThanOrEqual(prev + 1e-6);
      prev = v;
    }
    expect(speedAt(0.3)).toBeGreaterThan(0.95);
    expect(speedAt(2)).toBeGreaterThan(0.4);
    expect(speedAt(2)).toBeLessThan(0.6);
    expect(speedAt(7.6)).toBeLessThanOrEqual(0.021);
  });

  it('specific flow peaks near 1.2 persons/m/s at ~2 p/m² (literature range 1.1–1.4)', () => {
    let best = 0;
    let at = 0;
    for (let r = 0.2; r < 7; r += 0.05) {
      const q = r * speedAt(r) * 1.12; // mean free speed of the simulated pilgrims
      if (q > best) {
        best = q;
        at = r;
      }
    }
    expect(best).toBeGreaterThan(1.0);
    expect(best).toBeLessThan(1.45);
    expect(at).toBeGreaterThan(1.4);
    expect(at).toBeLessThan(3.2);
  });

  it('every walkable cell can reach an exit (no trapped regions)', () => {
    const fs = getFieldSet({ e3Open: true, vipBlock: false });
    let trapped = 0;
    for (let i = 0; i < W * H; i++) {
      if (!fs.grid.walk[i]) continue;
      const ok = fs.exit.some((f) => Number.isFinite(f.dist[i]));
      if (!ok) trapped++;
    }
    expect(trapped).toBe(0);
    expect(fs.exit.length).toBe(EXITS.length);
  });

  it('conserves pilgrims: arrived = in sector + exited', () => {
    const s = new Sim({ scenarioId: 'shahi-snan', seed: 3 });
    s.run(900, 0.5);
    const arrived = s.arrived.reduce((a, b) => a + b, 0);
    const inSector = s.population();
    // spawn accumulators carry < 1 agent per gate; allow a few agents of slack
    expect(Math.abs(arrived - (inSector + s.exited))).toBeLessThan(s.weight * 8);
  }, 60_000);

  it('is deterministic for a given seed', () => {
    const a = new Sim({ scenarioId: 'shahi-snan', seed: 11 });
    const b = new Sim({ scenarioId: 'shahi-snan', seed: 11 });
    a.run(300, 0.5);
    b.run(300, 0.5);
    expect(a.n).toBe(b.n);
    expect(Array.from(a.x.slice(0, a.n))).toEqual(Array.from(b.x.slice(0, b.n)));
  });

  it('clone() continues exactly like the original (shadow twin fidelity)', () => {
    const a = new Sim({ scenarioId: 'shahi-snan', seed: 5 });
    a.run(600, 0.5);
    const b = a.clone();
    a.run(120, 0.5);
    b.run(120, 0.5);
    expect(b.population()).toBe(a.population());
    expect(b.critExposure).toBeCloseTo(a.critExposure, 6);
    expect(peakOf(b, 'ramghat')).toBeCloseTo(peakOf(a, 'ramghat'), 6);
  }, 60_000);

  it('agents only ever stand on walkable cells', () => {
    const s = new Sim({ scenarioId: 'vip-block', seed: 9 });
    s.run(2000, 0.5); // crosses the procession barricade event
    const walk = s.fs.grid.walk;
    let bad = 0;
    for (let i = 0; i < s.n; i++) {
      if (s.phase[i] === PHASE.NONE) continue;
      if (!walk[(s.y[i] | 0) * W + (s.x[i] | 0)]) bad++;
    }
    expect(bad).toBe(0);
  }, 60_000);
});

describe('emergent bottleneck (Shahi Snan scenario)', () => {
  const s = new Sim({ scenarioId: 'shahi-snan', seed: 7 });
  s.run(1440, 0.5); // 04:34
  const calm = peakOf(s, 'harsiddhi');
  const snap = s.snapshot();
  const noAction = s.clone();
  noAction.run(1080, 0.5); // 04:52

  it('approach is calm before the surge and critical without action after it', () => {
    expect(calm).toBeLessThan(2.5);
    expect(peakOf(noAction, 'harsiddhi')).toBeGreaterThanOrEqual(RHO_CRIT);
  });

  it('forecast at 04:34 flags the approach 10–16 minutes ahead with P ≥ 0.5', () => {
    const f = forecast({ snap, horizon: 900, members: 4, seed: 1 });
    const z = f.zones[ZONE_INDEX.harsiddhi];
    expect(z.probCrit).toBeGreaterThanOrEqual(0.5);
    expect(z.tCrit).not.toBeNull();
    expect(z.tCrit!).toBeGreaterThanOrEqual(600);
    expect(z.tCrit!).toBeLessThanOrEqual(960);
  }, 60_000);

  it('the best of the candidate plans removes ≥ 90% of crush exposure in the true world', () => {
    const cands = candidateLevers();
    const evals = cands.map((levers) => evaluatePlan({ snap, levers, horizon: 900, seed: 42 }));
    evals.sort((a, b) => a.score - b.score);
    const best = evals[0];
    const truthA = s.clone();
    const truthB = s.clone();
    truthB.applyControls(controlsFromLevers(best.levers, truthB.controls));
    truthA.run(900, 0.5);
    truthB.run(900, 0.5);
    const critA = truthA.critExposure - snap.counters.critExposure;
    const critB = truthB.critExposure - snap.counters.critExposure;
    expect(critA).toBeGreaterThan(0);
    expect(critB).toBeLessThanOrEqual(critA * 0.1);
    expect(describeActions(leversFromControls(snap.controls), best.levers).length).toBeGreaterThan(0);
  }, 180_000);
});

describe('communications', () => {
  it('every active lever ships messages in all four languages', () => {
    const cur = { g1: Infinity, g2: Infinity, divert: 0, e3: false, quick: false };
    const next = { g1: 520, g2: 400, divert: 0.35, e3: true, quick: true };
    const acts = describeActions(cur, next);
    const msgs = messagesFor(acts, { waitMin: 6 });
    expect(msgs.length).toBe(acts.length);
    for (const m of msgs) for (const l of LANGS) expect(m.text[l.id].length).toBeGreaterThan(40);
    expect(ZONES.length).toBeGreaterThan(10);
  });
});
