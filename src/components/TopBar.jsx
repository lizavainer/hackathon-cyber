import { hm, hms, MIN } from '../engine/time.js'

const SPEEDS = [
  { v: 1, label: '1×' },
  { v: 30, label: '30×' },
  { v: 60, label: '60×' },
  { v: 180, label: '180×' },
]

export default function TopBar({ world, snap, now, setNow, playing, setPlaying, speed, setSpeed, onRestart, onKpi, standin }) {
  const k = snap.kpi
  const pct = (t) => ((t - world.t0) / (world.tEnd - world.t0)) * 100
  const day = new Date(now).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const past = now > world.tDataEnd
  const toRound = Math.max(0, Math.ceil((snap.cycle.next - now) / MIN))

  return (
    <header className="top">
      <div className="brand">
        <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
          <path d="M20 3 35 11.5v17L20 37 5 28.5v-17z" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M20 11v18M11 15.5l18 9M29 15.5l-18 9" stroke="currentColor" strokeWidth="1" opacity=".55" />
          <circle cx="20" cy="20" r="3.2" fill="currentColor" />
        </svg>
        <div>
          <div className="brand-name">Unified Crisis Command Center</div>
          <div className="brand-sub">{world.meta.city ?? "Be'er Sheva"}, cascade and dispatch</div>
        </div>
      </div>

      <div className="timebox">
        <div className="transport-row">
          <div className="clock-time" aria-label="Scenario time">{hms(now)}</div>
          <div className="clock-meta">
            <span>{day}</span>
            <span className={past ? 'clock-flag' : ''}>{past ? 'Past the last report' : 'Scenario time'}</span>
          </div>
          <span className="spacer" />
          <button type="button" className="btn btn-icon" onClick={onRestart} title="Replay from the start">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 5v14M19 5 9 12l10 7z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
            <span className="sr">Replay from the start</span>
          </button>
          <button type="button" className="btn btn-icon btn-primary" onClick={() => setPlaying(!playing)} title={playing ? 'Pause' : 'Play'}>
            {playing ? (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 4.5 19 12 7 19.5z" fill="currentColor" /></svg>
            )}
            <span className="sr">{playing ? 'Pause' : 'Play'}</span>
          </button>
          <div className="seg" role="group" aria-label="Playback speed" title="Playback speed. 60× plays one scenario minute per second.">
            {SPEEDS.map((s) => (
              <button key={s.v} type="button" className={speed === s.v ? 'on' : ''} onClick={() => setSpeed(s.v)}>{s.label}</button>
            ))}
          </div>
          <button type="button" className="btn btn-icon" onClick={() => { setPlaying(false); setNow(Math.ceil(world.tDataEnd / MIN) * MIN + MIN) }} title="Jump to the last report">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M18 5v14M5 5l10 7-10 7z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
            <span className="sr">Jump to the last report</span>
          </button>
        </div>
        <div className="scrub">
          <div className="scrub-track">
            <div className="scrub-feed" style={{ width: `${pct(world.tDataEnd)}%` }} />
            {world.reports.map((r) => (
              <span
                key={r.id}
                className={`scrub-mark mark-${r.scores.at(-1).label}`}
                style={{ left: `${pct(r.at)}%` }}
                title={`${hm(r.at)} ${r.id} ${r.title}`}
              />
            ))}
          </div>
          <input type="range" min={world.t0} max={world.tEnd} step={15000} value={now} onChange={(e) => setNow(+e.target.value)} aria-label="Scenario time" />
          <div className="scrub-ends"><span>{hm(world.t0)}</span><span style={{ left: `${pct(world.tDataEnd)}%` }} className="scrub-end-feed">last report {hm(world.tDataEnd)}</span><span>{hm(world.tEnd)}</span></div>
        </div>
      </div>

      <div className="kpis">
        <Kpi n={k.open} label="open incidents" sub={`${k.critical} critical`} tone={k.critical ? 'bad' : ''} onClick={() => onKpi('map')} />
        <Kpi n={k.onReserve} label="on reserve" sub="life-saving" tone={k.onReserve ? 'bad' : ''} onClick={() => onKpi('cascade')} />
        <Kpi n={k.escalations} label="to escalate" sub="tasks" tone={k.escalations ? 'warn' : ''} onClick={() => onKpi('tasks')} />
        <Kpi n={`${k.teamsFree}/${k.teams}`} label="teams free" sub="to send" onClick={() => onKpi('tasks')} />
        <Kpi n={toRound} label="min to round" sub={`at ${hm(snap.cycle.next)}`} tone={k.waiting ? 'info' : ''} onClick={() => onKpi('tasks')} />
      </div>

      <div className="directives">
        <span className="directives-label">Official directives in force</span>
        {snap.directives.length === 0 && <span className="muted">None yet</span>}
        {snap.directives.map((d) => (
          <span key={d.id} className="directive" title={`${d.id}, issued ${hm(d.issuedAt)}`}>
            <b>{d.source}</b> {d.text} <span className="muted">({hm(d.issuedAt)})</span>
          </span>
        ))}
        {standin && <span className="standin" title={world.meta.note}>Stand-in data, until Teams 1 and 2 deliver</span>}
      </div>
    </header>
  )
}

function Kpi({ n, label, sub, tone = '', onClick }) {
  return (
    <button type="button" className={`kpi ${tone ? `kpi-${tone}` : ''}`} onClick={onClick}>
      <span className="kpi-n">{n}</span>
      <span className="kpi-label">{label}<br /><span className="muted">{sub}</span></span>
    </button>
  )
}
