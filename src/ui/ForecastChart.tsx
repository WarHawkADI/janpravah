import { useLayoutEffect, useRef, useState } from 'react';
import type { Controller } from '../app/controller';
import { ZONES } from '../engine/world';
import { fmtClock } from '../engine/sim';

const Y_MAX = 8;
const PAST = 600; // seconds of history shown

/**
 * Forecast fan chart for one zone: observed peak density (solid), ensemble median (dashed)
 * with the P10–P90 band, safety thresholds, and — once a plan is executed — the shadow
 * twin's no-action trajectory for comparison.
 */
export function ForecastChart({ c }: { c: Controller }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 190 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const z = c.focusZone;
  const f = c.forecast;
  const now = c.sim.t;
  const horizon = f ? f.times[f.times.length - 1] : 900;
  const { w, h } = size;
  const ml = 34;
  const mr = 12;
  const mt = 8;
  const mb = 22;
  const iw = Math.max(10, w - ml - mr);
  const ih = Math.max(10, h - mt - mb);
  const X = (dt: number) => ml + ((dt + PAST) / (PAST + horizon)) * iw;
  const Y = (v: number) => mt + ih - (Math.min(Y_MAX, Math.max(0, v)) / Y_MAX) * ih;

  const hist = c.sim.history(z, PAST + 5).map(([t, v]) => [t - now, v] as const);
  const histPath = hist.map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join('');

  let band = '';
  let med = '';
  let fc0 = 0;
  if (f) {
    const zf = f.zones[z];
    fc0 = f.t0 - now; // forecast start relative to now (≤ 0)
    const pts = f.times.map((tt, i) => [fc0 + tt, zf.p10[i], zf.median[i], zf.p90[i]] as const).filter(([t]) => t > -PAST);
    if (pts.length) {
      band =
        pts.map(([t, , , hi], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(hi).toFixed(1)}`).join('') +
        pts
          .slice()
          .reverse()
          .map(([t, lo]) => `L${X(t).toFixed(1)},${Y(lo).toFixed(1)}`)
          .join('') +
        'Z';
      med = pts.map(([t, , m], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(m).toFixed(1)}`).join('');
    }
  }
  const shadowHist = c.shadow ? c.shadow.history(z, PAST + 5).map(([t, v]) => [t - now, v] as const) : [];
  const shadowPath = shadowHist
    .filter(([t]) => t >= c.forkClock - c.sim.scenario.clock0 - now)
    .map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`)
    .join('');

  const alert = c.alert && c.alert.zone === z ? c.alert : null;
  const ticks = [-600, -300, 0, 300, 600, 900].filter((t) => t <= horizon);
  return (
    <div className="chartWrap" ref={box}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Peak density forecast for ${ZONES[z].name}`}>
        <defs>
          <linearGradient id="fcband" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#a78bfa" stopOpacity="0.35" />
            <stop offset="1" stopColor="#a78bfa" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        {/* zones of risk */}
        <rect x={ml} y={Y(Y_MAX)} width={iw} height={Y(5) - Y(Y_MAX)} fill="rgba(244,63,94,0.07)" />
        <rect x={ml} y={Y(5)} width={iw} height={Y(4) - Y(5)} fill="rgba(251,146,60,0.06)" />
        {[0, 2, 4, 6, 8].map((v) => (
          <g key={v}>
            <line x1={ml} x2={ml + iw} y1={Y(v)} y2={Y(v)} stroke="rgba(148,163,196,0.10)" />
            <text x={ml - 7} y={Y(v) + 3.5} fill="#5d6a82" fontSize="10" textAnchor="end" fontFamily="JetBrains Mono">
              {v}
            </text>
          </g>
        ))}
        <line x1={ml} x2={ml + iw} y1={Y(5)} y2={Y(5)} stroke="#f43f5e" strokeDasharray="4 4" strokeOpacity="0.8" />
        <text x={ml + iw - 4} y={Y(5) - 5} fill="#fb7185" fontSize="10" textAnchor="end" fontWeight="700">
          CRUSH RISK ≥ 5 p/m²
        </text>
        <line x1={ml} x2={ml + iw} y1={Y(4)} y2={Y(4)} stroke="#fb923c" strokeDasharray="2 5" strokeOpacity="0.6" />
        {ticks.map((t) => (
          <text key={t} x={X(t)} y={h - 6} fill="#5d6a82" fontSize="10" textAnchor="middle" fontFamily="JetBrains Mono">
            {fmtClock(c.sim.clock + t, false)}
          </text>
        ))}
        {/* now marker */}
        <line x1={X(0)} x2={X(0)} y1={mt} y2={mt + ih} stroke="rgba(231,236,245,0.5)" />
        <text x={X(0) + 4} y={mt + 10} fill="#e7ecf5" fontSize="10" fontWeight="700">
          NOW
        </text>
        <text x={X(horizon * 0.55)} y={mt + 10} fill="#a78bfa" fontSize="10" fontWeight="700" textAnchor="middle">
          {f ? `FORECAST · ${f.members}-member ensemble` : 'FORECAST · warming up'}
        </text>
        {band && <path d={band} fill="url(#fcband)" />}
        {med && <path d={med} fill="none" stroke="#c4b5fd" strokeWidth="2" strokeDasharray="5 4" />}
        {shadowPath && <path d={shadowPath} fill="none" stroke="#f43f5e" strokeWidth="2" strokeOpacity="0.9" />}
        <path d={histPath} fill="none" stroke="#5eead4" strokeWidth="2.4" />
        {alert && (
          <g>
            <circle cx={X(alert.tCritAbs - now)} cy={Y(5)} r="5" fill="#f43f5e" />
            <circle cx={X(alert.tCritAbs - now)} cy={Y(5)} r="10" fill="none" stroke="#f43f5e" strokeOpacity="0.5" />
            <text x={X(alert.tCritAbs - now)} y={Y(5) + 18} fill="#fecdd3" fontSize="11" fontWeight="700" textAnchor="middle">
              critical {fmtClock(c.sim.scenario.clock0 + alert.tCritAbs, false)}
            </text>
          </g>
        )}
        {/* legend */}
        <g transform={`translate(${ml + 8}, ${mt + 6})`} fontSize="10" fill="#8b97ad">
          <line x1="0" x2="14" y1="4" y2="4" stroke="#5eead4" strokeWidth="2.4" />
          <text x="18" y="7.5">live</text>
          <line x1="48" x2="62" y1="4" y2="4" stroke="#c4b5fd" strokeWidth="2" strokeDasharray="4 3" />
          <text x="66" y="7.5">median · P10–P90</text>
          {c.shadow && (
            <>
              <line x1="166" x2="180" y1="4" y2="4" stroke="#f43f5e" strokeWidth="2" />
              <text x="184" y="7.5">shadow twin (no action)</text>
            </>
          )}
        </g>
      </svg>
    </div>
  );
}
