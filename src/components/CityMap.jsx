import { useEffect, useRef, useState } from 'react'
import { NEIGHBOURHOODS, ROADS, VIEWS, toXY, fromXY } from '../data/geo.js'
import { TILES, TILE_VIEWS } from '../data/map.js'
import { hm } from '../engine/time.js'
import { duration } from '../engine/simulate.js'
import { mulberry32 } from '../scene/random.js'
import { ICON_PATHS } from './icons.jsx'
import { STATUS, shortName } from './bits.jsx'

// The operational picture, in two modes that share every overlay:
//   tiles  the real street map of Be'er Sheva (OpenStreetMap), needs internet
//   holo   a schematic holographic city drawn here, works offline
// Assets, incidents, cascade links, reserve clocks and teams are drawn on a canvas above either one.

const FOV = (38 * Math.PI) / 180
const NEAR = 40
const TILE = 256
const C = { cyan: '86,214,255', red: '255,64,96', orange: '255,143,63', amber: '245,200,76', low: '111,168,201', white: '235,246,255' }
const SEV = { Critical: C.red, High: C.orange, Medium: C.amber, Low: C.low }
const TONE = { ok: C.cyan, warn: C.amber, bad: C.red }
const rgba = (c, a) => `rgba(${c},${a})`
const FONT = '"Segoe UI", system-ui, sans-serif'

// ---------- schematic geometry, built once ----------
const HOODS = NEIGHBOURHOODS.map((h) => ({ ...h, xy: toXY(h.lat, h.lng) }))
const ROAD_XY = ROADS.map((r) => ({ ...r, xy: r.pts.map(([la, ln]) => toXY(la, ln)), labelXY: toXY(...r.label) }))

const distToSegment = (p, a, b) => {
  const vx = b[0] - a[0], vy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)))
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy)
}

const BUILDINGS = (() => {
  const rand = mulberry32(31)
  const out = []
  HOODS.forEach((h, hood) => {
    const want = Math.round(30 * h.density * (h.r / 400) ** 2)
    let tries = 0
    const mine = []
    while (mine.length < want && tries++ < want * 30) {
      const ang = rand() * Math.PI * 2
      const rad = Math.sqrt(rand()) * h.r
      const p = [h.xy[0] + Math.cos(ang) * rad, h.xy[1] + Math.sin(ang) * rad]
      if (ROAD_XY.some((r) => r.xy.some((q, i) => i && distToSegment(p, r.xy[i - 1], q) < 42))) continue
      if (mine.some((q) => Math.hypot(p[0] - q.x, p[1] - q.y) < 62)) continue
      const tower = rand() < (h.tall ? 0.3 : 0.07)
      mine.push({ x: p[0], y: p[1], hood, w: 26 + rand() * 40, d: 26 + rand() * 40, h: tower ? 45 + rand() * 55 : 9 + rand() ** 2 * (h.tall ? 40 : 24) })
    }
    out.push(...mine)
  })
  return out
})()

const ICONS = typeof Path2D === 'undefined' ? {} : Object.fromEntries(Object.entries(ICON_PATHS).map(([k, v]) => [k, { path: new Path2D(v.d), fill: v.fill }]))
const stemHeight = (a) => 50 + (a.criticality ?? 3) * 22

// ---------- cameras ----------
// Both return the same small interface: point(x, y, z) -> [sx, sy], seg(ctx, ...) and a scale.
function holoProjector(cam, W, H, shiftY) {
  const ca = Math.cos(cam.az), sa = Math.sin(cam.az), ce = Math.cos(cam.el), se = Math.sin(cam.el)
  const F = H / (2 * Math.tan(FOV / 2))
  const toCam = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y
    const rx = dx * ca - dy * sa, ry = dx * sa + dy * ca
    return [rx, ry * se + z * ce, ry * ce - z * se + cam.dist]
  }
  const screen = (c) => [W / 2 + (F * c[0]) / c[2], H / 2 + shiftY - (F * c[1]) / c[2]]
  return {
    pxPerM: F / cam.dist,
    flat: se,
    point(x, y, z = 0) {
      const c = toCam(x, y, z)
      return c[2] < NEAR ? null : screen(c)
    },
    seg(ctx, ax, ay, az, bx, by, bz) {
      let p = toCam(ax, ay, az), q = toCam(bx, by, bz)
      if (p[2] < NEAR && q[2] < NEAR) return
      if (p[2] < NEAR || q[2] < NEAR) {
        const [inside, outside] = p[2] < NEAR ? [q, p] : [p, q]
        const t = (inside[2] - NEAR) / (inside[2] - outside[2])
        const cut = [inside[0] + (outside[0] - inside[0]) * t, inside[1] + (outside[1] - inside[1]) * t, NEAR]
        if (p[2] < NEAR) p = cut
        else q = cut
      }
      const a = screen(p), b = screen(q)
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
    },
  }
}

