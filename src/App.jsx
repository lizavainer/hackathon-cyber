import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { city, reports, standin } from './data/index.js'
import { createWorld } from './engine/world.js'
import { createSnapshotter } from './engine/simulate.js'
import { hm, MIN } from './engine/time.js'
import TopBar from './components/TopBar.jsx'
import IncidentQueue from './components/IncidentQueue.jsx'
import MapView from './components/MapView.jsx'
import CascadeView from './components/CascadeView.jsx'
import TasksView from './components/TasksView.jsx'
import ReportsView from './components/ReportsView.jsx'
import TimelineView from './components/TimelineView.jsx'
import Assistant from './components/Assistant.jsx'
import { StreetView, HAS_3D } from './street/index.js'

const VIEWS = [
  { id: 'map', label: 'Situation map' },
  { id: 'cascade', label: 'Cascade and clocks' },
  { id: 'tasks', label: 'Dispatch' },
  { id: 'reports', label: 'Attack or fault' },
  { id: 'timeline', label: 'Timeline' },
]

const world = createWorld(city, reports)
const snapshotAt = createSnapshotter(world)

// Open on the moment that tells the story: just after the first attack reports, before the first
// dispatch round answers them. Falls back to the last report if the data has no attack.
const firstAttack = world.reports.filter((r) => r.scores.at(-1).label === 'attack')[1] ?? world.reports.at(-1)
const OPENING = Math.min(world.tEnd, Math.floor(firstAttack.at / MIN) * MIN + 2 * MIN)

export default function App() {
  const [now, setNow] = useState(OPENING)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(60)
  const [actions, setActions] = useState([])
  const [view, setView] = useState('map')
  const [selected, setSelected] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [assistantTab, setAssistantTab] = useState('brief')
  const [highlight, setHighlight] = useState(null)
  const [street, setStreet] = useState(false)
  const [toast, setToast] = useState(null)

  // the scenario clock
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => {
      setNow((t) => {
        const next = t + speed * 250
        if (next >= world.tEnd) {
          setPlaying(false)
          return world.tEnd
        }
        return next
      })
    }, 250)
    return () => clearInterval(id)
  }, [playing, speed])

  const snap = useMemo(() => snapshotAt(now, actions), [now, actions])

  // space bar: play or pause from anywhere, unless the commander is typing a question
  useEffect(() => {
    const onKey = (e) => {
      if (e.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
      e.preventDefault()
      setPlaying((p) => !p)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // announce reports as they arrive during playback
  const seen = useRef(snap.incidents.length)
  useEffect(() => {
    if (playing && snap.incidents.length > seen.current) {
      const newest = [...snap.incidents].sort((a, b) => b.openedAt - a.openedAt)[0]
      setToast({ id: newest.id, title: newest.title, severity: newest.risk.severity, label: newest.label, p: newest.p, at: newest.openedAt })
    }
    if (!playing) setToast(null)
    seen.current = snap.incidents.length
  }, [snap.incidents.length, playing]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(t)
  }, [toast])

  // drop a selection that does not exist at the current time
  useEffect(() => {
    if (selected?.type === 'incident' && !snap.incidentById[selected.id]) setSelected(null)
  }, [snap, selected])

  // the commander sends a team before the automatic round does
  const dispatch = useCallback((task, team) => setActions((list) => [...list, { type: 'dispatch', at: Math.floor(now / MIN) * MIN, task, team }]), [now])

  const restart = () => {
    setActions([])
    setSelected(null)
    setNow(world.t0)
    setPlaying(true)
  }

  // follow a reference such as R-04 or TSK-08
  const onRef = useCallback((id) => {
    if (!id) return
    if (id.startsWith('R-')) setSelected({ type: 'incident', id })
    else if (id.startsWith('TSK')) {
      setView('tasks')
      setHighlight({ id, n: Date.now() })
    }
  }, [])

  const onGo = useCallback((go) => {
    if (!go) return
    if (go.view) setView(go.view)
    if (go.incident) setSelected({ type: 'incident', id: go.incident })
    if (go.asset) setSelected({ type: 'asset', id: go.asset })
  }, [])

  useEffect(() => {
    if (!highlight) return
    document.getElementById(`task-${highlight.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const t = setTimeout(() => setHighlight(null), 2600)
    return () => clearTimeout(t)
  }, [highlight])

  const selectedIncident = selected?.type === 'incident' ? selected.id : null
  const openStreet = HAS_3D ? () => setStreet(true) : null

  return (
    <div className="app">
      <TopBar
        world={world}
        snap={snap}
        now={now}
        setNow={(t) => setNow(Math.max(world.t0, Math.min(world.tEnd, t)))}
        playing={playing}
        setPlaying={setPlaying}
        speed={speed}
        setSpeed={setSpeed}
        onRestart={restart}
        onKpi={(v) => onGo({ view: v })}
        standin={standin}
      />

      <IncidentQueue snap={snap} selectedId={selectedIncident} onSelect={setSelected} onHover={setHovered} onRef={onRef} onDispatch={dispatch} onStreet={openStreet} />

      <main className="centre">
        <nav className="views" aria-label="Views">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>{v.label}</button>
          ))}
        </nav>
        <div className="view-wrap">
          {view === 'map' && <MapView snap={snap} selected={selected} hovered={hovered} onSelect={setSelected} onRef={onRef} onGo={onGo} onStreet={openStreet} />}
          {view === 'cascade' && <CascadeView snap={snap} selected={selected} onSelect={setSelected} onRef={onRef} />}
          {view === 'tasks' && <TasksView snap={snap} highlight={highlight?.id} onRef={onRef} onDispatch={dispatch} />}
          {view === 'reports' && <ReportsView snap={snap} highlight={highlight?.id} onRef={onRef} />}
          {view === 'timeline' && <TimelineView snap={snap} selectedId={selectedIncident} onSelect={setSelected} onRef={onRef} />}
          {toast && (
            <button type="button" className={`toast toast-${toast.severity.toLowerCase()}`} onClick={() => { setSelected({ type: 'incident', id: toast.id }); setToast(null) }}>
              <b>{hm(toast.at)} {toast.id}</b> {toast.title} <span className={`kind kind-${toast.label}`}>{toast.label} {Math.round(toast.p * 100)}%</span>
            </button>
          )}
        </div>
      </main>

      <Assistant snap={snap} tab={assistantTab} setTab={setAssistantTab} onRef={onRef} onGo={onGo} />

      {street && StreetView && (
        <Suspense fallback={<div className="street-loading">Loading the 3D street…</div>}>
          <StreetView snap={snap} onClose={() => setStreet(false)} />
        </Suspense>
      )}
    </div>
  )
}
