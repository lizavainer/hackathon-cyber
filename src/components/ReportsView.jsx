import { sourceLabel, reports as ALL_REPORTS } from '../engine/model.js'
import { hm } from '../engine/time.js'
import { Grade, Linked } from './bits.jsx'

const byId = Object.fromEntries(ALL_REPORTS.map((r) => [r.id, r]))

// Where the picture comes from: every report, how far it is trusted, and where reports disagree.
export default function ReportsView({ snap, highlight, onRef }) {
  const rows = [...snap.incoming, ...snap.reports].sort((a, b) => b.ingestedAt - a.ingestedAt)
  const k = snap.kpi
  return (
    <div className="view reports">
      <div className="view-head">
        <h2>Reports and conflicts</h2>
        <span className="muted">
          {k.reports} reports from {k.sources} sources became {snap.incidents.length} incidents. {k.debunked} debunked, {snap.conflicts.length} conflicts found.
        </span>
      </div>

      <div className="reports-grid">
        <div className="panel">
          <h3>Incoming reports, newest first</h3>
          {rows.length === 0 && <p className="empty">No reports have arrived yet.</p>}
          <ul className="feed">
            {rows.map((r) => {
              const pending = r.processedAt > snap.now
              return (
                <li key={r.id} id={`rep-${r.id}`} className={`feed-row ${r.verification_status} ${highlight === r.id ? 'flash' : ''}`}>
                  <span className="mono">{hm(r.reportedAt)}</span>
                  <div>
                    <div className="small">
                      <b>{sourceLabel(r.source)}</b> <Grade report={r} />{' '}
                      {pending ? <span className="ver">processing</span> : <span className={`ver ver-${r.verification_status}`}>{r.verification_status}</span>}
                      <span className="muted"> · {r.address}</span>
                    </div>
                    <div className="rtext">{r.description}</div>
                    <div className="small muted">
                      {r.id} · confidence {r.confidence}
                      {!pending && <> · {r.link_method.replace(/\s*\(.*\)$/, '')}{r.match_score != null ? `, match ${r.match_score}` : ''}</>}
                    </div>
                  </div>
                  {pending ? <span className="muted">…</span> : <button type="button" className="ref" onClick={() => onRef(r.incident_id)}>{r.incident_id}</button>}
                </li>
              )
            })}
          </ul>
        </div>

        <div className="panel">
          <h3>Where reports disagree</h3>
          {snap.conflicts.length === 0 && <p className="empty">No conflicting reports so far.</p>}
          {[...snap.conflicts].sort((a, b) => (a.state === 'open' ? 0 : 1) - (b.state === 'open' ? 0 : 1) || b.detectedAt - a.detectedAt).map((c) => (
            <div key={c.id} id={`cf-${c.id}`} className={`conflict conflict-${c.state} ${highlight === c.id ? 'flash' : ''}`}>
              <div className="conflict-top">
                <span className="mono">{c.id}</span>
                <b>{c.type}</b>
                <span className={`tag ${c.state === 'open' ? (c.overdue ? 'tag-bad' : 'tag-warn') : 'tag-ok'}`}>
                  {c.state === 'open' ? (c.deadlineAt ? `open, ${c.overdue ? 'was due' : 'due'} ${hm(c.deadlineAt)}` : 'open') : c.state === 'decided' ? 'decided by commander' : 'settled by rule'}
                </span>
              </div>
              {[c.report_a, c.report_b].filter(Boolean).map((id) => (
                <div key={id} className={`conflict-rep ${byId[id].verification_status}`}>
                  <span className="mono">{hm(byId[id].reportedAt)}</span> {sourceLabel(byId[id].source)} <Grade report={byId[id]} />: {byId[id].description}
                </div>
              ))}
              <div className="small"><span className="muted">Policy:</span> {c.decision ? <>Commander chose: <b>{c.decision.label}</b></> : c.policy}</div>
              <div className="small muted">
                Found by {c.detected_by === 'llm' ? 'language model' : 'rule'} at {hm(c.detectedAt)} in <Linked text={c.incident ?? ''} onRef={onRef} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
