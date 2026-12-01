import { useEffect, useState } from 'react'
import CityMap from './CityMap.jsx'
import { Icon } from './icons.jsx'
import { Linked, useSize } from './bits.jsx'
import { STATUS } from '../engine/status.js'
import { assetById, dependentsOf, upstreamOf, sourceLabel } from '../engine/model.js'
import { hm, MIN } from '../engine/time.js'

const short = (name) => name.replace(/\s*\(.*\)$/, '').replace(/^IEC |^Municipal |^Be'er Sheva /, '')

export default function MapView({ snap, selected, hovered, onSelect, onRef, onGo, onStreet }) {
  const [horizon, setHorizon] = useState(60)
  const [focus, setFocus] = useState(null)
  const [allLinks, setAllLinks] = useState(false)
  const [legend, setLegend] = useState(false)
  const [toolsRef, [, toolsH]] = useSize()
  const [servicesRef, [, servicesH]] = useSize()
  const insets = { top: toolsH + 18, bottom: servicesH + 30 }

  // centre the map on whatever was just selected
  useEffect(() => {
    if (!selected) return
    const target = selected.type === 'incident' ? snap.incidentById[selected.id]?.loc : assetById[selected.id]
    if (target) setFocus({ lat: target.lat, lng: target.lng, dist: 3000, n: Date.now() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.type, selected?.id])

  const until = snap.now + horizon * MIN
  const services = snap.assets
    .filter((a) => a.is_service)
    .sort((a, b) => b.criticality * Math.log10(1 + b.population_served) - a.criticality * Math.log10(1 + a.population_served))
  const asset = selected?.type === 'asset' ? snap.assetById[selected.id] : null

  return (
    <div className="view mapview">
      <CityMap snap={snap} selected={selected} hovered={hovered} onSelect={onSelect} horizon={horizon} focus={focus} showAllLinks={allLinks} insets={insets} />

      <div className="map-tools" ref={toolsRef}>
        <div className="seg" role="group" aria-label="Map view">
          <button type="button" onClick={() => setFocus({ view: 'city', n: Date.now() })}>Whole city</button>
          <button type="button" onClick={() => setFocus({ view: 'north', n: Date.now() })}>Dalet</button>
          <button type="button" onClick={() => setFocus({ view: 'centre', n: Date.now() })}>City Hall</button>
        </div>
        <div className="seg" role="group" aria-label="Forecast horizon">
          <span className="seg-label">Show impact expected within</span>
          {[0, 30, 60, 120].map((m) => (
            <button key={m} type="button" className={horizon === m ? 'on' : ''} onClick={() => setHorizon(m)}>{m === 0 ? 'now' : `${m} min`}</button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={allLinks} onChange={(e) => setAllLinks(e.target.checked)} /> All dependencies
        </label>
        {onStreet && <button type="button" className="btn" onClick={onStreet}>3D street view</button>}
      </div>

      {asset && (
        <aside className="asset-card">
          <div className="asset-top">
            <Icon name={asset.infra_category} size={18} />
            <b>{asset.name}</b>
            <button type="button" className="close" onClick={() => onSelect(null)} aria-label="Close">×</button>
          </div>
          <div className={`asset-status tone-${STATUS[asset.status].tone}`}>
            {STATUS[asset.status].label}{asset.state ? ` since ${hm(asset.state.since)}` : ''}
          </div>
          {asset.state && (
            <p className="small">
              "{asset.state.note}" <span className="muted">{sourceLabel(asset.state.source)}, <Linked text={asset.state.report} onRef={onRef} /></span>
            </p>
          )}
          {asset.forecast && (
            <p className="small flag-warn">
              {asset.forecast.state === 'due'
                ? `Should already be affected since ${hm(asset.forecast.eta)} through ${short(assetById[asset.forecast.via].name)}. No report confirms it.`
                : `Expected impact at about ${hm(asset.forecast.eta)} through ${short(assetById[asset.forecast.via].name)}.`}
            </p>
          )}
          {asset.clock && <p className="small flag-warn">{asset.clock.kind} runs out at about {hm(asset.clock.emptyAt)} ({asset.clock.basis}).</p>}
          {asset.rumor && <p className="small">A false claim about it was debunked (<Linked text={asset.rumor} onRef={onRef} />).</p>}
          <dl className="facts">
            <dt>Serves</dt><dd>{asset.population_served.toLocaleString('en-US')} people</dd>
            <dt>Criticality</dt><dd>{asset.criticality} of 5</dd>
            <dt>Resilience</dt><dd>{asset.resilience}</dd>
            <dt>Zone</dt><dd>{asset.zone}</dd>
            {upstreamOf(asset.id).length > 0 && (<><dt>Depends on</dt><dd>{upstreamOf(asset.id).map((d) => `${short(assetById[d.on].name)} (${d.tti} min)`).join(', ')}</dd></>)}
            {dependentsOf(asset.id).length > 0 && (<><dt>Feeds</dt><dd>{dependentsOf(asset.id).map((d) => `${short(assetById[d.asset].name)} (${d.tti} min)`).join(', ')}</dd></>)}
          </dl>
          <div className="asset-actions">
            {asset.incident && <button type="button" className="btn btn-small" onClick={() => onRef(asset.incident)}>Open {asset.incident}</button>}
            <button type="button" className="btn btn-small" onClick={() => onGo({ view: 'cascade', asset: asset.id })}>What if it fails?</button>
          </div>
        </aside>
      )}

      <div className="map-foot" style={{ bottom: insets.bottom - 4 }}>
        <button type="button" className="link" onClick={() => setLegend(!legend)}>{legend ? 'Hide key' : 'Map key'}</button>
        {legend && (
          <div className="map-key">
            <span><i className="dot tone-ok" /> operating</span>
            <span><i className="dot tone-warn" /> on backup, threatened, or impact expected</span>
            <span><i className="dot tone-bad" /> down, degraded, compromised, people at risk</span>
            <span><i className="line line-hit" /> cascade already hit</span>
            <span><i className="line line-coming" /> cascade on its way</span>
            <span className="muted">Schematic base map. Asset positions come from the database coordinates. Drag to pan, shift-drag to tilt and turn, scroll to zoom.</span>
          </div>
        )}
      </div>

      <div className="services" aria-label="Service continuity" ref={servicesRef}>
        {services.map((a) => {
          const coming = a.forecast && (a.forecast.state === 'due' || a.forecast.eta <= until)
          const tone = STATUS[a.status].tone === 'ok' && coming ? 'warn' : STATUS[a.status].tone
          const line = STATUS[a.status].failed
            ? `${STATUS[a.status].label} ${hm(a.state.failedSince)}`
            : a.forecast?.state === 'due'
              ? 'Due, unconfirmed'
              : coming
                ? `Hit ~${hm(a.forecast.eta)}`
                : a.status !== 'ok'
                  ? STATUS[a.status].label
                  : 'Operating'
          return (
            <button key={a.id} type="button" className={`service tone-${tone} ${selected?.id === a.id ? 'on' : ''}`} onClick={() => onSelect({ type: 'asset', id: a.id })}>
              <Icon name={a.infra_category} size={15} />
              <span className="service-text">
                <span className="service-name">{short(a.name)}</span>
                <span className="service-line">{line}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
