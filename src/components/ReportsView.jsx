import { hm } from '../engine/time.js'
import { Kind, Sev } from './bits.jsx'
import { Signals } from './IncidentQueue.jsx'

// What comes in from the classification engine: every report, attack or fault, and why.
export default function ReportsView({ snap, highlight, onRef }) {
  const rows = [...snap.incidents].sort((a, b) => b.openedAt - a.openedAt)
  const n = (label) => snap.incidents.filter((i) => i.label === label).length
  return (
    <div className="view reports">
      <div className="view-head">
        <h2>Reports: attack or fault</h2>
        <span className="muted">
          {rows.length} reports so far: {n('attack')} attack, {n('fault')} fault, {n('unclear')} unclear. Every report is an incident. The score comes from the classification engine.
        </span>
      </div>
      {rows.length === 0 && <p className="empty">No report has arrived yet.</p>}
      <div className="report-grid">
        {rows.map((i) => (
          <article key={i.id} id={`rep-${i.id}`} className={`report report-${i.label} ${highlight === i.id ? 'flash' : ''}`}>
            <div className="report-top">
              <span className="mono">{hm(i.openedAt)}</span>
              <button type="button" className="ref" onClick={() => onRef(i.id)}>{i.id}</button>
              <Kind label={i.label} p={i.p} />
              {i.risk && <Sev level={i.risk.severity} />}
              {i.risk && <span className="muted small">R {i.risk.score}</span>}
            </div>
            <div className="report-title">{i.title}</div>
            <p className="small">"{i.text}" <span className="muted">{i.source}</span></p>
            <Signals score={i.score} />
            {i.scores.length > 1 && <p className="small muted">Rescored: {i.scores.map((s) => `${hm(s.at)} ${Math.round(s.p * 100)}%`).join(' → ')}</p>}
          </article>
        ))}
      </div>
    </div>
  )
}
