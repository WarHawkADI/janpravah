/**
 * JanPravah crowd engine.
 *
 * Each agent represents `weight` pilgrims. Agents follow precomputed navigation fields and
 * move at a speed set by the density *ahead* of them via a Weidmann-type fundamental diagram,
 * so queues, shock-waves and bottleneck capacity emerge from the physics rather than scripts.
 * Density is computed on a 2 m grid by bilinear splatting + normalised convolution.
 */
import { Rng } from './rng';
import {
  W,
  H,
  DC,
  DW,
  DH,
  PENS,
  EXITS,
  SEG_PREF,
  DIVERT_PREF,
  SEGMENTS,
  SEG_GHAT,
  GHATS,
  BATH_Y0,
  KIND,
  ZONES,
  blur121,
  getFieldSet,
  zoneArea,
  type FieldSet,
  type Field,
  type Variant,
} from './world';
import { curveAt, scenarioById, type Scenario } from './scenario';

export const PHASE = { NONE: 0, HELD: 1, IN: 2, BATH: 3, OUT: 4 } as const;

/** Crowd-safety thresholds (persons / m²). */
export const RHO_CRIT = 5; // crush risk rises sharply above ~5 p/m² (Still; Fruin)
export const RHO_HIGH = 4;
export const RHO_DENSE = 2;

const RHO_JAM = 7.5;
const GAMMA = 1.913; // Weidmann (1993)
const LUT_N = 1001;
const LUT_MAX = 10;
const FD_LUT = (() => {
  const t = new Float32Array(LUT_N);
  for (let i = 0; i < LUT_N; i++) {
    const rho = (i / (LUT_N - 1)) * LUT_MAX;
    let v = 1;
    if (rho >= RHO_JAM) v = 0.02;
    else if (rho > 0.05) v = 1 - Math.exp(-GAMMA * (1 / rho - 1 / RHO_JAM));
    t[i] = Math.max(0.02, Math.min(1, v));
  }
  return t;
})();
/** Normalised walking speed at density rho (p/m²). */
export function speedAt(rho: number): number {
  const k = rho <= 0 ? 0 : rho >= LUT_MAX ? LUT_N - 1 : ((rho / LUT_MAX) * (LUT_N - 1)) | 0;
  return FD_LUT[k];
}

export interface Controls {
  /** Release cap per gate, persons/min. Infinity = gate fully open. */
  meter: [number, number, number];
  /** Fraction of G2 (Harsiddhi) demand redirected upstream to G1/G3 → non-Ram ghats. */
  divert: number;
  e3Open: boolean;
  quickSnan: boolean;
}

export const defaultControls = (): Controls => ({
  meter: [Infinity, Infinity, Infinity],
  divert: 0,
  e3Open: false,
  quickSnan: false,
});

export interface ZoneStat {
  people: number;
  area: number;
  avg: number;
  peak: number;
  pressure: number;
}

const BUCKET = 10; // seconds per demand-counter bucket
const NBUCKETS = 60;
const DRAIN_CAP = 720; // persons/min a holding pen can release when a gate re-opens
export const HIST_DT = 5; // seconds between zone history samples
const HIST_N = 720; // 1 hour of history

export interface SimOptions {
  scenarioId: string;
  seed: number;
  weight?: number;
  capacity?: number;
}

export type DemandFn = (gate: number, t: number) => number;

export class Sim {
  scenario: Scenario;
  rng: Rng;
  weight: number;
  cap: number;
  t = 0;
  controls: Controls = defaultControls();
  variant: Variant = { e3Open: false, vipBlock: false };
  fs: FieldSet;
  rain = false;
  /** When set, replaces the scenario demand (used by forecasts that must not peek at the future). */
  demandOverride: DemandFn | null = null;

  // agent state (structure of arrays)
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vfree: Float32Array;
  timer: Float32Array;
  px: Float32Array;
  py: Float32Array;
  phase: Uint8Array;
  target: Uint8Array;
  gate: Uint8Array;
  exit: Uint8Array;
  n = 0; // high-water mark
  freeList: Int32Array;
  freeTop = 0;
  active = 0;

  // holding queues (FIFO ring buffers per gate)
  qBuf: Int32Array[];
  qHead = [0, 0, 0];
  qTail = [0, 0, 0];
  tokens = [0, 0, 0];
  spawnAcc = [0, 0, 0, 0, 0]; // G1,G2,G3 + diverted→G1, diverted→G3

