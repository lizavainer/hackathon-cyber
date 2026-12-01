import { useEffect, useRef, useState } from 'react'
import { CATEGORY, categoryLabel, sourceLabel, assetById, teamById } from '../engine/model.js'
import { hm } from '../engine/time.js'
import { Icon } from './icons.jsx'
import { Sev, RiskBar, Due, Grade, Linked, SEV_CLASS, TASK_STATE } from './bits.jsx'

const teamName = (id) => (id === 'COMMANDER' ? 'Commander' : teamById[id]?.name ?? id)

export default function IncidentQueue({ snap, selectedId, onSelect, onHover, onRef, onAssign, onStreet }) {
  const [filter, setFilter] = useState('all')
  const [showResolved, setShowResolved] = useState(false)
  const cats = [...new Set(snap.incidents.map((i) => i.category))]
  const resolved = snap.incidents.filter((i) => i.status === 'resolved')
  const rows = [...snap.ranked, ...(showResolved ? resolved : [])].filter((i) => filter === 'all' || i.category === filter)

  return (
    <section className="col queue" aria-label="Incidents ranked by risk">
      <div className="col-head">
        <h2>Incidents by risk</h2>
        <span className="muted">{snap.kpi.reports} {snap.kpi.reports === 1 ? 'report' : 'reports'} → {snap.open.length} open</span>
      </div>
      <div className="chips">
        <button type="button" className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All</button>
        {Object.keys(CATEGORY).filter((c) => cats.includes(c)).map((c) => (
          <button key={c} type="button" className={`chip ${filter === c ? 'on' : ''}`} onClick={() => setFilter(filter === c ? 'all' : c)}>
            <Icon name={c} size={13} /> {categoryLabel(c)}
          </button>
        ))}
      </div>

      <div className="col-body">
        {rows.length === 0 && (
          <p className="empty">
            {snap.incidents.length ? 'No open incident in this domain.' : 'No reports have arrived yet. Press play, or drag the clock forward.'}
          </p>
        )}
        {rows.map((i) => (
          <IncidentCard
            key={i.id}
            inc={i}
            snap={snap}
            open={selectedId === i.id}
            onSelect={onSelect}
            onHover={onHover}
            onRef={onRef}
            onAssign={onAssign}
            onStreet={onStreet}
          />
        ))}
        {resolved.length > 0 && (
          <button type="button" className="link" onClick={() => setShowResolved(!showResolved)}>
            {showResolved ? 'Hide' : 'Show'} {resolved.length} resolved
          </button>
        )}
      </div>
    </section>
  )
}

