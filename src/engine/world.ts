/**
 * Schematic digital twin of the Ram Ghat bathing sector, Ujjain (Simhastha 2028).
 * Not to scale; topology (approach roads, a narrow bazaar lane, riverside promenade,
 * ghat steps, holding pens and exits) mirrors how bathing sectors are organised.
 *
 * Coordinates are metres. x → east, y → south. The Shipra river runs along the south edge.
 */

export const W = 300;
export const H = 180;
/** Density grid cell size (m). */
export const DC = 2;
export const DW = W / DC;
export const DH = H / DC;

export type Rect = readonly [number, number, number, number]; // x0, y0, x1, y1 (half-open)

export const KIND = { BLOCK: 0, ROAD: 1, STEPS: 2, WATER: 3, PEN: 4, LANE: 5 } as const;

export const GATE_NAMES = ['G1 Mahakal Marg', 'G2 Harsiddhi Marg', 'G3 West Approach'] as const;
export const GATE_SHORT = ['G1', 'G2', 'G3'] as const;
/** Holding pen per gate (managed waiting areas with water / shade). */
export const PENS: readonly Rect[] = [
  [204, 2, 290, 20],
  [100, 2, 186, 20],
  [8, 2, 88, 20],
];
export const PEN_NAMES = ['Holding Pen H1', 'Holding Pen H2', 'Holding Pen H3'] as const;
/** Where each gate sits on the map (display). */
export const GATE_POS: readonly [number, number][] = [
  [244, 20],
  [149, 20],
  [47, 20],
];

export const ROADS: readonly Rect[] = [
  [236, 20, 252, 118], // G1 Mahakal Marg (16 m)
  [140, 20, 158, 70], // G2 Harsiddhi Marg (18 m)
  [145, 70, 153, 100], // Bazaar Lane — 8 m bottleneck
  [134, 100, 166, 118], // Ram Ghat forecourt
  [40, 20, 54, 118], // G3 West approach (14 m)
];
export const PROMENADE: Rect = [0, 118, 300, 134];
export const GHATS: readonly Rect[] = [
  [16, 134, 80, 158], // New West Ghat (Simhastha 2028 extension)
  [96, 134, 206, 158], // Ram Ghat
  [222, 134, 284, 158], // Narsingh Ghat
];
export const GHAT_NAMES = ['New West Ghat', 'Ram Ghat', 'Narsingh Ghat'] as const;
export const WATER: Rect = [0, 158, 300, 180];
export const BATH_Y0 = 144;
/** Top of the ghat steps. */
export const STEPS_Y0 = 134;
export const E3_LANE: Rect = [190, 0, 200, 112];
/** Permanent one-way exit lane between the West and Ram ghats. */
export const E4_LANE: Rect = [89, 0, 97, 118];
export const E3_GATE: Rect = [190, 112, 200, 118];
/** Barricade for a VIP / akhara procession crossing the east promenade. */
export const VIP_BLOCK: Rect = [266, 118, 292, 130];

export const EXITS: readonly { name: string; rect: Rect; label: [number, number] }[] = [
  { name: 'E1 East', rect: [298, 118, 300, 134], label: [296, 112] },
  { name: 'E2 West', rect: [0, 118, 2, 134], label: [4, 112] },
  { name: 'E3 Return Lane', rect: [190, 0, 200, 2], label: [195, 30] },
  { name: 'E4 Exit Lane', rect: [89, 0, 97, 2], label: [93, 30] },
];

/** Bathing segments along the water edge: 3 + 5 + 3. */
export const SEGMENTS: readonly Rect[] = (() => {
  const out: Rect[] = [];
  const cuts = [
    [16, 37, 58, 80],
    [96, 118, 140, 162, 184, 206],
    [222, 243, 264, 284],
  ];
  for (const c of cuts) for (let i = 0; i < c.length - 1; i++) out.push([c[i], STEPS_Y0, c[i + 1], 158]);
  return out;
})();
export const SEG_GHAT = [0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2];