  // counters (persons)
  demandBuckets = new Float32Array(3 * NBUCKETS);
  bucketT = 0;
  bucketIdx = 0;
  arrived = [0, 0, 0];
  bathed = 0;
  exited = 0;
  diverted = 0;
  critExposure = 0; // person-seconds at ρ ≥ RHO_CRIT
  highExposure = 0; // person-seconds at ρ ≥ RHO_HIGH
  heldSeconds = 0; // person-seconds waiting in holding pens
  peakSeen = 0;
  /** Crush exposure at the moment a shadow twin was forked (for like-for-like comparison). */
  forkCrit = 0;

  // density fields
  mass = new Float32Array(DW * DH);
  massBlur = new Float32Array(DW * DH);
  tmp = new Float32Array(DW * DH);
  rho = new Float32Array(DW * DH);
  /** Density averaged over ~10 m² — used for safety metrics (less sensitive to single-cell noise). */
  rhoM = new Float32Array(DW * DH);
  private tmp2 = new Float32Array(DW * DH);
  sv = new Float32Array(DW * DH * 4); // Σw, Σw·vx, Σw·vy, Σw·|v|²

  // zone history ring buffers
  histT = new Float32Array(HIST_N);
  histPeak: Float32Array[];
  histPeople: Float32Array[];
  histCount = 0;
  histHead = 0;
  nextHist = 0;
  zoneAreas: number[] = [];

  constructor(opts: SimOptions) {
    this.scenario = scenarioById(opts.scenarioId);
    this.rng = new Rng(opts.seed);
    this.weight = opts.weight ?? 3;
    this.cap = opts.capacity ?? 26000;
    const c = this.cap;
    this.x = new Float32Array(c);
    this.y = new Float32Array(c);
    this.vx = new Float32Array(c);
    this.vy = new Float32Array(c);
    this.vfree = new Float32Array(c);
    this.timer = new Float32Array(c);
    this.px = new Float32Array(c);
    this.py = new Float32Array(c);
    this.phase = new Uint8Array(c);
    this.target = new Uint8Array(c);
    this.gate = new Uint8Array(c);
    this.exit = new Uint8Array(c);
    this.freeList = new Int32Array(c);
    this.qBuf = [new Int32Array(c), new Int32Array(c), new Int32Array(c)];
    this.fs = getFieldSet(this.variant);
    this.histPeak = ZONES.map(() => new Float32Array(HIST_N));
    this.histPeople = ZONES.map(() => new Float32Array(HIST_N));
    this.refreshAreas();
  }

  private refreshAreas() {
    this.zoneAreas = ZONES.map((_, i) => zoneArea(i, this.fs.grid));
  }

  /** Seconds after midnight. */
  get clock(): number {
    return this.scenario.clock0 + this.t;
  }

  setVariant(v: Variant) {
    if (v.e3Open === this.variant.e3Open && v.vipBlock === this.variant.vipBlock) return;
    this.variant = { ...v };
    this.fs = getFieldSet(this.variant);
    this.refreshAreas();
    // anyone now standing inside a barricade is moved to the nearest walkable cell
    const walk = this.fs.grid.walk;
    for (let i = 0; i < this.n; i++) {
      if (!this.phase[i]) continue;
      const c = (this.y[i] | 0) * W + (this.x[i] | 0);
      if (!walk[c]) this.rescue(i);
    }
  }

  applyControls(c: Partial<Controls>) {
    this.controls = {
      ...this.controls,
      ...c,
      meter: (c.meter ? [...c.meter] : [...this.controls.meter]) as [number, number, number],
    };
    this.setVariant({ ...this.variant, e3Open: this.controls.e3Open });
  }

