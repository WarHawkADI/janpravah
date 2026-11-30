import type { Controller } from './controller';

export interface Step {
  id: string;
  kicker: string;
  title: string;
  body: string;
  dur: number; // presentation seconds (can be stretched to fit narration)
  speed: number; // nominal simulated seconds per presentation second at the default duration
  highlight?: string;
  /** Simulated clock (s after midnight) the step must reach before `enter` (fast-forwards if needed). */
  atClock?: number;
  enter?: (c: Controller) => Promise<void> | void;
  tick?: (c: Controller, t: number, dur: number) => void;
}

const hm = (h: number, m: number, s = 0) => h * 3600 + m * 60 + s;

export const DEMO_STEPS: Step[] = [
  {
    id: 'intro',
    kicker: 'SIMHASTHA 2028 · UJJAIN',
    title: 'A live digital twin of the Ram Ghat sector',
    body: 'Three gates, holding pens, an 8 m bazaar lane and three ghats on the Shipra — simulated pilgrim by pilgrim.',
    dur: 9,
    speed: 6,
    highlight: 'map',
  },
  {
    id: 'physics',
    kicker: 'CROWD PHYSICS, NOT ANIMATION',
    title: 'Every dot is 3 pilgrims',
    body: 'Walking speed falls with the density ahead (Weidmann fundamental diagram), so queues and bottlenecks emerge on their own.',
    dur: 11,
    speed: 12,
    highlight: 'map',
  },
  {
    id: 'green',
    kicker: '04:34 · WHAT CAMERAS SEE',
    title: 'Every zone is green',
    body: 'Peak density on Harsiddhi Approach is ~1.2 persons/m². A system that counts heads raises no alarm.',
    dur: 10,
    speed: 5.4,
    highlight: 'zones',
  },
  {
    id: 'forecast',
    kicker: 'WHAT JANPRAVAH SEES',
    title: 'Crush conditions in 14 minutes',
    body: 'Upstream sensors show a surge heading for Harsiddhi Marg. Six ensemble futures agree: the mouth of the 8 m Bazaar Lane passes 5 p/m².',
    dur: 14,
    speed: 2,
    atClock: hm(4, 34),
    highlight: 'status',
    enter: async (c) => {
      await c.runForecast();
    },
  },
  {
    id: 'plan',
    kicker: 'NOT AN ALARM — A PLAN',
    title: '48 possible futures, simulated',
    body: 'Gate metering × upstream diversion × return lane × quick-snan advisory — ranked by crush exposure first, then delay to pilgrims.',
    dur: 16,
    speed: 0.5,
    highlight: 'plan',
    enter: (c) => {
      c.startPlanAnimation();
    },
  },
  {
    id: 'comms',
    kicker: 'READY TO BROADCAST',
    title: 'Messages in 4 languages',
    body: 'Hindi · Marathi · Gujarati · English — for PA speakers, VMS boards, the pilgrim app and geo-fenced cell broadcast.',
    dur: 11,
    speed: 0.5,
    highlight: 'comms',
    tick: (c, t, dur) => {
      // हिन्दी → मराठी → ગુજરાતી → English, then back to हिन्दी while the Hindi PA clip plays
      const hindiFrom = Math.max(dur * 0.62, dur - 10);
      if (t >= hindiFrom) c.langIndex = 0;
      else c.langIndex = [0, 2, 3, 1][Math.min(3, Math.floor((t / hindiFrom) * 4))];
    },
  },
  {
    id: 'approve',
    kicker: 'HUMAN IN THE LOOP',
    title: 'Approved in one click',
    body: 'A shadow twin keeps running the very same crowd with no action — the counterfactual, live.',
    dur: 8,
    speed: 3,
    highlight: 'shadow',
    enter: (c) => {
      c.langIndex = 0;
      c.approve();
      c.autopilot = true;
      c.addLog('op', 'Autopilot engaged: re-plan whenever the forecast flags a risk');
    },
  },
  {
    id: 'ff',
    kicker: 'SAME CROWD · SAME MINUTE',
    title: 'Two futures, side by side',
    body: 'Left: the shadow twin with no action. Right: the live sector with JanPravah. Watch Harsiddhi Approach.',
    dur: 13,
    speed: 42,
    highlight: 'compare',
  },
  {
    id: 'adapt',
    kicker: 'RECEDING-HORIZON CONTROL',
    title: 'It keeps re-planning',
    body: 'Each new risk triggers another 48-future search — metering, the return lane and advisories switch on only when needed.',
    dur: 13,
    speed: 60,
    highlight: 'log',
  },
  {
    id: 'impact',
    kicker: 'IMPACT',
    title: 'Crush exposure avoided',
    body: 'Person-minutes spent above 5 p/m² — the condition that kills — versus the no-action twin. No extra police were added.',
    dur: 12,
    speed: 25,
    highlight: 'kpis',
  },
  {
    id: 'outro',
    kicker: 'JANPRAVAH · जनप्रवाह',
    title: 'From counting crowds to steering them',
    body: 'Built for Ujjain 2028 — ready for every Kumbh, stadium and railway station in India.',
    dur: 12,
    speed: 15,
    highlight: 'kpis',
  },
];

export class Director {
  steps: Step[];
  idx = -1;
  tStep = 0;
  running = false;
  done = false;
  private entering: Promise<void> | null = null;
  private c: Controller;

  /** Simulated seconds each step advances — fixed, so the story is identical at any pacing. */
  private spans: number[];

  constructor(c: Controller, steps = DEMO_STEPS) {
    this.c = c;
    this.steps = steps;
    this.spans = steps.map((s) => s.speed * s.dur);
  }

  get total() {
    return this.steps.reduce((a, s) => a + s.dur, 0);
  }

  start() {
    this.c.reset('shahi-snan');
    this.c.autopilot = false;
    this.idx = -1;
    this.done = false;
    this.running = true;
    this.next();
  }

  stop() {
    this.running = false;
    this.c.caption = null;
    this.c.highlight = null;
    this.c.emit();
  }

  private next() {
    this.idx++;
    this.tStep = 0;
    if (this.idx >= this.steps.length) {
      this.running = false;
      this.done = true;
      this.c.caption = null;
      this.c.highlight = null;
      return;
    }
    const st = this.steps[this.idx];
    this.c.caption = { kicker: st.kicker, title: st.title, body: st.body, step: this.idx + 1, total: this.steps.length };
    this.c.highlight = st.highlight ?? null;
    const c = this.c;
    this.entering = (async () => {
      if (st.atClock !== undefined && c.sim.clock < st.atClock) c.advance(st.atClock - c.sim.clock);
      await c.settle();
      if (st.enter) await st.enter(c);
      await c.settle();
    })();
    this.entering.then(() => {
      this.entering = null;
    });
  }

  /** Advance presentation time by dt seconds. Returns a promise in video mode. */
  async update(dt: number) {
    if (!this.running) return;
    if (this.entering) {
      if (!this.c.video) {
        // live: keep animations (e.g. the futures counter) moving while the AI works
        this.c.presTime += dt;
        this.c.emit();
        return;
      }
      await this.entering;
    }
    const st = this.steps[this.idx];
    const step = Math.min(dt, st.dur - this.tStep);
    this.c.presTime += step;
    const speed = this.spans[this.idx] / st.dur;
    if (speed > 0) this.c.advance(speed * step);
    if (this.c.video) await this.c.settle();
    this.tStep += step;
    st.tick?.(this.c, this.tStep, st.dur);
    if (this.tStep >= st.dur - 1e-6) this.next();
    this.c.emit();
  }
}