/** Gate → bathing segment preference (pilgrims favour Ram Ghat). */
export const SEG_PREF: readonly (readonly number[])[] = [
  // G1: Narsingh (55%) + Ram east (45%)
  [0, 0, 0, 0, 0, 0, 0.2, 0.25, 0.2, 0.2, 0.15],
  // G2: Ram Ghat, centre-weighted
  [0, 0, 0, 0.15, 0.2, 0.3, 0.2, 0.15, 0, 0, 0],
  // G3: West (60%) + Ram west (40%)
  [0.2, 0.2, 0.2, 0.22, 0.18, 0, 0, 0, 0, 0, 0],
];
/** Where diverted pilgrims are sent (non-Ram ghats). */
export const DIVERT_PREF: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0.34, 0.33, 0.33],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0.34, 0.33, 0.33, 0, 0, 0, 0, 0, 0, 0, 0],
];

export interface ZoneDef {
  id: string;
  name: string;
  rects: readonly Rect[];
  kind: 'road' | 'lane' | 'ghat' | 'pen' | 'plaza';
}

export const ZONES: readonly ZoneDef[] = [
  { id: 'harsiddhi', name: 'Harsiddhi Approach', rects: [[140, 20, 158, 70]], kind: 'road' },
  { id: 'bazaar', name: 'Bazaar Lane (8 m)', rects: [[145, 70, 153, 100]], kind: 'lane' },
  { id: 'forecourt', name: 'Ram Ghat Forecourt', rects: [[134, 100, 166, 118]], kind: 'plaza' },
  { id: 'promenade', name: 'Riverside Promenade', rects: [PROMENADE], kind: 'plaza' },
  { id: 'ramghat', name: 'Ram Ghat Steps', rects: [GHATS[1]], kind: 'ghat' },
  { id: 'narsingh', name: 'Narsingh Ghat Steps', rects: [GHATS[2]], kind: 'ghat' },
  { id: 'westghat', name: 'New West Ghat Steps', rects: [GHATS[0]], kind: 'ghat' },
  { id: 'mahakal', name: 'Mahakal Marg', rects: [[236, 20, 252, 118]], kind: 'road' },
  { id: 'westmarg', name: 'West Approach', rects: [[40, 20, 54, 118]], kind: 'road' },
  { id: 'e3', name: 'Return Lane E3', rects: [E3_LANE, E3_GATE], kind: 'lane' },
  { id: 'e4', name: 'Exit Lane E4', rects: [E4_LANE], kind: 'lane' },
  { id: 'penH1', name: 'Holding Pen H1', rects: [PENS[0]], kind: 'pen' },
  { id: 'penH2', name: 'Holding Pen H2', rects: [PENS[1]], kind: 'pen' },
  { id: 'penH3', name: 'Holding Pen H3', rects: [PENS[2]], kind: 'pen' },
];
export const ZONE_INDEX: Record<string, number> = Object.fromEntries(ZONES.map((z, i) => [z.id, i]));

export interface Variant {
  e3Open: boolean;
  vipBlock: boolean;
}
export const variantKey = (v: Variant) => `${v.e3Open ? 1 : 0}${v.vipBlock ? 1 : 0}`;

/** Rasterised geometry for one variant (gates open/closed, barricades). */
export interface Grid {
  kind: Uint8Array; // KIND per 1 m cell
  walk: Uint8Array; // 1 = walkable
  speed: Float32Array; // speed factor per cell (steps are slower)
  zone: Int8Array; // zone index per 1 m cell (-1 none)
  dArea: Float32Array; // walkable m² per density cell
  dAreaBlur: Float32Array; // blurred walkable area (normalised convolution denominator)
  dAreaBlur2: Float32Array; // twice-blurred area (denominator of the metric field)
  invA1: Float32Array; // 1 / blurred area (0 where the cell has no walkable area)
  invA2: Float32Array;
  dZone: Int8Array; // zone per density cell
  wallDist: Float32Array; // distance (m) to nearest wall
  wdx: Float32Array; // unit vector pointing away from the nearest wall
  wdy: Float32Array;
}

function fill(arr: Uint8Array | Int8Array | Float32Array, r: Rect, v: number) {
  const [x0, y0, x1, y1] = r;
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) arr[y * W + x] = v;
}

