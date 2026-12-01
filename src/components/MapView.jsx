import { useEffect, useState } from 'react'
import CityMap from './CityMap.jsx'
import { Icon } from './icons.jsx'
import { Linked, useSize, STATUS, shortName } from './bits.jsx'
import { duration } from '../engine/simulate.js'
import { hm } from '../engine/time.js'

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false

export default function MapView({ snap, selected, hovered, onSelect, onRef, onGo, onStreet }) {
  const [mode, setMode] = useState(online() ? 'tiles' : 'holo')
  const [fellBack, setFellBack] = useState(!online())
  const [focus, setFocus] = useState(null)
  const [allLinks, setAllLinks] = useState(false)
  const [legend, setLegend] = useState(false)
  const [toolsRef, [, toolsH]] = useSize()
  const [stripRef, [, stripH]] = useSize()
  const insets = { top: toolsH + 18, bottom: stripH + 30 }
  const world = snap.world

  // centre the map on whatever was just selected
  useEffect(() => {
    if (!selected) return
    const target = selected.type === 'incident' ? world.assetById[snap.incidentById[selected.id]?.asset] : world.assetById[selected.id]
    if (target) setFocus({ lat: target.lat, lng: target.lng, dist: 3000, n: Date.now() })
  }, [selected?.type, selected?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // the strip: critical consumers first, then everything that is not working
  const strip = [...snap.assets.filter((a) => a.consumer), ...snap.assets.filter((a) => !a.consumer && a.status !== 'ok').sort((a, b) => b.q - a.q)].slice(0, 8)
  const asset = selected?.type === 'asset' ? snap.assetById[selected.id] : null
  const lineOf = (a) => {
    const clock = snap.clocks.filter((c) => c.asset === a.id && !c.empty).sort((x, y) => x.minutesLeft - y.minutesLeft)[0]
    if (a.status === 'down') return 'Out'
    if (a.status === 'degraded') return `${Math.round(a.q * 100)}% out`
    if (clock) return `${clock.resource}: ${duration(clock.minutesLeft)}`
    if (a.status === 'at_risk') return `Hit ~${hm(a.hitAt)}`
    return 'Working'
  }

  return (
    <div className="view mapview">
      <CityMap
        snap={snap}
        mode={mode}
        selected={selected}
        hovered={hovered}
        onSelect={onSelect}
        focus={focus}
        showAllLinks={allLinks}
        insets={insets}
        onTilesFail={() => { setMode('holo'); setFellBack(true) }}
      />

      <div className="map-tools" ref={toolsRef}>
        <div className="seg" role="group" aria-label="Base map">
          <button type="button" className={mode === 'tiles' ? 'on' : ''} onClick={() => { setMode('tiles'); setFellBack(false) }}>Real map</button>
          <button type="button" className={mode === 'holo' ? 'on' : ''} onClick={() => { setMode('holo'); setFellBack(false) }}>Holographic</button>
        </div>
        <div className="seg" role="group" aria-label="Map view">
          <button type="button" onClick={() => setFocus({ view: 'city', n: Date.now() })}>Whole city</button>
          <button type="button" onClick={() => setFocus({ view: 'north', n: Date.now() })}>North</button>
          <button type="button" onClick={() => setFocus({ view: 'centre', n: Date.now() })}>City Hall</button>
        </div>
        <label className="check">
          <input type="checkbox" checked={allLinks} onChange={(e) => setAllLinks(e.target.checked)} /> All dependencies
        </label>
        {onStreet && <button type="button" className="btn" onClick={onStreet}>3D street view</button>}
        {fellBack && <span className="map-note">The real map could not load (it needs internet and a served page). Showing the schematic map.</span>}
      </div>

      {asset && (
        <aside className="asset-card">
          <div className="asset-top">
            <Icon name={asset.sector} size={18} />
            <b>{asset.name}</b>
            <button type="button" className="close" onClick={() => onSelect(null)} aria-label="Close">×</button>
          </div>
          <div className={`asset-status tone-${STATUS[asset.status].tone}`}>
            {STATUS[asset.status].label}{asset.q >= 0.1 ? `, ${Math.round(asset.q * 100)}% out of service` : ''}
          </div>
          {asset.buffers.map((b) => (
            <div key={b.key} className="buffer">
              <div className="small"><b>{b.label}</b> {Math.round(b.left).toLocaleString('en-US')} of {b.stock.toLocaleString('en-US')} {b.unit}, uses {b.use_per_hour.toLocaleString('en-US')} {b.unit}/h</div>
              <div className="gauge"><span style={{ width: `${(b.left / b.stock) * 100}%` }} /></div>
              <div className="small muted">
                {b.bridgedAt ? `Covered by a team since ${hm(b.bridgedAt)}` : b.draining ? `In use. Runs out at about ${hm(b.emptyAt)}` : b.empty ? 'Empty' : `Not in use. Would last ${duration(b.hoursWhenFull * 60).replace('about ', '')} when full`}
              </div>
            </div>
          ))}
          {asset.status === 'at_risk' && <p className="small flag-warn">Expected to be hit at about {hm(asset.hitAt)} if nothing more is done.</p>}
          {asset.upAt && <p className="small">Expected back at about {hm(asset.upAt)} with the plan in motion.</p>}
          {asset.incidents.length > 0 && <p className="small">Reported in <Linked text={asset.incidents.join(', ')} onRef={onRef} />.</p>}
          <dl className="facts">
            <dt>Owner</dt><dd>{asset.owner_name} ({asset.owner === 'municipal' ? 'city' : 'external'})</dd>
            <dt>Serves</dt><dd>{(asset.population ?? 0).toLocaleString('en-US')} people</dd>
            <dt>Criticality</dt><dd>{asset.criticality} of 5{asset.life_critical ? ', life-saving' : ''}</dd>
            {world.inEdges[asset.id].length > 0 && (<><dt>Depends on</dt><dd>{world.inEdges[asset.id].map((e) => `${shortName(world.assetById[e.from].name)} (${e.resource === 'network' ? 'attack can spread' : e.resource})`).join(', ')}</dd></>)}
            {world.outEdges[asset.id].length > 0 && (<><dt>Feeds</dt><dd>{world.outEdges[asset.id].map((e) => shortName(world.assetById[e.to].name)).join(', ')}</dd></>)}
          </dl>
          <div className="asset-actions">
            <button type="button" className="btn btn-small" onClick={() => onGo({ view: 'cascade', asset: asset.id })}>What if it fails?</button>
          </div>
        </aside>
      )}

      <div className="map-foot" style={{ bottom: insets.bottom - 4 }}>
        <button type="button" className="link" onClick={() => setLegend(!legend)}>{legend ? 'Hide key' : 'Map key'}</button>
        {legend && (
          <div className="map-key">
            <span><i className="dot tone-ok" /> working</span>
            <span><i className="dot tone-warn" /> on reserve, or expected to be hit</span>
            <span><i className="dot tone-bad" /> degraded or out</span>
            <span><i className="line line-hit" /> cascade already hit</span>
            <span><i className="line line-coming" /> cascade held off by a reserve, or on its way</span>
            <span><i className="diamond" /> team in the field</span>
            <span className="muted">A ring around an asset empties with its reserve. Double ring: life-saving consumer. Asset positions in the stand-in data are approximate.</span>
          </div>
        )}
      </div>

      <div className="services" aria-label="Critical consumers and affected assets" ref={stripRef}>
        {strip.map((a) => (
          <button key={a.id} type="button" className={`service tone-${STATUS[a.status].tone} ${selected?.id === a.id ? 'on' : ''}`} onClick={() => onSelect({ type: 'asset', id: a.id })}>
            <Icon name={a.sector} size={15} />
            <span className="service-text">
              <span className="service-name">{shortName(a.name)}</span>
              <span className="service-line">{lineOf(a)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
