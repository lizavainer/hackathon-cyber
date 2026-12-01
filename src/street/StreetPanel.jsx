import { STREET } from '../data/streetlights'
import { sourceLabel, teamById } from '../engine/model.js'
import { hm, hms } from '../engine/time.js'

// Overlay for the 3D street: the power incident from the live picture, and the selected light.
export default function StreetPanel({ snap, lights, selectedId, onSelect, onClose }) {
  const issues = lights.filter((l) => l.status !== 'ok')
  const selected = lights.find((l) => l.id === selectedId)
  const incident = snap.ranked.find((i) => i.risk.affected.includes(STREET.feeder))

  return (
    <>
      <header className="st-title">
        <div className="st-kicker">Unified Crisis Command Center · street view</div>
        <div className="st-name">{STREET.name}</div>
        <div className="st-sub">{STREET.district} · {hms(snap.now)}</div>
      </header>

      <button type="button" className="st-back" onClick={onClose}>Back to the city picture</button>

      <aside className="st-panel">
        <div className="st-stats">
          <Stat label="Streetlights" value={lights.length} />
          <Stat label="Lit" value={lights.length - issues.length} />
          <Stat label="Dark or unstable" value={issues.length} bad={issues.length > 0} />
        </div>

        {incident ? (
          <section className="st-card st-card-incident">
            <div className="st-card-head">
              <span className="st-sev">{incident.risk.severity}</span>
              <span className="st-muted">{incident.id} · opened {hm(incident.openedAt)}</span>
            </div>
            <h2>{incident.title}</h2>
            <div className="st-risk">
              <span className="st-muted">Risk / impact</span>
              <div className="st-bar"><div style={{ width: `${incident.risk.score}%` }} /></div>
              <span>{incident.risk.score}</span>
            </div>

            <h3>Lights affected on this street</h3>
            <ul className="st-list">
              {issues.map((l) => (
                <li key={l.id} className={l.id === selectedId ? 'active' : ''} onClick={() => onSelect(l.id === selectedId ? null : l.id)}>
                  <span className="st-dot" />
                  <b>{l.id}</b>
                  <span className="st-muted">{l.status}</span>
                  <span className="st-since">{l.since}</span>
                </li>
              ))}
            </ul>

            <h3>Reports behind this incident</h3>
            <ul className="st-timeline">
              {incident.reports.map((r) => (
                <li key={r.id}>
                  <span className="st-since">{hm(r.reportedAt)}</span>
                  <span className="st-src">{sourceLabel(r.source)}</span> {r.description}
                </li>
              ))}
            </ul>

            <h3>Tasks</h3>
            <ol className="st-actions">
              {incident.tasks.map((t) => (
                <li key={t.id}>
                  {t.title} <span className="st-muted">({t.owner ? teamById[t.owner]?.name ?? t.owner : 'no owner'}, {t.state.replace('_', ' ')})</span>
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <section className="st-card">
            <h2>No outage on this street at {hm(snap.now)}</h2>
            <p className="st-muted">Substation 7 is feeding both sides. Move the clock forward to see the outage arrive.</p>
          </section>
        )}

        {selected && (
          <section className={`st-card ${selected.status !== 'ok' ? 'st-card-bad' : ''}`}>
            <div className="st-card-head">
              <b>{selected.id}</b>
              <button type="button" className="st-close" onClick={() => onSelect(null)} aria-label="Close">×</button>
            </div>
            <dl>
              <dt>Status</dt>
              <dd className="st-cap">{selected.status === 'ok' ? 'Lit' : selected.status}</dd>
              <dt>Location</dt>
              <dd>{selected.x < 0 ? 'West' : 'East'} of the junction, {selected.z > 0 ? 'north' : 'south'} side</dd>
              {selected.issue && (
                <>
                  <dt>Issue</dt>
                  <dd>{selected.issue}</dd>
                  <dt>Since</dt>
                  <dd>{selected.since}</dd>
                </>
              )}
            </dl>
          </section>
        )}

        <div className="st-legend">
          <span><i className="st-lg-ok" /> Lit</span>
          <span><i className="st-lg-bad" /> Dark or unstable</span>
          <span className="st-muted">Illustrative street model. Outage state and incident data are live. Drag to orbit, scroll to zoom, click a light.</span>
        </div>
      </aside>
    </>
  )
}

function Stat({ label, value, bad }) {
  return (
    <div className={`st-stat ${bad ? 'st-stat-bad' : ''}`}>
      <div className="st-stat-value">{value}</div>
      <div className="st-stat-label">{label}</div>
    </div>
  )
}
