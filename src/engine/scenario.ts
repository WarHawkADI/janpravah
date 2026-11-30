/** Demand scenarios. Rates are persons/minute arriving at each gate (before any diversion). */

export type Curve = readonly (readonly [number, number])[]; // (t seconds, persons/min)

export interface ScenarioEvent {
  t: number;
  kind: 'vip-on' | 'vip-off' | 'rain-on' | 'rain-off';
  label: string;
}

export interface Scenario {
  id: string;
  name: string;
  tagline: string;
  /** Wall-clock (seconds after midnight, IST) at t = 0. */
  clock0: number;
  /** Seconds simulated silently before the operator view starts. */
  preroll: number;
  demand: readonly [Curve, Curve, Curve]; // G1, G2, G3
  events: readonly ScenarioEvent[];
  /** Mean holy-dip duration (s). */
  dwell: number;
}

export function curveAt(c: Curve, t: number): number {
  if (t <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (t <= c[i][0]) {
      const [t0, v0] = c[i - 1];
      const [t1, v1] = c[i];
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return c[c.length - 1][1];
}

const hm = (h: number, m: number) => h * 3600 + m * 60;

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'shahi-snan',
    name: 'Shahi Snan surge',
    tagline: 'Brahma-muhurta rush: Harsiddhi Marg demand climbs 2.5× in eight minutes.',
    clock0: hm(4, 10),
    preroll: 1200,
    // 04:40 surge starts, 04:48 full, 04:58 eases, 05:05 back to normal
    demand: [
      [
        [0, 420],
        [1800, 420],
        [2280, 620],
        [2880, 620],
        [3300, 420],
        [6000, 400],
      ],
      [
        [0, 330],
        [1800, 330],
        [2280, 820],
        [2880, 820],
        [3300, 380],
        [6000, 340],
      ],
      [
        [0, 260],
        [1800, 260],
        [2280, 330],
        [2880, 330],
        [3300, 260],
        [6000, 260],
      ],
    ],
    events: [],
    dwell: 180,
  },
  {
    id: 'vip-block',
    name: 'Procession blocks exit',
    tagline: 'An akhara procession barricades the east promenade at 04:38; bathers cannot leave.',
    clock0: hm(4, 10),
    preroll: 1200,
    demand: [
      [
        [0, 520],
        [6000, 520],
      ],
      [
        [0, 430],
        [6000, 430],
      ],
      [
        [0, 300],
        [6000, 300],
      ],
    ],
    events: [
      { t: 1680, kind: 'vip-on', label: 'Akhara procession barricades the east promenade near E1' },
      { t: 3300, kind: 'vip-off', label: 'Procession clears; east promenade reopened' },
    ],
    dwell: 180,
  },
  {
    id: 'rain',
    name: 'Rain on the steps',
    tagline: 'A pre-dawn shower makes the ghat steps slippery; walking speed on steps falls 45%.',
    clock0: hm(4, 10),
    preroll: 1200,
    demand: [
      [
        [0, 480],
        [6000, 480],
      ],
      [
        [0, 470],
        [6000, 470],
      ],
      [
        [0, 300],
        [6000, 300],
      ],
    ],
    events: [{ t: 1560, kind: 'rain-on', label: 'Rain: ghat steps slippery (speed −45%)' }],
    dwell: 210,
  },
];

export const scenarioById = (id: string): Scenario => SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
