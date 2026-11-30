import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Controller, BANDS, bandOf } from './app/controller';
import { Director } from './app/director';
import { MapView, ShadowPip, redrawers } from './ui/MapView';
import { ForecastChart } from './ui/ForecastChart';
import { BAND_COLORS } from './ui/render';
import { ZONES, ZONE_INDEX, GATE_SHORT } from './engine/world';
import { SCENARIOS } from './engine/scenario';
import { fmtClock, RHO_CRIT } from './engine/sim';
import { LANGS } from './engine/comms';
import type { Action } from './engine/planner';

const params = new URLSearchParams(location.search);
const VIDEO = params.has('video');

export const controller = new Controller();
controller.video = VIDEO;
export const director = new Director(controller);

declare global {
  interface Window {
    __jp: {
      start: () => Promise<void>;
      frame: (dt: number) => Promise<boolean>;
      total: () => number;
      steps: () => { id: string; dur: number }[];
      setDurations: (d: Record<string, number>) => void;
      c: Controller;
    };
  }
}

const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

window.__jp = {
  c: controller,
  start: async () => {
    director.start();
    await director.update(0);
    await controller.settle();
    redrawers.forEach((d) => d());
    await nextPaint();
  },
  frame: async (dt: number) => {
    await director.update(dt);
    controller.emit();
    await nextPaint();
    redrawers.forEach((d) => d());
    return director.running;
  },
  total: () => director.total,
  steps: () => director.steps.map((s) => ({ id: s.id, dur: s.dur })),
  setDurations: (d) => {
    for (const s of director.steps) if (d[s.id]) s.dur = d[s.id];
  },
};

function useCtl() {
  useSyncExternalStore(controller.subscribe, controller.getVersion);
  return controller;
}

const fmtInt = (v: number) => Math.round(v).toLocaleString('en-IN');
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const LOG_COL: Record<string, string> = {
  info: '#8b97ad',
  warn: '#fb923c',
  crit: '#f43f5e',
  ok: '#34d399',
  ai: '#a78bfa',
  op: '#ff9f1c',
  shadow: '#fb7185',
};

/* ------------------------------------------------------------------ */

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="bm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb547" />
          <stop offset="1" stopColor="#ff7a00" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#140d02" stroke="url(#bm)" strokeWidth="1.5" />
      <path d="M8 26c5-6 9-6 12 0s8 6 12 0" fill="none" stroke="#5eead4" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M8 18c5-6 9-6 12 0s8 6 12 0" fill="none" stroke="url(#bm)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="20" cy="10" r="2.2" fill="#ffb547" />
    </svg>
  );
}

function TopBar({ c, onGuided }: { c: Controller; onGuided: () => void }) {
  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark />
        <div>
          <div className="brand-name">
            JanPravah<span className="hi">जनप्रवाह</span>
          </div>
          <div className="brand-sub">Predictive crowd-safety twin · Simhastha 2028 · Ram Ghat sector, Ujjain</div>
        </div>
      </div>
      <div className="spacer" />
      {!c.video && (
        <>
          <select
            className="select"
            value={c.scenarioId}
            onChange={(e) => {
              director.stop();
              c.reset(e.target.value);
            }}
            aria-label="Scenario"
          >
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                Scenario: {s.name}
              </option>
            ))}
          </select>
          <div className="seg" role="group" aria-label="Playback speed">
            <button className={!c.playing ? 'on' : ''} onClick={() => ((c.playing = !c.playing), c.emit())} aria-label={c.playing ? 'Pause' : 'Play'}>
              {c.playing ? '❚❚' : '▶'}
            </button>
            {[2, 8, 20, 40].map((v) => (
              <button key={v} className={c.playing && c.speed === v ? 'on' : ''} onClick={() => ((c.speed = v), (c.playing = true), c.emit())}>
                {v}×
              </button>
            ))}
          </div>
          <button className={`toggle ${c.autopilot ? 'on' : ''}`} onClick={() => ((c.autopilot = !c.autopilot), c.emit())}>
            <span className="sw" /> Autopilot
          </button>
          <button className="btn primary" onClick={onGuided}>
            {director.running ? '■ Stop demo' : '▶ Guided demo'}
          </button>
        </>
      )}
      {c.video && c.autopilot && (
        <span className="pill pulse" style={{ color: '#a78bfa' }}>
          <span className="d" /> AUTOPILOT · RE-PLANNING LIVE
        </span>
      )}
      <div className="clock">
        <span className="t">{fmtClock(c.sim.clock)}</span>
        <span className="d">IST · {c.sim.scenario.name}</span>
      </div>
    </header>
  );
}

