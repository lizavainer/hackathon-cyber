import { useState } from 'react'
import { T_START, reports as ALL_REPORTS } from '../engine/model.js'
import { hm, hms, MIN } from '../engine/time.js'
import { SEV_CLASS, useSize, Linked } from './bits.jsx'

const incidentOfReport = Object.fromEntries(ALL_REPORTS.map((r) => [r.id, r.incident_id]))

const KINDS = {
  report_received: { label: 'Report received', shape: 'dot', cls: 'k-report' },
  report_linked: { label: 'Report linked', shape: 'dot', cls: 'k-link' },
  incident_opened: { label: 'Incident opened', shape: 'diamond', cls: 'k-open' },
  incidents_linked: { label: 'Incidents linked', shape: 'diamond', cls: 'k-chain' },
  merge_suggested: { label: 'Merge suggested', shape: 'diamond', cls: 'k-chain' },
  conflict_detected: { label: 'Conflict found', shape: 'tri', cls: 'k-conflict' },
  report_debunked: { label: 'Report debunked', shape: 'cross', cls: 'k-debunk' },
  task_created: { label: 'Task created', shape: 'square', cls: 'k-task' },
  task_assigned: { label: 'Task assigned', shape: 'square', cls: 'k-assign' },
  task_acknowledged: { label: 'Task acknowledged', shape: 'square', cls: 'k-assign' },
  task_completed: { label: 'Task completed', shape: 'square', cls: 'k-done' },
  incident_resolved: { label: 'Incident resolved', shape: 'diamond', cls: 'k-done' },
  decision: { label: 'Commander decision', shape: 'star', cls: 'k-decision' },
}
const LEGEND = ['report_received', 'incident_opened', 'conflict_detected', 'report_debunked', 'task_created', 'task_assigned', 'task_completed', 'decision']

function Mark({ shape, x, y, cls, title }) {
  const common = { className: `mark ${cls}` }
  const t = <title>{title}</title>
  if (shape === 'diamond') return <path {...common} d={`M${x},${y - 5}l5,5-5,5-5-5z`}>{t}</path>
  if (shape === 'tri') return <path {...common} d={`M${x},${y - 5}l5,9h-10z`}>{t}</path>
  if (shape === 'square') return <rect {...common} x={x - 3.5} y={y - 3.5} width="7" height="7" rx="1">{t}</rect>
  if (shape === 'cross') return <path {...common} d={`M${x - 4},${y - 4}l8,8M${x + 4},${y - 4}l-8,8`}>{t}</path>
  if (shape === 'star') return <path {...common} d={`M${x},${y - 7}l2,5 5,.5-4,3.5 1.2,5.2L${x},${y + 4.5}l-4.2,2.7 1.2-5.2-4-3.5 5-.5z`}>{t}</path>
  return <circle {...common} cx={x} cy={y} r="3">{t}</circle>
}

// One clock for everything: cyber, infrastructure, public safety and the commander's own actions.
export default function TimelineView({ snap, selectedId, onSelect, onRef }) {
  const [ref, [W]] = useSize()
  const [filter, setFilter] = useState(null)
  const lanes = [...snap.incidents].sort((a, b) => a.openedAt - b.openedAt)
  const LABEL = 250
  const ROW = 34
  const end = Math.max(snap.now, T_START + 20 * MIN)
  const x = (t) => LABEL + ((t - T_START) / (end - T_START)) * Math.max(100, W - LABEL - 24)
  const laneOf = (e) => e.incident_id ?? incidentOfReport[e.report_id] ?? null
  const H = 30 + lanes.length * ROW + 10
  const ticks = []
  for (let t = Math.ceil(T_START / (10 * MIN)) * 10 * MIN; t <= end; t += 10 * MIN) ticks.push(t)
  const events = snap.events.filter((e) => !filter || e.kind === filter)
  const log = [...events].reverse().slice(0, 80)

  return (
    <div className="view timeline">
      <div className="view-head">
        <h2>Timeline</h2>
        <span className="muted">{snap.events.length} events across {lanes.length} incidents, on one clock</span>
      </div>
      <div className="legend">
        {LEGEND.map((k) => (
          <button key={k} type="button" className={`legend-item ${filter === k ? 'on' : ''}`} onClick={() => setFilter(filter === k ? null : k)}>
            <svg width="14" height="14" aria-hidden="true"><Mark shape={KINDS[k].shape} x={7} y={7} cls={KINDS[k].cls} /></svg>
            {KINDS[k].label}
          </button>
        ))}
      </div>

      <div ref={ref} className="lanes-wrap">
        {lanes.length === 0 ? (
          <p className="empty">Nothing has happened yet. Press play, or drag the clock forward.</p>
        ) : (
          <svg width={Math.max(W, 300)} height={H} className="lanes">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1="22" y2={H} className="tick" />
                <text x={x(t)} y="14" textAnchor="middle" className="tick-label">{hm(t)}</text>
              </g>
            ))}
            {lanes.map((inc, i) => {
              const y = 30 + i * ROW + ROW / 2
              const sev = SEV_CLASS[inc.risk.severity]
              const until = inc.resolvedAt ?? snap.now
              return (
                <g key={inc.id} className={`lane ${selectedId === inc.id ? 'sel' : ''}`} onClick={() => onSelect({ type: 'incident', id: inc.id })}>
                  <rect x="0" y={y - ROW / 2 + 1} width={Math.max(W, 300)} height={ROW - 2} className="lane-bg" />
                  <text x="8" y={y - 3} className="lane-id">{inc.id} <tspan className={`fg-${sev}`}>{inc.risk.score}</tspan></text>
                  <text x="8" y={y + 10} className="lane-title">{inc.title.length > 40 ? inc.title.slice(0, 39) + '…' : inc.title}</text>
                  <rect x={x(inc.openedAt)} y={y - 3} width={Math.max(2, x(until) - x(inc.openedAt))} height="6" rx="3" className={`life bg-${sev}`} />
                  {inc.parent && lanes.findIndex((l) => l.id === inc.parent) >= 0 && (
                    <path
                      className="causal"
                      d={`M${x(inc.openedAt)},${30 + lanes.findIndex((l) => l.id === inc.parent) * ROW + ROW / 2} V${y}`}
                    />
                  )}
                </g>
              )
            })}
            {events.map((e) => {
              const lane = lanes.findIndex((l) => l.id === laneOf(e))
              if (lane < 0) return null
              const k = KINDS[e.kind] ?? KINDS.report_received
              return <Mark key={e.id} shape={k.shape} cls={k.cls} x={x(e.at)} y={30 + lane * ROW + ROW / 2} title={`${hms(e.at)} ${k.label}: ${e.summary}`} />
            })}
            <line x1={x(snap.now)} x2={x(snap.now)} y1="18" y2={H} className="nowline" />
          </svg>
        )}
      </div>

      <div className="panel log">
        <h3>{filter ? KINDS[filter].label : 'Event log'}, newest first</h3>
        <ul className="rows">
          {log.map((e) => (
            <li key={e.id} className="logrow">
              <span className="mono">{hms(e.at)}</span>
              <span className={`logkind ${KINDS[e.kind]?.cls ?? ''}`}>{KINDS[e.kind]?.label ?? e.kind}</span>
              <span><Linked text={e.summary} onRef={onRef} /></span>
              <span className="muted small">{e.actor}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
