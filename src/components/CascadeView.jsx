import { useMemo } from 'react'
import { graphLayout } from '../engine/layout.js'
import { whatIf, duration } from '../engine/simulate.js'
import { hm, rel } from '../engine/time.js'
import { ICON_PATHS } from './icons.jsx'
import { useSize, STATUS, shortName, Linked } from './bits.jsx'

const NODE_H = 60
const ROW_GAP = 34

// What depends on what, how far each asset is out, and how long every reserve will last.
export default function CascadeView({ snap, selected, onSelect, onRef }) {
  const world = snap.world
  const layout = useMemo(() => graphLayout(world, 4), [world])
  const [ref, [W]] = useSize()
  const width = Math.max(W, 560)
  const NODE_W = Math.min(196, (width - 24) / layout.widest - 14)
  const H = layout.rows.length * (NODE_H + ROW_GAP) - ROW_GAP + 28
  const pos = Object.fromEntries(layout.nodes.map((n) => [n.id, [12 + n.x * (width - 24) - NODE_W / 2, 14 + n.row * (NODE_H + ROW_GAP)]]))
  const fit = (text, px) => {
    const max = Math.floor((NODE_W - 42) / px)
    return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
  }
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
  const slot = (list, d, x0) => x0 + ((list.indexOf(d) + 1) / (list.length + 1)) * NODE_W
  const byX = (key) => (a, b) => pos[a[key]][0] - pos[b[key]][0]
  const outOf = Object.fromEntries(layout.nodes.map((n) => [n.id, world.outEdges[n.id].slice().sort(byX('to'))]))
  const into = Object.fromEntries(layout.nodes.map((n) => [n.id, world.inEdges[n.id].slice().sort(byX('from'))]))

  const selId = selected?.type === 'asset' ? selected.id : null
  const sim = useMemo(() => (selId ? whatIf(world, snap, selId) : []), [selId, world, snap.at]) // eslint-disable-line react-hooks/exhaustive-deps
  const simIds = new Set(sim.map((s) => s.asset))

  const lineOf = (a) => {
    const clock = snap.clocks.find((c) => c.asset === a.id && !c.empty)
    if (a.status === 'down' || a.status === 'degraded') return `${Math.round(a.q * 100)}% out${a.upAt ? `, back ~${hm(a.upAt)}` : ''}`
    if (clock) return `${clock.label}: ${duration(clock.minutesLeft).replace('about ', '~')}`
    if (a.status === 'at_risk') return `Hit expected ~${hm(a.hitAt)}`
    return 'Working'
  }

  const life = snap.clocks.filter((c) => c.consumer)
  const infra = snap.clocks.filter((c) => !c.consumer)
  const coming = snap.coming.filter((e) => e.kind.startsWith('forecast_') && !['forecast_arrive', 'forecast_done'].includes(e.kind)).slice(0, 7)

  return (
    <div className="view cascade">
      <div className="view-head">
        <h2>Cascade and reserve clocks</h2>
        <span className="muted">Read top to bottom. Solid: supply. Dashed: weaker supply. Dotted: a path the attack can spread along. Click an asset to test what happens if it fails.</span>
      </div>

      <div className="clock-grid">
        {life.length === 0 && <p className="muted small">No critical consumer is on its reserve.</p>}
        {life.map((c) => <Clock key={c.key} c={c} snap={snap} onRef={onRef} onSelect={onSelect} />)}
      </div>

      <div className="graph-scroll" ref={ref}>
        <svg width={width} height={H} className="graph" role="img" aria-label="Dependency graph of critical assets">
          {world.edges.map((d) => {
            const [x1, y1] = pos[d.from], [x2, y2] = pos[d.to]
            const up = snap.assetById[d.from], dn = snap.assetById[d.to]
            const upOut = up.q >= 0.1
            const cls = selId && (d.from === selId || simIds.has(d.from)) && simIds.has(d.to) ? 'sim' : upOut && dn.q >= 0.1 ? 'hit' : upOut && (dn.status === 'reserve' || dn.status === 'at_risk') ? 'coming' : 'idle'
            const ax = slot(outOf[d.from], d, x1), ay = y1 + NODE_H, bx = slot(into[d.to], d, x2), by = y2
            const my = (ay + by) / 2
            return (
              <g key={`${d.to}-${d.from}-${d.resource}`} className={`edge edge-${cls}`}>
                <path d={`M${ax},${ay} C${ax},${my} ${bx},${my} ${bx},${by}`} strokeDasharray={d.resource === 'network' ? '1.5 4' : d.strength < 1 ? '6 4' : undefined} />
                <text x={bx} y={by - 5} textAnchor="middle" className="edge-label">{d.resource === 'network' ? 'spread' : d.resource}</text>
              </g>
            )
          })}
          {layout.nodes.map((n) => {
            const a = snap.assetById[n.id]
            const [x, y] = pos[n.id]
            const icon = ICON_PATHS[a.sector] ?? ICON_PATHS.welfare
            const tone = STATUS[a.status].tone
            return (
              <g
                key={n.id}
                className={`node node-${tone} ${selId === n.id ? 'sel' : ''} ${simIds.has(n.id) ? 'in-sim' : ''}`}
                transform={`translate(${x},${y})`}
                onClick={() => onSelect(selId === n.id ? null : { type: 'asset', id: n.id })}
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelect({ type: 'asset', id: n.id })}
              >
                <title>{a.name}</title>
                <rect width={NODE_W} height={NODE_H} rx="6" />
                <rect className="qbar" x="0" y={NODE_H - 3} width={NODE_W * a.q} height="3" />
                <g transform="translate(8,10) scale(0.82)">
                  <path d={icon.d} className={icon.fill ? 'ico-fill' : 'ico-line'} />
                </g>
                {wrap(shortName(a.name)).map((line, i, all) => (
                  <text key={i} x="34" y={(all.length === 1 ? 24 : 17) + i * 14} className="node-name">{line}</text>
                ))}
                <text x="34" y={NODE_H - 10} className="node-line">{fit(lineOf(a), 5.5)}</text>
              </g>
            )
          })}
        </svg>
      </div>

      <div className="cascade-panels">
        {selId ? (
          <div className="panel">
            <h3>If {shortName(world.assetById[selId].name)} fails now</h3>
            {sim.length === 0 && <p className="muted small">Nothing depends on it. The damage stays local.</p>}
            <ul className="rows">
              {sim.map((s) => (
                <li key={s.asset}>
                  <span className="hop">{s.hop}</span> <b>{shortName(world.assetById[s.asset].name)}</b>{' '}
                  <span className="muted small">
                    {s.reserve ? `${s.reserve.label} lasts ${duration(s.reserve.minutes)}, then out` : s.minutes == null ? 'holds for the next 6 hours' : s.minutes <= 2 ? `at once, up to ${Math.round(s.peak * 100)}% out` : `after ${duration(s.minutes)}, up to ${Math.round(s.peak * 100)}% out`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="panel">
            <h3>Coming next, if nothing more is done</h3>
            {coming.length === 0 && <p className="muted small">The forecast shows no further change in the next 6 hours.</p>}
            <ul className="rows">
              {coming.map((e, i) => (
                <li key={i}><span className="mono flag-warn">{hm(e.at)}</span> <span className="muted small">{rel(e.at, snap.at)}</span> {e.text}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="panel">
          <h3>Other reserves in use</h3>
          {infra.length === 0 && <p className="muted small">No infrastructure reserve is being used.</p>}
          <ul className="rows">
            {infra.map((c) => (
              <li key={c.key}>
                <b>{shortName(snap.assetById[c.asset].name)}</b>{' '}
                <span className="muted small">{c.label}: {c.empty ? 'empty' : `${duration(c.minutesLeft)} left, until ~${hm(c.emptyAt)}`}{c.covered ? '. Supply should be back first.' : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

// One reserve clock: how long is left, and the arithmetic behind it.
export function Clock({ c, snap, onRef, onSelect }) {
  const a = snap.assetById[c.asset]
  const b = a.buffers.find((x) => x.key === c.key)
  const share = Math.max(0, Math.min(1, b.left / b.stock))
  const urgent = !c.covered || c.empty
  return (
    <div className={`clock-card ${urgent ? 'urgent' : ''}`}>
      <div className="clock-top">
        <button type="button" className="plain" onClick={() => onSelect({ type: 'asset', id: a.id })}><b>{shortName(a.name)}</b></button>
        {c.life && <span className="tag tag-bad">life-saving</span>}
      </div>
      <div className="clock-big">{c.empty ? 'Empty' : duration(c.minutesLeft)} <span>of {c.resource}{c.empty ? '' : `, until ~${hm(c.emptyAt)}`}</span></div>
      <div className="gauge"><span style={{ width: `${share * 100}%` }} /></div>
      <ol className="chain">
        {c.chain.map((s, i) => <li key={i}>{s.text}{s.until ? <span className="muted"> → {hm(s.until)}</span> : null}</li>)}
      </ol>
      <div className="small">
        {c.task ? (
          <><Linked text={c.task.id} onRef={onRef} /> {c.task.state === 'waiting' ? (c.task.escalate ?? 'waits for the next round') : c.task.state === 'done' ? 'done' : `${snap.teamById[c.task.team].name}, ready ${hm(c.task.doneAt)}`}</>
        ) : c.covered ? (
          <span className="muted">The repair under way should restore supply first.</span>
        ) : (
          <span className="flag-bad">Nothing is on the way.</span>
        )}
      </div>
    </div>
  )
}
