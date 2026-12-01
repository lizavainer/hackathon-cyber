import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { T_START, T_END, T_DATA_END } from './engine/model.js'
import { snapshot, nextTaskId } from './engine/snapshot.js'
import { hm } from './engine/time.js'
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
  { id: 'cascade', label: 'Cascade' },
  { id: 'tasks', label: 'Tasks and teams' },
  { id: 'reports', label: 'Reports and conflicts' },
  { id: 'timeline', label: 'Timeline' },
]
const LATEST = Math.ceil(T_DATA_END / 60000) * 60000

export default function App() {
  const [now, setNow] = useState(LATEST)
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
  const actionSeq = useRef(0)

  // the scenario clock
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => {
      setNow((t) => {
        const next = t + speed * 250
        if (next >= T_END) {
          setPlaying(false)
          return T_END
        }
        return next
      })
    }, 250)
    return () => clearInterval(id)
  }, [playing, speed])

  const snap = useMemo(() => snapshot(now, actions), [now, actions])

  // space bar: play or pause, unless the commander is typing a question
  useEffect(() => {
    const onKey = (e) => {
      if (e.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)) return
      e.preventDefault()
      setPlaying((p) => !p)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // announce incidents as they open during playback
  const seen = useRef(snap.incidents.length)
  useEffect(() => {
    if (playing && snap.incidents.length > seen.current) {
      const newest = [...snap.incidents].sort((a, b) => b.openedAt - a.openedAt)[0]
      setToast({ id: newest.id, title: newest.title, severity: newest.risk.severity, at: newest.openedAt })
    }
    if (!playing) setToast(null)
    seen.current = snap.incidents.length
  }, [snap.incidents.length, playing])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(t)
  }, [toast])

  // drop a selection that does not exist at the current time
  useEffect(() => {
    if (selected?.type === 'incident' && !snap.incidentById[selected.id]) setSelected(null)
  }, [snap, selected])

  const act = useCallback((a) => {
    actionSeq.current += 1
    setActions((list) => [...list, { ...a, id: `ACT-${actionSeq.current}` }])
  }, [])

  const assign = useCallback((task, team) => act({ type: 'assign', at: now, task, team }), [act, now])

  const decide = useCallback(
    (d, option) => {
      let n = 0
      const effects = option.effects.map((e) => (e.createTask ? { createTask: { ...e.createTask, id: nextTaskId(snap, n++) } } : e))
      act({ type: 'decide', at: now, conflict: d.id, incident: d.incident, label: option.label, question: d.question, effects })
    },
    [act, now, snap],
  )

  const undo = useCallback((id) => setActions((list) => list.filter((a) => a.id !== id)), [])

  const restart = () => {
    setActions([])
    setSelected(null)
    setNow(T_START)
    setPlaying(true)
  }

  // follow a reference such as INC-04, TSK-08, CF-07 or REP-0019
  const onRef = useCallback((id) => {
    if (!id) return
    if (id.startsWith('INC')) setSelected({ type: 'incident', id })
    else if (id.startsWith('TSK')) { setView('tasks'); setHighlight({ id, n: Date.now() }) }
    else if (id.startsWith('CF') || id.startsWith('REP')) { setView('reports'); setHighlight({ id, n: Date.now() }) }
  }, [])

  const onGo = useCallback((go) => {
    if (!go) return
    if (go.view === 'assistant-decisions') setAssistantTab('decisions')
    else if (go.view) setView(go.view)
    if (go.incident) setSelected({ type: 'incident', id: go.incident })
    if (go.asset) setSelected({ type: 'asset', id: go.asset })
  }, [])

  useEffect(() => {
    if (!highlight) return
    const prefix = highlight.id.startsWith('TSK') ? 'task' : highlight.id.startsWith('CF') ? 'cf' : 'rep'
    const el = document.getElementById(`${prefix}-${highlight.id}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const t = setTimeout(() => setHighlight(null), 2600)
    return () => clearTimeout(t)
  }, [highlight])

  const selectedIncident = selected?.type === 'incident' ? selected.id : null

  return (
    <div className="app">
      <TopBar
        snap={snap}
        now={now}
        setNow={(t) => setNow(Math.max(T_START, Math.min(T_END, t)))}
        playing={playing}
        setPlaying={setPlaying}
        speed={speed}
        setSpeed={setSpeed}
        onRestart={restart}
        onKpi={(v) => onGo({ view: v })}
      />

      <IncidentQueue
        snap={snap}
        selectedId={selectedIncident}
        onSelect={setSelected}
        onHover={setHovered}
        onRef={onRef}
        onAssign={assign}
        onStreet={HAS_3D ? () => setStreet(true) : null}
      />

      <main className="centre">
        <nav className="views" aria-label="Views">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>{v.label}</button>
          ))}
        </nav>
        <div className="view-wrap">
          {view === 'map' && (
            <MapView snap={snap} selected={selected} hovered={hovered} onSelect={setSelected} onRef={onRef} onGo={onGo} onStreet={HAS_3D ? () => setStreet(true) : null} />
          )}
          {view === 'cascade' && <CascadeView snap={snap} selected={selected} onSelect={setSelected} />}
          {view === 'tasks' && <TasksView snap={snap} highlight={highlight?.id} onRef={onRef} onAssign={assign} />}
          {view === 'reports' && <ReportsView snap={snap} highlight={highlight?.id} onRef={onRef} />}
          {view === 'timeline' && <TimelineView snap={snap} selectedId={selectedIncident} onSelect={setSelected} onRef={onRef} />}
          {toast && (
            <button type="button" className={`toast toast-${toast.severity.toLowerCase()}`} onClick={() => { setSelected({ type: 'incident', id: toast.id }); setToast(null) }}>
              <b>{hm(toast.at)} new incident {toast.id}</b> {toast.title}
            </button>
          )}
        </div>
      </main>

      <Assistant
        snap={snap}
        tab={assistantTab}
        setTab={setAssistantTab}
        onRef={onRef}
        onGo={onGo}
        onAssign={assign}
        onDecide={decide}
        onUndo={undo}
      />

      {street && StreetView && (
        <Suspense fallback={<div className="street-loading">Loading the 3D street…</div>}>
          <StreetView snap={snap} onClose={() => setStreet(false)} />
        </Suspense>
      )}
    </div>
  )
}