export function blur121(src: Float32Array, dst: Float32Array, tmp: Float32Array, w: number, h: number) {
  // separable [1 2 1]/4, clamped edges; branch-free interior loops
  for (let y = 0; y < h; y++) {
    const row = y * w;
    tmp[row] = (3 * src[row] + src[row + 1]) * 0.25;
    for (let x = 1; x < w - 1; x++) {
      const k = row + x;
      tmp[k] = (src[k - 1] + 2 * src[k] + src[k + 1]) * 0.25;
    }
    const e = row + w - 1;
    tmp[e] = (src[e - 1] + 3 * src[e]) * 0.25;
  }
  for (let x = 0; x < w; x++) dst[x] = (3 * tmp[x] + tmp[x + w]) * 0.25;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const k = row + x;
      dst[k] = (tmp[k - w] + 2 * tmp[k] + tmp[k + w]) * 0.25;
    }
  }
  const last = (h - 1) * w;
  for (let x = 0; x < w; x++) dst[last + x] = (tmp[last + x - w] + 3 * tmp[last + x]) * 0.25;
}

export function buildGrid(v: Variant): Grid {
  const N = W * H;
  const kind = new Uint8Array(N); // all BLOCK
  for (const p of PENS) fill(kind, p, KIND.PEN);
  for (const r of ROADS) fill(kind, r, KIND.ROAD);
  fill(kind, PROMENADE, KIND.ROAD);
  for (const g of GHATS) fill(kind, g, KIND.STEPS);
  fill(kind, WATER, KIND.WATER);
  fill(kind, E3_LANE, KIND.LANE);
  fill(kind, E4_LANE, KIND.LANE);
  if (v.e3Open) fill(kind, E3_GATE, KIND.LANE);
  if (v.vipBlock) fill(kind, VIP_BLOCK, KIND.BLOCK);
  // keep the map border closed except at exits
  for (let x = 0; x < W; x++) {
    if (kind[x] !== KIND.LANE) kind[x] = KIND.BLOCK;
  }
  void E4_LANE;
  const walk = new Uint8Array(N);
  const speed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const k = kind[i];
    walk[i] = k === KIND.ROAD || k === KIND.STEPS || k === KIND.PEN || k === KIND.LANE ? 1 : 0;
    speed[i] = k === KIND.STEPS ? 0.72 : 1;
  }
  // exit rows of the north lanes at the top border must be walkable
  for (let y = 0; y < 2; y++) {
    for (let x = E3_LANE[0]; x < E3_LANE[2]; x++) walk[y * W + x] = 1;
    for (let x = E4_LANE[0]; x < E4_LANE[2]; x++) walk[y * W + x] = 1;
  }

  const zone = new Int8Array(N).fill(-1);
  ZONES.forEach((z, zi) => {
    for (const r of z.rects) fill(zone, r, zi);
  });
  for (let i = 0; i < N; i++) if (!walk[i]) zone[i] = -1;

  const DN = DW * DH;
  const dArea = new Float32Array(DN);
  const dZone = new Int8Array(DN).fill(-1);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (walk[y * W + x]) dArea[((y / DC) | 0) * DW + ((x / DC) | 0)] += 1;
    }
  for (let j = 0; j < DH; j++)
    for (let i = 0; i < DW; i++) {
      const cx = i * DC + 1;
      const cy = j * DC + 1;
      // choose the zone of any walkable sub-cell
      let zsel = -1;
      for (let dy = -1; dy <= 0 && zsel < 0; dy++)
        for (let dx = -1; dx <= 0 && zsel < 0; dx++) {
          const c = (cy + dy) * W + (cx + dx);
          if (walk[c] && zone[c] >= 0) zsel = zone[c];
        }
      dZone[j * DW + i] = zsel;
    }
  const dAreaBlur = new Float32Array(DN);
  blur121(dArea, dAreaBlur, new Float32Array(DN), DW, DH);
  const dAreaBlur2 = new Float32Array(DN);
  blur121(dAreaBlur, dAreaBlur2, new Float32Array(DN), DW, DH);
  const invA1 = new Float32Array(DN);
  const invA2 = new Float32Array(DN);
  for (let k = 0; k < DN; k++) {
    if (dArea[k] > 0) {
      invA1[k] = 1 / Math.max(dAreaBlur[k], 0.6);
      invA2[k] = 1 / Math.max(dAreaBlur2[k], 0.6);
    }
  }
  // chamfer distance to the nearest wall + its gradient (used for wall clearance)
  const wallDist = new Float32Array(N);
  for (let i = 0; i < N; i++) wallDist[i] = walk[i] ? 1e6 : 0;
  const D1 = 1;
  const D2 = Math.SQRT2;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = y * W + x;
      let d = wallDist[c];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, wallDist[c - 1] + D1);
      if (y > 0) d = Math.min(d, wallDist[c - W] + D1);
      if (x > 0 && y > 0) d = Math.min(d, wallDist[c - W - 1] + D2);
      if (x < W - 1 && y > 0) d = Math.min(d, wallDist[c - W + 1] + D2);
      if (x === 0 || y === 0 || x === W - 1) d = Math.min(d, 1); // map border acts as wall
      wallDist[c] = d;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const c = y * W + x;
      let d = wallDist[c];
      if (d === 0) continue;
      if (x < W - 1) d = Math.min(d, wallDist[c + 1] + D1);
      if (y < H - 1) d = Math.min(d, wallDist[c + W] + D1);
      if (x < W - 1 && y < H - 1) d = Math.min(d, wallDist[c + W + 1] + D2);
      if (x > 0 && y < H - 1) d = Math.min(d, wallDist[c + W - 1] + D2);
      wallDist[c] = d;
    }
  const wdx = new Float32Array(N);
  const wdy = new Float32Array(N);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const c = y * W + x;
      if (!walk[c]) continue;
      const gx = wallDist[c + 1] - wallDist[c - 1];
      const gy = wallDist[c + W] - wallDist[c - W];
      const m = Math.sqrt((gx) * (gx) + (gy) * (gy));
      if (m > 1e-6) {
        wdx[c] = gx / m;
        wdy[c] = gy / m;
      }
    }
  return { kind, walk, speed, zone, dArea, dAreaBlur, dAreaBlur2, invA1, invA2, dZone, wallDist, wdx, wdy };
}

