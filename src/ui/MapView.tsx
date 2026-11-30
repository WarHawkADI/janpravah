import { useEffect, useRef } from 'react';
import type { Controller } from '../app/controller';
import { drawScene } from './render';
import { W, H, ZONES } from '../engine/world';
import { fmtClock } from '../engine/sim';

/** Registry so video mode can force a synchronous redraw before each screenshot. */
export const redrawers = new Set<() => void>();

function fit(canvas: HTMLCanvasElement) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.max(10, Math.round(r.width * dpr));
  const ch = Math.max(10, Math.round(r.height * dpr));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  return { cw, ch, dpr };
}

function useDrawLoop(c: Controller, draw: () => void) {
  useEffect(() => {
    let raf = 0;
    redrawers.add(draw);
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    if (!c.video) raf = requestAnimationFrame(loop);
    else draw();
    return () => {
      cancelAnimationFrame(raf);
      redrawers.delete(draw);
    };
  }, [c, draw]);
}

export function MapView({ c }: { c: Controller }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<() => void>(() => {});
  drawRef.current = () => {
    const cv = ref.current;
    if (!cv) return;
    const { cw, ch, dpr } = fit(cv);
    const ctx = cv.getContext('2d')!;
    const pad = 14 * dpr;
    const s = Math.min((cw - 2 * pad) / W, (ch - 2 * pad) / H);
    const ox = Math.round(cw - pad - W * s);
    const oy = Math.round((ch - H * s) / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.translate(ox, oy);
    const alert = c.alert;
    const cd = c.countdown();
    const label =
      alert && cd !== null
        ? `PREDICTED CRUSH · ${ZONES[alert.zone].name.toUpperCase()} · ${fmtClock(c.sim.clock + cd, false)} (T−${Math.floor(cd / 60)}:${String(Math.floor(cd % 60)).padStart(2, '0')})`
        : null;
    drawScene(ctx, c.sim, {
      s,
      time: c.presTime,
      hotspot: c.showHotspot && alert ? c.forecast?.hotspot ?? null : null,
      hotspotLabel: label,
      focusZone: c.focusZone,
      labels: true,
    });
  };
  const stable = useRef(() => drawRef.current());
  useDrawLoop(c, stable.current);
  return <canvas ref={ref} className="main" aria-label="Live digital twin map of the Ram Ghat sector" />;
}

export function ShadowPip({ c }: { c: Controller }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<() => void>(() => {});
  drawRef.current = () => {
    const pip = ref.current;
    if (!pip || !c.shadow) return;
    const f = fit(pip);
    const px = pip.getContext('2d')!;
    const ps = Math.min(f.cw / W, f.ch / H);
    px.setTransform(1, 0, 0, 1, 0, 0);
    px.clearRect(0, 0, f.cw, f.ch);
    px.translate((f.cw - W * ps) / 2, (f.ch - H * ps) / 2);
    drawScene(px, c.shadow, { s: ps, time: c.presTime, compact: true });
  };
  const stable = useRef(() => drawRef.current());
  useDrawLoop(c, stable.current);
  const shadowPeak = c.shadowStats ? Math.max(...c.shadowStats.filter((_, i) => ZONES[i].kind !== 'pen').map((z) => z.peak)) : 0;
  return (
    <div className={`pip ${c.highlight === 'shadow' || c.highlight === 'compare' ? 'hl' : ''}`}>
      <canvas ref={ref} />
      <div className="tag">SHADOW TWIN · NO ACTION</div>
      <div className="peak" style={{ color: shadowPeak >= 5 ? '#ff6b84' : shadowPeak >= 4 ? '#fb923c' : '#facc15' }}>
        peak {shadowPeak.toFixed(1)} p/m²
      </div>
    </div>
  );
}
