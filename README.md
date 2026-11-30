<div align="center">

<img src="public/favicon.svg" width="84" alt="JanPravah logo" />

# JanPravah · जनप्रवाह

### Forecast the crush. Prevent it. 15 minutes ahead.

**A predictive crowd-safety digital twin for Simhastha 2028, Ujjain.**<br/>
It sees a crowd crush forming ~14 minutes before it happens, simulates 48 ways to stop it,<br/>
and prescribes the safest one, with announcements ready in Hindi, Marathi, Gujarati and English.

[![Live demo](https://img.shields.io/badge/Live_demo-Open_in_browser-ff9f1c?style=for-the-badge&logo=googlechrome&logoColor=white)](https://warhawkadi.github.io/janpravah/)
[![Demo video](https://img.shields.io/badge/Demo_video-3_min-f43f5e?style=for-the-badge&logo=googledrive&logoColor=white)](https://drive.google.com/file/d/19w1Us5tCNhySaWFUI375rpJ_TwOvr0Ps/view?usp=sharing)
[![Deck](https://img.shields.io/badge/Deck-PDF-5b3fd1?style=for-the-badge&logo=adobeacrobatreader&logoColor=white)](docs/JanPravah_BUILD2036.pdf)

[![Test & deploy](https://github.com/WarHawkADI/janpravah/actions/workflows/pages.yml/badge.svg)](https://github.com/WarHawkADI/janpravah/actions/workflows/pages.yml)
![Tests](https://img.shields.io/badge/engine_tests-11%2F11_passing-34d399)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Backend](https://img.shields.io/badge/backend-none_·_runs_in_browser-0d1528)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

**BUILD 2036** · TiE Global Summit 2026, Indore · **Frontier 06: The Rise of New India**

</div>

![JanPravah console at 04:34: crush forecast 14 minutes ahead at the Bazaar Lane bottleneck, predicted-crush overlay on the map, a plan tested against 48 futures, and the Hindi broadcast ready](docs/img/plan.jpg)

<div align="center"><sub>Live console at <b>04:34</b>. Every zone still reads ~1.2 p/m², yet JanPravah forecasts crush density at the 8 m Bazaar Lane for <b>04:48</b> (T−13:54). A plan tested against 48 futures and a Hindi broadcast are already on screen.</sub></div>

---

## ⚡ The 30-second pitch

| | |
|---|---|
| 🚨 **Problem** | In 2025, crowd crushes killed **100+ people in India**. At Maha Kumbh the AI cameras *did* raise alerts, but [there were not enough police on the ground to act](https://www.context.news/ai/did-ai-fail-to-prevent-fatal-stampede-at-indias-kumbh-festival). Counting heads is not preventing crushes. |
| 💡 **Idea** | Give the control room **foresight plus a tested plan**: forecast crowd physics 15 minutes ahead, simulate every response, act early with levers that need **no extra police**. |
| 🛠️ **Built** | A working twin of the Ram Ghat sector (≈15,000 pilgrims), a 6-member forecast ensemble every 30 s, a 48-future MPC planner, autopilot, 4-language broadcasts and a shadow twin that proves the impact. All of it runs **in the browser**. |
| 📈 **Proof** | Crush caught **14 min early** · **93%** of new crushes flagged 15 min ahead (vs **0%** for counting) · closed loop: **0 vs 109,095** crush person-minutes, **+4%** more holy dips |

## 🎬 Judge's 2-minute tour

1. **Open the [live demo](https://warhawkadi.github.io/janpravah/)** and press **▶ Guided demo**. It tells the whole story with captions (no install, no login, works on any laptop).
2. **Or watch the [3-minute video](https://drive.google.com/file/d/19w1Us5tCNhySaWFUI375rpJ_TwOvr0Ps/view?usp=sharing)**. It is a frame-exact recording of the real app, with narration and a live Hindi PA announcement.
3. **What to look for:**
   - the red **T−14:00** countdown while the map is still blue
   - the **48 futures** counter
   - the **shadow twin** (top-left inset) turning red while the live sector stays calm
   - the **decision log** showing autopilot re-planning as risk moves from the bazaar lane to the promenade

---

## 🚨 The problem

| 2025 crowd crush | Deaths |
|---|---|
| Maha Kumbh, Prayagraj · 29 Jan | 30 (official) |
| New Delhi railway station · 15 Feb | 18 |
| Bengaluru stadium celebration · 4 Jun | 11 |
| Karur political rally · 27 Sep | 41 |

- **79%** of India's stampedes happen at religious gatherings (Illiyas et al., *IJDRR*, 2013).
- **Simhastha 2028** (Ujjain, 27 Mar – 27 May 2028) expects up to **30–40 crore visits**. MP is building 29 km of new Shipra ghats and AI-enabled command centres.
- The cameras will exist. What's missing is **lead time** and **a plan that works without extra police**.

### Counting vs. steering

```mermaid
flowchart LR
  subgraph TODAY["❌ Counting-only CCTV (today)"]
    direction LR
    a1["Count heads"] --> a2["Density over threshold"] --> a3["🚨 Alarm"] --> a4["Find police,<br/>improvise a response"]
  end
  subgraph JP["✅ JanPravah"]
    direction LR
    b1["Forecast 15 min ahead<br/>(6-member ensemble)"] --> b2["Simulate 48 responses"] --> b3["Ranked, tested plan<br/>+ 4-language broadcast"] --> b4["1-click execute<br/>no extra police"]
  end
  classDef bad fill:#3a0a17,stroke:#f43f5e,color:#ffe4e6
  classDef good fill:#0d1528,stroke:#ff9f1c,color:#fff7ed
  class a1,a2,a3,a4 bad
  class b1,b2,b3,b4 good
```

| | Today's AI CCTV | Manual control room | **JanPravah** |
|---|---|---|---|
| Warning lead time | 0 min (alarm at threshold) | depends on spotters | **8–15 min forecast** |
| Tells you what to do | no | experience, under stress | **ranked, tested plan** |
| Tests an action before acting | no | no | **48 simulated futures** |
| Needs extra manpower to act | yes | yes | **no:** barriers, signs, PA, push |
| Proves the impact | no | no | **shadow twin + audit log** |

---

## 🔁 How it works: a closed loop every 30 seconds

```mermaid
flowchart LR
    S["📡 SENSE<br/>CCTV density · gate counters<br/>upstream telecom / parking / rail"] --> A["🧩 ASSIMILATE<br/>noisy observations<br/>→ twin state"]
    A --> F["🔮 FORECAST<br/>6 × 15-min physics<br/>rollouts, every 30 s"]
    F --> R{"⚠️ any zone<br/>ρ ≥ 5 p/m²<br/>with P ≥ 0.5?"}
    R -- "no" --> S
    R -- "yes" --> P["🧠 PRESCRIBE<br/>MPC searches 48<br/>lever combinations"]
    P --> O["👤 APPROVE<br/>operator 1-click<br/>or autopilot"]
    O --> X["📢 ACT<br/>barriers · VMS · PA<br/>app push · cell broadcast"]
    X --> S
    O -.-> L[("🗒️ Audit log<br/>+ shadow twin")]
    classDef ai fill:#1d1440,stroke:#a78bfa,color:#ede9fe
    classDef hot fill:#3a0a17,stroke:#f43f5e,color:#ffe4e6
    classDef act fill:#2a1a03,stroke:#ff9f1c,color:#fff7ed
    class F,P ai
    class R hot
    class O,X act
```

### A real decision, step by step (from the recorded demo)

```mermaid
sequenceDiagram
    autonumber
    participant S as Sensors
    participant T as Crowd twin
    participant F as Forecaster (6 workers)
    participant P as MPC planner
    participant O as Operator
    participant C as Pilgrims and channels
    Note over S,C: 04:34 · every zone reads about 1.2 p/m² · cameras raise no alarm
    S->>T: densities, gate counts, upstream demand
    T->>F: snapshot seen through noisy sensors (±6%, ±1 m)
    F-->>O: Harsiddhi Approach reaches 5 p/m² at 04:48 (T−14 min)
    O->>P: run planner
    P->>P: simulate 48 futures × 15 min
    P-->>O: divert 35% upstream · peak 5.8 → 3.9 p/m²
    O->>C: approve · signage, app push, cell broadcast in हिन्दी, मराठी, ગુજરાતી, English
    loop every 30 s on autopilot
        T->>F: re-forecast under the new controls
        F-->>P: new risk? re-plan (switching off a measure costs 3× more)
    end
    Note over T,C: 05:01 · live 3 vs no-action 36,706 crush person-minutes
```

---

## 🧠 Under the hood

<details open>
<summary><b>1 · Crowd physics: queues emerge, nothing is scripted</b></summary>

Each agent is **3 pilgrims**. Agents follow Dijkstra navigation fields (with a wall-clearance cost so paths don't hug corners). Their speed follows the **Weidmann (1993) fundamental diagram**, evaluated on the density **1.2 m ahead**:

$$v(\rho) = v_0\left[1 - \exp\left(-\gamma\left(\frac{1}{\rho} - \frac{1}{\rho_{\text{jam}}}\right)\right)\right], \qquad \gamma = 1.913\ \text{m}^{-2},\quad \rho_{\text{jam}} = 7.5\ \text{m}^{-2}$$

When inflow exceeds what the 8 m Bazaar Lane can pass (~1.2 persons/m/s), a queue forms upstream and density climbs toward crush levels. That emerges from the physics. A test checks that specific flow peaks between 1.0 and 1.45 persons/m/s, which is inside the literature range.

</details>

<details>
<summary><b>2 · Density and the safety metric</b></summary>

Density uses bilinear splatting onto a 2 m grid with **normalised convolution**, $\rho = \dfrac{K * m}{K * A}$, so walls don't dilute it. Safety metrics use a second, ~10 m² average, as in crowd-safety practice. Thresholds follow Still and Fruin: **≥ 4 p/m² high, ≥ 5 p/m² crush risk**. The key outcome measure is **crush exposure**: person-minutes spent at ≥ 5 p/m².

</details>

<details>
<summary><b>3 · Ensemble forecasting from imperfect sensors</b></summary>

The forecaster **never sees the true state**. Each of 6 members:

- rebuilds the crowd from noisy "sensors": misses or double-counts ~6% of people and localises them to ±1 m
- runs the same physics 15 minutes ahead at 1 s steps with half the agents
- uses an upstream demand preview (12 min) with ±8% noise per member

The output is a fan chart (median, P10–P90) per zone, **P(crush)**, and a time-to-critical countdown. Members run in parallel Web Workers.

</details>

<details>
<summary><b>4 · Model-predictive planner (MPC)</b></summary>

The planner enumerates **48 combinations** of five zero-manpower levers:

| Lever | Settings |
|---|---|
| G2 gate metering | open · 520 · 400 per min |
| G1 gate metering | open · 520 per min |
| Upstream diversion | 0 · 35% |
| Return Lane E3 | closed · open |
| Quick-snan PA advisory | off · on |

Each plan is simulated 15 minutes ahead with **common random numbers** (a fair comparison), then scored, safety first:

$$J = 40\,E_{\ge 5} + 4\,E_{\ge 4} + 1500\max(0,\ \rho_{\text{peak}} - 4.5) + 0.15\,W_{\text{held}} + 0.02\,N_{\text{diverted}} - 0.01\,N_{\text{dips}} + C_{\text{levers}} + C_{\text{switch}}$$

$E$ is crush exposure (person-minutes) and $W$ is person-minutes waiting in holding pens. $C_{\text{switch}}$ is **asymmetric**: standing a measure down costs 3× more than switching one on. This makes the autopilot stable (6 changes in 40 minutes) and conservative.

</details>

<details>
<summary><b>5 · What a pilgrim does in the twin</b></summary>

```mermaid
stateDiagram-v2
    [*] --> Held: gate metered
    [*] --> Inbound: gate open
    Held --> Inbound: released in order (token bucket)
    Inbound --> Bathing: reaches own spot on the ghat steps
    Bathing --> Outbound: dip done (about 3 min, less with advisory)
    Outbound --> [*]: leaves by nearest open exit
```

</details>

---

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph DATA["📡 1 · Data layer (production integration)"]
        direction LR
        CCTV["Existing CCTV<br/>+ edge density models"] ~~~ GATE["Gate turnstiles"] ~~~ UP["Telecom · parking · rail"]
    end
    subgraph CORE["⚙️ 2 · Crowd-twin core · pure TypeScript"]
        direction LR
        NAV["Navigation fields<br/>Dijkstra + wall clearance"] ~~~ PHY["Agent physics<br/>Weidmann FD"] ~~~ DEN["Density field<br/>normalised convolution"] ~~~ SNAP["Snapshots<br/>exact clone → shadow twin"]
    end
    subgraph AI["🧠 3 · Intelligence · parallel Web Workers"]
        direction LR
        FC["Ensemble forecaster<br/>6 members"] ~~~ RISK["Risk engine<br/>P(crush) · countdown"] ~~~ MPC["MPC planner<br/>48 futures"] ~~~ COMMS["Comms generator<br/>4 languages"]
    end
    subgraph OPS["🖥️ 4 · Operator console · React 19"]
        direction LR
        MAP["Live twin map"] ~~~ PLAN["Plan · approve · autopilot"] ~~~ LOG["Audit log · shadow twin"]
    end
    ACT["📢 5 · Actuation · barriers · VMS · PA · app push · C-DOT cell broadcast"]
    DATA ==> CORE ==> AI ==> OPS ==> ACT
    classDef core fill:#0d1528,stroke:#ff9f1c,color:#fff7ed
    classDef ai fill:#1d1440,stroke:#a78bfa,color:#ede9fe
    classDef act fill:#2a1a03,stroke:#ff9f1c,color:#fff7ed
    class NAV,PHY,DEN,SNAP core
    class FC,RISK,MPC,COMMS ai
    class ACT act
```

<sub>The loop closes physically: actuation changes the crowd, which the sensors observe again on the next 30-second cycle.</sub>

**Prototype today:** a static web app with no server and no API keys. All AI runs client-side and works offline once loaded.<br/>
**Production:** edge CCTV density models (CSRNet / P2PNet class), MQTT/Kafka ingest, TimescaleDB + PostGIS, Kubernetes at the command centre, Bhashini (22-language TTS), C-DOT Cell Broadcast, Ujjain Smart City ICCC.

---

## 📊 Results (every number reproducible from this repo)

### Forecast skill vs. what exists today

![Benchmark: JanPravah forecast error 0.20–0.31 p/m² vs 2.46 for persistence at 15 min. New-crush recall 93% vs 50% (gate counters) vs 0% (counting CCTV).](docs/img/benchmark.svg)

**Setup:** 20 cases × 11 zones across 3 scenarios (Shahi Snan surge, procession blocks exit, rain on the steps). Persistence ("density stays as now") is what a counting-only system effectively offers. **JanPravah's 15-minute error in busy zones is 10× lower than persistence**, and it catches 93% of new crushes with a median 8.5-minute lead (precision 80%). Details: [docs/benchmark.md](docs/benchmark.md).

### Closed loop: autopilot vs. doing nothing

![Closed loop: the no-action shadow twin crosses 5 p/m² at 04:48 and stays near 6.3. With JanPravah the worst zone stays below 4.6 throughout.](docs/img/closed-loop.svg)

| Shahi Snan surge, 04:34 → 05:15 | No action (shadow twin) | With JanPravah |
|---|---|---|
| Crush exposure (person-minutes ≥ 5 p/m²) | **109,095** | **0** |
| Holy dips completed | 71,655 | **74,499 (+4.0%)** |
| Plan changes by autopilot | – | 6 |

Log: [docs/closed-loop-log.txt](docs/closed-loop-log.txt). In the recorded browser demo (different re-plan cadence) the result is **3 vs 36,706** person-minutes (−99.99%).

### Speed and quality

| | |
|---|---|
| Physics step, ~3,300 agents (≈10,000 pilgrims) | **0.68 ms** |
| 6-member 15-min forecast in the browser | **~1–1.5 s** (parallel workers) |
| 48-future plan in the browser | **~7–8 s** (8 cores) |
| Engine tests (physics, determinism, safety) | **11 / 11 passing** in CI |

---

## 🖥️ Screens

| Broadcast-ready messages (हिन्दी · मराठी · ગુજરાતી · English) | Shadow twin vs. live, autopilot re-planning |
|---|---|
| ![Plan card with broadcast messages in four languages](docs/img/comms.jpg) | ![Left inset: no-action shadow twin at 6+ p/m². Main map: live sector safe under autopilot](docs/img/compare.jpg) |

![Impact at 05:01 in the recorded demo: 3 person-minutes of crush exposure with JanPravah vs 36,706 in the no-action twin](docs/img/impact.jpg)

---

## 🗂️ Repository map

```text
src/
├─ engine/        crowd physics, forecaster, planner, comms (pure TS; runs in browser, worker and Node)
│  ├─ world.ts      sector geometry, navigation fields, wall clearance
│  ├─ sim.ts        agents, Weidmann speed model, density, exposure, snapshots
│  ├─ forecast.ts   6-member ensemble with noisy-sensor assimilation
│  ├─ planner.ts    48-future MPC, objective, asymmetric switching cost
│  └─ comms.ts      हिन्दी · English · मराठी · ગુજરાતી broadcast sets
├─ ai/            Web Worker pool for parallel forecasts and planning
├─ app/           controller (live + shadow twin, alerts, autopilot) and guided-demo director
└─ ui/            canvas renderer, map, forecast fan chart
tests/            11 engine invariants (Vitest)
scripts/          benchmark, closed-loop test, frame-exact demo capture, narration, charts
docs/             benchmark report, closed-loop log, deck PDF, images
```

## 🚀 Run it

```bash
npm install
npm run dev              # http://localhost:5173  (press "Guided demo")
npm test                 # 11 engine tests (~2-3 min)
npm run bench            # forecast benchmark → docs/benchmark.json
npm run closed-loop      # autopilot vs. no-action twin
```

### Reproduce every claim

| Claim | Command / file |
|---|---|
| 93% recall, 10× lower error than persistence | `npm run bench` → [docs/benchmark.md](docs/benchmark.md) |
| 0 vs 109,095 crush person-minutes, +4.0% dips | `npm run closed-loop` → [docs/closed-loop-log.txt](docs/closed-loop-log.txt) |
| Physics is realistic (flow peak, conservation, no wall-clipping) | `npm test` → [tests/engine.test.ts](tests/engine.test.ts) |
| Video is the real app | `scripts/capture.py` steps the in-app Director frame by frame (`?video`) |

---

## ⚖️ Honest limitations

- **Schematic geometry.** The Ram Ghat sector layout is representative, not surveyed. A pilot imports GIS geometry and calibrates on real footage.
- **Simulated sensors.** Observations come from the twin with realistic noise. Production plugs in CCTV density models and gate counters; the forecaster already assumes imperfect data.
- **Upstream demand preview** assumes approach-corridor counts ~12 min ahead. The benchmark reports performance *without* it (gate counters only) for transparency.
- **Macroscopic at ~1 m scale.** It predicts crush-prone density, not individual falls or panic. Thresholds should be set with the Mela authority.

## 🗺️ Roadmap

```mermaid
gantt
    title Road to Simhastha 2028 and beyond
    dateFormat YYYY-MM-DD
    axisFormat %b %Y
    section Calibrate
    Mahakal Lok crowds and GIS geometry      :a1, 2026-12-01, 2027-03-31
    section Pilot
    Ram Ghat sector on major snan days       :a2, 2027-04-01, 2027-12-31
    section Simhastha
    29 km ghat front and rail stations live  :crit, a3, 2028-03-27, 2028-05-27
    section Scale
    Kumbhs stadiums stations rallies         :a4, 2028-06-01, 2029-06-30
```

## 💼 Who it's for

- **Who buys it:**
  - Simhastha Mela Authority and Ujjain Smart City (B2G)
  - temple trusts: Mahakal Lok gets 1+ lakh visitors a day
  - Indian Railways (high-risk stations)
  - stadium and event organisers
- **Cost:** the pilot is about **₹1.2 Cr**. Full Simhastha deployment is about **₹6 Cr**, roughly 20 paise per visit and under 0.03% of the reported ₹25,000 Cr Simhastha outlay.
- **Why MP, why now:** Indore is Simhastha's gateway (airport, rail, startups), and 2025 showed what reactive crowd control costs.

<details>
<summary><b>❓ FAQ for judges</b></summary>

**Is the AI real or scripted?** Real. Forecasts and plans are computed live from the simulated crowd state; change the scenario or speed and they change. The engine is deterministic and seeded, so runs are replayable.

**Why no LLM in the loop?** Crowd-safety decisions must be fast, testable and explainable. The intelligence here is physics-based forecasting and model-predictive control. Language generation is template-based (and production-ready for Bhashini) so it never invents instructions.

**How does it connect to existing systems?** It is a foresight layer on top of what Simhastha is already building: CCTV density analytics feed the twin, and outputs go to barriers, VMS boards, PA zones, the pilgrim app and C-DOT cell broadcast.

**What would a pilot need?** Sector geometry, 2–4 weeks of CCTV density and gate counts from Mahakal Lok or Ram Ghat for calibration, and API access to the command centre's VMS/PA.

</details>

## 📚 References

- Weidmann, U. (1993). *Transporttechnik der Fussgänger.* ETH Zürich (speed–density relation).
- Still, G. K. (2014). *Introduction to Crowd Science.* CRC Press (density thresholds).
- Fruin, J. J. (1971). *Pedestrian Planning and Design* (levels of service).
- Illiyas, F. T. et al. (2013). Human stampedes during religious festivals. *International Journal of Disaster Risk Reduction.*
- Context (2025). [Did AI fail to prevent fatal stampede at India's Kumbh festival?](https://www.context.news/ai/did-ai-fail-to-prevent-fatal-stampede-at-indias-kumbh-festival)

---

<div align="center">
<sub>Built for <b>BUILD 2036</b>, the official hackathon of the TiE Global Summit 2026, Indore · MIT licensed · <a href="https://warhawkadi.github.io/janpravah/">Live demo</a> · <a href="https://drive.google.com/file/d/19w1Us5tCNhySaWFUI375rpJ_TwOvr0Ps/view?usp=sharing">Demo video</a></sub>
</div>
