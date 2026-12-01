import { T_START, T_END, T_DATA_END, incidents as ALL_INCIDENTS, sourceLabel } from '../engine/model.js'
import { hm, hms } from '../engine/time.js'
import { SEV_CLASS } from './bits.jsx'

const SPEEDS = [
  { v: 1, label: '1×' },
  { v: 30, label: '30×' },
  { v: 60, label: '60×' },
  { v: 180, label: '180×' },
]

export default function TopBar({ snap, now, setNow, playing, setPlaying, speed, setSpeed, onRestart, onKpi }) {
  const k = snap.kpi
  const pct = (t) => ((t - T_START) / (T_END - T_START)) * 100
  const day = new Date(now).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const past = now > T_DATA_END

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
          <div className="brand-sub">Be'er Sheva, all domains in one picture</div>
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
          <button type="button" className="btn btn-icon" onClick={onRestart} title="Replay from the first report">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 5v14M19 5 9 12l10 7z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
            <span className="sr">Replay from the first report</span>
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
          <button type="button" className="btn btn-icon" onClick={() => { setPlaying(false); setNow(Math.ceil(T_DATA_END / 60000) * 60000) }} title="Jump to the latest report">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M18 5v14M5 5l10 7-10 7z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
            <span className="sr">Jump to the latest report</span>
          </button>
        </div>
        <div className="scrub">
          <div className="scrub-track">
            <div className="scrub-feed" style={{ width: `${pct(T_DATA_END)}%` }} />
            {ALL_INCIDENTS.map((i) => (
              <span
                key={i.id}
                className={`scrub-mark bg-${SEV_CLASS[i.sheet?.severity ?? 'Low']}`}
                style={{ left: `${pct(i.openedAt)}%` }}
                title={`${hm(i.openedAt)} ${i.id} ${i.title}`}
              />
            ))}
          </div>
          <input
            type="range"
            min={T_START}
            max={T_END}
            step={15000}
            value={now}
            onChange={(e) => setNow(+e.target.value)}
            aria-label="Scenario time"
          />
          <div className="scrub-ends"><span>{hm(T_START)}</span><span style={{ left: `${pct(T_DATA_END)}%` }} className="scrub-end-feed">last report {hm(T_DATA_END)}</span><span>{hm(T_END)}</span></div>
        </div>
      </div>

      <div className="kpis">
        <Kpi n={k.open} label="open incidents" sub={`${k.critical} critical`} tone={k.critical ? 'bad' : ''} onClick={() => onKpi('map')} />
        <Kpi n={k.unownedCritical} label="critical tasks" sub="with no owner" tone={k.unownedCritical ? 'bad' : ''} onClick={() => onKpi('tasks')} />
        <Kpi n={k.decisions} label="decisions" sub="waiting for you" tone={k.decisions ? 'warn' : ''} onClick={() => onKpi('assistant-decisions')} />
        <Kpi n={`${k.teamsFree}/${k.teams}`} label="teams" sub="available" onClick={() => onKpi('tasks')} />
        <Kpi n={`${k.assetsUp}/${k.assets}`} label="assets" sub="operating" tone={k.assetsUp < k.assets * 0.6 ? 'warn' : ''} onClick={() => onKpi('cascade')} />
      </div>

      <div className="directives">
        <span className="directives-label">Official directives in force</span>
        {snap.directives.length === 0 && <span className="muted">None yet</span>}
        {snap.directives.map((d) => (
          <span key={d.id} className="directive" title={`${d.id}, issued ${hm(d.issuedAt)}`}>
            <b>{sourceLabel(d.source)}</b> {d.text} <span className="muted">({d.zone === 'All' ? 'whole city' : d.zone}, {hm(d.issuedAt)})</span>
          </span>
        ))}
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
