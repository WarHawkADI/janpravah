import { Sim, fmtClock, RHO_CRIT, type ZoneStat, type Controls } from '../engine/sim';
import { ZONES, ZONE_INDEX, GATE_SHORT } from '../engine/world';
import { scenarioById } from '../engine/scenario';
import type { ForecastResult } from '../engine/forecast';
import {
  describeActions,
  leversFromControls,
  controlsFromLevers,
  zoneName,
  type Action,
  type Levers,
  type PlanResult,
} from '../engine/planner';
import { messagesFor, type Message } from '../engine/comms';
import { AIPool } from '../ai/pool';

export type LogKind = 'info' | 'warn' | 'crit' | 'ok' | 'ai' | 'op' | 'shadow';
export interface LogEntry {
  id: number;
  clock: number;
  kind: LogKind;
  text: string;
}

export const BANDS = [
  { id: 'safe', label: 'SAFE', min: 0 },
  { id: 'dense', label: 'DENSE', min: 2.5 },
  { id: 'high', label: 'HIGH', min: 4 },
  { id: 'crit', label: 'CRITICAL', min: RHO_CRIT },
] as const;
export const bandOf = (rho: number) => (rho >= RHO_CRIT ? 3 : rho >= 4 ? 2 : rho >= 2.5 ? 1 : 0);

export interface Alert {
  zone: number;
  tCritAbs: number; // sim time when critical is forecast
  prob: number;
  issuedAt: number;
  peak: number;
}

export interface Caption {
  kicker: string;
  title: string;
  body: string;
  step: number;
  total: number;
}

export const FORECAST_EVERY = 30;
export const HORIZON = 900;
export const MEMBERS = 6;

export class Controller {
  pool: AIPool;
  scenarioId = 'shahi-snan';
  sim!: Sim;
  shadow: Sim | null = null;
  forkClock = 0;
  playing = true;
  speed = 8;
  autopilot = false;
  video = false;

  forecast: ForecastResult | null = null;
  forecastBusy = false;
  forecastProgress = 0;
  nextForecastT = 0;
  alert: Alert | null = null;

  plan: PlanResult | null = null;
  planBusy = false;
  planProgress = { done: 0, total: 0 };
  planShownAt = 0;
  proposed: Action[] = [];
  messages: Message[] = [];
  executed: { clock: number; levers: Levers; actions: Action[] } | null = null;
  lastPlanT = -1e9;

  log: LogEntry[] = [];
  private logId = 0;
  stats: ZoneStat[] = [];
  shadowStats: ZoneStat[] | null = null;
  private bands: number[] = [];
  private shadowBands: number[] = [];
  private surgeFlag = [false, false, false];
  private nextSurgeCheck = 0;

  focusZone = ZONE_INDEX.harsiddhi;
  caption: Caption | null = null;
  highlight: string | null = null;
  langIndex = 0;
  showHotspot = true;

  /** Presentation clock (real seconds in live mode, frame time in video mode). */
  presTime = 0;
  planAnimStart = -1;
  static PLAN_ANIM = 3.2;

  version = 0;
  private listeners = new Set<() => void>();
  private inflight: Promise<unknown>[] = [];