function IncidentCard({ inc, snap, open, onSelect, onHover, onRef, onAssign, onStreet }) {
  const ref = useRef(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [open])
  const r = inc.risk
  const openTasks = inc.tasks.filter((t) => t.state !== 'done')
  const noOwner = openTasks.filter((t) => t.state === 'unassigned').length
  const decisions = inc.conflicts.filter((c) => c.state === 'open').length
  const sev = SEV_CLASS[r.severity]

  return (
    <article
      ref={ref}
      className={`inc inc-${sev} ${open ? 'open' : ''} ${inc.status === 'resolved' ? 'resolved' : ''}`}
      onMouseEnter={() => onHover(inc.id)}
      onMouseLeave={() => onHover(null)}
    >
      <button type="button" className="inc-head" onClick={() => onSelect(open ? null : { type: 'incident', id: inc.id })} aria-expanded={open}>
        <span className="inc-score">
          <b>{r.score}</b>
          {inc.delta > 0 && <i className="up" title={`Up ${inc.delta} in the last 5 minutes`}>▲ {inc.delta}</i>}
        </span>
        <span className="inc-main">
          <span className="inc-line">
            <Icon name={inc.category} size={14} />
            <span className="inc-id">{inc.id}</span>
            <Sev level={r.severity} />
            {inc.status !== 'open' && <span className="tag">{inc.status}</span>}
            {inc.campaign && <span className="tag tag-campaign" title={inc.campaign}>campaign</span>}
          </span>
          <span className="inc-title">{inc.title}</span>
          <RiskBar score={r.score} level={r.severity} />
          <span className="inc-meta">
            <span>{hm(inc.openedAt)}</span>
            <span>{inc.reports.length} {inc.reports.length === 1 ? 'report' : 'reports'}</span>
            {inc.parent && <span>from {inc.parent}</span>}
            {inc.children.length > 0 && <span>set off {inc.children.length}</span>}
            {noOwner > 0 && <span className="flag-bad">{noOwner} with no owner</span>}
            {decisions > 0 && <span className="flag-warn">decision waiting</span>}
          </span>
        </span>
      </button>

      {open && (
        <div className="inc-detail">
          <h3>Why it scores {r.score}</h3>
          <ScoreBreakdown risk={r} />

          <h3>Why these reports are one incident</h3>
          <p className="prose"><Linked text={inc.linkReason} onRef={onRef} /></p>
          {(inc.parent || inc.children.length > 0) && (
            <p className="chainline">
              {inc.parent && <>Caused by <Linked text={inc.parent} onRef={onRef} />. </>}
              {inc.children.length > 0 && <>Set off <Linked text={inc.children.join(', ')} onRef={onRef} />.</>}
            </p>
          )}

          <h3>Tasks</h3>
          {inc.tasks.length === 0 && <p className="muted small">No tasks yet.</p>}
          <ul className="rows">
            {inc.tasks.map((t) => {
              const s = t.state === 'unassigned' && !t.decision ? snap.suggest(t)[0] : null
              return (
                <li key={t.id} className={`trow trow-${t.state}`}>
                  <div>
                    <span className="mono">{t.id}</span> {t.title}
                    <div className="small">
                      <span className={`pri pri-${t.priority}`}>{t.priority}</span>
                      <span className={t.state === 'unassigned' ? 'flag-bad' : 'muted'}>
                        {t.owner ? teamName(t.owner) : t.decision ? 'Commander decision' : 'No owner'}
                        {t.owner && t.state !== 'done' ? `, ${TASK_STATE[t.state].toLowerCase()}` : ''}
                      </span>
                      <Due task={t} />
                    </div>
                  </div>
                  {s && (
                    <button type="button" className="btn btn-small" onClick={() => onAssign(t.id, s.team)} title={`Matches: ${s.matched.join(', ')}`}>
                      Assign {teamName(s.team)}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>

          {inc.conflicts.length > 0 && (
            <>
              <h3>Conflicting reports</h3>
              <ul className="rows">
                {inc.conflicts.map((c) => (
                  <li key={c.id} className="crow">
                    <div>
                      <span className="mono">{c.id}</span> {c.type}{' '}
                      <span className={`tag ${c.state === 'open' ? 'tag-warn' : 'tag-ok'}`}>{c.state === 'decided' ? 'decided' : c.state}</span>
                      <div className="small muted">{c.decision ? `Commander: ${c.decision.label}` : c.policy}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3>Reports</h3>
          <ul className="rows">
            {inc.reports.map((rep) => (
              <li key={rep.id} className={`rrow rrow-${rep.verification_status}`}>
                <div className="small">
                  <span className="mono">{hm(rep.reportedAt)}</span> <b>{sourceLabel(rep.source)}</b> <Grade report={rep} />{' '}
                  <span className={`ver ver-${rep.verification_status}`}>{rep.verification_status}</span>
                </div>
                <div className="rtext">{rep.description}</div>
                <div className="small muted">{rep.link_method}{rep.asset_id ? ` · ${assetById[rep.asset_id]?.name ?? rep.asset_id}` : ''}</div>
              </li>
            ))}
          </ul>

          {onStreet && inc.category === 'power' && (
            <button type="button" className="btn btn-wide" onClick={onStreet}>Open the 3D street view of the outage</button>
          )}
        </div>
      )}
    </article>
  )
}

// The score is not a black box: show each term of the team's formula and what it contributes.
function ScoreBreakdown({ risk }) {
  const terms = [
    { key: 'D', name: 'Direct impact', value: risk.D, weight: 0.5, note: risk.primary ? assetById[risk.primary].name : 'no asset named yet' },
    { key: 'K', name: 'Cascade', value: Math.min(risk.K, 1), raw: risk.K, weight: 0.3, note: risk.cascade.length ? `${risk.cascade.length} dependent ${risk.cascade.length === 1 ? 'asset' : 'assets'}` : 'nothing depends on it' },
    { key: 'U', name: 'Urgency', value: risk.U, weight: 0.2, note: risk.U >= 1 ? 'next impact in under 30 min' : risk.U >= 0.7 ? 'next impact in under 2 h' : risk.U >= 0.4 ? 'next impact in under 6 h' : 'no impact expected soon' },
  ]
  return (
    <div className="score">
      {terms.map((t) => (
        <div className="score-row" key={t.key}>
          <span className="score-name"><b>{t.key}</b> {t.name}</span>
          <span className="score-bar"><span style={{ width: `${t.value * 100}%` }} /></span>
          <span className="score-val">{(t.raw ?? t.value).toFixed(2)}</span>
          <span className="score-pts">+{(100 * risk.conf * t.weight * t.value).toFixed(1)}</span>
          <span className="score-note">{t.note}</span>
        </div>
      ))}
      <div className="score-sum">
        <span>100 × confidence {risk.conf.toFixed(2)} × (0.5 D + 0.3 K + 0.2 U) = <b>{risk.base.toFixed(1)}</b></span>
        {risk.floor && (
          <span className="score-floor">Raised to {risk.floor.value}: {risk.floor.reason}</span>
        )}
      </div>
    </div>
  )
}
