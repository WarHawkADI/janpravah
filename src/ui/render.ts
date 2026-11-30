import {
  W,
  H,
  DW,
  DH,
  DC,
  KIND,
  PENS,
  PEN_NAMES,
  GATE_POS,
  GATE_SHORT,
  GHATS,
  GHAT_NAMES,
  EXITS,
  E3_GATE,
  E3_LANE,
  VIP_BLOCK,
  ZONES,
  ZONE_INDEX,
  getFieldSet,
  type Variant,
} from '../engine/world';
import { PHASE, type Sim } from '../engine/sim';
import { Rng } from '../engine/rng';

export const COLORS = {
  bg: '#070B14',
  block: '#0B111E',
  road: '#151E31',
  pen: '#1B1810',
  steps: '#172034',
  lane: '#131B2C',
  water0: '#08223D',
  water1: '#0B3157',
  label: 'rgba(203, 213, 230, 0.55)',
  safe: '#34D399',
  dense: '#FACC15',
  high: '#FB923C',
  crit: '#F43F5E',
  saffron: '#FF9F1C',
};
export const BAND_COLORS = [COLORS.safe, COLORS.dense, COLORS.high, COLORS.crit];

/* density colour ramp → 256-entry RGBA lookup (0..8 p/m²) */
const STOPS: [number, number, number, number, number][] = [
  [0.0, 0, 0, 0, 0],
  [0.6, 30, 80, 150, 0],
  [1.4, 40, 120, 210, 0.32],
  [2.4, 45, 200, 190, 0.42],
  [3.4, 240, 205, 40, 0.55],
  [4.3, 251, 146, 60, 0.7],
  [5.2, 244, 63, 94, 0.82],
  [6.5, 225, 40, 160, 0.9],
  [8.0, 255, 190, 240, 0.95],
];
export const RAMP = (() => {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const v = (i / 255) * 8;
    let k = 0;
    while (k < STOPS.length - 2 && v > STOPS[k + 1][0]) k++;
    const a = STOPS[k];
    const b = STOPS[k + 1];
    const t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
    lut[i * 4] = a[1] + (b[1] - a[1]) * t;
    lut[i * 4 + 1] = a[2] + (b[2] - a[2]) * t;
    lut[i * 4 + 2] = a[3] + (b[3] - a[3]) * t;
    lut[i * 4 + 3] = (a[4] + (b[4] - a[4]) * t) * 255;
  }
  return lut;
})();

const mk = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

const staticCache = new Map<string, HTMLCanvasElement>();