  private rescue(i: number) {
    const walk = this.fs.grid.walk;
    const cx = this.x[i] | 0;
    const cy = this.y[i] | 0;
    for (let r = 1; r < 14; r++) {
      for (let oy = -r; oy <= r; oy++)
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          if (walk[ny * W + nx]) {
            this.x[i] = nx + 0.5;
            this.y[i] = ny + 0.5;
            return;
          }
        }
    }
  }

  /* ---------------- demand & spawning ---------------- */

  demandAt(g: number, t: number): number {
    return this.demandOverride ? this.demandOverride(g, t) : curveAt(this.scenario.demand[g], t);
  }

  private alloc(): number {
    if (this.freeTop > 0) return this.freeList[--this.freeTop];
    if (this.n < this.cap) return this.n++;
    return -1;
  }

  private spawn(g: number, diverted: boolean) {
    const i = this.alloc();
    if (i < 0) return;
    const rng = this.rng;
    const pen = PENS[g];
    this.x[i] = rng.range(pen[0] + 1.5, pen[2] - 1.5);
    this.y[i] = rng.range(pen[1] + 1, pen[1] + 5);
    this.vx[i] = 0;
    this.vy[i] = 0.5;
    this.vfree[i] = Math.min(1.55, Math.max(0.6, rng.normal(1.12, 0.18)));
    this.target[i] = rng.pick(diverted ? DIVERT_PREF[g] : SEG_PREF[g]);
    this.gate[i] = g;
    this.active++;
    const metered = Number.isFinite(this.controls.meter[g]);
    if (metered || this.qHead[g] !== this.qTail[g]) {
      this.phase[i] = PHASE.HELD;
      this.px[i] = rng.range(pen[0] + 2, pen[2] - 2);
      this.py[i] = rng.range(pen[1] + 3, pen[3] - 2);
      this.qBuf[g][this.qTail[g]] = i;
      this.qTail[g] = (this.qTail[g] + 1) % this.cap;
    } else {
      this.phase[i] = PHASE.IN;
      this.assignBathSpot(i);
    }
  }

  /** Pick an individual bathing spot inside the agent's target segment. */
  private assignBathSpot(i: number) {
    const seg = SEGMENTS[this.target[i]];
    this.px[i] = this.rng.range(seg[0] + 1.2, seg[2] - 1.2);
    this.py[i] = this.rng.range(BATH_Y0 + 1, 157.3);
  }

  private despawn(i: number) {
    this.phase[i] = PHASE.NONE;
    this.freeList[this.freeTop++] = i;
    this.active--;
  }

  private spawnStep(dt: number) {
    const w = this.weight;
    const div = this.controls.divert;
    for (let g = 0; g < 3; g++) {
      const raw = this.demandAt(g, this.t); // persons/min
      this.demandBuckets[g * NBUCKETS + this.bucketIdx] += (raw * dt) / 60;
      this.arrived[g] += (raw * dt) / 60;
      let own = raw;
      if (g === 1 && div > 0) {
        own = raw * (1 - div);
        const d = (raw * div * dt) / 60 / w;
        this.diverted += raw * div * dt / 60;
        this.spawnAcc[3] += d * 0.5;
        this.spawnAcc[4] += d * 0.5;
      }
      this.spawnAcc[g] += (own * dt) / 60 / w;
    }
    for (let k = 0; k < 5; k++) {
      // stochastic rounding keeps the rate exact on average but arrivals irregular
      while (this.spawnAcc[k] >= 1 || (this.spawnAcc[k] > 0 && this.rng.next() < this.spawnAcc[k] * 0.02)) {
        this.spawnAcc[k] -= 1;
        if (k < 3) this.spawn(k, false);
        else this.spawn(k === 3 ? 0 : 2, true);
      }
    }
    this.bucketT += dt;
    if (this.bucketT >= BUCKET) {
      this.bucketT -= BUCKET;
      this.bucketIdx = (this.bucketIdx + 1) % NBUCKETS;
      for (let g = 0; g < 3; g++) this.demandBuckets[g * NBUCKETS + this.bucketIdx] = 0;
    }
  }

  private releaseStep(dt: number) {
    for (let g = 0; g < 3; g++) {
      if (this.qHead[g] === this.qTail[g]) {
        this.tokens[g] = 0;
        continue;
      }
      const capPm = Math.min(this.controls.meter[g], DRAIN_CAP);
      this.tokens[g] = Math.min(this.tokens[g] + (capPm * dt) / 60 / this.weight, 3);
      while (this.tokens[g] >= 1 && this.qHead[g] !== this.qTail[g]) {
        const i = this.qBuf[g][this.qHead[g]];
        this.qHead[g] = (this.qHead[g] + 1) % this.cap;
        this.tokens[g] -= 1;
        if (this.phase[i] === PHASE.HELD) {
          this.phase[i] = PHASE.IN;
          this.assignBathSpot(i);
        }
      }
    }
  }

  heldCount(g: number): number {
    const q = this.qTail[g] - this.qHead[g];
    return (q < 0 ? q + this.cap : q) * this.weight;
  }

  /** Observed demand (persons/min) at gate g averaged over the last `secs` seconds, ending `lag` seconds ago. */
  observedDemand(g: number, secs: number, lag = 0): number {
    const nb = Math.max(1, Math.round(secs / BUCKET));
    const lagB = Math.round(lag / BUCKET);
    let s = 0;
    for (let k = 1 + lagB; k <= nb + lagB; k++) {
      const idx = (this.bucketIdx - k + NBUCKETS * 4) % NBUCKETS;
      s += this.demandBuckets[g * NBUCKETS + idx];
    }
    return (s / (nb * BUCKET)) * 60;
  }

  /* ---------------- density ---------------- */

  computeDensity() {
    const { mass } = this;
    mass.fill(0);
    const w = this.weight;
    const n = this.n;
    const ph = this.phase;
    const X = this.x;
    const Y = this.y;
    for (let i = 0; i < n; i++) {
      if (!ph[i]) continue;
      const gx = X[i] / DC - 0.5;
      const gy = Y[i] / DC - 0.5;
      let i0 = Math.floor(gx);
      let j0 = Math.floor(gy);
      const fx = gx - i0;
      const fy = gy - j0;
      let i1 = i0 + 1;
      let j1 = j0 + 1;
      if (i0 < 0) i0 = 0;
      if (j0 < 0) j0 = 0;
      if (i1 >= DW) i1 = DW - 1;
      if (j1 >= DH) j1 = DH - 1;
      mass[j0 * DW + i0] += w * (1 - fx) * (1 - fy);
      mass[j0 * DW + i1] += w * fx * (1 - fy);
      mass[j1 * DW + i0] += w * (1 - fx) * fy;
      mass[j1 * DW + i1] += w * fx * fy;
    }
    blur121(mass, this.massBlur, this.tmp, DW, DH);
    const g = this.fs.grid;
    const rho = this.rho;
    const mb = this.massBlur;
    const inv1 = g.invA1;
    for (let k = 0; k < DW * DH; k++) rho[k] = mb[k] * inv1[k];
    // metric field: second normalised blur pass
    blur121(mb, this.tmp2, this.tmp, DW, DH);
    const rm = this.rhoM;
    const m2 = this.tmp2;
    const inv2 = g.invA2;
    for (let k = 0; k < DW * DH; k++) rm[k] = m2[k] * inv2[k];
  }

  sampleRho(x: number, y: number): number {
    const gx = x / DC - 0.5;
    const gy = y / DC - 0.5;
    let i0 = Math.floor(gx);
    let j0 = Math.floor(gy);
    const fx = gx - i0;
    const fy = gy - j0;
    let i1 = i0 + 1;
    let j1 = j0 + 1;
    if (i0 < 0) i0 = 0;
    if (j0 < 0) j0 = 0;
    if (i1 >= DW) i1 = DW - 1;
    if (j1 >= DH) j1 = DH - 1;
    if (i0 >= DW) i0 = DW - 1;
    if (j0 >= DH) j0 = DH - 1;
    const r = this.rho;
    return (
      r[j0 * DW + i0] * (1 - fx) * (1 - fy) +
      r[j0 * DW + i1] * fx * (1 - fy) +
      r[j1 * DW + i0] * (1 - fx) * fy +
      r[j1 * DW + i1] * fx * fy
    );
  }

  /* ---------------- movement ---------------- */

  private dirX = 0;
  private dirY = 0;
  private sampleDir(f: Field, x: number, y: number) {
    const gx = x - 0.5;
    const gy = y - 0.5;
    const i0 = Math.floor(gx);
    const j0 = Math.floor(gy);
    const fx = gx - i0;
    const fy = gy - j0;
    let ax = 0;
    let ay = 0;
    for (let k = 0; k < 4; k++) {
      const ii = i0 + (k & 1);
      const jj = j0 + (k >> 1);
      if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
      const c = jj * W + ii;
      const wgt = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
      ax += f.dx[c] * wgt;
      ay += f.dy[c] * wgt;
    }
    let m = Math.sqrt((ax) * (ax) + (ay) * (ay));
    if (m < 1e-4) {
      const c = (y | 0) * W + (x | 0);
      ax = f.dx[c];
      ay = f.dy[c];
      m = Math.sqrt((ax) * (ax) + (ay) * (ay));
    }
    if (m < 1e-4) {
      this.dirX = 0;
      this.dirY = 0;
    } else {
      this.dirX = ax / m;
      this.dirY = ay / m;
    }
  }

  private moveAgent(i: number, ux: number, uy: number, speedScale: number, dt: number) {
    const X = this.x;
    const Y = this.y;
    const x = X[i];
    const y = Y[i];
    const grid = this.fs.grid;
    const c = (y | 0) * W + (x | 0);
    // anticipation: speed depends on density 1.2 m ahead
    const rhoA = this.sampleRho(x + ux * 1.2, y + uy * 1.2);
    let sf = grid.speed[c];
    if (this.rain && sf < 1) sf = 0.4; // wet steps: 0.72 → 0.40 (−45%)
    const s = this.vfree[i] * sf * speedAt(rhoA) * speedScale;
    let tvx = ux * s;
    let tvy = uy * s;
    // lateral spreading away from denser cells (perpendicular to travel direction)
    const di = (x / DC) | 0;
    const dj = (y / DC) | 0;
    if (di > 0 && dj > 0 && di < DW - 1 && dj < DH - 1) {
      const r = this.rho;
      const a = grid.dArea;
      const k = dj * DW + di;
      const gxr = (a[k + 1] > 0 ? r[k + 1] : r[k]) - (a[k - 1] > 0 ? r[k - 1] : r[k]);
      const gyr = (a[k + DW] > 0 ? r[k + DW] : r[k]) - (a[k - DW] > 0 ? r[k - DW] : r[k]);
      const dot = gxr * ux + gyr * uy;
      const pxr = gxr - dot * ux;
      const pyr = gyr - dot * uy;
      tvx -= 0.16 * pxr;
      tvy -= 0.16 * pyr;
    }
    const wd = grid.wallDist[c];
    if (wd < 1.4) {
      const push = (1.4 - wd) * 0.55;
      tvx += grid.wdx[c] * push;
      tvy += grid.wdy[c] * push;
    }
    const vm = Math.sqrt((tvx) * (tvx) + (tvy) * (tvy));
    const vmax = this.vfree[i];
    if (vm > vmax) {
      tvx *= vmax / vm;
      tvy *= vmax / vm;
    }
    const a = Math.min(1, dt / 0.45);
    let vx = this.vx[i] + (tvx - this.vx[i]) * a;
    let vy = this.vy[i] + (tvy - this.vy[i]) * a;
    vx += (this.rng.next() - 0.5) * 0.08;
    vy += (this.rng.next() - 0.5) * 0.08;
    const walk = grid.walk;
    const nx = x + vx * dt;
    const ny = y + vy * dt;
    if (nx > 0 && ny > 0 && nx < W && ny < H && walk[(ny | 0) * W + (nx | 0)]) {
      X[i] = nx;
      Y[i] = ny;
    } else if (nx > 0 && nx < W && walk[(y | 0) * W + (nx | 0)]) {
      X[i] = nx;
      vy = 0;
    } else if (ny > 0 && ny < H && walk[(ny | 0) * W + (x | 0)]) {
      Y[i] = ny;
      vx = 0;
    } else {
      vx *= 0.2;
      vy *= 0.2;
    }
    this.vx[i] = vx;
    this.vy[i] = vy;
  }

  private chooseExit(i: number) {
    const c = (this.y[i] | 0) * W + (this.x[i] | 0);
    let best = 0;
    let bestScore = Infinity;
    for (let e = 0; e < EXITS.length; e++) {
      const d = this.fs.exit[e].dist[c];
      if (!Number.isFinite(d)) continue;
      const score = d * (1 + this.rng.next() * 0.35);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    this.exit[i] = best;
  }

  /* ---------------- main step ---------------- */

  private applyEvents(t0: number, t1: number) {
    for (const ev of this.scenario.events) {
      if (ev.t > t0 && ev.t <= t1) {
        if (ev.kind === 'vip-on') this.setVariant({ ...this.variant, vipBlock: true });
        if (ev.kind === 'vip-off') this.setVariant({ ...this.variant, vipBlock: false });
        if (ev.kind === 'rain-on') this.rain = true;
        if (ev.kind === 'rain-off') this.rain = false;
      }
    }
  }

  step(dt: number) {
    const t0 = this.t;
    this.applyEvents(t0, t0 + dt);
    this.spawnStep(dt);
    this.releaseStep(dt);
    this.computeDensity();

    const n = this.n;
    const ph = this.phase;
    const X = this.x;
    const Y = this.y;
    const fs = this.fs;
    const w = this.weight;
    const dwell = this.controls.quickSnan ? this.scenario.dwell * 0.55 : this.scenario.dwell;
    let crit = 0;
    let high = 0;
    let held = 0;
    for (let i = 0; i < n; i++) {
      const p = ph[i];
      if (!p) continue;
      const x = X[i];
      const y = Y[i];
      const c = (y | 0) * W + (x | 0);
      const r = this.rhoM[((y / DC) | 0) * DW + ((x / DC) | 0)];
      if (r >= RHO_HIGH) {
        high += w;
        if (r >= RHO_CRIT) crit += w;
      }
      if (p === PHASE.HELD) {
        held += w;
        const dx = this.px[i] - x;
        const dy = this.py[i] - y;
        const d = Math.sqrt((dx) * (dx) + (dy) * (dy));
        if (d > 0.4) this.moveAgent(i, dx / d, dy / d, 0.8, dt);
        else {
          this.vx[i] *= 0.5;
          this.vy[i] *= 0.5;
        }
      } else if (p === PHASE.IN) {
        const tg = this.target[i];
        const f = fs.seg[tg];
        const d = f.dist[c];
        const gh = GHATS[SEG_GHAT[tg]];
        if (fs.grid.kind[c] === KIND.STEPS && x >= gh[0] && x < gh[2]) {
          // on the open ghat steps: walk straight to the personal bathing spot
          const dx = this.px[i] - x;
          const dy = this.py[i] - y;
          const dd = Math.sqrt((dx) * (dx) + (dy) * (dy));
          if (dd < 0.9) {
            ph[i] = PHASE.BATH;
            this.timer[i] = dwell * this.rng.range(0.6, 1.4);
            this.bathed += w;
            this.vx[i] = 0;
            this.vy[i] = 0;
          } else this.moveAgent(i, dx / dd, dy / dd, 1, dt);
        } else if (!Number.isFinite(d)) {
          this.rescue(i);
        } else {
          this.sampleDir(f, x, y);
          this.moveAgent(i, this.dirX, this.dirY, 1, dt);
        }
      } else if (p === PHASE.BATH) {
        this.timer[i] -= dt;
        if (this.timer[i] <= 0) {
          ph[i] = PHASE.OUT;
          this.chooseExit(i);
        } else {
          this.vx[i] *= 0.5;
          this.vy[i] *= 0.5;
        }
      } else if (p === PHASE.OUT) {
        const f = fs.exit[this.exit[i]];
        const d = f.dist[c];
        if (d <= 0) {
          this.exited += w;
          this.despawn(i);
        } else if (!Number.isFinite(d)) {
          this.chooseExit(i);
          if (!Number.isFinite(fs.exit[this.exit[i]].dist[c])) this.rescue(i);
        } else {
          this.sampleDir(f, x, y);
          this.moveAgent(i, this.dirX, this.dirY, 1, dt);
        }
      }
    }
    this.critExposure += crit * dt;
    this.highExposure += high * dt;
    this.heldSeconds += held * dt;
    this.t += dt;
    if (this.t >= this.nextHist) {
      this.recordHistory();
      this.nextHist = this.t + HIST_DT;
    }
  }

  /** Advance by `secs` seconds of simulated time. */
  run(secs: number, dt = 0.5) {
    const end = this.t + secs - 1e-6;
    while (this.t < end) this.step(Math.min(dt, end - this.t + 1e-6));
  }

  /* ---------------- metrics ---------------- */

  zoneStats(): ZoneStat[] {
    const nz = ZONES.length;
    const people = new Float64Array(nz);
    const g = this.fs.grid;
    for (let i = 0; i < this.n; i++) {
      if (!this.phase[i]) continue;
      const z = g.zone[(this.y[i] | 0) * W + (this.x[i] | 0)];
      if (z >= 0) people[z] += this.weight;
    }
    const peak = new Float64Array(nz);
    const pressure = new Float64Array(nz);
    const sv = this.sv;
    sv.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (!this.phase[i]) continue;
      const c = ((this.y[i] / DC) | 0) * DW + ((this.x[i] / DC) | 0);
      const vx = this.vx[i];
      const vy = this.vy[i];
      sv[c * 4] += this.weight;
      sv[c * 4 + 1] += this.weight * vx;
      sv[c * 4 + 2] += this.weight * vy;
      sv[c * 4 + 3] += this.weight * (vx * vx + vy * vy);
    }
    for (let k = 0; k < DW * DH; k++) {
      const z = g.dZone[k];
      if (z < 0) continue;
      const r = this.rhoM[k];
      if (r > peak[z]) peak[z] = r;
      const m = sv[k * 4];
      if (m > 0) {
        const mvx = sv[k * 4 + 1] / m;
        const mvy = sv[k * 4 + 2] / m;
        const varV = Math.max(0, sv[k * 4 + 3] / m - mvx * mvx - mvy * mvy);
        const p = r * varV;
        if (p > pressure[z]) pressure[z] = p;
      }
    }
    return ZONES.map((_, z) => {
      const area = Math.max(1, this.zoneAreas[z]);
      return { people: people[z], area, avg: people[z] / area, peak: peak[z], pressure: pressure[z] };
    });
  }

  private recordHistory() {
    const zs = this.zoneStats();
    const h = this.histHead;
    this.histT[h] = this.t;
    for (let z = 0; z < zs.length; z++) {
      this.histPeak[z][h] = zs[z].peak;
      this.histPeople[z][h] = zs[z].people;
      if (ZONES[z].kind !== 'pen' && zs[z].peak > this.peakSeen) this.peakSeen = zs[z].peak;
    }
    this.histHead = (h + 1) % HIST_N;
    this.histCount = Math.min(this.histCount + 1, HIST_N);
  }

  /** Zone peak-density history, oldest → newest, as [t, value] pairs. */
  history(z: number, maxAge = Infinity): [number, number][] {
    const out: [number, number][] = [];
    for (let k = this.histCount; k >= 1; k--) {
      const idx = (this.histHead - k + HIST_N) % HIST_N;
      const t = this.histT[idx];
      if (this.t - t <= maxAge) out.push([t, this.histPeak[z][idx]]);
    }
    return out;
  }

  population(): number {
    return this.active * this.weight;
  }

  /* ---------------- cloning / snapshots ---------------- */

  snapshot(): SimSnapshot {
    const n = this.n;
    const qs: number[][] = [];
    for (let g = 0; g < 3; g++) {
      const q: number[] = [];
      for (let k = this.qHead[g]; k !== this.qTail[g]; k = (k + 1) % this.cap) q.push(this.qBuf[g][k]);
      qs.push(q);
    }
    return {
      scenarioId: this.scenario.id,
      t: this.t,
      weight: this.weight,
      rngState: this.rng.s,
      controls: { ...this.controls, meter: [...this.controls.meter] as [number, number, number] },
      variant: { ...this.variant },
      rain: this.rain,
      n,
      x: this.x.slice(0, n),
      y: this.y.slice(0, n),
      vx: this.vx.slice(0, n),
      vy: this.vy.slice(0, n),
      vfree: this.vfree.slice(0, n),
      timer: this.timer.slice(0, n),
      px: this.px.slice(0, n),
      py: this.py.slice(0, n),
      phase: this.phase.slice(0, n),
      target: this.target.slice(0, n),
      gate: this.gate.slice(0, n),
      exit: this.exit.slice(0, n),
      queues: qs,
      tokens: [...this.tokens],
      spawnAcc: [...this.spawnAcc],
      demandBuckets: this.demandBuckets.slice(),
      bucketT: this.bucketT,
      bucketIdx: this.bucketIdx,
      counters: {
        arrived: [...this.arrived],
        bathed: this.bathed,
        exited: this.exited,
        diverted: this.diverted,
        critExposure: this.critExposure,
        highExposure: this.highExposure,
        heldSeconds: this.heldSeconds,
        peakSeen: this.peakSeen,
      },
    };
  }

  /**
   * Rebuild a simulation from a snapshot. Optionally subsample agents (×k weight) and
   * perturb with observation noise — this is how forecasts see the world: through
   * imperfect sensors, never through the true state.
   */
  static fromSnapshot(
    s: SimSnapshot,
    opts: { seed?: number; subsample?: number; noise?: number; capacity?: number; keepHistory?: Sim } = {},
  ): Sim {
    const k = Math.max(1, Math.round(opts.subsample ?? 1));
    const sim = new Sim({
      scenarioId: s.scenarioId,
      seed: opts.seed ?? s.rngState,
      weight: s.weight * k,
      capacity: opts.capacity ?? Math.max(4000, Math.ceil(s.n / k) * 2 + 2000),
    });
    if (opts.seed === undefined) sim.rng.s = s.rngState;
    sim.t = s.t;
    sim.controls = { ...s.controls, meter: [...s.controls.meter] as [number, number, number] };
    sim.rain = s.rain;
    sim.setVariant(s.variant);
    const noise = opts.noise ?? 0;
    const rng = sim.rng;
    const map = new Int32Array(s.n).fill(-1);
    const copyAgent = (src: number, jitter: boolean) => {
      const i = sim.alloc();
      if (i < 0) return -1;
      sim.x[i] = s.x[src];
      sim.y[i] = s.y[src];
      if (jitter) {
        const walk = sim.fs.grid.walk;
        const jx = s.x[src] + rng.range(-1, 1);
        const jy = s.y[src] + rng.range(-1, 1);
        if (jx > 0 && jy > 0 && jx < W && jy < H && walk[(jy | 0) * W + (jx | 0)]) {
          sim.x[i] = jx;
          sim.y[i] = jy;
        }
      }
      sim.vx[i] = s.vx[src];
      sim.vy[i] = s.vy[src];
      sim.vfree[i] = s.vfree[src];
      sim.timer[i] = s.timer[src];
      sim.px[i] = s.px[src];
      sim.py[i] = s.py[src];
      sim.phase[i] = s.phase[src];
      sim.target[i] = s.target[src];
      sim.gate[i] = s.gate[src];
      sim.exit[i] = s.exit[src];
      sim.active++;
      return i;
    };
    for (let a = 0; a < s.n; a++) {
      if (!s.phase[a]) continue;
      if (k > 1 && rng.next() >= 1 / k) continue;
      if (noise > 0) {
        const u = rng.next();
        if (u < noise) continue; // missed by sensors
        map[a] = copyAgent(a, true);
        if (u > 1 - noise) copyAgent(a, true); // double-counted
      } else {
        map[a] = copyAgent(a, false);
      }
    }
    for (let g = 0; g < 3; g++) {
      for (const a of s.queues[g]) {
        const i = map[a];
        if (i >= 0 && sim.phase[i] === PHASE.HELD) {
          sim.qBuf[g][sim.qTail[g]] = i;
          sim.qTail[g] = (sim.qTail[g] + 1) % sim.cap;
        }
      }
      // held agents that were duplicated by noise are released into the queue tail as well
    }
    for (let i = 0; i < sim.n; i++) {
      if (sim.phase[i] !== PHASE.HELD) continue;
      let inQ = false;
      const g = sim.gate[i];
      for (let q = sim.qHead[g]; q !== sim.qTail[g]; q = (q + 1) % sim.cap)
        if (sim.qBuf[g][q] === i) {
          inQ = true;
          break;
        }
      if (!inQ) {
        sim.qBuf[g][sim.qTail[g]] = i;
        sim.qTail[g] = (sim.qTail[g] + 1) % sim.cap;
      }
    }
    sim.tokens = s.tokens.map((v) => v / k);
    sim.spawnAcc = s.spawnAcc.map((v) => v / k);
    sim.demandBuckets.set(s.demandBuckets);
    sim.bucketT = s.bucketT;
    sim.bucketIdx = s.bucketIdx;
    Object.assign(sim, {
      arrived: [...s.counters.arrived],
      bathed: s.counters.bathed,
      exited: s.counters.exited,
      diverted: s.counters.diverted,
      critExposure: s.counters.critExposure,
      highExposure: s.counters.highExposure,
      heldSeconds: s.counters.heldSeconds,
      peakSeen: s.counters.peakSeen,
    });
    sim.nextHist = sim.t;
    sim.computeDensity();
    return sim;
  }

  /** Exact deep copy (same RNG stream) — used for the counterfactual "shadow twin". */
  clone(): Sim {
    const c = Sim.fromSnapshot(this.snapshot(), { capacity: this.cap });
    c.rng.s = this.rng.s;
    // copy history so charts are continuous
    c.histT.set(this.histT);
    c.histPeak.forEach((a, z) => a.set(this.histPeak[z]));
    c.histPeople.forEach((a, z) => a.set(this.histPeople[z]));
    c.histCount = this.histCount;
    c.histHead = this.histHead;
    c.nextHist = this.nextHist;
    return c;
  }
}

export interface SimSnapshot {
  scenarioId: string;
  t: number;
  weight: number;
  rngState: number;
  controls: Controls;
  variant: Variant;
  rain: boolean;
  n: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vfree: Float32Array;
  timer: Float32Array;
  px: Float32Array;
  py: Float32Array;
  phase: Uint8Array;
  target: Uint8Array;
  gate: Uint8Array;
  exit: Uint8Array;
  queues: number[][];
  tokens: number[];
  spawnAcc: number[];
  demandBuckets: Float32Array;
  bucketT: number;
  bucketIdx: number;
  counters: {
    arrived: number[];
    bathed: number;
    exited: number;
    diverted: number;
    critExposure: number;
    highExposure: number;
    heldSeconds: number;
    peakSeen: number;
  };
}

export function fmtClock(secs: number, withSeconds = true): string {
  const s = Math.floor(secs) % 86400;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (v: number) => String(v).padStart(2, '0');
  return withSeconds ? `${p(h)}:${p(m)}:${p(ss)}` : `${p(h)}:${p(m)}`;
}

export { H as WORLD_H, W as WORLD_W };