function StatusCard({ c }: { c: Controller }) {
  const cd = c.countdown();
  const a = c.alert;
  const peakNow = Math.max(...c.stats.filter((_, i) => ZONES[i].kind !== 'pen').map((s) => s.peak));
  const hl = c.highlight === 'status' ? 'hl' : '';
  if (a && cd !== null) {
    const nowZ = c.stats[a.zone]?.peak ?? 0;
    return (
      <div className={`panel status crit ${hl}`}>
        <div className="row">
          <span className="lbl">Forecast · crush risk</span>
          <span className="pill pulse" style={{ color: '#ff6b84' }}>
            <span className="d" /> P = {Math.round(a.prob * 100)}%
          </span>
        </div>
        <div className="big">{cd <= 0 ? 'NOW' : `T−${mmss(cd)}`}</div>
        <div className="sub">
          <b>{ZONES[a.zone].name}</b> forecast to pass <b>{RHO_CRIT} p/m²</b> at <b>{fmtClock(c.sim.scenario.clock0 + a.tCritAbs, false)}</b>
          {' '}— right now it reads <b style={{ color: BAND_COLORS[bandOf(nowZ)] }}>{nowZ.toFixed(1)} p/m²</b>.
        </div>
        <div className="miniStats">
          <div>
            <div className="v">{a.peak.toFixed(1)}</div>
            <div className="l">forecast peak p/m²</div>
          </div>
          <div>
            <div className="v">{c.forecast?.members ?? 0}×</div>
            <div className="l">ensemble futures</div>
          </div>
          <div>
            <div className="v">{c.forecast ? (c.forecast.computeMs / 1000).toFixed(1) + 's' : '–'}</div>
            <div className="l">compute</div>
          </div>
        </div>
      </div>
    );
  }
  const watch = peakNow >= 4;
  return (
    <div className={`panel status ${watch ? 'watch' : 'ok'} ${hl}`}>
      <div className="row">
        <span className="lbl">Forecast · next 15 min</span>
        <span className="pill" style={{ color: watch ? '#fb923c' : '#34d399' }}>
          <span className="d" /> {c.forecastBusy ? 'UPDATING' : 'LIVE'}
        </span>
      </div>
      <div className="big">{watch ? 'Watch' : 'All zones safe'}</div>
      <div className="sub">
        No zone is forecast to reach {RHO_CRIT} p/m² within 15 minutes. Peak now <b>{peakNow.toFixed(1)} p/m²</b>.
        {c.executed && (
          <>
            {' '}
            Plan active since <b>{fmtClock(c.executed.clock, false)}</b>.
          </>
        )}
      </div>
      <div className="miniStats">
        <div>
          <div className="v">{fmtInt(c.sim.population())}</div>
          <div className="l">pilgrims in sector</div>
        </div>
        <div>
          <div className="v">{c.forecast?.members ?? 0}×</div>
          <div className="l">ensemble futures</div>
        </div>
        <div>
          <div className="v">{c.forecast ? (c.forecast.computeMs / 1000).toFixed(1) + 's' : '–'}</div>
          <div className="l">compute</div>
        </div>
      </div>
    </div>
  );
}

const SHOW_ZONES = ['harsiddhi', 'bazaar', 'promenade', 'ramghat', 'narsingh', 'westghat', 'mahakal', 'penH2'];