/** Pre-render the city/ghat/river base map at a given pixel scale. */
export function staticLayer(v: Variant, s: number, compact: boolean): HTMLCanvasElement {
  const key = `${v.e3Open}|${v.vipBlock}|${s.toFixed(3)}|${compact}`;
  const hit = staticCache.get(key);
  if (hit) return hit;
  const g = getFieldSet(v).grid;
  const c = mk(W * s, H * s);
  const x = c.getContext('2d')!;
  x.fillStyle = COLORS.block;
  x.fillRect(0, 0, c.width, c.height);
  // buildings: irregular blocks with gaps (deterministic)
  const rng = new Rng(11);
  for (let by = 0; by < H; by += 7) {
    for (let bx = 0; bx < W; bx += 7) {
      let blocked = true;
      for (let yy = by; yy < Math.min(H, by + 7) && blocked; yy++)
        for (let xx = bx; xx < Math.min(W, bx + 7); xx++) {
          if (g.kind[yy * W + xx] !== KIND.BLOCK) {
            blocked = false;
            break;
          }
        }
      if (!blocked) continue;
      const shade = 16 + Math.floor(rng.next() * 9);
      x.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 18})`;
      const ix = 0.7 + rng.next() * 0.6;
      x.fillRect((bx + ix) * s, (by + ix) * s, (7 - 2 * ix) * s, (7 - 2 * ix) * s);
      if (rng.next() < 0.35) {
        x.fillStyle = `rgba(255, 190, 110, ${0.05 + rng.next() * 0.06})`;
        x.fillRect((bx + 2.5) * s, (by + 2.5) * s, 1.2 * s, 1.2 * s);
      }
    }
  }
  // walkable surfaces
  for (let yy = 0; yy < H; yy++)
    for (let xx = 0; xx < W; xx++) {
      const k = g.kind[yy * W + xx];
      if (k === KIND.BLOCK) continue;
      x.fillStyle =
        k === KIND.ROAD ? COLORS.road : k === KIND.PEN ? COLORS.pen : k === KIND.STEPS ? COLORS.steps : k === KIND.LANE ? COLORS.lane : COLORS.water0;
      x.fillRect(xx * s, yy * s, s + 0.6, s + 0.6);
    }
  // river
  const grd = x.createLinearGradient(0, 158 * s, 0, H * s);
  grd.addColorStop(0, '#0D3A63');
  grd.addColorStop(1, COLORS.water0);
  x.fillStyle = grd;
  x.fillRect(0, 158 * s, W * s, (H - 158) * s);
  x.strokeStyle = 'rgba(120, 190, 255, 0.10)';
  x.lineWidth = Math.max(1, s * 0.25);
  for (let i = 0; i < 60; i++) {
    const rx = rng.next() * W;
    const ry = 161 + rng.next() * 17;
    const len = 6 + rng.next() * 14;
    x.beginPath();
    x.moveTo(rx * s, ry * s);
    x.quadraticCurveTo((rx + len / 2) * s, (ry - 0.6) * s, (rx + len) * s, ry * s);
    x.stroke();
  }
  // ghat steps lines
  x.strokeStyle = 'rgba(148, 163, 200, 0.10)';
  x.lineWidth = Math.max(1, s * 0.18);
  for (const gh of GHATS) {
    for (let yy = gh[1] + 1.5; yy < gh[3]; yy += 1.5) {
      x.beginPath();
      x.moveTo(gh[0] * s, yy * s);
      x.lineTo(gh[2] * s, yy * s);
      x.stroke();
    }
  }
  // water edge glow
  x.fillStyle = 'rgba(94, 234, 212, 0.10)';
  x.fillRect(0, 157 * s, W * s, 1.2 * s);
  // pens: dashed outline
  x.setLineDash([s * 1.5, s * 1.2]);
  x.strokeStyle = 'rgba(255, 159, 28, 0.35)';
  x.lineWidth = Math.max(1, s * 0.3);
  PENS.forEach((p) => x.strokeRect(p[0] * s, p[1] * s, (p[2] - p[0]) * s, (p[3] - p[1]) * s));
  x.setLineDash([]);
  // E3 lane hatch when closed
  if (!v.e3Open) {
    x.fillStyle = 'rgba(7, 11, 20, 0.55)';
    x.fillRect(E3_LANE[0] * s, E3_LANE[1] * s, (E3_LANE[2] - E3_LANE[0]) * s, (E3_LANE[3] - E3_LANE[1]) * s);
  }
  if (!compact) {
    const fs = (px: number) => `${Math.max(9, px)}px "Space Grotesk", Inter, sans-serif`;
    x.textBaseline = 'middle';
    x.textAlign = 'center';
    // river label
    x.font = `600 ${fs(s * 4.2)}`;
    x.fillStyle = 'rgba(147, 197, 253, 0.42)';
    x.save();
    x.letterSpacing = `${s * 2}px`;
    x.fillText('SHIPRA  RIVER', 150 * s, 170 * s);
    x.restore();
    // ghats
    x.font = `600 ${fs(s * 3)}`;
    x.fillStyle = 'rgba(226, 232, 240, 0.55)';
    GHATS.forEach((gh, i) => x.fillText(GHAT_NAMES[i].toUpperCase(), ((gh[0] + gh[2]) / 2) * s, 140 * s));
    // pens
    x.font = `500 ${fs(s * 2.6)}`;
    x.fillStyle = 'rgba(255, 190, 110, 0.6)';
    PENS.forEach((p, i) => x.fillText(PEN_NAMES[i].replace('Holding Pen ', 'HOLDING  ') , ((p[0] + p[2]) / 2) * s, (p[1] + 3.2) * s));
    // roads (vertical labels)
    const vlabel = (txt: string, cx: number, cy: number) => {
      x.save();
      x.translate(cx * s, cy * s);
      x.rotate(-Math.PI / 2);
      x.fillText(txt, 0, 0);
      x.restore();
    };
    x.font = `500 ${fs(s * 2.4)}`;
    x.fillStyle = COLORS.label;
    vlabel('MAHAKAL MARG', 244, 66);
    vlabel('HARSIDDHI MARG', 149, 44);
    vlabel('WEST APPROACH', 47, 66);
    vlabel('BAZAAR LANE · 8 m', 149, 86);
    vlabel(v.e3Open ? 'RETURN LANE E3 · OPEN' : 'RETURN LANE E3 · STANDBY', 195, 58);
    vlabel('EXIT LANE E4 · ONE-WAY', 93, 58);
    x.font = `500 ${fs(s * 2.4)}`;
    x.fillText('RIVERSIDE PROMENADE', 116 * s, 126 * s);
    // exits
    x.font = `600 ${fs(s * 2.6)}`;
    x.fillStyle = 'rgba(167, 243, 208, 0.7)';
    x.textAlign = 'left';
    x.fillText('← E2', 2 * s, 114.5 * s);
    x.textAlign = 'right';
    x.fillText('E1 →', (W - 2) * s, 114.5 * s);
    x.textAlign = 'center';
    if (v.e3Open) x.fillText('↑ E3', 195 * s, 4.2 * s);
    x.fillText('↑ E4', 93 * s, 4.2 * s);
  }
  // keep cache small
  if (staticCache.size > 24) staticCache.clear();
  staticCache.set(key, c);
  return c;
}

const heatCanvas = typeof document !== 'undefined' ? mk(DW, DH) : (null as unknown as HTMLCanvasElement);
const heatCtx = heatCanvas ? heatCanvas.getContext('2d')! : (null as unknown as CanvasRenderingContext2D);
const heatImg = heatCtx ? heatCtx.createImageData(DW, DH) : (null as unknown as ImageData);

function drawHeat(ctx: CanvasRenderingContext2D, field: Float32Array, s: number) {
  const d = heatImg.data;
  for (let k = 0; k < DW * DH; k++) {
    const v = field[k];
    const i = Math.min(255, Math.max(0, Math.round((v / 8) * 255))) * 4;
    d[k * 4] = RAMP[i];
    d[k * 4 + 1] = RAMP[i + 1];
    d[k * 4 + 2] = RAMP[i + 2];
    d[k * 4 + 3] = RAMP[i + 3];
  }
  heatCtx.putImageData(heatImg, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(heatCanvas, 0, 0, DW, DH, 0, 0, W * s, H * s);
  ctx.restore();
}

export interface DrawOpts {
  s: number;
  time: number; // presentation seconds (animation)
  compact?: boolean;
  hotspot?: Float32Array | null;
  hotspotLabel?: string | null;
  focusZone?: number | null;
  labels?: boolean;
}

const DOT = ['', '#FBBF24', '#DDE7F7', '#67E8F9', '#8EA0B8'];

export function drawScene(ctx: CanvasRenderingContext2D, sim: Sim, o: DrawOpts) {
  const s = o.s;
  ctx.drawImage(staticLayer(sim.variant, s, !!o.compact), 0, 0);
  drawHeat(ctx, sim.rho, s);
  // VIP barricade
  if (sim.variant.vipBlock) {
    const [x0, y0, x1, y1] = VIP_BLOCK;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 * s, y0 * s, (x1 - x0) * s, (y1 - y0) * s);
    ctx.clip();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
    ctx.fillRect(x0 * s, y0 * s, (x1 - x0) * s, (y1 - y0) * s);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
    ctx.lineWidth = Math.max(1, s * 0.5);
    for (let k = -20; k < 40; k += 3) {
      ctx.beginPath();
      ctx.moveTo((x0 + k) * s, y1 * s);
      ctx.lineTo((x0 + k + 12) * s, y0 * s);
      ctx.stroke();
    }
    ctx.restore();
    if (!o.compact) {
      ctx.fillStyle = '#FDA4AF';
      ctx.font = `600 ${Math.max(9, s * 2.4)}px "Space Grotesk", Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('PROCESSION BARRICADE', ((x0 + x1) / 2) * s, (y0 + 4) * s);
    }
  }
  // pilgrims, batched by colour
  const r = Math.max(1.2, s * 0.42);
  for (let p = 1; p <= 4; p++) {
    ctx.fillStyle = DOT[p];
    ctx.globalAlpha = p === PHASE.OUT ? 0.75 : 0.92;
    ctx.beginPath();
    for (let i = 0; i < sim.n; i++) {
      if (sim.phase[i] !== p) continue;
      ctx.rect(sim.x[i] * s - r / 2, sim.y[i] * s - r / 2, r, r);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // E3 barrier
  {
    const [x0, y0, x1, y1] = E3_GATE;
    if (!sim.variant.e3Open) {
      ctx.fillStyle = '#F43F5E';
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = k % 2 ? '#F8FAFC' : '#F43F5E';
        ctx.fillRect((x0 + k * 2) * s, (y0 + 2) * s, 2 * s, 1.6 * s);
      }
    } else if (!o.compact) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
      ctx.lineWidth = Math.max(1.5, s * 0.5);
      const off = (o.time * 6) % 8;
      for (let yy = 100 - off; yy > 6; yy -= 8) {
        ctx.beginPath();
        ctx.moveTo((x0 + 2) * s, (yy + 2) * s);
        ctx.lineTo(((x0 + x1) / 2) * s, yy * s);
        ctx.lineTo((x1 - 2) * s, (yy + 2) * s);
        ctx.stroke();
      }
    }
    void y1;
  }
  // diversion arrows
  if (sim.controls.divert > 0 && !o.compact) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 159, 28, 0.9)';
    ctx.lineWidth = Math.max(1.5, s * 0.55);
    ctx.setLineDash([s * 2, s * 1.6]);
    ctx.lineDashOffset = -o.time * s * 6;
    const arrow = (x0: number, x1: number) => {
      ctx.beginPath();
      ctx.moveTo(x0 * s, 13 * s);
      ctx.quadraticCurveTo(((x0 + x1) / 2) * s, 2 * s, x1 * s, 13 * s);
      ctx.stroke();
      // arrow head
      const dir = Math.sign(x1 - x0);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo((x1 - dir * 2.4) * s, 10.6 * s);
      ctx.lineTo(x1 * s, 13 * s);
      ctx.lineTo((x1 - dir * 2.8) * s, 14.4 * s);
      ctx.stroke();
      ctx.setLineDash([s * 2, s * 1.6]);
    };
    arrow(176, 226);
    arrow(110, 66);
    ctx.restore();
    const label = `${Math.round(sim.controls.divert * 100)}% REROUTED UPSTREAM`;
    ctx.font = `700 ${Math.max(9, s * 2.3)}px "Space Grotesk", Inter, sans-serif`;
    const tw = ctx.measureText(label).width + 3 * s;
    ctx.fillStyle = 'rgba(7, 11, 20, 0.85)';
    roundRect(ctx, 143 * s - tw / 2, 8.2 * s, tw, 4.4 * s, 2.2 * s);
    ctx.fill();
    ctx.fillStyle = '#FFB547';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 143 * s, 10.5 * s);
  }
  // gates
  if (!o.compact) {
    GATE_POS.forEach(([gx, gy], g) => {
      const metered = Number.isFinite(sim.controls.meter[g]);
      const held = sim.heldCount(g);
      const col = metered ? '#FFB547' : COLORS.safe;
      const cx = gx * s;
      const cy = gy * s;
      const w = 12 * s;
      const h = 4.2 * s;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.85)';
      roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, s * 0.35);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = `700 ${Math.max(9, s * 2.4)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(metered ? `${GATE_SHORT[g]} ${Math.round(sim.controls.meter[g])}/m` : `${GATE_SHORT[g]} OPEN`, cx, cy + 0.2 * s);
      if (held > 0) {
        ctx.fillStyle = '#FFB547';
        ctx.font = `600 ${Math.max(9, s * 2.2)}px "JetBrains Mono", monospace`;
        ctx.fillText(`${Math.round(held).toLocaleString('en-IN')} waiting`, cx, cy - 4.4 * s);
      }
    });
  }
  // forecast hotspot (predicted crush cells)
  if (o.hotspot && !o.compact) {
    const pulse = 0.55 + 0.45 * Math.sin(o.time * 4);
    ctx.save();
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.5 + 0.4 * pulse})`;
    ctx.fillStyle = `rgba(244, 63, 94, ${0.10 + 0.12 * pulse})`;
    ctx.lineWidth = Math.max(1, s * 0.25);
    let sx = 0;
    let sy = 0;
    let n = 0;
    let minY = 1e9;
    for (let j = 0; j < DH; j++)
      for (let i = 0; i < DW; i++) {
        if (o.hotspot[j * DW + i] < 4.5) continue; // approaching-crush band (ensemble mean of member maxima)
        ctx.fillRect(i * DC * s, j * DC * s, DC * s, DC * s);
        ctx.strokeRect(i * DC * s + 0.5, j * DC * s + 0.5, DC * s - 1, DC * s - 1);
        sx += i;
        sy += j;
        n++;
        minY = Math.min(minY, j);
      }
    ctx.restore();
    if (n > 0 && o.hotspotLabel) {
      const cx = (sx / n) * DC * s + DC * s;
      const cy = minY * DC * s;
      const label = o.hotspotLabel;
      ctx.font = `700 ${Math.max(10, s * 2.6)}px "Space Grotesk", Inter, sans-serif`;
      const tw = ctx.measureText(label).width + 3 * s;
      const bx = Math.min(W * s - tw - 4, cx + 6 * s);
      const by = Math.max(4, cy - 2 * s);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
      ctx.lineWidth = Math.max(1, s * 0.3);
      ctx.beginPath();
      ctx.moveTo(cx, cy + 2 * s);
      ctx.lineTo(bx, by + 2.6 * s);
      ctx.stroke();
      ctx.fillStyle = 'rgba(40, 6, 16, 0.92)';
      roundRect(ctx, bx, by, tw, 5.2 * s, 1.2 * s);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FECDD3';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + 1.5 * s, by + 2.7 * s);
    }
  }
  // live density chips on key zones
  if (o.labels && !o.compact) {
    const zs = sim.zoneStats();
    const spots: [string, number, number][] = [
      ['harsiddhi', 164, 46],
      ['bazaar', 160, 85],
      ['ramghat', 151, 150],
      ['narsingh', 253, 150],
      ['westghat', 48, 150],
      ['mahakal', 258, 88],
      ['promenade', 213, 126],
    ];
    ctx.textBaseline = 'middle';
    for (const [id, px, py] of spots) {
      const z = ZONE_INDEX[id];
      const v = zs[z].peak;
      const band = v >= 5 ? 3 : v >= 4 ? 2 : v >= 2.5 ? 1 : 0;
      const txt = `${v.toFixed(1)}`;
      ctx.font = `700 ${Math.max(9, s * 2.4)}px "JetBrains Mono", monospace`;
      const tw = ctx.measureText(txt).width + 2.4 * s;
      const focus = o.focusZone === z;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
      roundRect(ctx, px * s - tw / 2, py * s - 2.1 * s, tw, 4.2 * s, 2.1 * s);
      ctx.fill();
      ctx.strokeStyle = BAND_COLORS[band];
      ctx.lineWidth = focus ? Math.max(1.5, s * 0.5) : Math.max(1, s * 0.25);
      ctx.stroke();
      ctx.fillStyle = BAND_COLORS[band];
      ctx.textAlign = 'center';
      ctx.fillText(txt, px * s, py * s + 0.1 * s);
    }
    void ZONES;
  }
  // exits markers (both modes)
  ctx.fillStyle = 'rgba(52, 211, 153, 0.75)';
  for (const e of EXITS) {
    if (e.name.startsWith('E3') && !sim.variant.e3Open) continue;
    const [x0, y0, x1, y1] = e.rect;
    ctx.fillRect(x0 * s, y0 * s, Math.max(2, (x1 - x0) * s), Math.max(2, (y1 - y0) * s));
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
