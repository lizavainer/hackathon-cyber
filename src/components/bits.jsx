import { useEffect, useRef, useState } from 'react'
import { hm } from '../engine/time.js'

export const SEV_CLASS = { Critical: 'crit', High: 'high', Medium: 'med', Low: 'low' }

// what the commander reads for each asset state
export const STATUS = {
  ok: { label: 'Working', tone: 'ok' },
  at_risk: { label: 'At risk', tone: 'warn' },
  reserve: { label: 'On reserve', tone: 'warn' },
  degraded: { label: 'Degraded', tone: 'bad' },
  down: { label: 'Out', tone: 'bad' },
}

export const TASK_STATE = {
  waiting: 'Waiting for the next round',
  en_route: 'On the way',
  on_site: 'On site',
  done: 'Done',
  cancelled: 'No longer needed',
}
export const TASK_TYPE = { repair: 'Repair', protect: 'Protect', alert: 'Alert' }

export const shortName = (name) => name.replace(/\s*\(.*\)$/, '').replace(/, Shkhuna /, ', ')

// Turns "R-04" and "TSK-08" inside a sentence into links the commander can follow.
const ID = /\b(R-\d+|TSK-\d+)\b/g
export function Linked({ text, onRef }) {
  const parts = String(text).split(ID)
  return parts.map((p, i) =>
    i % 2 ? (
      <button key={i} type="button" className="ref" onClick={(e) => { e.stopPropagation(); onRef(p) }}>
        {p}
      </button>
    ) : (
      p
    ),
  )
}

export function Sev({ level }) {
  return <span className={`sev sev-${SEV_CLASS[level]}`}>{level}</span>
}

// attack or fault, with the probability Team 2's engine gave it
export function Kind({ label, p }) {
  return <span className={`kind kind-${label}`}>{label} {Math.round(p * 100)}%</span>
}

// CISA Cyber Incident Severity Schema level, in its colour
export function Cisa({ cisa }) {
  return <span className={`cisa cisa-${cisa.color}`} title={`CISA severity ${cisa.score}${cisa.raised ? `, raised from ${cisa.baseLevel}` : ''}`}>CISA {cisa.level}</span>
}

export function RiskBar({ score, level }) {
  return (
    <span className="riskbar" aria-hidden="true">
      <span className={`riskbar-fill bg-${SEV_CLASS[level]}`} style={{ width: `${Math.min(100, score)}%` }} />
      {[40, 60, 80].map((t) => <span key={t} className="riskbar-tick" style={{ left: `${t}%` }} />)}
    </span>
  )
}

// where a task stands, in a few words
export function TaskLine({ task, snap }) {
  const team = task.team ? snap.teamById[task.team]?.name : null
  if (task.state === 'done') return <span className="due due-done">{team}, done {hm(task.doneAt)}</span>
  if (task.state === 'cancelled') return <span className="due">no longer needed</span>
  if (task.state === 'en_route') return <span className="due">{team}, arrives {hm(task.arriveAt)}, ready {hm(task.doneAt)}</span>
  if (task.state === 'on_site') return <span className="due">{team} on site, ready {hm(task.doneAt)}</span>
  if (task.escalate) return <span className="due due-late">{task.escalate}</span>
  if (task.proposal) return <span className="due due-soon">{snap.teamById[task.proposal.team].name} leaves at {hm(snap.cycle.next)}{task.proposal.eta ? `, ${task.proposal.eta} min away` : ''}</span>
  if (task.earliest) return <span className="due">{snap.teamById[task.earliest.team].name} is next free at {hm(task.earliest.startAt)}</span>
  return null
}

export function useSize() {
  const ref = useRef(null)
  const [size, setSize] = useState([0, 0])
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, size]
}
