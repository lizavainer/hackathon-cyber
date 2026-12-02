# Unified Crisis Command Center · Be'er Sheva

A ransomware attack on the city's water system, and what it does to everything that depends on it.
This repository is **Team 3's part: cascade and dispatch**. It takes reports that are already
classified as attack or fault and answers four questions: what will fail, when, what comes first,
and who is sent.

It runs in the browser on two JSON files. No login, no backend.

> The data in `src/data/` is a **stand-in** written by Team 3 so the engine can run. Asset positions,
> stocks and the scenario are placeholders until Teams 1 and 2 deliver. See `DATA-CONTRACT.md`.

## Run it

```bash
npm install
npm run dev        # open the URL it prints, usually http://localhost:5173
```

The real map needs internet and a served page, so use `npm run dev` (or a hosted build) for it.
`standalone/command-center.html` opens with a double-click and works offline, but shows the schematic
map and has no 3D street view.

```bash
npm run check      # verifies the five Team 3 tasks; needs only Node
npm run pipeline   # writes out/team3-output.json: ranked queue, clocks, tasks with teams
npm run build      # production build in dist/
```

## The five tasks, and where each one is

| Task | Where | What to show |
|---|---|---|
| DIIM step and reserve clocks, up to 2 hops | `src/engine/diim.js` | **Cascade and clocks**: each clock with the arithmetic behind it |
| Risk R with the two floors | `src/engine/risk.js` | Open an incident: "Why R is 80" shows D, K, U and the floor that raised it |
| Repair, protect and alert tasks by owner | `src/engine/dispatch.js` | **Dispatch**: the city repairs its own assets; for an external owner it opens a liaison task |
| Team matching and greedy dispatch every 10 minutes | `src/engine/dispatch.js`, `simulate.js` | **Dispatch**: next round, proposed teams, "To escalate" |
| Nursing home gets "about 3 hours of water" from calculation | `tools/check-engine.mjs` | The clock card: reservoir 785 m³ at 400 m³/h, then roof tank 2,300 L at 2,250 L/h |

## A three-minute demo

1. The screen opens at 18:38. Ransomware has locked the water control system and the north pumps
   have stopped. Two ordinary faults from earlier sit at the bottom of the queue with R 7.
2. Open **Cascade and clocks**. The nursing home has about 3 hours of water. The card shows why:
   pumps out, reservoir empties at 20:36, roof tank at 21:44.
3. Click **R-04** on the left. Base risk is 42.9; it is raised to 80 because a life-saving consumer
   is on its reserve. Below it: why the report is classified as an attack.
4. Open **Dispatch**. The teams for the 18:40 round are already proposed, one per task. Press play:
   at 18:40 they leave, and on the map the tanker drives to the nursing home.
5. Let it run. The fake "water is poisoned" message gets R 60 (it contradicts an official
   directive). The attack spreads to the municipal servers, traffic, power and the banks.
6. At about 19:20, **To escalate** shows a task no team can do and a task whose teams are all busy.
7. **Ask** the assistant "Who is running out of what?".
8. **Cyber or fault.** Drag to 19:50-20:05. Sirens sound in three neighbourhoods (R-12) and, two
   minutes later, a pole falls on Rager Blvd south (R-13). Open each: the sirens climb from 51% to
   99% attack as evidence arrives; the pole drops to under 1% and goes to the electric company, not
   the cyber team. At 20:00 the Old City chlorine dosing is tampered with (R-14): CISA High, raised
   to Severe because drinking water is a direct health threat.

Space bar plays and pauses. On the map: drag to pan, scroll to zoom. "Real map" and "Holographic"
switch the base map.

## How it works

- **Cascade.** A Dynamic Inoperability Input-output Model. Every asset has an inoperability between
  0 and 1 and moves toward what its suppliers and the reports impose on it. A consumer with a reserve
  draws it down while supply is short and feels nothing until it is empty. An incident's effects are
  followed two dependency steps. Spread links carry an attack only.
- **Two forecasts.** Clocks and risk assume nothing more is done. A second forecast counts the teams
  already sent and the repair times owners have promised; it produces "covered" and "expected back".
- **Risk.** `R = 100 x confidence x (0.5 D + 0.3 K + 0.2 U)`, at least 80 when a life-saving consumer
  is on its reserve, at least 60 when the report contradicts an official directive.
- **Attack or fault.** Bayes in log-odds: a base rate (5%, or 15% when the threat level is raised)
  plus ln(LR) of each evidence item E1-E11 (`CONFIG.EVIDENCE`), shown in ICD 203 words ("very
  likely", "almost no chance").
- **CISA severity.** Shown beside R, not instead of it: the six NCISS factors, weighted to 0-100 and
  mapped to CISA's colour levels, at least Severe for a direct threat to health or life (`src/engine/nciss.js`).
- **Tasks.** Repair for the asset (city crew, or liaison with an external owner), protect for each
  critical consumer about to lose a supply, alert for the people served.
- **Dispatch.** Every 10 minutes, highest risk first, each task takes the closest free team with the
  skill. Arrival time comes from distance and speed. No skilled team, a wait over 45 minutes, or a
  missed deadline marks the task for escalation. The commander can send a team before the round.
- **Results feed back.** A finished repair restores the asset; a finished protect task covers the
  consumer. The forecast and the risk change accordingly.

Every number the engine assumes is in `src/engine/config.js`.

## The map

"Real map" uses standard OpenStreetMap tiles, darkened to match the interface. It needs internet,
and the tile server refuses pages opened straight from disk, so run through `npm run dev` or host
the build. If no tile arrives within a few seconds the app switches to the holographic map and says
so. To use another tile provider, edit `src/data/map.js`. Map data © OpenStreetMap contributors.

## What is real and what is not

- **Stand-in:** all of `src/data/team1-city.json` and `team2-reports.json`, including asset
  coordinates, stocks, teams and the scenario.
- **Computed:** inoperability, clocks, risk, tasks, arrival times, dispatch, the brief.
- **Illustrative:** the holographic base map and the individual lights in the 3D street view.
- **The assistant** is rule-based and offline. It does not call a language model.

## Where things are

| Path | What it does |
|---|---|
| `src/data/index.js` | The only place input is read. Swap the two JSON files here |
| `src/engine/world.js` | Indexes the input |
| `src/engine/diim.js` | The cascade model, reserves, and the forecast |
| `src/engine/risk.js` | R and the two floors |
| `src/engine/dispatch.js` | Task rules, arrival time, team matching |
| `src/engine/simulate.js` | The minute-by-minute replay that builds the picture at any time |
| `src/engine/classify.js` | Stand-in for Team 2's scoring rule |
| `src/engine/advisor.js` | The assistant's brief and answers |
| `src/engine/config.js` | Every assumed number |
| `src/components/` | Screens: map, cascade, dispatch, reports, timeline, assistant |
| `src/street/`, `src/scene/` | The 3D street view (three.js) |
| `tools/` | Engine check, JSON output, single-file build |
