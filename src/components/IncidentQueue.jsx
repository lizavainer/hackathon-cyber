import { useEffect, useRef, useState } from 'react'
import { hm } from '../engine/time.js'
import { floorText } from '../engine/advisor.js'
import { Icon } from './icons.jsx'
import { Sev, Kind, Cisa, RiskBar, TaskLine, Linked, SEV_CLASS, STATUS, TASK_TYPE, shortName } from './bits.jsx'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'attack', label: 'Attacks' },
  { id: 'fault', label: 'Faults' },
  { id: 'unclear', label: 'Unclear' },
]

export default function IncidentQueue({ snap, selectedId, onSelect, onHover, onRef, onDispatch, onStreet }) {
  const [filter, setFilter] = useState('all')
  const [showResolved, setShowResolved] = useState(false)
  const resolved = snap.incidents.filter((i) => i.status === 'resolved')
  const rows = [...snap.ranked, ...(showResolved ? resolved : [])].filter((i) => filter === 'all' || i.label === filter)

  return (
    <section className="col queue" aria-label="Incidents ranked by risk">
      <div className="col-head">
        <h2>Incidents by risk</h2>
        <span className="muted">{snap.kpi.reports} {snap.kpi.reports === 1 ? 'report' : 'reports'}, {snap.open.length} open</span>
      </div>
      <div className="chips">
        {FILTERS.filter((f) => f.id === 'all' || snap.incidents.some((i) => i.label === f.id)).map((f) => (
          <button key={f.id} type="button" className={`chip ${filter === f.id ? 'on' : ''}`} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>

      <div className="col-body">
        {rows.length === 0 && (
          <p className="empty">{snap.incidents.length ? 'No open incident of this kind.' : 'No report has arrived yet. Press play, or drag the clock forward.'}</p>
        )}
        {rows.map((i) => (
          <IncidentCard key={i.id} inc={i} snap={snap} open={selectedId === i.id} onSelect={onSelect} onHover={onHover} onRef={onRef} onDispatch={onDispatch} onStreet={onStreet} />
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

function IncidentCard({ inc, snap, open, onSelect, onHover, onRef, onDispatch, onStreet }) {
  const ref = useRef(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [open])
  const r = inc.risk
  const sev = SEV_CLASS[r.severity]
  const asset = snap.assetById[inc.asset]
  const live = inc.tasks.filter((t) => t.state !== 'done' && t.state !== 'cancelled')
  const stuck = live.filter((t) => t.escalate).length

  return (
    <article
      ref={ref}
      className={`inc inc-${sev} ${open ? 'open' : ''} ${inc.status === 'resolved' ? 'resolved' : ''}`}
      onMouseEnter={() => onHover(inc.id)}
      onMouseLeave={() => onHover(null)}
    >
      <button type="button" className="inc-head" onClick={() => onSelect(open ? null : { type: 'incident', id: inc.id })} aria-expanded={open}>
        <span className="inc-score"><b>{r.score}</b></span>
        <span className="inc-main">
          <span className="inc-line">
            <Icon name={inc.sector} size={14} />
            <span className="inc-id">{inc.id}</span>
            <Sev level={r.severity} />
            <Kind label={inc.label} p={inc.p} />
            {inc.cisa && <Cisa cisa={inc.cisa} />}
            {inc.status === 'resolved' && <span className="tag tag-ok">resolved {hm(inc.resolvedAt)}</span>}
          </span>
          <span className="inc-title">{inc.title}</span>
          <RiskBar score={r.score} level={r.severity} />
          <span className="inc-meta">
            <span>{hm(inc.openedAt)}</span>
            {asset && <span>{asset.owner === 'external' ? asset.owner_name : 'city-owned'}</span>}
            {r.floor && <span className="flag-bad">{r.floor.kind === 'life' ? 'life-saving consumer on reserve' : 'contradicts a directive'}</span>}
            {live.length > 0 && <span>{live.length} {live.length === 1 ? 'task' : 'tasks'} open</span>}
            {stuck > 0 && <span className="flag-warn">{stuck} to escalate</span>}
          </span>
        </span>
      </button>

      {open && (
        <div className="inc-detail">
          <p className="prose report-text">"{inc.text}" <span className="muted">{inc.source}, {hm(inc.openedAt)}</span></p>

          <h3>Why R is {r.score}</h3>
          <ScoreBreakdown risk={r} snap={snap} inc={inc} />

          <h3>Attack or fault: {inc.label}, {Math.round(inc.p * 100)}% ({inc.score.words})</h3>
          <Signals score={inc.score} />
          {inc.scores.length > 1 && (
            <p className="small muted">Rescored as context changed: {inc.scores.map((s) => `${hm(s.at)} ${Math.round(s.p * 100)}%`).join(' → ')}</p>
          )}

          {inc.cisa && (
            <>
              <h3>CISA severity: {inc.cisa.level}, {inc.cisa.score}</h3>
              <CisaBreakdown cisa={inc.cisa} />
            </>
          )}

          {r.cascade.length > 0 && (
            <>
              <h3>What it reaches, 2 steps downstream</h3>
              <ul className="rows">
                {r.cascade.map((c) => {
                  const a = snap.assetById[c.asset]
                  const clock = snap.clocks.find((x) => x.asset === c.asset)
                  return (
                    <li key={c.asset} className="hoprow">
                      <span className="hop">{c.hop}</span>
                      <button type="button" className="plain" onClick={() => onSelect({ type: 'asset', id: a.id })}>{shortName(a.name)}</button>
                      <span className={`small tone-${STATUS[a.status].tone}`}>
                        {a.status === 'reserve' && clock ? `on reserve until ~${hm(clock.emptyAt)}` : a.status === 'at_risk' ? `hit ~${hm(a.hitAt)}` : a.status === 'ok' ? 'not affected' : `${STATUS[a.status].label.toLowerCase()}, ${Math.round(a.q * 100)}% out`}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          <h3>Tasks</h3>
          {inc.tasks.length === 0 && <p className="muted small">No task is needed for this report.</p>}
          <ul className="rows">
            {inc.tasks.map((t) => (
              <li key={t.id} className={`trow trow-${t.state}`}>
                <div>
                  <span className={`ttype ttype-${t.type}`}>{TASK_TYPE[t.type]}</span> <Linked text={t.id} onRef={onRef} /> {t.title}
                  <div className="small"><TaskLine task={t} snap={snap} /></div>
                </div>
                {t.proposal && <button type="button" className="btn btn-small" onClick={() => onDispatch(t.id, t.proposal.team)}>Send now</button>}
              </li>
            ))}
          </ul>

          {onStreet && inc.asset === snap.world.meta.street_view_asset && (
            <button type="button" className="btn btn-wide" onClick={onStreet}>Open the 3D street view</button>
          )}
        </div>
      )}
    </article>
  )
}

// The score is not a black box: each term of the formula and what it contributes.
function ScoreBreakdown({ risk, snap, inc }) {
  const reached = risk.cascade.filter((c) => c.weight > 0.005)
  const terms = [
    { key: 'D', name: 'Direct impact', value: risk.D, weight: 0.5, note: inc.asset ? `${shortName(snap.assetById[inc.asset].name)}, ${Math.round(inc.impact * 100)}% out` : 'no asset is named' },
    { key: 'K', name: 'Cascade', value: Math.min(risk.K, 1), raw: risk.K, weight: 0.3, note: reached.length ? `${reached.length} ${reached.length === 1 ? 'asset' : 'assets'} downstream in the forecast` : 'nothing downstream is hit' },
    { key: 'U', name: 'Urgency', value: risk.U, weight: 0.2, note: risk.U >= 1 ? 'next asset hit in under 30 min' : risk.U >= 0.7 ? 'next asset hit in under 2 h' : risk.U >= 0.4 ? 'next asset hit in under 6 h' : 'no further impact expected' },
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
        {risk.floor && <span className="score-floor">{floorText(snap, risk.floor)}</span>}
      </div>
    </div>
  )
}

// CISA-style severity beside R: each NCISS factor, the level chosen and the points it adds.
function CisaBreakdown({ cisa }) {
  return (
    <div className="score">
      {cisa.parts.map((f) => (
        <div className="score-row" key={f.key}>
          <span className="score-name">{f.name}</span>
          <span className="score-bar"><span style={{ width: `${(f.level / f.max) * 100}%` }} /></span>
          <span className="score-val">{f.level}/{f.max}</span>
          <span className="score-pts">+{f.points.toFixed(1)}</span>
          <span className="score-note">{f.label}, weight {f.weight}</span>
        </div>
      ))}
      <div className="score-sum">
        <span>100 × Σ weight × level / highest level = <b>{cisa.score}</b>, {cisa.baseLevel}</span>
        {cisa.raised && <span className="score-floor">Raised to {cisa.level}: a direct threat to public health or life</span>}
        <span className="small muted">Factors and levels from CISA's NCISS; the weights and cut-offs are this team's.</span>
      </div>
    </div>
  )
}

// Team 2's breakdown: only the strongest signal of each group counts.
export function Signals({ score }) {
  if (!score.signals.length) return <p className="muted small">No signal breakdown came with this score.</p>
  return (
    <ul className="signals">
      {score.signals.map((s) => (
        <li key={s.group + s.text} className={s.counted ? '' : 'uncounted'}>
          <span className={`llr ${s.llr > 0 ? 'llr-up' : 'llr-down'}`}>{s.llr > 0 ? '+' : ''}{s.llr.toFixed(1)}</span>
          <span>{s.text} <span className="muted">({s.lr != null ? `${s.group}, likelihood ratio ×${s.lr}` : s.group}{s.counted ? '' : ', not counted: a stronger signal in this group'})</span></span>
        </li>
      ))}
      <li className="signals-sum">
        <span className="llr">{score.logOdds.toFixed(1)}</span>
        <span className="muted">log-odds, from a base rate of {Math.round(score.prior * 100)}%. That is {Math.round(score.p * 100)}% attack: {score.words} (ICD 203).</span>
      </li>
    </ul>
  )
}