/* ------------------------------------------------------------------ */
/*  Navigation fields: Dijkstra distance + smoothed descent direction  */
/* ------------------------------------------------------------------ */

export interface Field {
  dist: Float32Array;
  dx: Float32Array;
  dy: Float32Array;
}

const SQ2 = Math.SQRT2;

export function computeField(grid: Grid, targets: readonly Rect[]): Field {
  const N = W * H;
  const { walk, speed } = grid;
  const dist = new Float32Array(N).fill(Infinity);
  // binary heap with lazy deletion
  let cap = N * 4;
  let hc = new Int32Array(cap);
  let hp = new Float32Array(cap);
  let size = 0;
  const push = (c: number, p: number) => {
    if (size >= cap) {
      cap *= 2;
      const nc = new Int32Array(cap);
      nc.set(hc);
      hc = nc;
      const np = new Float32Array(cap);
      np.set(hp);
      hp = np;
    }
    let i = size++;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (hp[par] <= p) break;
      hc[i] = hc[par];
      hp[i] = hp[par];
      i = par;
    }
    hc[i] = c;
    hp[i] = p;
  };
  const pop = (): number => {
    const top = hc[0];
    const lc = hc[--size];
    const lp = hp[size];
    let i = 0;
    for (;;) {
      let ch = 2 * i + 1;
      if (ch >= size) break;
      if (ch + 1 < size && hp[ch + 1] < hp[ch]) ch++;
      if (hp[ch] >= lp) break;
      hc[i] = hc[ch];
      hp[i] = hp[ch];
      i = ch;
    }
    hc[i] = lc;
    hp[i] = lp;
    return top;
  };
  for (const [x0, y0, x1, y1] of targets)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const c = y * W + x;
        if (walk[c] && dist[c] !== 0) {
          dist[c] = 0;
          push(c, 0);
        }
      }
  while (size > 0) {
    const pc = hp[0];
    const c = pop();
    if (pc > dist[c]) continue;
    const cx = c % W;
    const cy = (c / W) | 0;
    for (let oy = -1; oy <= 1; oy++) {
      const ny = cy + oy;
      if (ny < 0 || ny >= H) continue;
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = cx + ox;
        if (nx < 0 || nx >= W) continue;
        const n = ny * W + nx;
        if (!walk[n]) continue;
        if (ox && oy && (!walk[cy * W + nx] || !walk[ny * W + cx])) continue; // no corner cutting
        const clear = grid.wallDist[n];
        const pen = clear < 2.5 ? 1 + 0.9 * (2.5 - clear) / 2.5 : 1; // keep paths off walls/corners
        const step = ((ox && oy ? SQ2 : 1) * pen) / (0.5 * (speed[c] + speed[n]));
        const nd = dist[c] + step;
        if (nd < dist[n]) {
          dist[n] = nd;
          push(n, nd);
        }
      }
    }
  }
  // descent direction by finite differences
  const dx = new Float32Array(N);
  const dy = new Float32Array(N);
  const ok = (c: number) => walk[c] === 1 && dist[c] < Infinity;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = y * W + x;
      if (!ok(c) || dist[c] === 0) continue;
      const d0 = dist[c];
      const hasL = x > 0 && ok(c - 1);
      const hasR = x < W - 1 && ok(c + 1);
      const hasU = y > 0 && ok(c - W);
      const hasD = y < H - 1 && ok(c + W);
      let gx = 0;
      let gy = 0;
      if (hasL && hasR) gx = (dist[c - 1] - dist[c + 1]) * 0.5;
      else if (hasL) gx = dist[c - 1] - d0;
      else if (hasR) gx = d0 - dist[c + 1];
      if (hasU && hasD) gy = (dist[c - W] - dist[c + W]) * 0.5;
      else if (hasU) gy = dist[c - W] - d0;
      else if (hasD) gy = d0 - dist[c + W];
      // never point into a wall
      if (gx < 0 && !hasL) gx = 0;
      if (gx > 0 && !hasR) gx = 0;
      if (gy < 0 && !hasU) gy = 0;
      if (gy > 0 && !hasD) gy = 0;
      const m = Math.sqrt((gx) * (gx) + (gy) * (gy));
      if (m > 1e-6) {
        dx[c] = gx / m;
        dy[c] = gy / m;
      }
    }
  // smoothing passes (walkable neighbours only)
  const sx = new Float32Array(N);
  const sy = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const c = y * W + x;
        if (!ok(c) || dist[c] === 0) {
          sx[c] = dx[c];
          sy[c] = dy[c];
          continue;
        }
        let ax = 0;
        let ay = 0;
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            const n = c + oy * W + ox;
            if (!ok(n)) continue;
            const wgt = ox === 0 && oy === 0 ? 2 : 1;
            ax += dx[n] * wgt;
            ay += dy[n] * wgt;
          }
        const m = Math.sqrt((ax) * (ax) + (ay) * (ay));
        sx[c] = m > 1e-6 ? ax / m : dx[c];
        sy[c] = m > 1e-6 ? ay / m : dy[c];
      }
    dx.set(sx);
    dy.set(sy);
  }
  return { dist, dx, dy };
}

export interface FieldSet {
  variant: Variant;
  grid: Grid;
  seg: Field[]; // per bathing segment
  exit: Field[]; // per exit (E3 unreachable when closed)
}

const cache = new Map<string, FieldSet>();

/** Fields are pure functions of the variant, so they are cached per thread. */
export function getFieldSet(v: Variant): FieldSet {
  const key = variantKey(v);
  let fs = cache.get(key);
  if (!fs) {
    const grid = buildGrid(v);
    fs = {
      variant: { ...v },
      grid,
      seg: SEGMENTS.map((r) => computeField(grid, [r])),
      exit: EXITS.map((e) => computeField(grid, [e.rect])),
    };
    cache.set(key, fs);
  }
  return fs;
}

export function zoneArea(zi: number, grid: Grid): number {
  let a = 0;
  for (let i = 0; i < grid.zone.length; i++) if (grid.zone[i] === zi) a++;
  return a;
}
