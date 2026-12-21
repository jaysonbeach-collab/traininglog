# TrainLog: RP-based home-gym training app

This repo holds two versions side by side:

| Folder | Live URL | Notes |
|---|---|---|
| `trainlog_pwa/` | https://jaysonbeach-collab.github.io/traininglog/trainlog_pwa/ | Original app, unchanged |
| `trainlog_v2/` | https://jaysonbeach-collab.github.io/traininglog/trainlog_v2/ | v2, described below. Keeps its own data (`trainlog_v2_state`) and copies the original app's history once on first run, without changing it. |

A phone-first, offline-capable web app (PWA) for a 5-day, equipment-aware hypertrophy + strength plan run in a fat-loss phase. The training logic follows the Renaissance Periodization (RP) material in the project handoff.

It has no build step and no dependencies. It is plain HTML/CSS/JS modules, and all data stays on the device (localStorage) unless you export it.

## Run it

```bash
python3 -m http.server 8080          # from the repo root
# open http://localhost:8080/trainlog_v2/
```

On iPhone, open the deployed HTTPS URL in Safari, then go to Share → Add to Home Screen.

## Deploy (GitHub Pages)

GitHub Pages publishes this repo from the `main` branch, so merging to `main` updates both apps within a minute or two.
`.github/workflows/tests.yml` runs the test suites on every push and pull request.

## Test

```bash
npm test                                   # unit + randomized tests (~250k generated cases), ~6 s
node tests/e2e.mjs http://localhost:8080/trainlog_v2/       # Playwright end-to-end, phone viewport
node tests/longrun.mjs http://localhost:8080/trainlog_v2/   # 14-week simulated training run (~2.5 min)
```

## Layout

| File | Role |
|---|---|
| `trainlog_v2/js/data.js` | Profile defaults, equipment model, exercise library (with RP video links), default 5-day program, cardio plan |
| `trainlog_v2/js/engine.js` | Pure logic: load options from real equipment, mesocycle position, RIR/sets per week, progression, deload, recovery advice, bodyweight trend, volume |
| `trainlog_v2/js/store.js` | localStorage persistence (`trainlog_v2_state`); one-time read-only import from the original app |
| `trainlog_v2/app.js` | UI: Today, Program, Progress and Settings |
| `trainlog_v2/service-worker.js` | Network-first cache so updates arrive and the app still works offline |

## Training model (from the RP sources)

- **Block:** 4 progressively harder weeks, then a deload in Week 5. A week advances when its sessions are done, not by the calendar, so a missed day gets pushed back (RP FAQ #20).
- **Effort:** RIR targets are 3 → 2 → 1–2 → 0–1. Compounds stay about 1 RIR from failure. Technique always comes first.
- **Volume:** each exercise's sets rise through the block (e.g. 2·3·3·4). The recovery check-in can hold or cut the added sets, or call for a deload.
- **Progression (rep-first):** if you're in the rep range, keep the load and add reps. At the top of the range, move up to the next load your equipment can actually make, but only if the predicted reps stay in range. Otherwise keep adding reps or slow the tempo. At 5 reps or fewer, drop the load. Fixed 35 lb dumbbells are never "increased".
- **Deload:** about half the sets, half your Week-1 reps, at the Week-1 load early in the week and about half that load later.
- **Fat loss:** a 7-day rolling average with feedback against the Renaissance Diet guideline of 1–2 lb/week. Default protein target is about 1 g per lb of goal weight.
- **Pain:** logging sharp joint pain shows a stop message, flags the exercise for the next session, and sets today's volume to at least "reduce".

## Equipment assumptions

- 2× 35 lb dumbbells
- Plates: 2×45, 2×25, 2×10
- Sunny SF-HG92401 plate-loaded station, loaded from the plates above (0–160 lb in real plate combinations)
- Marcy 150 lb stack (10 lb pin steps by default)
- Treadmill

All of this is editable under Settings → Equipment. Substitutions only offer exercises your equipment supports.

> General fitness planning only. Not medical advice.