function ZoneTable({ c }: { c: Controller }) {
  const rows = SHOW_ZONES.map((id) => {
    const z = ZONE_INDEX[id];
    const live = c.stats[z]?.peak ?? 0;
    const fz = c.forecast?.zones[z];
    return { id, z, live, fc: fz ? fz.maxMedian : null };
  });
  return (
    <div className={`panel ${c.highlight === 'zones' ? 'hl' : ''}`}>
      <div className="ph">
        <h3>Zones · peak density</h3>
        <span className="meta">persons/m² · ~10 m² average</span>
      </div>
      <div className="pb" style={{ paddingTop: 8 }}>
        <table className="zones">
          <thead>
            <tr>
              <th>Zone</th>
              <th>Live</th>
              <th style={{ textAlign: 'right' }}>Now</th>
              <th style={{ textAlign: 'right' }}>15-min max</th>
              <th style={{ textAlign: 'right' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const b = bandOf(r.live);
              const fb = r.fc !== null ? bandOf(r.fc) : 0;
              const worst = Math.max(b, fb);
              return (
                <tr key={r.id} className={c.focusZone === r.z ? 'focus' : ''} onClick={() => ((c.focusZone = r.z), c.emit())} style={{ cursor: 'pointer' }}>
                  <td className="nm">{ZONES[r.z].name}</td>
                  <td>
                    <div className="bar">
                      <i style={{ width: `${Math.min(100, (r.live / 8) * 100)}%`, background: BAND_COLORS[b] }} />
                      <span className="tick" style={{ left: `${(5 / 8) * 100}%` }} />
                    </div>
                  </td>
                  <td className="num" style={{ color: BAND_COLORS[b] }}>
                    {r.live.toFixed(1)}
                  </td>
                  <td className="num" style={{ color: r.fc !== null ? BAND_COLORS[fb] : '#5d6a82' }}>
                    {r.fc !== null ? r.fc.toFixed(1) : '–'}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <span className="chip" style={{ color: BAND_COLORS[worst], background: `${BAND_COLORS[worst]}1f` }}>
                      {worst > b ? `${BANDS[worst].label} ▲` : BANDS[b].label}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const ICON: Record<Action['lever'], string> = { meter: '⛩', divert: '⤨', e3: '⇡', quick: '♒' };

function PlanCard({ c }: { c: Controller }) {
  const [showAlts, setShowAlts] = useState(false);
  const hl = c.highlight === 'plan' ? 'hl' : '';
  const revealed = c.planRevealed();
  const counting = c.planBusy || (c.plan && !revealed);
  if (counting) {
    const { done, total } = c.planCounter();
    return (
      <div className={`panel plan ${hl}`}>
        <div className="ph">
          <h3>AI prescription · planning</h3>
          <span className="meta">model-predictive control</span>
        </div>
        <div className="pb">
          <div className="head">
            <span className="futures">
              {done}
              <span style={{ fontSize: 16, color: '#8b97ad' }}> / {total} futures</span>
            </span>
            <span className="meta" style={{ color: '#8b97ad' }}>15-min rollouts · {c.pool.size} cores</span>
          </div>
          <div className="futgrid">
            {Array.from({ length: 50 }, (_, i) => (
              <i key={i} style={{ background: i < done ? (i % 7 === 0 ? '#f43f5e' : i % 3 === 0 ? '#fb923c' : '#a78bfa') : undefined }} />
            ))}
          </div>
          <div className="empty" style={{ marginTop: 10 }}>
            Simulating every combination of gate metering (G1, G2), upstream diversion, Return Lane E3 and quick-snan advisories.
          </div>
        </div>
      </div>
    );
  }
  if (c.plan && revealed) {
    const p = c.plan;
    const b = p.best;
    const cur = p.current;
    return (
      <div className={`panel plan ${hl}`}>
        <div className="ph">
          <h3>AI prescription · recommended</h3>
          <span className="meta">
            {p.futures} futures · {(p.computeMs / 1000).toFixed(1)} s
          </span>
        </div>
        <div className="pb">
          <div className="impact">
            <div>
              <div className="v">
                <s>{cur.peak.toFixed(1)}</s> → {b.peak.toFixed(1)}
              </div>
              <div className="l">peak p/m² (15 min)</div>
            </div>
            <div>
              <div className="v">
                <s>{fmtInt(cur.critPM)}</s> → {fmtInt(b.critPM)}
              </div>
              <div className="l">crush person-min</div>
            </div>
            <div>
              <div className="v">{b.heldPM > 1 ? fmtInt(b.heldPM / 15) : '0'}</div>
              <div className="l">avg. held in pens</div>
            </div>
          </div>
          {c.proposed.length ? (
            <div className="actions">
              {c.proposed.map((a) => (
                <div className="action" key={a.id}>
                  <span className="ic">{ICON[a.lever]}</span>
                  <div>
                    <div className="ti">{a.title}</div>
                    <div className="de">{a.detail}</div>
                    <div className="ch">{a.channel}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">Current settings are already the best plan — no change needed.</div>
          )}
          <div className="planBtns" style={{ marginTop: 10 }}>
            <button className="btn primary" onClick={() => c.approve()}>
              ✓ Approve &amp; execute
            </button>
            <button className="btn" onClick={() => setShowAlts((v) => !v)}>
              {showAlts ? 'Hide' : 'Compare'} alternatives
            </button>
            <button className="btn ghost" onClick={() => c.dismissPlan()}>
              Dismiss
            </button>
          </div>
          {showAlts && (
            <table className="alts">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>peak</th>
                  <th>crush pm</th>
                  <th>held pm</th>
                  <th>score</th>
                </tr>
              </thead>
              <tbody>
                {[...p.evals.slice(0, 5), p.current].map((e, i) => (
                  <tr key={e.key + i} style={{ color: i === 0 ? '#ffb547' : e === p.current ? '#fb7185' : undefined }}>
                    <td>
                      {e === p.current
                        ? 'no change'
                        : [
                            Number.isFinite(e.levers.g2) ? `G2@${e.levers.g2}` : '',
                            Number.isFinite(e.levers.g1) ? `G1@${e.levers.g1}` : '',
                            e.levers.divert ? `div${Math.round(e.levers.divert * 100)}%` : '',
                            e.levers.e3 ? 'E3' : '',
                            e.levers.quick ? 'quick' : '',
                          ]
                            .filter(Boolean)
                            .join(' ') || 'all open'}
                    </td>
                    <td>{e.peak.toFixed(1)}</td>
                    <td>{fmtInt(e.critPM)}</td>
                    <td>{fmtInt(e.heldPM)}</td>
                    <td>{fmtInt(e.score)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }
  // idle
  const active = c.executed?.actions ?? [];
  const m = c.sim.controls;
  const levers = [
    Number.isFinite(m.meter[1]) ? `G2 metered ${m.meter[1]}/min` : null,
    Number.isFinite(m.meter[0]) ? `G1 metered ${m.meter[0]}/min` : null,
    m.divert > 0 ? `${Math.round(m.divert * 100)}% diverted upstream` : null,
    m.e3Open ? 'Return Lane E3 open' : null,
    m.quickSnan ? 'Quick-snan advisory' : null,
  ].filter(Boolean);
  return (
    <div className={`panel plan ${hl}`}>
      <div className="ph">
        <h3>AI prescription</h3>
        <span className="meta">{c.autopilot ? 'autopilot · auto-approve' : 'human-in-the-loop'}</span>
      </div>
      <div className="pb">
        {levers.length ? (
          <div className="empty">
            <b style={{ color: '#e7ecf5' }}>Active measures:</b> {levers.join(' · ')}
            {active.length ? <> — approved {fmtClock(c.executed!.clock, false)}</> : null}
          </div>
        ) : (
          <div className="empty">All gates open, no measures active. The planner searches 48 intervention futures when the forecast flags a risk — or on demand.</div>
        )}
        <div className="planBtns" style={{ marginTop: 10 }}>
          <button className="btn primary" onClick={() => c.startPlanAnimation()} disabled={c.planBusy}>
            ⚡ Run planner now
          </button>
          {!c.video && (
            <button
              className="btn"
              onClick={() =>
                c.setControls(
                  { meter: [c.sim.controls.meter[0], Number.isFinite(c.sim.controls.meter[1]) ? Infinity : 400, c.sim.controls.meter[2]] },
                  Number.isFinite(c.sim.controls.meter[1]) ? 'G2 metering lifted' : 'G2 metered at 400/min',
                )
              }
            >
              Toggle G2 meter
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function CommsCard({ c }: { c: Controller }) {
  const msgs = c.messages.length ? c.messages : null;
  if (!msgs) return null;
  const lang = LANGS[c.langIndex] ?? LANGS[0];
  const speak = (txt: string) => {
    try {
      const u = new SpeechSynthesisUtterance(txt);
      u.lang = lang.voice;
      u.rate = 0.95;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      /* speech not available */
    }
  };
  return (
    <div className={`panel ${c.highlight === 'comms' ? 'hl' : ''}`}>
      <div className="ph">
        <h3>Broadcast-ready messages</h3>
        <div className="langs">
          {LANGS.map((l, i) => (
            <button key={l.id} className={i === c.langIndex ? 'on' : ''} onClick={() => ((c.langIndex = i), c.emit())}>
              {l.label}
            </button>
          ))}
        </div>
      </div>
      <div className="pb" style={{ paddingTop: 2 }}>
        {msgs.slice(0, 1).map((m) => (
          <div className="msg" key={m.actionId}>
            <div className="aud">
              <span>{m.audience}</span>
              <span>
                {m.channel}
                {!c.video && (
                  <button className="btn ghost" style={{ padding: '0 6px', marginLeft: 6, fontSize: 11 }} onClick={() => speak(m.text[lang.id])}>
                    ▶ PA
                  </button>
                )}
              </span>
            </div>
            <div className="tx" lang={lang.voice}>
              {m.text[lang.id]}
            </div>
          </div>
        ))}
        {msgs.length > 1 && (
          <div className="empty" style={{ marginTop: 6 }}>
            + {msgs.length - 1} more: {msgs.slice(1).map((m) => m.audience).join(' · ')}
          </div>
        )}
      </div>
    </div>
  );
}

function EventLog({ c }: { c: Controller }) {
  return (
    <div className={`panel ${c.highlight === 'log' ? 'hl' : ''}`}>
      <div className="ph">
        <h3>Decision log</h3>
        <span className="meta">auditable · timestamped</span>
      </div>
      <div className="log">
        {c.log.slice(0, 14).map((e) => (
          <div className="e" key={e.id}>
            <span className="tm">{fmtClock(e.clock)}</span>
            <span className="dot" style={{ background: LOG_COL[e.kind] }} />
            <span style={{ color: e.kind === 'crit' || e.kind === 'shadow' ? '#fecdd3' : e.kind === 'ai' ? '#ddd6fe' : undefined }}>{e.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Kpis({ c }: { c: Controller }) {
  const avoided = c.avoidedExposure();
  const peak = Math.max(...c.stats.filter((_, i) => ZONES[i].kind !== 'pen').map((s) => s.peak));
  const held = [0, 1, 2].reduce((a, g) => a + c.sim.heldCount(g), 0);
  const hl = c.highlight === 'kpis' ? 'hl' : '';
  return (
    <div className="kpis">
      <div className="kpi">
        <div className="v">{fmtInt(c.sim.population())}</div>
        <div className="l">in sector</div>
      </div>
      <div className="kpi">
        <div className="v" style={{ color: BAND_COLORS[bandOf(peak)] }}>{peak.toFixed(1)}</div>
        <div className="l">peak p/m²</div>
      </div>
      <div className="kpi">
        <div className="v">{fmtInt(c.sim.bathed)}</div>
        <div className="l">holy dips</div>
      </div>
      <div className="kpi">
        <div className="v" style={{ color: held > 0 ? '#ffb547' : undefined }}>{fmtInt(held)}</div>
        <div className="l">in holding pens</div>
      </div>
      {c.shadow && (
        <div className={`kpi wide ${hl}`}>
          <div className="l" style={{ marginTop: 0, marginBottom: 4 }}>crush exposure since plan · person-min at ≥ 5 p/m²</div>
          <div className="vsplit">
            <span>
              <b style={{ color: '#34d399' }}>{fmtInt(c.liveExposure())}</b> with JanPravah
            </span>
            <span>
              <b style={{ color: '#fb7185' }}>{fmtInt(c.shadowExposure())}</b> no action
            </span>
          </div>
          <div className="l" style={{ color: '#34d399' }}>{fmtInt(avoided)} person-min avoided</div>
        </div>
      )}
    </div>
  );
}

function Legend() {
  return (
    <div className="legend">
      <div className="ramp" />
      <div className="ticks">
        <span>1</span>
        <span>2.5</span>
        <span>4</span>
        <span>5</span>
        <span>6.5</span>
        <span>8 p/m²</span>
      </div>
      <div className="dots">
        <span>
          <i style={{ background: '#DDE7F7' }} />
          inbound
        </span>
        <span>
          <i style={{ background: '#67E8F9' }} />
          bathing
        </span>
        <span>
          <i style={{ background: '#8EA0B8' }} />
          leaving
        </span>
        <span>
          <i style={{ background: '#FBBF24' }} />
          held
        </span>
      </div>
    </div>
  );
}

function HowTo() {
  return (
    <div className="howto">
      <p>
        <b>Heat</b> = crowd density (persons/m²). Above <b style={{ color: '#f43f5e' }}>5 p/m²</b> a moving crowd can no longer control its
        own motion — the regime of crowd crushes.
      </p>
      <p>
        Every 30 s the twin runs a <b>6-member forecast</b> 15 minutes ahead. When it sees a crush coming, the planner simulates{' '}
        <b>48 intervention futures</b> and recommends the safest, least disruptive one.
      </p>
      <p className="dim">Try: speed 20× → wait for the red forecast → Run planner → Approve. Or press Guided demo.</p>
    </div>
  );
}

function CaptionBox({ c }: { c: Controller }) {
  const cap = c.caption;
  if (!cap) return null;
  return (
    <div className="caption" key={cap.step}>
      <div className="k">{cap.kicker}</div>
      <div className="t">{cap.title}</div>
      <div className="b">{cap.body}</div>
      <div className="prog">
        {Array.from({ length: cap.total }, (_, i) => (
          <i key={i} className={i < cap.step ? 'on' : ''} />
        ))}
      </div>
    </div>
  );
}

function Intro({ onClose, onGuided }: { onClose: () => void; onGuided: () => void }) {
  return (
    <div className="intro" role="dialog" aria-modal="true" aria-label="About JanPravah">
      <div className="card">
        <BrandMark />
        <h1>JanPravah · जनप्रवाह</h1>
        <p>
          A predictive crowd-safety digital twin for <b>Simhastha 2028, Ujjain</b>. Today's AI cameras count heads; JanPravah forecasts where a crush will
          form <b>10–15 minutes before it happens</b>, simulates 48 possible interventions, and prescribes the one that keeps every zone safe — with
          multilingual announcements ready to broadcast.
        </p>
        <p style={{ color: '#8b97ad', fontSize: 12.5 }}>
          Prototype: schematic Ram Ghat sector, simulated sensor feeds. Everything you see is computed live in your browser — the crowd physics, the
          6-member forecast ensemble and the 48-future planner (Web Workers).
        </p>
        <div className="row">
          <button className="btn primary" onClick={onGuided}>
            ▶ Watch the 2-minute guided demo
          </button>
          <button className="btn" onClick={onClose}>
            Explore the live twin
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export default function App() {
  const c = useCtl();
  const [intro, setIntro] = useState(!VIDEO && !params.has('nointro'));

  // live loop (not used in video mode — Playwright drives frames)
  useEffect(() => {
    if (VIDEO) return;
    let raf = 0;
    let last = performance.now();
    let lastEmit = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (director.running) {
        void director.update(dt);
      } else {
        c.presTime += dt;
        if (c.playing && !intro) c.advance(c.speed * dt);
      }
      if (now - lastEmit > 120) {
        lastEmit = now;
        c.emit();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [c, intro]);

  const guided = useMemo(
    () => () => {
      setIntro(false);
      if (director.running) director.stop();
      else director.start();
    },
    [],
  );

  return (
    <div className={`app ${VIDEO ? 'video' : ''}`}>
      <TopBar c={c} onGuided={guided} />
      <main className="main">
        <section className="left">
          <div className={`panel mapPanel ${c.highlight === 'map' ? 'hl' : ''}`}>
            <div className="mapSide">
              <div className="mapTitle">
                Ram Ghat sector · digital twin
                <span>schematic · each dot = 3 pilgrims · {GATE_SHORT.length} gates · 3 ghats</span>
              </div>
              <CaptionBox c={c} />
              {!c.caption && !c.shadow && <HowTo />}
              {c.shadow && <ShadowPip c={c} />}
              {c.shadow && (
                <div className="vs">
                  <span style={{ color: '#fb7185' }}>▲ shadow twin · no action</span>
                  <span style={{ color: '#34d399' }}>live · with JanPravah ▶</span>
                </div>
              )}
              <div className="grow" />
              <Kpis c={c} />
              <Legend />
            </div>
            <div className="mapCanvas">
              <MapView c={c} />
              {c.shadow && <div className="livetag">LIVE · WITH JANPRAVAH · plan since {fmtClock(c.forkClock, false)}</div>}
            </div>
          </div>
          <div className="bottom">
            <div className={`panel ${c.highlight === 'compare' ? 'hl' : ''}`}>
              <div className="ph">
                <h3>Peak density · live + 15-min forecast</h3>
                <select className="zonePick" value={c.focusZone} onChange={(e) => ((c.focusZone = Number(e.target.value)), c.emit())} aria-label="Zone">
                  {ZONES.filter((z) => z.kind !== 'pen').map((z) => (
                    <option key={z.id} value={ZONE_INDEX[z.id]}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <ForecastChart c={c} />
            </div>
            <EventLog c={c} />
          </div>
        </section>
        <aside className="right">
          <StatusCard c={c} />
          <ZoneTable c={c} />
          <PlanCard c={c} />
          <CommsCard c={c} />
        </aside>
      </main>
      {intro && <Intro onClose={() => setIntro(false)} onGuided={guided} />}
    </div>
  );
}
