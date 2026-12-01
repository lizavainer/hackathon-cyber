import { useEffect, useRef, useState } from 'react'
import { hm } from '../engine/time.js'

export const SEV_CLASS = { Critical: 'crit', High: 'high', Medium: 'med', Low: 'low' }

// Turns "INC-04", "TSK-08", "CF-07", "REP-0019" inside a sentence into links the commander can follow.
const ID = /\b(INC-\d+|TSK-\d+|CF-\d+|REP-\d+)\b/g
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

export function RiskBar({ score, level }) {
  return (
    <span className="riskbar" aria-hidden="true">
      <span className={`riskbar-fill bg-${SEV_CLASS[level]}`} style={{ width: `${Math.min(100, score)}%` }} />
      {[40, 60, 80].map((t) => <span key={t} className="riskbar-tick" style={{ left: `${t}%` }} />)}
    </span>
  )
}

export function Due({ task }) {
  if (task.state === 'done') return <span className="due due-done">done {hm(task.doneAt)}</span>
  if (task.dueAt == null) return null
  if (task.overdue) return <span className="due due-late">{-task.minutesLeft} min late</span>
  return <span className={`due ${task.minutesLeft <= 10 ? 'due-soon' : ''}`}>due {hm(task.dueAt)} · {task.minutesLeft} min</span>
}

export const TASK_STATE = {
  unassigned: 'No owner',
  assigned: 'Assigned, not acknowledged',
  acknowledged: 'Acknowledged',
  in_progress: 'In progress',
  done: 'Done',
}

// Admiralty-style grading as stored in the database: source reliability A-E, information credibility 1-6
export function Grade({ report }) {
  return (
    <span className={`grade grade-${report.source_reliability}`} title={`Source reliability ${report.source_reliability}, information credibility ${report.info_credibility}`}>
      {report.source_reliability}{report.info_credibility}
    </span>
  )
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
