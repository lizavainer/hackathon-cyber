import { STREET, INCIDENT } from './data/streetlights'

// Overlay with the incident summary and the selected light's details
export default function Panel({ lights, selectedId, onSelect }) {
  const issues = lights.filter((l) => l.status !== 'ok')
  const selected = lights.find((l) => l.id === selectedId)

  return (
    <>
      <header className="hud-title">
        <div className="hud-kicker">UNIFIED CRISIS COMMAND CENTER</div>
        <div className="hud-name">{STREET.name}</div>
        <div className="hud-sub">{STREET.district} · Live infrastructure view</div>
      </header>

      <aside className="panel">
        <div className="stats">
          <Stat label="Streetlights" value={lights.length} />
          <Stat label="Online" value={lights.length - issues.length} />
          <Stat label="Issues" value={issues.length} bad />
        </div>

        <section className="card card-incident">
          <div className="card-head">
            <span className="sev">{INCIDENT.severity}</span>
            <span className="muted">{INCIDENT.id} · opened {INCIDENT.opened}</span>
          </div>
          <h2>{INCIDENT.title}</h2>
          <div className="risk">
            <span className="muted">Risk / Impact</span>
            <div className="bar">
              <div style={{ width: `${INCIDENT.riskScore}%` }} />
            </div>
            <span>{INCIDENT.riskScore}</span>
          </div>

          <h3>Affected lights</h3>
          <ul className="list">
            {issues.map((l) => (
              <li
                key={l.id}
                className={l.id === selectedId ? 'active' : ''}
                onClick={() => onSelect(l.id === selectedId ? null : l.id)}
              >
                <span className="dot" />
                <b>{l.id}</b>
                <span className="muted">{l.status}</span>
                <span className="since">{l.since}</span>
              </li>
            ))}
          </ul>

          <h3>Linked events</h3>
          <ul className="timeline">
            {INCIDENT.linked.map((e) => (
              <li key={e.time + e.source}>
                <span className="since">{e.time}</span>
                <span className="src">{e.source}</span> {e.text}
              </li>
            ))}
          </ul>

          <h3>Recommended actions</h3>
          <ol className="actions">
            {INCIDENT.actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        </section>

        {selected && (
          <section className={`card ${selected.status !== 'ok' ? 'card-bad' : ''}`}>
            <div className="card-head">
              <b>{selected.id}</b>
              <button className="close" onClick={() => onSelect(null)}>
                ×
              </button>
            </div>
            <dl>
              <dt>Status</dt>
              <dd className="cap">{selected.status === 'ok' ? 'Online' : selected.status}</dd>
              <dt>Location</dt>
              <dd>
                {STREET.name}, {selected.z > 0 ? 'north' : 'south'} side
              </dd>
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

        <div className="legend">
          <span>
            <i className="lg-ok" /> Online
          </span>
          <span>
            <i className="lg-bad" /> Fault
          </span>
          <span className="muted">Drag to orbit · scroll to zoom · click a light</span>
        </div>
      </aside>
    </>
  )
}

function Stat({ label, value, bad }) {
  return (
    <div className={`stat ${bad ? 'stat-bad' : ''}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}
