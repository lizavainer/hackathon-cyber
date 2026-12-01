import { useMemo } from 'react'
import { deps, assetById } from '../engine/model.js'
import { graphLayout, whatIf } from '../engine/cascade.js'
import { STATUS } from '../engine/status.js'
import { hm, rel, MIN } from '../engine/time.js'
import { ICON_PATHS } from './icons.jsx'
import { useSize } from './bits.jsx'

const short = (name) => name.replace(/\s*\(.*\)$/, '').replace(/^IEC |^Municipal |^Be'er Sheva /, '')
const NODE_H = 60
const ROW_GAP = 34

// Who depends on whom, what has already fallen, and what is next.
export default function CascadeView({ snap, selected, onSelect }) {
  const layout = useMemo(() => graphLayout(4), [])
  const [ref, [W]] = useSize()
  const width = Math.max(W, 560)
  const NODE_W = Math.min(196, (width - 24) / layout.widest - 14)
  const H = layout.rows.length * (NODE_H + ROW_GAP) - ROW_GAP + 28
  const pos = Object.fromEntries(
    layout.nodes.map((n) => [n.id, [12 + n.x * (width - 24) - NODE_W / 2, 14 + n.row * (NODE_H + ROW_GAP)]]),
  )
  const fit = (text, px) => {
    const max = Math.floor((NODE_W - 42) / px)
    return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
  }
  // asset names wrap onto two lines so that similar names stay distinguishable
  const wrap = (text) => {
    const max = Math.floor((NODE_W - 42) / 6.6)
    const lines = ['']
    for (const word of text.split(' ')) {
      const last = lines.length - 1
      if (!lines[last] || (lines[last] + ' ' + word).length <= max) lines[last] = lines[last] ? `${lines[last]} ${word}` : word
      else lines.push(word)
    }
    return lines.length > 2 ? [lines[0], fit(lines.slice(1).join(' '), 6.6)] : lines
  }
  // spread the lines along the node edge instead of piling them on one point
  const slot = (list, d, x0) => {
    const i = list.indexOf(d)
    return x0 + ((i + 1) / (list.length + 1)) * NODE_W
  }
  const byX = (key) => (a, b) => pos[a[key]][0] - pos[b[key]][0]
  const outOf = Object.fromEntries(layout.nodes.map((n) => [n.id, deps.filter((d) => d.on === n.id).sort(byX('asset'))]))
  const into = Object.fromEntries(layout.nodes.map((n) => [n.id, deps.filter((d) => d.asset === n.id).sort(byX('on'))]))

  const selId = selected?.type === 'asset' ? selected.id : null
  const sim = useMemo(() => (selId ? whatIf(selId) : []), [selId])
  const simIds = new Set(sim.map((s) => s.asset))
  const until = snap.now + 60 * MIN

  const stateOf = (id) => {
    const a = snap.assetById[id]
    const tone = STATUS[a.status].tone
    if (tone === 'bad') return 'bad'
    if (a.forecast && (a.forecast.state === 'due' || a.forecast.eta <= until)) return 'warn'
    return tone
  }
  const lineOf = (id) => {
    const a = snap.assetById[id]
    if (STATUS[a.status].failed) return `${STATUS[a.status].label} since ${hm(a.state.failedSince)}`
    if (a.forecast?.state === 'due') return `Due since ${hm(a.forecast.eta)}, unconfirmed`
    if (a.clock) return `${a.status === 'backup' ? 'On backup' : STATUS[a.status].label}, empty ${a.clock.emptyAt > snap.now ? '' : 'since '}~${hm(a.clock.emptyAt)}`
    if (a.forecast) return `Hit expected ~${hm(a.forecast.eta)}`
    if (a.status !== 'ok') return STATUS[a.status].label
    return a.rumor ? 'Operating (false claim debunked)' : 'Operating'
  }

  const due = snap.forecast.filter((f) => f.state === 'due')
  const ahead = snap.forecast.filter((f) => f.state === 'ahead')
  const clocks = Object.values(snap.clocks).filter((c) => c.emptyAt > snap.now)
  const ranOut = Object.values(snap.clocks).filter((c) => c.emptyAt <= snap.now)

  return (
    <div className="view cascade">
      <div className="view-head">
        <h2>Cascade: what depends on what</h2>
        <span className="muted">Read top to bottom. Solid line: tight coupling, no backup. Dashed: loose coupling, a backup may hold. Click an asset to test what happens if it fails.</span>
      </div>

      <div className="graph-scroll" ref={ref}>
        <svg width={width} height={H} className="graph" role="img" aria-label="Dependency graph of critical assets">
          {deps.map((d) => {
            const [x1, y1] = pos[d.on], [x2, y2] = pos[d.asset]
            const up = snap.assetById[d.on], dn = snap.assetById[d.asset]
            const upFailed = STATUS[up.status].failed
            const hit = upFailed && (STATUS[dn.status].failed || dn.status === 'threatened')
            const coming = dn.forecast?.via === d.on
            const onSim = selId && (d.on === selId || simIds.has(d.on)) && simIds.has(d.asset)
            const cls = onSim ? 'sim' : hit ? 'hit' : coming ? 'coming' : 'idle'
            const ax = slot(outOf[d.on], d, x1), ay = y1 + NODE_H, bx = slot(into[d.asset], d, x2), by = y2
            const my = (ay + by) / 2
            return (
              <g key={`${d.asset}-${d.on}`} className={`edge edge-${cls}`}>
                <path d={`M${ax},${ay} C${ax},${my} ${bx},${my} ${bx},${by}`} strokeDasharray={d.coupling < 1 ? '5 4' : undefined} />
                <text x={bx} y={by - 5} textAnchor="middle" className="edge-label">{d.tti} min</text>
              </g>
            )
          })}
          {layout.nodes.map((n) => {
            const a = snap.assetById[n.id]
            const [x, y] = pos[n.id]
            const icon = ICON_PATHS[a.infra_category]
            const s = stateOf(n.id)
            return (
              <g
                key={n.id}
                className={`node node-${s} ${selId === n.id ? 'sel' : ''} ${simIds.has(n.id) ? 'in-sim' : ''}`}
                transform={`translate(${x},${y})`}
                onClick={() => onSelect(selId === n.id ? null : { type: 'asset', id: n.id })}
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelect({ type: 'asset', id: n.id })}
              >
                <title>{a.name}</title>
                <rect width={NODE_W} height={NODE_H} rx="6" />
                <g transform="translate(8,10) scale(0.82)">
                  <path d={icon.d} className={icon.fill ? 'ico-fill' : 'ico-line'} />
                </g>
                {wrap(short(a.name)).map((line, i, all) => (
                  <text key={i} x="34" y={(all.length === 1 ? 24 : 17) + i * 14} className="node-name">{line}</text>
                ))}
                <text x="34" y={NODE_H - 9} className="node-line">{fit(lineOf(n.id), 5.5)}</text>
              </g>
            )
          })}
        </svg>
      </div>

      <div className="cascade-panels">
        {selId ? (
          <div className="panel">
            <h3>If {short(assetById[selId].name)} fails now</h3>
            {sim.length === 0 && <p className="muted small">Nothing depends on it. The damage stays local.</p>}
            <ul className="rows">
              {sim.map((s) => (
                <li key={s.asset}>
                  <span className="mono">{s.minutes === 0 ? 'at once' : `+${s.minutes} min`}</span>{' '}
                  <b>{short(assetById[s.asset].name)}</b>{' '}
                  <span className="muted small">
                    {s.path.length > 2 ? `through ${s.path.slice(1, -1).map((id) => short(assetById[id].name)).join(', ')} · ` : ''}
                    {s.coupling >= 1 ? 'tight' : 'loose'} · serves {assetById[s.asset].population_served.toLocaleString('en-US')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="panel">
            <h3>Coming next</h3>
            {ahead.length + clocks.length === 0 && <p className="muted small">No further impact is expected from the failures reported so far.</p>}
            <ul className="rows">
              {[
                ...ahead.map((f) => ({ at: f.eta, text: <><b>{short(assetById[f.asset].name)}</b> <span className="muted small">through {short(assetById[f.via].name)}, {f.coupling >= 1 ? 'tight' : 'loose'}{f.onBackup ? ', on backup now' : ''}</span></> })),
                ...clocks.map((c) => ({ at: c.emptyAt, text: <><b>{short(assetById[c.asset].name)}</b> <span className="muted small">{c.kind.toLowerCase()} runs out ({c.basis})</span></> })),
              ]
                .sort((a, b) => a.at - b.at)
                .map((x, i) => (
                  <li key={i}>
                    <span className={`mono ${x.at <= until ? 'flag-warn' : ''}`}>{hm(x.at)}</span> <span className="muted small">{rel(x.at, snap.now)}</span> {x.text}
                  </li>
                ))}
            </ul>
          </div>
        )}

        <div className="panel">
          <h3>Should be hit already, nobody has confirmed</h3>
          {due.length + ranOut.length === 0 && <p className="muted small">Every expected impact so far has a report behind it.</p>}
          <ul className="rows">
            {ranOut.map((c) => (
              <li key={c.asset}>
                <span className="mono flag-warn">{hm(c.emptyAt)}</span> <b>{short(assetById[c.asset].name)}</b>{' '}
                <span className="muted small">{c.kind.toLowerCase()} should have run out ({c.basis}). Send someone to verify.</span>
              </li>
            ))}
            {due.map((f) => (
              <li key={f.asset}>
                <span className="mono flag-warn">{hm(f.eta)}</span> <b>{short(assetById[f.asset].name)}</b>{' '}
                <span className="muted small">through {short(assetById[f.via].name)}. Send someone to verify.</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="panel">
          <h3>Model against reports</h3>
          {snap.confirmed.length === 0 && <p className="muted small">No cascade has been confirmed yet.</p>}
          <ul className="rows">
            {snap.confirmed.map((c) => (
              <li key={`${c.asset}-${c.via}`}>
                <b>{short(assetById[c.asset].name)}</b>{' '}
                <span className="muted small">
                  expected {hm(c.eta)}, reported {hm(c.observedAt)}
                  {c.observedAt < c.eta ? ' (sooner than the model)' : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