const mercX = (lng, z) => ((lng + 180) / 360) * TILE * 2 ** z
const mercY = (lat, z) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** z
}
function tileProjector(view, W, H, shiftY) {
  const cx = mercX(view.lng, view.zoom), cy = mercY(view.lat, view.zoom)
  const pxPerM = (TILE * 2 ** view.zoom) / (40075016.686 * Math.cos((view.lat * Math.PI) / 180))
  // heights are drawn as a short vertical offset, so pins and arcs still read on a flat map
  const point = (x, y, z = 0) => {
    const [lat, lng] = fromXY(x, y)
    return [W / 2 + mercX(lng, view.zoom) - cx, H / 2 + shiftY + mercY(lat, view.zoom) - cy - z * pxPerM * 0.5]
  }
  return {
    pxPerM,
    flat: 0.55,
    point,
    seg(ctx, ax, ay, az, bx, by, bz) {
      const a = point(ax, ay, az), b = point(bx, by, bz)
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
    },
  }
}

const camFromView = (v) => {
  const [x, y] = toXY(v.lat, v.lng)
  return { x, y, dist: v.dist, az: v.az, el: v.el }
}
const clampZoom = (z) => Math.max(TILES.minZoom, Math.min(TILES.maxZoom, z))

export default function CityMap({ snap, mode, selected, hovered, onSelect, focus, showAllLinks, insets, onTilesFail }) {
  const wrap = useRef(null)
  const sceneRef = useRef(null)
  const glowRef = useRef(null)
  const labelRef = useRef(null)
  const live = useRef({})
  const [view, setView] = useState(TILE_VIEWS.city) // tile mode camera
  const [size, setSize] = useState([0, 0])
  const st = useRef({ cam: camFromView(VIEWS.city), goal: null, hits: [], drag: null, size: [0, 0], hover: null, wheel: 0 })
  const tiles = useRef({ loaded: 0, failed: 0 })
  const [tip, setTip] = useState(null)
  live.current = { snap, selected, hovered, showAllLinks, insets, mode, view }

  // fly to a named view or to a point when the parent asks
  useEffect(() => {
    if (!focus) return
    if (focus.view) {
      if (VIEWS[focus.view]) st.current.goal = camFromView(VIEWS[focus.view])
      if (TILE_VIEWS[focus.view]) setView(TILE_VIEWS[focus.view])
    } else if (focus.lat != null) {
      const [x, y] = toXY(focus.lat, focus.lng)
      st.current.goal = { ...st.current.cam, x, y, dist: Math.min(st.current.cam.dist, focus.dist ?? 2600) }
      setView((v) => ({ lat: focus.lat, lng: focus.lng, zoom: Math.max(v.zoom, 15) }))
    }
  }, [focus])

  // give the real map a few seconds; if no tile arrives, tell the parent to fall back
  useEffect(() => {
    if (mode !== 'tiles') return
    tiles.current = { loaded: 0, failed: 0 }
    const timer = setTimeout(() => {
      if (tiles.current.loaded === 0) onTilesFail?.()
    }, 6000)
    return () => clearTimeout(timer)
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const scene = sceneRef.current, glow = glowRef.current, label = labelRef.current
    const sctx = scene.getContext('2d'), gctx = glow.getContext('2d'), lctx = label.getContext('2d')
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let dpr = 1
    const resize = () => {
      const r = wrap.current.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      st.current.size = [r.width, r.height]
      setSize([r.width, r.height])
      for (const c of [scene, label]) {
        c.width = Math.round(r.width * dpr)
        c.height = Math.round(r.height * dpr)
      }
      glow.width = Math.round(r.width / 2)
      glow.height = Math.round(r.height / 2)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap.current)
    resize()

    const frame = (ms) => {
      raf = requestAnimationFrame(frame)
      const [W, H] = st.current.size
      if (!W || !H) return
      const s = st.current
      if (s.goal) {
        let far = 0
        for (const k of ['x', 'y', 'dist', 'az', 'el']) {
          const d = s.goal[k] - s.cam[k]
          s.cam[k] += d * 0.14
          far = Math.max(far, Math.abs(d) / (k === 'az' || k === 'el' ? 0.002 : 2))
        }
        if (far < 1) s.goal = null
      }
      const L = live.current
      const shiftY = ((L.insets?.top ?? 0) - (L.insets?.bottom ?? 0)) / 2
      const P = L.mode === 'tiles' ? tileProjector(L.view, W, H, shiftY) : holoProjector(s.cam, W, H, shiftY)
      draw(sctx, lctx, W, H, dpr, still ? 0 : ms / 1000, P, s, L)
      gctx.clearRect(0, 0, glow.width, glow.height)
      gctx.drawImage(scene, 0, 0, glow.width, glow.height)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  // ---------- pointer ----------
  const hitAt = (e) => {
    const r = wrap.current.getBoundingClientRect()
    const x = e.clientX - r.left, y = e.clientY - r.top
    let best = null
    for (const h of st.current.hits) {
      const inside = h.rect ? x >= h.rect[0] && x <= h.rect[0] + h.rect[2] && y >= h.rect[1] && y <= h.rect[1] + h.rect[3] : Math.hypot(x - h.x, y - h.y) <= h.r
      if (inside && (!best || h.z > best.z)) best = h
    }
    return { x, y, hit: best }
  }
  const onDown = (e) => {
    wrap.current.setPointerCapture?.(e.pointerId)
    st.current.drag = { x: e.clientX, y: e.clientY, orbit: e.button === 2 || e.shiftKey, moved: 0 }
    st.current.goal = null
  }
  const onMove = (e) => {
    const s = st.current
    if (s.drag) {
      const mx = e.clientX - s.drag.x, my = e.clientY - s.drag.y
      s.drag.x = e.clientX
      s.drag.y = e.clientY
      s.drag.moved += Math.abs(mx) + Math.abs(my)
      if (mode === 'tiles') {
        setView((v) => {
          const scale = TILE * 2 ** v.zoom
          const lng = v.lng - (mx / scale) * 360
          const y = mercY(v.lat, v.zoom) - my
          const n = Math.PI - (2 * Math.PI * y) / scale
          return { ...v, lng, lat: (180 / Math.PI) * Math.atan(Math.sinh(n)) }
        })
      } else if (s.drag.orbit) {
        s.cam.az += mx * 0.005
        s.cam.el = Math.max(0.42, Math.min(1.52, s.cam.el + my * 0.004))
      } else {
        const k = s.cam.dist / (s.size[1] / (2 * Math.tan(FOV / 2)))
        const rx = -mx * k, ry = (my * k) / Math.sin(s.cam.el)
        const ca = Math.cos(s.cam.az), sa = Math.sin(s.cam.az)
        s.cam.x = Math.max(-5200, Math.min(4200, s.cam.x + rx * ca + ry * sa))
        s.cam.y = Math.max(-4200, Math.min(4200, s.cam.y - rx * sa + ry * ca))
      }
      setTip(null)
      return
    }
    const { x, y, hit } = hitAt(e)
    s.hover = hit ? `${hit.type}:${hit.id}` : null
    wrap.current.style.cursor = hit ? 'pointer' : 'grab'
    setTip(hit ? { x, y, hit } : null)
  }
  const onUp = (e) => {
    const s = st.current
    const wasClick = s.drag && s.drag.moved < 5
    s.drag = null
    if (!wasClick) return
    const { hit } = hitAt(e)
    onSelect(hit && hit.type !== 'team' ? { type: hit.type, id: hit.id } : null)
  }
  const onWheel = (e) => {
    const s = st.current
    s.goal = null
    if (mode === 'tiles') {
      s.wheel += e.deltaY
      if (Math.abs(s.wheel) >= 60) {
        const step = s.wheel > 0 ? -1 : 1
        s.wheel = 0
        setView((v) => ({ ...v, zoom: clampZoom(v.zoom + step) }))
      }
    } else s.cam.dist = Math.max(700, Math.min(11000, s.cam.dist * Math.exp(e.deltaY * 0.0012)))
  }
  useEffect(() => {
    const el = wrap.current
    const stop = (e) => e.preventDefault()
    el.addEventListener('wheel', stop, { passive: false })
    return () => el.removeEventListener('wheel', stop)
  }, [])

  // ---------- real map tiles ----------
  const [W, H] = size
  const shiftY = ((insets?.top ?? 0) - (insets?.bottom ?? 0)) / 2
  const tileList = []
  if (mode === 'tiles' && W && H) {
    const z = view.zoom
    const x0 = mercX(view.lng, z) - W / 2, y0 = mercY(view.lat, z) - H / 2 - shiftY
    const n = 2 ** z
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + H) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue
      for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++) {
        const wx = ((tx % n) + n) % n
        tileList.push({ key: `${z}/${wx}/${ty}`, left: Math.round(tx * TILE - x0), top: Math.round(ty * TILE - y0), src: TILES.url.replace('{z}', z).replace('{x}', wx).replace('{y}', ty) })
      }
    }
  }
  const onTileError = () => {
    tiles.current.failed++
    if (tiles.current.loaded === 0 && tiles.current.failed >= 3) onTilesFail?.()
  }

  const tipBody = tip && describe(tip.hit, snap)
  return (
    <div
      ref={wrap}
      className={`map map-${mode}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerLeave={() => { st.current.hover = null; setTip(null) }}
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
      role="img"
      aria-label="Map of Be'er Sheva with assets, incidents, cascade links and teams"
    >
      {mode === 'tiles' && (
        <div className="tiles" aria-hidden="true">
          {tileList.map((t) => (
            <img key={t.key} src={t.src} alt="" width={TILE} height={TILE} draggable={false} style={{ left: t.left, top: t.top }} onLoad={() => { tiles.current.loaded++ }} onError={onTileError} />
          ))}
        </div>
      )}
      <canvas ref={sceneRef} className="map-layer" />
      <canvas ref={glowRef} className="map-layer map-glow" />
      <canvas ref={labelRef} className="map-layer" />
      {mode === 'tiles' && (
        <>
          <div className="map-zoom">
            <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => setView((v) => ({ ...v, zoom: clampZoom(v.zoom + 1) }))} aria-label="Zoom in">+</button>
            <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => setView((v) => ({ ...v, zoom: clampZoom(v.zoom - 1) }))} aria-label="Zoom out">−</button>
          </div>
          <a className="map-credit" style={{ bottom: (insets?.bottom ?? 0) - 6 }} href={TILES.link} target="_blank" rel="noreferrer" onPointerDown={(e) => e.stopPropagation()}>{TILES.attribution}</a>
        </>
      )}
      {tipBody && (
        <div className="map-tip" style={{ left: Math.min(tip.x + 14, st.current.size[0] - 280), top: tip.y + 14 }}>
          <b>{tipBody.title}</b>
          {tipBody.lines.map((l) => <div key={l}>{l}</div>)}
        </div>
      )}
    </div>
  )
}

function describe(hit, snap) {
  if (hit.type === 'incident') {
    const i = snap.incidentById[hit.id]
    return i ? { title: `${i.id} ${i.title}`, lines: [`${i.risk.severity}, R ${i.risk.score}. ${i.label}, ${Math.round(i.p * 100)}% attack.`] } : null
  }
  if (hit.type === 'team') {
    const t = snap.teamById[hit.id]
    return t ? { title: t.name, lines: [t.task ? `${t.task.id} ${t.task.title}` : 'Free', t.state === 'en_route' ? `Arrives ${hm(t.task.arriveAt)}` : t.task ? `Ready ${hm(t.task.doneAt)}` : ''].filter(Boolean) } : null
  }
  const a = snap.assetById[hit.id]
  if (!a) return null
  const lines = [`${STATUS[a.status].label}${a.q >= 0.1 ? `, ${Math.round(a.q * 100)}% out` : ''}. Owner: ${a.owner_name}.`]
  for (const c of snap.clocks.filter((x) => x.asset === a.id)) lines.push(c.empty ? `${c.label} is empty.` : `${c.label}: ${duration(c.minutesLeft)} left, until about ${hm(c.emptyAt)}.`)
  if (a.status === 'at_risk') lines.push(`Expected to be hit at about ${hm(a.hitAt)} if nothing more is done.`)
  if (a.upAt) lines.push(`Expected back at about ${hm(a.upAt)}.`)
  return { title: a.name, lines }
}

// ---------- drawing ----------
function draw(ctx, lx, W, H, dpr, t, P, s, { snap, selected, hovered, showAllLinks, insets, mode }) {
  const top = insets?.top ?? 0, bottom = insets?.bottom ?? 0
  const pxPerM = P.pxPerM
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  lx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  lx.clearRect(0, 0, W, H)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  s.hits = []
  const placed = []
  if (!lx.roundRect) lx.roundRect = lx.rect // older browsers: square corners
  const holo = mode !== 'tiles'
  const xyOf = (o) => toXY(o.lat, o.lng)
  const assetById = snap.assetById
  const dark = new Set(HOODS.map((h, i) => (h.fedBy && assetById[h.fedBy]?.q >= 0.5 ? i : -1)).filter((i) => i >= 0))

  if (holo) {
    const grid = (step, alpha) => {
      ctx.beginPath()
      for (let v = -6000; v <= 6000; v += step) {
        P.seg(ctx, v, -6000, 0, v, 6000, 0)
        P.seg(ctx, -6000, v, 0, 6000, v, 0)
      }
      ctx.strokeStyle = rgba(C.cyan, alpha)
      ctx.lineWidth = 1
      ctx.stroke()
    }
    if (pxPerM > 0.12) grid(250, 0.045)
    grid(1000, 0.09)

    for (const [i, h] of HOODS.entries()) {
      ctx.beginPath()
      let started = false
      for (let k = 0; k <= 40; k++) {
        const a = (k / 40) * Math.PI * 2
        const p = P.point(h.xy[0] + Math.cos(a) * h.r, h.xy[1] + Math.sin(a) * h.r)
        if (!p) continue
        started ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])
        started = true
      }
      ctx.closePath()
      ctx.fillStyle = dark.has(i) ? rgba(C.red, 0.075) : rgba(C.cyan, 0.03)
      ctx.fill()
      ctx.strokeStyle = dark.has(i) ? rgba(C.red, 0.3) : rgba(C.cyan, 0.1)
      ctx.lineWidth = 1
      ctx.stroke()
    }
    for (const r of ROAD_XY) {
      ctx.beginPath()
      for (let i = 1; i < r.xy.length; i++) P.seg(ctx, r.xy[i - 1][0], r.xy[i - 1][1], 0, r.xy[i][0], r.xy[i][1], 0)
      if (r.kind === 'rail') ctx.setLineDash([2, 6])
      ctx.strokeStyle = rgba(C.cyan, r.kind === 'highway' ? 0.5 : r.kind === 'rail' ? 0.55 : 0.38)
      ctx.lineWidth = Math.max(1, (r.kind === 'highway' ? 26 : r.kind === 'rail' ? 10 : 18) * pxPerM)
      ctx.stroke()
      ctx.setLineDash([])
    }
    for (const pass of [false, true]) {
      ctx.beginPath()
      for (const b of BUILDINGS) {
        if (dark.has(b.hood) !== pass) continue
        const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, y0 = b.y - b.d / 2, y1 = b.y + b.d / 2
        const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
        for (let i = 0; i < 4; i++) {
          const [ax, ay] = c[i], [bx, by] = c[(i + 1) % 4]
          P.seg(ctx, ax, ay, b.h, bx, by, b.h)
          P.seg(ctx, ax, ay, 0, ax, ay, b.h)
          if (pxPerM > 0.2) P.seg(ctx, ax, ay, 0, bx, by, 0)
        }
      }
      ctx.strokeStyle = pass ? rgba(C.red, 0.3) : rgba(C.cyan, 0.42)
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }

  // dependency links
  const selAsset = selected?.type === 'asset' ? selected.id : null
  const selInc = selected?.type === 'incident' ? snap.incidentById[selected.id] : null
  const hot = new Set(selInc ? [selInc.asset, ...selInc.reach.map((r) => r.asset)] : [])
  for (const [i, d] of snap.world.edges.entries()) {
    const up = assetById[d.from], dn = assetById[d.to]
    const upOut = up.q >= 0.1
    const state = upOut && dn.q >= 0.1 ? 'hit' : upOut && (dn.status === 'reserve' || dn.status === 'at_risk') ? 'coming' : 'idle'
    const focusLink = selAsset === d.from || selAsset === d.to || (hot.has(d.from) && hot.has(d.to))
    if (state === 'idle' && !focusLink && !showAllLinks) continue
    const [ax, ay] = xyOf(up), [bx, by] = xyOf(dn)
    const lift = Math.max(70, Math.min(520, Math.hypot(bx - ax, by - ay) * 0.28))
    const za = stemHeight(up), zb = stemHeight(dn)
    const at = (u) => [ax + (bx - ax) * u, ay + (by - ay) * u, za + (zb - za) * u + lift * 4 * u * (1 - u)]
    const color = state === 'hit' ? C.red : state === 'coming' ? C.amber : C.cyan
    ctx.beginPath()
    for (let k = 0; k < 18; k++) {
      const p = at(k / 18), q = at((k + 1) / 18)
      P.seg(ctx, p[0], p[1], p[2], q[0], q[1], q[2])
    }
    if (d.resource === 'network') ctx.setLineDash([1.5, 5])
    else if (d.strength < 1) ctx.setLineDash([6, 5])
    ctx.strokeStyle = rgba(color, state === 'idle' ? (focusLink ? 0.5 : 0.22) : 0.85)
    ctx.lineWidth = state === 'idle' ? 1 : 1.8
    ctx.stroke()
    ctx.setLineDash([])
    if (state !== 'idle') {
      for (let k = 0; k < 2; k++) {
        const p = P.point(...at((t * 0.28 + i * 0.37 + k * 0.5) % 1))
        if (!p) continue
        ctx.beginPath()
        ctx.arc(p[0], p[1], 2.6, 0, Math.PI * 2)
        ctx.fillStyle = rgba(color, 0.95)
        ctx.fill()
      }
    }
  }

  // incidents: pulsing rings on the ground
  const incidents = [...snap.open].filter((i) => assetById[i.asset]).sort((a, b) => a.risk.score - b.risk.score)
  for (const inc of incidents) {
    const [x, y] = xyOf(assetById[inc.asset])
    const col = SEV[inc.risk.severity]
    const isSel = selInc?.id === inc.id || hovered === inc.id
    const R = 70 + inc.risk.score * 2.1
    for (let k = 0; k < 2; k++) {
      const u = t ? (t * 0.35 + k * 0.5 + inc.openedAt * 1e-7) % 1 : 0.6 + k * 0.4
      ctx.beginPath()
      for (let j = 0; j < 36; j++) {
        const a0 = (j / 36) * Math.PI * 2, a1 = ((j + 1) / 36) * Math.PI * 2
        P.seg(ctx, x + Math.cos(a0) * R * u, y + Math.sin(a0) * R * u, 0, x + Math.cos(a1) * R * u, y + Math.sin(a1) * R * u, 0)
      }
      ctx.strokeStyle = rgba(col, (1 - u) * (isSel ? 1 : 0.75))
      ctx.lineWidth = isSel ? 2.4 : 1.6
      ctx.stroke()
    }
  }

  // teams on the move: a line to where they are going
  for (const team of snap.teams) {
    if (team.state !== 'en_route') continue
    const dest = assetById[team.task.asset]
    if (!dest) continue
    const a = xyOf(team.pos), b = xyOf(dest)
    ctx.beginPath()
    ctx.setLineDash([4, 5])
    P.seg(ctx, a[0], a[1], 0, b[0], b[1], 0)
    ctx.strokeStyle = rgba(C.white, 0.7)
    ctx.lineWidth = 1.3
    ctx.stroke()
    ctx.setLineDash([])
  }

  // assets
  const headR = Math.max(8, Math.min(13, 9 + pxPerM * 6))
  const heads = {}
  for (const a of snap.assets) {
    const [x, y] = xyOf(a)
    const base = P.point(x, y, 0), head = P.point(x, y, stemHeight(a))
    if (!base || !head) continue
    heads[a.id] = head
    const col = TONE[STATUS[a.status].tone]
    const isSel = selAsset === a.id || s.hover === `asset:${a.id}` || hot.has(a.id)
    ctx.beginPath()
    ctx.moveTo(base[0], base[1])
    ctx.lineTo(head[0], head[1] + headR)
    ctx.strokeStyle = rgba(col, 0.85)
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(base[0], base[1], 5, 5 * P.flat, 0, 0, Math.PI * 2)
    ctx.fillStyle = rgba(col, 0.85)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(head[0], head[1], headR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(2,10,20,0.94)'
    ctx.fill()
    ctx.strokeStyle = rgba(col, 1)
    ctx.lineWidth = isSel ? 2.8 : 1.7
    ctx.stroke()
    if (a.life_critical) {
      ctx.beginPath()
      ctx.arc(head[0], head[1], headR + 3.5, 0, Math.PI * 2)
      ctx.strokeStyle = rgba(col, 0.55)
      ctx.lineWidth = 1
      ctx.stroke()
    }
    // a reserve in use: a ring that empties with it
    const using = a.buffers.find((b) => b.draining)
    if (using) {
      const left = Math.max(0, Math.min(1, using.left / using.stock))
      ctx.beginPath()
      ctx.arc(head[0], head[1], headR + 6.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left)
      ctx.strokeStyle = rgba(left < 0.25 ? C.red : C.amber, 0.95)
      ctx.lineWidth = 2.6
      ctx.stroke()
    }
    if (a.status === 'at_risk') {
      ctx.beginPath()
      ctx.setLineDash([3, 3])
      ctx.arc(head[0], head[1], headR + 5 + (t ? Math.sin(t * 3) * 1.2 : 0), 0, Math.PI * 2)
      ctx.strokeStyle = rgba(C.amber, 0.9)
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.setLineDash([])
    }
    const icon = ICONS[a.sector] ?? ICONS.welfare
    if (icon) {
      const k = (headR * 1.35) / 24
      ctx.save()
      ctx.translate(head[0] - 12 * k, head[1] - 12 * k)
      ctx.scale(k, k)
      if (icon.fill) {
        ctx.fillStyle = rgba(col, 1)
        ctx.fill(icon.path)
      } else {
        ctx.strokeStyle = rgba(col, 1)
        ctx.lineWidth = 2
        ctx.stroke(icon.path)
      }
      ctx.restore()
    }
    s.hits.push({ type: 'asset', id: a.id, x: head[0], y: head[1], r: headR + 5, z: 1 })
  }

  // ---------- labels, on their own layer so they stay crisp under the glow ----------
  lx.textBaseline = 'middle'
  lx.textAlign = 'left'
  const fits = (r) => r[0] >= 4 && r[0] + r[2] <= W - 4 && r[1] >= top && r[1] + r[3] <= H - bottom && !placed.some((p) => r[0] < p[0] + p[2] + 3 && r[0] + r[2] + 3 > p[0] && r[1] < p[1] + p[3] + 3 && r[1] + r[3] + 3 > p[1])

  // incident tags, highest risk first, stacked when several share an asset
  for (const inc of [...incidents].reverse()) {
    const [x, y] = xyOf(assetById[inc.asset])
    const ground = P.point(x, y, 0), anchor = P.point(x, y, stemHeight(assetById[inc.asset]) + 130)
    if (!ground || !anchor) continue
    const col = SEV[inc.risk.severity]
    const isSel = selInc?.id === inc.id || hovered === inc.id
    lx.font = `600 11.5px ${FONT}`
    const idW = lx.measureText(inc.id).width
    lx.font = `700 12px ${FONT}`
    const scW = lx.measureText(String(inc.risk.score)).width
    const w = idW + scW + 23, h = 21
    let rect = null
    for (let k = 0; k < 9 && !rect; k++) {
      for (const dx of k === 0 ? [0] : [0, -(w * 0.6 + 6), w * 0.6 + 6]) {
        const r = [anchor[0] - w / 2 + dx, anchor[1] - h - k * (h + 4), w, h]
        if (fits(r)) { rect = r; break }
      }
    }
    if (!rect) continue
    placed.push(rect)
    lx.beginPath()
    lx.moveTo(heads[inc.asset]?.[0] ?? ground[0], (heads[inc.asset]?.[1] ?? ground[1]) - headR)
    lx.lineTo(rect[0] + w / 2, rect[1] + h)
    lx.strokeStyle = rgba(col, 0.7)
    lx.lineWidth = 1
    lx.stroke()
    lx.beginPath()
    lx.roundRect(rect[0], rect[1], w, h, 4)
    lx.fillStyle = isSel ? rgba(col, 0.95) : 'rgba(3,14,26,0.95)'
    lx.fill()
    lx.strokeStyle = rgba(col, 1)
    lx.lineWidth = isSel ? 2 : 1.2
    lx.stroke()
    lx.font = `600 11.5px ${FONT}`
    lx.fillStyle = isSel ? '#04101c' : '#d7ecf8'
    lx.fillText(inc.id, rect[0] + 7, rect[1] + h / 2 + 0.5)
    lx.font = `700 12px ${FONT}`
    lx.fillStyle = isSel ? '#04101c' : rgba(col, 1)
    lx.fillText(String(inc.risk.score), rect[0] + 7 + idW + 8, rect[1] + h / 2 + 0.5)
    s.hits.push({ type: 'incident', id: inc.id, rect, z: 2 })
  }

  // teams out in the field
  for (const team of snap.teams) {
    if (team.state === 'free' || team.desk) continue
    const [x, y] = xyOf(team.pos)
    const p = P.point(x, y, 0)
    if (!p) continue
    const px = team.state === 'on_site' ? p[0] + headR + 6 : p[0], py = team.state === 'on_site' ? p[1] + 6 : p[1]
    lx.beginPath()
    lx.moveTo(px, py - 6)
    lx.lineTo(px + 6, py)
    lx.lineTo(px, py + 6)
    lx.lineTo(px - 6, py)
    lx.closePath()
    lx.fillStyle = rgba(C.white, 0.95)
    lx.fill()
    lx.strokeStyle = 'rgba(2,10,20,0.9)'
    lx.lineWidth = 1.5
    lx.stroke()
    s.hits.push({ type: 'team', id: team.id, x: px, y: py, r: 9, z: 3 })
    if (team.state === 'en_route') {
      const text = shortName(team.name)
      lx.font = `600 10.5px ${FONT}`
      const w = lx.measureText(text).width + 8
      const rect = [[px + 9, py - 8, w, 16], [px - 9 - w, py - 8, w, 16]].find(fits)
      if (rect) {
        placed.push(rect)
        lx.fillStyle = 'rgba(2,10,20,0.85)'
        lx.beginPath()
        lx.roundRect(rect[0], rect[1], w, 16, 3)
        lx.fill()
        lx.fillStyle = rgba(C.white, 0.95)
        lx.fillText(text, rect[0] + 4, rect[1] + 8.5)
      }
    }
  }

  // asset names: trouble first, the rest only when there is room
  const rankOf = (a) => (selAsset === a.id || s.hover === `asset:${a.id}` ? 0 : a.status === 'down' || a.status === 'degraded' || (a.life_critical && a.status !== 'ok') ? 1 : a.status !== 'ok' || a.life_critical ? 2 : 3)
  for (const a of [...snap.assets].sort((p, q) => rankOf(p) - rankOf(q))) {
    const head = heads[a.id]
    if (!head) continue
    const rank = rankOf(a)
    if (rank === 3 && pxPerM < 0.2) continue
    const col = TONE[STATUS[a.status].tone]
    const clock = snap.clocks.filter((c) => c.asset === a.id && !c.empty).sort((x, y) => x.minutesLeft - y.minutesLeft)[0]
    let extra = ''
    if (a.status === 'down') extra = ' · out'
    else if (a.status === 'degraded') extra = ` · ${Math.round(a.q * 100)}% out`
    else if (clock) extra = ` · ${clock.resource} ${duration(clock.minutesLeft).replace('about ', '~')}`
    else if (a.status === 'at_risk') extra = ` · hit ~${hm(a.hitAt)}`
    const text = shortName(a.name) + extra
    lx.font = `${rank < 2 ? 600 : 500} 11px ${FONT}`
    const w = lx.measureText(text).width + 10, h = 17
    const spots = [[headR + 9, -h / 2], [-(w + headR + 9), -h / 2], [-w / 2, headR + 9], [-w / 2, -(headR + 9 + h)]]
    const rect = spots.map(([dx, dy]) => [head[0] + dx, head[1] + dy, w, h]).find(fits)
    if (!rect) continue
    placed.push(rect)
    lx.fillStyle = holo ? 'rgba(2,10,20,0.78)' : 'rgba(2,10,20,0.9)'
    lx.beginPath()
    lx.roundRect(rect[0], rect[1], w, h, 3)
    lx.fill()
    lx.fillStyle = rank === 3 ? rgba(C.cyan, 0.8) : rgba(col, 1)
    lx.fillText(text, rect[0] + 5, rect[1] + h / 2 + 0.5)
  }

  if (holo) {
    lx.textAlign = 'center'
    for (const [i, h] of HOODS.entries()) {
      const p = P.point(h.xy[0], h.xy[1] - h.r * 0.78)
      if (!p) continue
      const text = dark.has(i) ? `${h.name} · no power` : h.name
      lx.font = `500 11px ${FONT}`
      const w = lx.measureText(text).width
      const r = [p[0] - w / 2, p[1] - 7, w, 14]
      if (!fits(r)) continue
      placed.push(r)
      lx.fillStyle = dark.has(i) ? rgba(C.red, 0.9) : 'rgba(126,163,190,0.8)'
      lx.fillText(text, p[0], p[1])
    }
    if (pxPerM > 0.11) {
      for (const r of ROAD_XY) {
        const p = P.point(r.labelXY[0], r.labelXY[1])
        if (!p) continue
        lx.font = `italic 10.5px ${FONT}`
        const w = lx.measureText(r.name).width
        const rect = [p[0] - w / 2, p[1] - 6, w, 12]
        if (!fits(rect)) continue
        placed.push(rect)
        lx.fillStyle = 'rgba(86,214,255,0.5)'
        lx.fillText(r.name, p[0], p[1])
      }
    }
    lx.textAlign = 'left'
  }
}
