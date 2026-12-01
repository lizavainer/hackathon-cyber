# Unified Crisis Command Center · Be'er Sheva

Challenge 3: one command center for a crisis that hits cyber, infrastructure, security and emergency
services at the same time. The reports are already detected and arrive from many sources. This system
fuses them into one picture, ranks what matters, shows what will fail next, and puts the open decisions
in front of the commander with the evidence and the options.

It runs entirely in the browser on the Be'er Sheva scenario database. No login, no backend, no internet.

## Run it

**Fastest: no install.** Double-click `standalone/command-center.html`. It is the whole command center in
one file (without the 3D street view).

**Full version, with the 3D street view:**

```bash
npm install
npm run dev        # open the URL it prints, usually http://localhost:5173
npm run build      # production build in dist/
```

**Check the engine against the database:**

```bash
npm run check      # needs only Node, no install
```

## A three-minute demo

1. The screen opens at 10:59, just after the last report. Read the brief on the right: three critical
   incidents, two services about to be hit, four critical tasks with no owner, three decisions waiting.
2. Click **INC-04** in the left column. "Why it scores 84.8" shows every term of the risk formula, then
   the reports behind the incident with their source grade.
3. Open **Cascade**. Click **Substation 7**: the list shows what falls and after how many minutes.
   "Model against reports" shows the model expected Pump Station 3 to fail at 10:24; the first report
   came at 10:29.
4. Open **Decisions** in the assistant. For the 106 call center, read the evidence and approve
   "Start the phone tree, then isolate the PBX". New tasks appear and the decision is logged on the timeline.
5. Back on **Brief**, press **Assign all**. The critical-tasks counter at the top drops.
6. Press the replay button (left of play). The scenario runs from 10:06 at one minute per second. At
   10:10 the assistant already warns that the municipal network is exposed through the phished mailboxes,
   ten minutes before the ransomware report.
7. Open **Ask** and try "What happens in half an hour?" or type "Soroka".

Space bar plays and pauses. Drag the map to pan, shift-drag to tilt and turn, scroll to zoom.

## How it answers the challenge

| The brief asks for | Where it is |
|---|---|
| Common operational picture | **Situation map**: every asset at its database coordinates, incidents, the alert area, the cordon, live cascade links, and a service-continuity strip |
| Integrated timeline | **Timeline**: one lane per incident, all domains on one clock, plus the commander's own actions |
| Incident and task management | **Incidents by risk** (left) and **Tasks and teams**: state, owner, deadline, suggested team, one-click assignment |
| Risk / impact score | Recomputed live from the reports with the team's formula, and explained term by term |
| AI recommendations | **AI Crisis Commander Assistant**: standing brief, suggested owners, decision options with gain and cost |
| Are the incidents linked? | Cause chains (INC-01 → INC-02 → water, traffic, cell) and the suspected campaign, in the brief and in **Cascade** |
| What happens in half an hour? | Cascade forecast from the dependency table, plus reservoir and battery run-out times read from the reports |
| What needs the commander's decision? | **Decisions**: only the conflicts that rules cannot settle |

## How it works

Everything is computed from `data/Crisis_Command_Center_DB_BeerSheva.xlsx`.

- **Replay.** `snapshot(now, actions)` rebuilds the full picture for any moment: which reports have
  arrived, which incidents are open, task and team state, conflicts, and the commander's actions on top.
- **Risk score.** `100 x confidence x (0.5 D + 0.3 K + 0.2 U)`, with the life-safety (80) and
  official-directive (60) floors. `npm run check` confirms it reproduces the severity sheet for all
  12 incidents.
- **Asset state.** Read from the report text by a small rule set. A weaker source never overrides a
  stronger one, and debunked reports are ignored.
- **Cascade forecast.** When an asset fails, every asset that depends on it gets an expected time of
  impact (`time_to_impact_min`). Expected impacts with no report behind them are flagged for verification.
- **Team suggestions.** Task wording is matched to team capabilities, then ranked by availability, zone
  and current load.
- **The assistant.** A rule-based engine that writes sentences from the snapshot. It is deterministic,
  works offline and needs no API key. It does not call a language model.

## What is real and what is illustrative

- **From the database:** reports, incidents, assets, dependencies, teams, tasks, conflicts, directives,
  timeline events and the override floors.
- **Computed here:** risk scores, asset states, forecasts, run-out times, team suggestions, the brief
  and the answers.
- **Written for the demo:** the base map (schematic neighbourhoods and roads, not survey data), the
  option texts for the three kinds of open conflict, and the individual streetlights in the 3D view.
- **Simulated:** commander actions live in the browser only. A team "acknowledges" one minute after
  assignment. Nothing is written back to the workbook.

## Changing the data

Edit the workbook in `data/` (or drop in a new one with the same sheets and columns), then:

```bash
npm run data       # rewrites src/data/db.js
npm run check
```

To rebuild the single-file version after changing code:

```bash
npm install --no-save esbuild
npm run build:standalone
```

## Where things are

| Path | What it does |
|---|---|
| `src/engine/model.js` | Loads and indexes the database |
| `src/engine/snapshot.js` | The picture at one moment, including commander actions and team suggestions |
| `src/engine/risk.js` | Risk / impact score |
| `src/engine/status.js` | Asset state and run-out clocks from report text |
| `src/engine/cascade.js` | "What if it fails" and the dependency graph layout |
| `src/engine/advisor.js` | The assistant: brief, decisions, answers |
| `src/components/CityMap.jsx` | The holographic map (2D canvas with its own perspective camera) |
| `src/components/*View.jsx` | Map, cascade, tasks, reports and timeline screens |
| `src/components/Assistant.jsx` | The assistant panel |
| `src/data/geo.js` | Schematic Be'er Sheva base map |
| `src/street/`, `src/scene/` | The 3D street view (three.js), opened from the map or from a power incident |
| `tools/` | Workbook converter, engine check, single-file build |

## Stack

React and Vite. The main screen has no other runtime dependency. The 3D street view uses Three.js through
React Three Fiber and is loaded only when opened.
