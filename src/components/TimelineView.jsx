import { useState } from 'react'
import { hm, MIN } from '../engine/time.js'
import { SEV_CLASS, useSize, Linked } from './bits.jsx'

const KINDS = {
  report: { label: 'Report', shape: 'diamond', cls: 'k-open' },
  attack: { label: 'Classified attack', shape: 'tri', cls: 'k-debunk-fill' },
  fault: { label: 'Classified fault', shape: 'tri', cls: 'k-link' },
  unclear: { label: 'Classified unclear', shape: 'tri', cls: 'k-conflict' },
  rescored: { label: 'Rescored', shape: 'tri', cls: 'k-conflict' },
  task_created: { label: 'Task created', shape: 'square', cls: 'k-task' },
  dispatched: { label: 'Team sent', shape: 'square', cls: 'k-assign' },
  arrived: { label: 'Team arrived', shape: 'dot', cls: 'k-assign' },
  task_done: { label: 'Task done', shape: 'square', cls: 'k-done' },
  task_cancelled: { label: 'Task dropped', shape: 'cross', cls: 'k-debunk' },
  resolved: { label: 'Resolved', shape: 'diamond', cls: 'k-done' },
  directive: { label: 'Official directive', shape: 'star', cls: 'k-decision' },
}
const LEGEND = ['report', 'attack', 'fault', 'task_created', 'dispatched', 'task_done', 'resolved', 'directive']

function Mark({ shape, x, y, cls, title, hollow }) {
  const common = { className: `mark ${cls} ${hollow ? 'hollow' : ''}` }
  const t = title ? <title>{title}</title> : null
  if (shape === 'diamond') return <path {...common} d={`M${x},${y - 5}l5,5-5,5-5-5z`}>{t}</path>
  if (shape === 'tri') return <path {...common} d={`M${x},${y - 5}l5,9h-10z`}>{t}</path>
  if (shape === 'square') return <rect {...common} x={x - 3.5} y={y - 3.5} width="7" height="7" rx="1">{t}</rect>
  if (shape === 'cross') return <path {...common} d={`M${x - 4},${y - 4}l8,8M${x + 4},${y - 4}l-8,8`}>{t}</path>
  if (shape === 'star') return <path {...common} d={`M${x},${y - 7}l2,5 5,.5-4,3.5 1.2,5.2L${x},${y + 4.5}l-4.2,2.7 1.2-5.2-4-3.5 5-.5z`}>{t}</path>
  return <circle {...common} cx={x} cy={y} r="3">{t}</circle>
}

// One clock for everything: reports, classification, dispatch, and what the forecast expects next.
export default function TimelineView({ snap, selectedId, onSelect, onRef }) {
  const [ref, [W]] = useSize()
  const [filter, setFilter] = useState(null)
  const world = snap.world
  const lanes = [...snap.incidents].sort((a, b) => a.openedAt - b.openedAt)
  const LABEL = 250
  const ROW = 34
  const start = world.t0
  const end = Math.max(snap.at + 90 * MIN, start + 60 * MIN)
  const x = (t) => LABEL + ((Math.min(t, end) - start) / (end - start)) * Math.max(100, W - LABEL - 24)
  const forecastY = 30 + lanes.length * ROW + ROW / 2
  const H = forecastY + ROW / 2 + 10
  const ticks = []
  for (let t = Math.ceil(start / (20 * MIN)) * 20 * MIN; t <= end; t += 20 * MIN) ticks.push(t)
  const events = snap.events.filter((e) => !filter || e.kind === filter)
  const coming = snap.coming.filter((e) => e.at <= end)
  const log = [...events].reverse().slice(0, 80)
  const rounds = []
  for (let t = Math.ceil(start / (10 * MIN)) * 10 * MIN; t <= end; t += 10 * MIN) rounds.push(t)

  return (
    <div className="view timeline">
      <div className="view-head">
        <h2>Timeline</h2>
        <span className="muted">{snap.events.length} events so far. Right of the white line is the forecast. Small ticks at the top are the dispatch rounds.</span>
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
        <svg width={Math.max(W, 300)} height={H} className="lanes">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1="22" y2={H} className="tick" />
              <text x={x(t)} y="14" textAnchor="middle" className="tick-label">{hm(t)}</text>
            </g>
          ))}
          {rounds.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1="18" y2="24" className="round" />)}
          {lanes.map((inc, i) => {
            const y = 30 + i * ROW + ROW / 2
            const sev = SEV_CLASS[inc.risk?.severity ?? 'Low']
            const until = inc.resolvedAt ?? snap.at
            return (
              <g key={inc.id} className={`lane ${selectedId === inc.id ? 'sel' : ''}`} onClick={() => onSelect({ type: 'incident', id: inc.id })}>
                <rect x="0" y={y - ROW / 2 + 1} width={Math.max(W, 300)} height={ROW - 2} className="lane-bg" />
                <text x="8" y={y - 3} className="lane-id">{inc.id} <tspan className={`fg-${sev}`}>{inc.risk?.score ?? ''}</tspan> <tspan className={`lane-kind kind-text-${inc.label}`}>{inc.label}</tspan></text>
                <text x="8" y={y + 10} className="lane-title">{inc.title.length > 40 ? inc.title.slice(0, 39) + '…' : inc.title}</text>
                <rect x={x(inc.openedAt)} y={y - 3} width={Math.max(2, x(until) - x(inc.openedAt))} height="6" rx="3" className={`life bg-${sev}`} />
              </g>
            )
          })}
          <g>
            <text x="8" y={forecastY + 4} className="lane-id">Forecast</text>
            {coming.map((e, i) => (
              <Mark key={i} shape={e.kind === 'forecast_up' || e.kind === 'forecast_done' ? 'square' : e.kind === 'forecast_arrive' ? 'dot' : 'diamond'} cls={e.kind === 'forecast_up' || e.kind === 'forecast_done' ? 'k-done' : e.kind === 'forecast_arrive' ? 'k-assign' : 'k-conflict'} x={x(e.at)} y={forecastY} hollow title={`${hm(e.at)} ${e.text}`} />
            ))}
          </g>
          {events.map((e) => {
            const lane = lanes.findIndex((l) => l.id === e.incident)
            const k = KINDS[e.kind] ?? KINDS.report
            return <Mark key={e.id} shape={k.shape} cls={k.cls} x={x(e.at)} y={lane < 0 ? forecastY : 30 + lane * ROW + ROW / 2} title={`${hm(e.at)} ${k.label}: ${e.text}`} />
          })}
          <line x1={x(snap.at)} x2={x(snap.at)} y1="18" y2={H} className="nowline" />
        </svg>
      </div>

      <div className="panel log">
        <h3>{filter ? KINDS[filter].label : 'Event log'}, newest first</h3>
        {log.length === 0 && <p className="muted small">Nothing has happened yet. Press play, or drag the clock forward.</p>}
        <ul className="rows">
          {log.map((e) => (
            <li key={e.id} className="logrow">
              <span className="mono">{hm(e.at)}</span>
              <span className={`logkind ${KINDS[e.kind]?.cls ?? ''}`}>{KINDS[e.kind]?.label ?? e.kind}</span>
              <span><Linked text={`${e.incident && !e.text.startsWith(e.incident) && !e.task ? `${e.incident} ` : ''}${e.text}`} onRef={onRef} /></span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
