# Unified Crisis Command Center: 3D Street View

A holographic, wireframe 3D view of one street (Herzl St.). It shows the streetlights' live status, and the faults
show up as red pulsing dots with marker beams. Built for the hackathon challenge "Unified Crisis Command Center".

## Run it

```bash
npm install
npm run dev      # open the URL it prints (usually http://localhost:5173)
npm run build    # production build in dist/
```

Drag to orbit, scroll to zoom, and click a light (in the scene or in the panel) to see its details.

## Stack

- **Three.js** via **React Three Fiber**: the 3D scene in React
- **@react-three/drei**: orbit controls, grid, HTML labels in 3D
- **@react-three/postprocessing**: bloom (the glow) and vignette
- **Vite**: dev server and build

## Where things are

| File | What it does |
|---|---|
| `src/data/streetlights.js` | **Mock data.** Street info, light statuses (`ISSUES`), the incident, linked events and recommended actions. Edit this or replace it with an API call. |
| `src/scene/City.jsx` | Generated buildings: transparent blue volumes plus bright edges and floor lines |
| `src/scene/Street.jsx` | Road, cross street, lane markings, crosswalks, ground grid |
| `src/scene/StreetLights.jsx` | Light poles. OK lights have a cyan lamp and a light cone. Faulty ones have a red pulsing lamp, ground ring and beam. |
| `src/scene/DataParticles.jsx` | Rising data dots and floating readouts |
| `src/Panel.jsx` | Side panel with stats, the incident card, linked events, actions and the selected light |

## Adding a new fault

Add an entry to `ISSUES` in `src/data/streetlights.js`:

```js
'SL-12': { status: 'offline', issue: 'Lamp burned out', since: '11:05' },
```

Statuses: `ok`, `offline` (steady red pulse) or `flicker` (irregular red flicker).

## Connecting real data

Replace the `LIGHTS` export with data fetched from your backend, for example `useEffect` + `fetch('/api/lights')`
in `App.jsx`, and keep the same shape: `{ id, x, z, status, issue, since }`.