  constructor() {
    this.pool = new AIPool();
    this.reset(this.scenarioId);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;
  emit() {
    this.version++;
    for (const l of this.listeners) l();
  }

  get clock() {
    return this.sim.clock;
  }

  addLog(kind: LogKind, text: string, clock = this.sim.clock) {
    this.log.unshift({ id: ++this.logId, clock, kind, text });
    if (this.log.length > 60) this.log.pop();
  }

  reset(scenarioId: string) {
    this.scenarioId = scenarioId;
    const sc = scenarioById(scenarioId);
    this.sim = new Sim({ scenarioId, seed: 7 });
    this.sim.run(sc.preroll, 1.0);
    this.shadow = null;
    this.forecast = null;
    this.alert = null;
    this.plan = null;
    this.proposed = [];
    this.messages = [];
    this.executed = null;
    this.lastPlanT = -1e9;
    this.log = [];
    this.bands = [];
    this.shadowBands = [];
    this.surgeFlag = [false, false, false];
    this.nextForecastT = this.sim.t;
    this.nextSurgeCheck = this.sim.t;
    this.stats = this.sim.zoneStats();
    this.bands = this.stats.map((s) => bandOf(s.peak));
    this.addLog('info', `Twin online · ${sc.name} · ${Math.round(this.sim.population()).toLocaleString('en-IN')} pilgrims in sector`);
    this.emit();
  }

  /* ---------------- time ---------------- */

  /** Advance simulated time; returns promises of any AI work it kicked off. */
  advance(simSecs: number) {
    const dt = 0.5;
    let remaining = simSecs;
    while (remaining > 1e-6) {
      const h = Math.min(dt, remaining);
      this.sim.step(h);
      this.shadow?.step(h);
      remaining -= h;
      if (this.sim.t >= this.nextForecastT && !this.forecastBusy) {
        this.inflight.push(this.runForecast());
        if (this.video) break; // video mode: let the frame await the forecast deterministically
      }
    }
    this.afterStep();
  }

  async settle() {
    while (this.inflight.length) {
      const p = this.inflight;
      this.inflight = [];
      await Promise.all(p);
    }
  }

  private afterStep() {
    this.inflight = this.inflight.filter(Boolean);
    this.stats = this.sim.zoneStats();
    this.shadowStats = this.shadow ? this.shadow.zoneStats() : null;
    // zone band transitions
    this.stats.forEach((s, z) => {
      if (ZONES[z].kind === 'pen') return;
      const prev = this.bands[z] ?? 0;
      // hysteresis: must clear a threshold by 0.1 to escalate and fall 0.35 below it to de-escalate
      const up = bandOf(s.peak - 0.1);
      const down = bandOf(s.peak + 0.35);
      const b = up > prev ? up : down < prev ? down : prev;
      if (b !== prev) {
        if (b >= 2 && b > prev)
          this.addLog(b === 3 ? 'crit' : 'warn', `${ZONES[z].name} → ${BANDS[b].label} (${s.peak.toFixed(1)} p/m²)`);
        else if (b < prev && prev >= 2) this.addLog('ok', `${ZONES[z].name} back to ${BANDS[b].label} (${s.peak.toFixed(1)} p/m²)`);
        this.bands[z] = b;
      }
    });
    if (this.shadow && this.shadowStats) {
      this.shadowStats.forEach((s, z) => {
        if (ZONES[z].kind === 'pen') return;
        const b = bandOf(s.peak);
        const prev = this.shadowBands[z] ?? 0;
        if (b === 3 && prev < 3 && s.peak >= RHO_CRIT + 0.1) {
          this.addLog('shadow', `Shadow twin (no action): ${ZONES[z].name} CRITICAL ${s.peak.toFixed(1)} p/m² — avoided`);
          this.shadowBands[z] = 3;
        } else if (b < 3 && bandOf(s.peak + 0.5) < 3) this.shadowBands[z] = b;
      });
    }
    // inflow surge detection from gate counters
    if (this.sim.t >= this.nextSurgeCheck) {
      this.nextSurgeCheck = this.sim.t + 30;
      for (let g = 0; g < 3; g++) {
        const now = this.sim.observedDemand(g, 60);
        const base = this.sim.observedDemand(g, 300, 240);
        if (!this.surgeFlag[g] && base > 0 && now > base * 1.35 && now - base > 80) {
          this.surgeFlag[g] = true;
          this.addLog('warn', `Inflow surge at ${GATE_SHORT[g]}: ${Math.round(now)}/min (+${Math.round((now / base - 1) * 100)}% vs 5-min avg)`);
        } else if (this.surgeFlag[g] && now < base * 1.05) this.surgeFlag[g] = false;
      }
    }
  }

  /* ---------------- AI ---------------- */

  async runForecast(): Promise<void> {
    if (this.forecastBusy) return;
    this.forecastBusy = true;
    this.forecastProgress = 0;
    this.nextForecastT = this.sim.t + FORECAST_EVERY;
    const snap = this.sim.snapshot();
    try {
      const f = await this.pool.forecast(
        snap,
        { horizon: HORIZON, members: MEMBERS, seed: Math.round(snap.t) },
        (d, n) => {
          this.forecastProgress = d / n;
        },
      );
      this.forecast = f;
      this.updateAlert(f);
    } finally {
      this.forecastBusy = false;
      this.emit();
    }
    // autopilot: re-plan on any forecast risk, and periodically to stand measures down when safe
    const since = this.sim.t - this.lastPlanT;
    const measures = !!this.executed;
    if (this.autopilot && !this.planBusy && ((this.alert && since > 60) || (measures && since > 300))) {
      await this.runPlan();
      this.approve(true);
    }
  }

  private updateAlert(f: ForecastResult) {
    let best: Alert | null = null;
    f.zones.forEach((z, i) => {
      if (ZONES[i].kind === 'pen' || z.tCrit === null || z.probCrit < 0.5) return;
      const a: Alert = { zone: i, tCritAbs: f.t0 + z.tCrit, prob: z.probCrit, issuedAt: f.t0, peak: z.maxMedian };
      if (!best || a.tCritAbs < best.tCritAbs) best = a;
    });
    const prev = this.alert;
    const b = best as Alert | null;
    if (b && (!prev || prev.zone !== b.zone)) {
      const mins = Math.max(0, (b.tCritAbs - this.sim.t) / 60);
      const now = this.stats[b.zone]?.peak ?? 0;
      this.addLog(
        'crit',
        `Forecast: ${zoneName(b.zone)} reaches ${RHO_CRIT.toFixed(1)} p/m² in ${mins.toFixed(0)} min (P=${Math.round(b.prob * 100)}%) — now ${now.toFixed(1)}`,
      );
      this.focusZone = b.zone;
    }
    if (!b && prev) this.addLog('ok', 'Forecast clear: no zone reaches 5 p/m² in the next 15 min');
    this.alert = b;
  }

  async runPlan(): Promise<void> {
    if (this.planBusy) return;
    this.planBusy = true;
    this.planProgress = { done: 0, total: 0 };
    this.emit();
    const snap = this.sim.snapshot();
    try {
      const p = await this.pool.plan(snap, { horizon: HORIZON, seed: 42 }, (done, total) => {
        this.planProgress = { done, total };
        if (!this.video) this.emit();
      });
      this.plan = p;
      this.lastPlanT = snap.t;
      this.planShownAt = this.sim.t;
      const cur = leversFromControls(this.sim.controls);
      this.proposed = describeActions(cur, p.best.levers);
      const heldMin = p.best.heldPM > 0 ? Math.max(3, p.best.heldPM / Math.max(1, this.sim.population() * 0.05)) : 6;
      this.messages = messagesFor(this.proposed, { waitMin: Math.min(12, heldMin) });
      this.addLog(
        'ai',
        `${p.futures} futures simulated in ${(p.computeMs / 1000).toFixed(1)} s · best plan: peak ${p.best.peak.toFixed(1)} p/m² vs ${p.current.peak.toFixed(1)} if unchanged`,
      );
    } finally {
      this.planBusy = false;
      this.emit();
    }
  }

  approve(auto = false) {
    if (!this.plan) return;
    const levers = this.plan.best.levers;
    const actions = this.proposed;
    if (!actions.length) {
      if (!auto) this.addLog('op', 'Plan confirms current settings — no change needed');
      this.plan = null;
      this.emit();
      return;
    }
    if (!this.shadow) {
      this.shadow = this.sim.clone();
      this.shadow.forkCrit = this.sim.critExposure;
      this.forkClock = this.sim.clock;
      this.shadowBands = this.shadow.zoneStats().map((s) => bandOf(s.peak));
    }
    this.sim.applyControls(controlsFromLevers(levers, this.sim.controls));
    for (const a of actions) this.addLog('op', `${auto ? 'Autopilot executed' : 'Approved & executed'}: ${a.title}`);
    this.executed = { clock: this.sim.clock, levers, actions };
    this.plan = null;
    this.proposed = [];
    this.nextForecastT = this.sim.t; // re-forecast immediately under the new controls
    this.emit();
  }

  /** Kick off planning with a visible "futures simulated" counter. */
  startPlanAnimation() {
    this.planAnimStart = this.presTime;
    this.plan = null;
    this.inflight.push(this.runPlan());
    this.emit();
  }

  planRevealed(): boolean {
    return !!this.plan && !this.planBusy && (this.planAnimStart < 0 || this.presTime - this.planAnimStart >= Controller.PLAN_ANIM);
  }

  /** Futures counter shown while planning (bounded by real progress). */
  planCounter(): { done: number; total: number } {
    const total = this.plan ? this.plan.futures : this.planProgress.total || 49;
    const real = this.plan ? total : this.planProgress.done;
    if (this.planAnimStart < 0) return { done: real, total };
    const anim = Math.floor(total * Math.min(1, (this.presTime - this.planAnimStart) / Controller.PLAN_ANIM));
    return { done: Math.min(real, anim), total };
  }

  dismissPlan() {
    this.plan = null;
    this.proposed = [];
    this.emit();
  }

  setControls(c: Partial<Controls>, label: string) {
    this.sim.applyControls(c);
    this.addLog('op', `Manual: ${label}`);
    this.nextForecastT = this.sim.t;
    this.emit();
  }

  /* ---------------- derived ---------------- */

  /** Seconds until the alerted zone is forecast to go critical (live countdown). */
  countdown(): number | null {
    if (!this.alert) return null;
    return Math.max(0, this.alert.tCritAbs - this.sim.t);
  }

  liveExposure(): number {
    if (!this.shadow) return 0;
    return Math.max(0, (this.sim.critExposure - this.shadow.forkCrit) / 60);
  }

  shadowExposure(): number {
    if (!this.shadow) return 0;
    return Math.max(0, (this.shadow.critExposure - this.shadow.forkCrit) / 60);
  }

  avoidedExposure(): number {
    if (!this.shadow) return 0;
    return Math.max(0, (this.shadow.critExposure - this.sim.critExposure) / 60);
  }

  clockStr() {
    return fmtClock(this.sim.clock);
  }
}
