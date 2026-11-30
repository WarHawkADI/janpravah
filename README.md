<div align="center">

<img src="public/favicon.svg" width="64" alt="JanPravah logo" />

# JanPravah · जनप्रवाह

**Forecast the crush. Prevent it. 15 minutes ahead.**

A predictive crowd-safety digital twin for **Simhastha 2028, Ujjain**. It forecasts where a crowd crush will form
10–15 minutes before it happens, simulates 48 possible interventions, and prescribes the safest, least disruptive
one, with broadcast-ready announcements in Hindi, Marathi, Gujarati and English.

**[▶ Live demo](https://warhawkadi.github.io/janpravah/)** · **[🎬 Demo video (3 min)](https://warhawkadi.github.io/janpravah/demo.mp4)** · **[📑 Deck (PDF)](docs/JanPravah_BUILD2036.pdf)** · BUILD 2036 · Frontier 06: *The Rise of New India*

</div>

![JanPravah console at 04:34: crush forecast 14 minutes ahead at the Bazaar Lane bottleneck, predicted-crush overlay, a plan tested against 48 futures, and the Hindi broadcast](docs/img/plan.jpg)

---

## The problem: counting is not preventing

- In 2025, crowd crushes killed **100+ people in India**: Maha Kumbh, Prayagraj (30, Jan 29), New Delhi railway
  station (18, Feb 15), Bengaluru (11, Jun 4), Karur (41, Sep 27).
- At Maha Kumbh 2025, ~2,700 CCTV cameras (hundreds AI-enabled) were watching. The AI **did** raise crowd-surge alerts,
  but there were not enough police on the ground to act on them ([Context, 2025](https://www.context.news/ai/did-ai-fail-to-prevent-fatal-stampede-at-indias-kumbh-festival)).
  An alert with no lead time and no executable plan comes too late.
- **79%** of India's stampedes happen at religious gatherings (Illiyas et al., *IJDRR*, 2013).
- **Simhastha 2028** (Ujjain, 27 Mar – 27 May 2028) expects up to **30–40 crore visits**. MP is building 29 km of new
  Shipra ghats and AI-enabled command centres. The cameras will exist. What's missing is foresight.

## What JanPravah does

| | Today's AI CCTV | **JanPravah** |
|---|---|---|
| Question answered | *How crowded is it now?* | *Where will it be dangerous in 15 min, and what should we do?* |
| Lead time | 0 (alarm at threshold) | **8–15 min** (median 8.5 min in benchmark) |
| Output | Alert | **Ranked, simulation-tested plan + broadcast text** |
| Needs extra police? | Yes, someone must respond | **No.** Levers are barriers, signage, PA, app push, cell broadcast |
| Proof it worked | None | **Shadow twin**: the same crowd with no action, side by side |

**Sense → Forecast → Prescribe → Act → Learn.**

1. **Sense**: fuses (simulated) CCTV density analytics, gate counters and upstream demand (telecom / parking / rail) into the twin.
2. **Forecast**: every 30 s, a **6-member ensemble** re-builds the crowd from *noisy* observations and runs the physics 15 minutes ahead.
3. **Prescribe**: a **model-predictive controller** simulates **48 lever combinations** (gate metering ×3, G1 metering ×2,
   upstream diversion ×2, Return Lane E3 ×2, quick-snan advisory ×2) and ranks them: crush exposure first, then disruption.
4. **Act**: one-click approval (or autopilot) actuates the levers and emits announcements in 4 languages.
5. **Learn**: every forecast and decision is time-stamped in an auditable log; a shadow twin keeps the counterfactual.

## Results (all reproducible from this repo)

**Closed loop, Shahi Snan surge** (`npx tsx scripts/autopilot.ts`, log in [docs/closed-loop-log.txt](docs/closed-loop-log.txt)): the planner re-runs every 3 minutes against the "true" world; asymmetric switching costs keep it stable (6 lever changes in 40 minutes).

| 04:34 → 05:15 | No action (shadow twin) | With JanPravah |
|---|---|---|
| Crush exposure (person-minutes at ≥ 5 p/m²) | **109,095** | **0** |
| Holy dips completed | 71,655 | **74,499 (+4.0%)** |

**Forecast skill vs. baselines** (`npx tsx scripts/benchmark.ts`, 20 cases × 11 zones × 3 scenarios, see [docs/benchmark.md](docs/benchmark.md)):

| Predictor | MAE @ 15 min, busy zones (p/m²) | New-crush recall | Precision | Median lead time |
|---|---|---|---|---|
| **JanPravah** (ensemble + upstream preview) | **0.23** | **93%** | 80% | **8.5 min** |
| Gate counters only | 1.43 | 50% | 88% | 4.5 min |
| Persistence (≈ counting-only CCTV) | 2.46 | 0% | n/a | n/a |

**Speed**: one physics step for ~3,300 agents (≈10,000 pilgrims) takes 0.68 ms. A 4-member, 15-minute forecast takes
1.6 s single-threaded. In the browser, forecasts and the 48-future search run in parallel Web Workers.

**Tests**: `npx vitest run` checks 11 invariants: fundamental-diagram shape, specific-flow peak (1.0–1.45 p/m/s),
reachability of exits from every walkable cell, pilgrim conservation, determinism, shadow-twin fidelity,
no agent inside walls, an emergent bottleneck, forecast lead time, ≥90% crush-exposure reduction by the best plan,
and 4-language message coverage.

## Screens

| Broadcast-ready messages (हिन्दी · मराठी · ગુજરાતી · English) | Shadow twin vs live, autopilot re-planning |
|---|---|
| ![Plan card with broadcast messages in four languages](docs/img/comms.jpg) | ![Left: no-action shadow twin at 6+ p/m². Right: live sector safe under autopilot](docs/img/compare.jpg) |

![Impact at 05:01 in the recorded demo: 3 person-minutes of crush exposure with JanPravah vs 36,706 in the no-action twin](docs/img/impact.jpg)

*Recorded demo run (browser autopilot, 04:34 → 05:01): 3 vs 36,706 crush person-minutes (−99.99%). The headless closed-loop test above uses a fixed 3-minute re-plan cadence, hence slightly different numbers.*

## How it works

```mermaid
flowchart LR
  S[Sensors<br/>CCTV density · gate counters<br/>upstream telecom / parking / rail] --> A[State estimator<br/>noisy obs → twin state]
  A --> F[Forecast ensemble<br/>6 × 15-min physics rollouts<br/>every 30 s]
  F --> R[Risk engine<br/>ρ ≥ 5 p/m² · P ≥ 0.5<br/>time-to-critical]
  R --> P[MPC planner<br/>48 lever combos × 15 min<br/>common random numbers]
  P --> O{Operator<br/>approve / autopilot}
  O --> X[Actuation<br/>barriers · VMS · PA<br/>app push · cell broadcast]
  X --> A
  O --> L[(Audit log<br/>+ shadow twin)]
```

| Module | What it does |
|---|---|
| [`src/engine/world.ts`](src/engine/world.ts) | Schematic Ram Ghat sector: 3 gated approaches with holding pens, an 8 m bazaar-lane bottleneck, promenade, 3 ghats, 4 exits. Dijkstra navigation fields with wall-clearance cost; chamfer wall-distance field. |
| [`src/engine/sim.ts`](src/engine/sim.ts) | Agent engine (each agent = 3 pilgrims). Speed follows the **Weidmann (1993) fundamental diagram** using density 1.2 m *ahead*, so queues and shock-waves emerge. Density by bilinear splatting + normalised convolution on a 2 m grid; safety metrics on a ~10 m² field (as in crowd-safety practice). Tracks crush exposure, holding-pen waits, throughput. |
| [`src/engine/forecast.ts`](src/engine/forecast.ts) | Ensemble forecaster. Rebuilds the crowd from noisy sensors (±6% miss/double count, ±1 m), half the agents, 1 s steps; upstream demand preview with per-member noise. |
| [`src/engine/planner.ts`](src/engine/planner.ts) | Receding-horizon MPC over 48 lever combinations; safety-first objective with switching costs (no flip-flopping). Generates operator-facing actions. |
| [`src/engine/comms.ts`](src/engine/comms.ts) | Broadcast-ready messages (Hindi, English, Marathi, Gujarati) per action and audience. |
| [`src/ai/`](src/ai) | Web Worker pool: forecast members and plan rollouts in parallel. |
| [`src/app/`](src/app) | Controller (live twin, shadow twin, alerts, autopilot, audit log) and the guided-demo Director. |
| [`scripts/`](scripts) | Calibration, closed-loop autopilot test, benchmark, frame-exact demo capture, narration. |

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npx vitest run       # engine tests (~2 min)
npx tsx scripts/benchmark.ts   # forecast benchmark → docs/benchmark.json
npx tsx scripts/autopilot.ts   # closed-loop safety test vs. no-action twin
```

The demo video is a frame-exact recording of the real app: `scripts/capture.py` steps the in-app Director frame by
frame through `window.__jp` (open `?video`), and `scripts/tts.py` times the narration.

## Honest limitations

- **Schematic geometry.** The sector layout is representative, not surveyed. A pilot would import real ghat/road
  geometry (GIS) and calibrate walking speeds and dwell times on Mahakal Lok / Ram Ghat footage.
- **Simulated sensors.** Observations are generated from the twin with noise. Production needs CCTV density models
  (CSRNet/P2PNet-class) and gate-counter feeds; the forecaster already assumes imperfect data.
- **Upstream demand preview** assumes approach-corridor counts are available ~12 min ahead. The benchmark shows
  performance without it (gate counters only) for transparency.
- **The model is macroscopic at ~1 m scale.** It predicts crush-prone density, not individual falls or panic.
  Thresholds (5 p/m² critical, 4 high) follow crowd-safety literature (Still; Fruin) and should be set with the
  Mela authority.

## Roadmap

1. **Dec 2026 – Mar 2027**: calibrate on Mahakal Lok daily crowds (1+ lakh/day) with Ujjain Smart City ICCC footage.
2. **2027**: pilot on the Ram Ghat sector during major snan days; integrate barrier gates, VMS and PA.
3. **Simhastha 2028**: full deployment across the 29-km Shipra ghat front, Ujjain & Indore railway stations.
4. **Beyond**: an open crowd-safety layer for Kumbhs, stadiums, stations and rallies; Bhashini for 22 languages;
   learned surrogate models for 100× faster planning.

---

Built for **BUILD 2036**, the official hackathon of the TiE Global Summit 2026, Indore. MIT licensed.
