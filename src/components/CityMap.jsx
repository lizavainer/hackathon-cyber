import { useEffect, useRef, useState } from 'react'
import { NEIGHBOURHOODS, ROADS, ZONE_LABELS, NORTH_ZONE_EDGE, VIEWS, toXY } from '../data/geo.js'
import { assets as ALL_ASSETS, deps as DEPS } from '../engine/model.js'
import { STATUS } from '../engine/status.js'
import { hm, MIN } from '../engine/time.js'
import { mulberry32 } from '../scene/random.js'
import { ICON_PATHS } from './icons.jsx'

// The common operational picture: a holographic, schematic Be'er Sheva drawn on a 2D canvas with
// its own small perspective camera. No WebGL and no map tiles, so it runs offline on any laptop.

const FOV = (38 * Math.PI) / 180
const NEAR = 40
const C = {
  cyan: '86,214,255',
  red: '255,64,96',
  orange: '255,143,63',
  amber: '245,200,76',
  low: '111,168,201',
  green: '61,220,151',
}
const SEV = { Critical: C.red, High: C.orange, Medium: C.amber, Low: C.low }
const TONE = { ok: C.cyan, warn: C.amber, bad: C.red }
const rgba = (c, a) => `rgba(${c},${a})`

// ---------- static geometry, built once ----------
const HOODS = NEIGHBOURHOODS.map((h) => ({ ...h, xy: toXY(h.lat, h.lng) }))
const ROAD_XY = ROADS.map((r) => ({ ...r, xy: r.pts.map(([la, ln]) => toXY(la, ln)), labelXY: toXY(...r.label) }))
const ASSET_XY = Object.fromEntries(ALL_ASSETS.map((a) => [a.id, toXY(a.lat, a.lng)]))
const stemHeight = (a) => 50 + a.criticality * 22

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
      if (Object.values(ASSET_XY).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 48)) continue
      if (mine.some((q) => Math.hypot(p[0] - q.x, p[1] - q.y) < 62)) continue
      const tower = rand() < (h.tall ? 0.3 : 0.07)
      mine.push({
        x: p[0], y: p[1], hood,
        w: 26 + rand() * 40, d: 26 + rand() * 40,
        h: tower ? 45 + rand() * 55 : 9 + rand() ** 2 * (h.tall ? 40 : 24),
      })
    }
    out.push(...mine)
  })
  return out
})()

const ICONS = typeof Path2D === 'undefined' ? {} : Object.fromEntries(Object.entries(ICON_PATHS).map(([k, v]) => [k, { path: new Path2D(v.d), fill: v.fill }]))

const shortName = (name) => name.replace(/\s*\(.*\)$/, '').replace(/^IEC |^Municipal |^Be'er Sheva /, '')

// ---------- camera ----------
function projector(cam, W, H, shiftY = 0) {
  const ca = Math.cos(cam.az), sa = Math.sin(cam.az), ce = Math.cos(cam.el), se = Math.sin(cam.el)
  const F = H / (2 * Math.tan(FOV / 2))
  const toCam = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y
    const rx = dx * ca - dy * sa, ry = dx * sa + dy * ca
    return [rx, ry * se + z * ce, ry * ce - z * se + cam.dist]
  }
  const screen = (c) => [W / 2 + (F * c[0]) / c[2], H / 2 + shiftY - (F * c[1]) / c[2]]
  return {
    F,
    // world point -> [sx, sy, depth], or null when it is behind the camera
    point(x, y, z = 0) {
      const c = toCam(x, y, z)
      if (c[2] < NEAR) return null
      const s = screen(c)
      return [s[0], s[1], c[2]]
    },
    // adds one clipped 3D segment to the current path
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

const camFromView = (v) => {
  const [x, y] = toXY(v.lat, v.lng)
  return { x, y, dist: v.dist, az: v.az, el: v.el }
}

export default function CityMap({ snap, selected, hovered, onSelect, horizon = 60, focus, showAllLinks, insets }) {
  const wrap = useRef(null)
  const sceneRef = useRef(null)
  const glowRef = useRef(null)
  const labelRef = useRef(null)
  const live = useRef({})
  live.current = { snap, selected, hovered, horizon, showAllLinks, insets }
  const st = useRef({ cam: camFromView(VIEWS.city), goal: null, hits: [], drag: null, size: [0, 0], hover: null })
  const [tip, setTip] = useState(null)

  // fly to a named view, or to a point, when the parent asks
  useEffect(() => {
    if (!focus) return
    if (focus.view && VIEWS[focus.view]) st.current.goal = camFromView(VIEWS[focus.view])
    else if (focus.lat != null) {
      const [x, y] = toXY(focus.lat, focus.lng)
      st.current.goal = { ...st.current.cam, x, y, dist: Math.min(st.current.cam.dist, focus.dist ?? 2600) }
    }
  }, [focus])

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
      draw(sctx, lctx, W, H, dpr, still ? 0 : ms / 1000, s, live.current)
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
      const inside = h.rect
        ? x >= h.rect[0] && x <= h.rect[0] + h.rect[2] && y >= h.rect[1] && y <= h.rect[1] + h.rect[3]
        : Math.hypot(x - h.x, y - h.y) <= h.r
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
      if (s.drag.orbit) {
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
    onSelect(hit ? { type: hit.type, id: hit.id } : null)
  }
  const onWheel = (e) => {
    const s = st.current
    s.goal = null
    s.cam.dist = Math.max(700, Math.min(11000, s.cam.dist * Math.exp(e.deltaY * 0.0012)))
  }
  useEffect(() => {
    const el = wrap.current
    const stop = (e) => e.preventDefault()
    el.addEventListener('wheel', stop, { passive: false })
    return () => el.removeEventListener('wheel', stop)
  }, [])

  const tipBody = tip && describe(tip.hit, snap)

  return (
    <div
      ref={wrap}
      className="map"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerLeave={() => { st.current.hover = null; setTip(null) }}
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
      role="img"
      aria-label="Schematic map of Be'er Sheva with assets, incidents and cascade links"
    >
      <canvas ref={sceneRef} className="map-layer" />
      <canvas ref={glowRef} className="map-layer map-glow" />
      <canvas ref={labelRef} className="map-layer" />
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
    if (!i) return null
    return { title: `${i.id} ${i.title}`, lines: [`${i.risk.severity}, risk ${i.risk.score}. Opened ${hm(i.openedAt)}.`] }
  }
  const a = snap.assetById[hit.id]
  if (!a) return null
  const lines = [`${STATUS[a.status].label}${a.state ? ` since ${hm(a.state.since)}` : ''}. Serves ${a.population_served.toLocaleString('en-US')}.`]
  if (a.forecast) lines.push(`Expected impact ${a.forecast.state === 'due' ? 'since' : 'at about'} ${hm(a.forecast.eta)}${a.forecast.state === 'due' ? ', not confirmed' : ''}.`)
  if (a.clock) lines.push(`${a.clock.kind} runs out at about ${hm(a.clock.emptyAt)}.`)
  return { title: a.name, lines }
}

// ---------- drawing ----------
function draw(ctx, lx, W, H, dpr, t, s, { snap, selected, hovered, horizon, showAllLinks, insets }) {
  const top = insets?.top ?? 0, bottom = insets?.bottom ?? 0
  const P = projector(s.cam, W, H, (top - bottom) / 2)
  const pxPerM = P.F / s.cam.dist
  const now = snap.now
  const until = now + horizon * MIN
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  lx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  lx.clearRect(0, 0, W, H)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  s.hits = []
  const placed = []
  if (!lx.roundRect) lx.roundRect = lx.rect // older browsers: square corners

  const assetById = snap.assetById
  const failed = (id) => STATUS[assetById[id].status].failed
  const dark = new Set(HOODS.map((h, i) => (h.fedBy && failed(h.fedBy) ? i : -1)).filter((i) => i >= 0))

  // ground grid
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

  // alert area: an active directive for the North zone
  const alert = snap.directives.find((d) => d.zone === 'North' && /protected/i.test(d.text))
  const [, edgeY] = toXY(NORTH_ZONE_EDGE, 0)
  if (alert) {
    const corners = [[-6000, edgeY], [6000, edgeY], [6000, 6000], [-6000, 6000]]
    const poly = clipPolygon(corners, P)
    if (poly.length > 2) {
      ctx.beginPath()
      poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
      ctx.closePath()
      ctx.fillStyle = rgba(C.red, 0.035 + 0.012 * Math.sin(t * 1.6))
      ctx.fill()
    }
    ctx.beginPath()
    ctx.setLineDash([10, 8])
    P.seg(ctx, -6000, edgeY, 0, 6000, edgeY, 0)
    ctx.strokeStyle = rgba(C.red, 0.5)
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.setLineDash([])
  }

  // neighbourhoods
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

  // roads and rail
  for (const r of ROAD_XY) {
    ctx.beginPath()
    for (let i = 1; i < r.xy.length; i++) P.seg(ctx, r.xy[i - 1][0], r.xy[i - 1][1], 0, r.xy[i][0], r.xy[i][1], 0)
    if (r.kind === 'rail') ctx.setLineDash([2, 6])
    ctx.strokeStyle = rgba(C.cyan, r.kind === 'highway' ? 0.5 : r.kind === 'rail' ? 0.55 : 0.38)
    ctx.lineWidth = Math.max(1, (r.kind === 'highway' ? 26 : r.kind === 'rail' ? 10 : 18) * pxPerM)
    ctx.stroke()
    ctx.setLineDash([])
  }

  // buildings: lit ones first, blacked-out ones in a dim red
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

  // cordon: "keep 200 m away from ..." directives
  for (const d of snap.directives) {
    const m = d.text.match(/(\d+) m away from (?:IEC )?(.+?) perimeter/i)
    const a = m && snap.assets.find((x) => x.name.toLowerCase().includes(m[2].toLowerCase()))
    if (!a) continue
    const [cx, cy] = ASSET_XY[a.id]
    ctx.beginPath()
    for (let k = 0; k < 48; k++) {
      const a0 = (k / 48) * Math.PI * 2, a1 = ((k + 1) / 48) * Math.PI * 2
      if (k % 2 === 0) P.seg(ctx, cx + Math.cos(a0) * +m[1], cy + Math.sin(a0) * +m[1], 0, cx + Math.cos(a1) * +m[1], cy + Math.sin(a1) * +m[1], 0)
    }
    ctx.strokeStyle = rgba(C.red, 0.8)
    ctx.lineWidth = 1.4
    ctx.stroke()
  }

  // dependency links
  const selAsset = selected?.type === 'asset' ? selected.id : null
  const selInc = selected?.type === 'incident' ? snap.incidentById[selected.id] : null
  const hotAssets = new Set(selInc ? [selInc.risk.primary, ...selInc.risk.affected] : [])
  for (const [i, d] of DEPS.entries()) {
    const up = assetById[d.on], dn = assetById[d.asset]
    const upFailed = STATUS[up.status].failed
    const dnHit = STATUS[dn.status].failed || dn.status === 'threatened'
    const fc = dn.forecast?.via === d.on ? dn.forecast : null
    const state = upFailed && dnHit ? 'hit' : fc && (fc.state === 'due' || fc.eta <= until) ? 'coming' : upFailed ? 'later' : 'idle'
    const focusLink = selAsset === d.on || selAsset === d.asset || hotAssets.has(d.on)
    if (state === 'idle' && !focusLink && !showAllLinks) continue
    const [ax, ay] = ASSET_XY[d.on], [bx, by] = ASSET_XY[d.asset]
    const len = Math.hypot(bx - ax, by - ay)
    const lift = Math.max(70, Math.min(520, len * 0.28))
    const za = stemHeight(up), zb = stemHeight(dn)
    const at = (u) => [ax + (bx - ax) * u, ay + (by - ay) * u, za + (zb - za) * u + lift * 4 * u * (1 - u)]
    const color = state === 'hit' ? C.red : state === 'coming' ? C.amber : state === 'later' ? C.amber : C.cyan
    const alpha = state === 'hit' ? 0.75 : state === 'coming' ? 0.8 : state === 'later' ? 0.28 : focusLink ? 0.45 : 0.16
    ctx.beginPath()
    for (let k = 0; k < 18; k++) {
      const p = at(k / 18), q = at((k + 1) / 18)
      P.seg(ctx, p[0], p[1], p[2], q[0], q[1], q[2])
    }
    if (d.coupling < 1) ctx.setLineDash([5, 5])
    ctx.strokeStyle = rgba(color, alpha)
    ctx.lineWidth = state === 'idle' || state === 'later' ? 1 : 1.6
    ctx.stroke()
    ctx.setLineDash([])
    if (state === 'hit' || state === 'coming') {
      for (let k = 0; k < 2; k++) {
        const u = (t * 0.28 + i * 0.37 + k * 0.5) % 1
        const p = P.point(...at(u))
        if (!p) continue
        ctx.beginPath()
        ctx.arc(p[0], p[1], 2.6, 0, Math.PI * 2)
        ctx.fillStyle = rgba(color, 0.95)
        ctx.fill()
      }
    }
  }

  // incidents: pulsing ground rings
  const incidents = [...snap.open].sort((a, b) => a.risk.score - b.risk.score)
  for (const inc of incidents) {
    if (!inc.loc) continue
    const [x, y] = toXY(inc.loc.lat, inc.loc.lng)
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
      ctx.strokeStyle = rgba(col, (1 - u) * (isSel ? 1 : 0.7))
      ctx.lineWidth = isSel ? 2.2 : 1.4
      ctx.stroke()
    }
    if (isSel) {
      ctx.beginPath()
      P.seg(ctx, x, y, 0, x, y, 520)
      ctx.strokeStyle = rgba(col, 0.55)
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }

  // assets
  const headR = Math.max(7, Math.min(13, 9 + pxPerM * 6))
  const assetScreen = {}
  for (const a of snap.assets) {
    const [x, y] = ASSET_XY[a.id]
    const z = stemHeight(a)
    const base = P.point(x, y, 0), head = P.point(x, y, z)
    if (!base || !head) continue
    assetScreen[a.id] = head
    const coming = a.forecast && (a.forecast.state === 'due' || a.forecast.eta <= until)
    const tone = STATUS[a.status].tone
    const col = tone === 'ok' && coming ? C.amber : TONE[tone]
    const isSel = selAsset === a.id || s.hover === `asset:${a.id}` || hotAssets.has(a.id)
    ctx.beginPath()
    ctx.moveTo(base[0], base[1])
    ctx.lineTo(head[0], head[1] + headR)
    ctx.strokeStyle = rgba(col, 0.8)
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(base[0], base[1], 5, 5 * Math.sin(s.cam.el), 0, 0, Math.PI * 2)
    ctx.fillStyle = rgba(col, 0.8)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(head[0], head[1], headR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(2,10,20,0.92)'
    ctx.fill()
    ctx.strokeStyle = rgba(col, 1)
    ctx.lineWidth = isSel ? 2.6 : 1.6
    ctx.stroke()
    if (coming && tone !== 'bad') {
      ctx.beginPath()
      ctx.setLineDash([3, 3])
      ctx.arc(head[0], head[1], headR + 4 + (t ? Math.sin(t * 3) * 1.2 : 0), 0, Math.PI * 2)
      ctx.strokeStyle = rgba(C.amber, 0.9)
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.setLineDash([])
    }
    if (a.clock && a.clock.emptyAt > a.clock.readAt) {
      const left = Math.max(0, (a.clock.emptyAt - now) / (a.clock.emptyAt - a.clock.readAt)) * (a.clock.level / 100)
      ctx.beginPath()
      ctx.arc(head[0], head[1], headR + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left)
      ctx.strokeStyle = rgba(left < 0.2 ? C.red : C.amber, 0.95)
      ctx.lineWidth = 2.4
      ctx.stroke()
    }
    const icon = ICONS[a.infra_category]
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
    s.hits.push({ type: 'asset', id: a.id, x: head[0], y: head[1], r: headR + 4, z: 1 })
  }

  // ---------- labels (drawn on their own layer so they stay crisp under the glow) ----------
  lx.textBaseline = 'middle'
  const fits = (r) => r[0] >= 4 && r[0] + r[2] <= W - 4 && r[1] >= top && r[1] + r[3] <= H - bottom && !placed.some((p) => r[0] < p[0] + p[2] + 3 && r[0] + r[2] + 3 > p[0] && r[1] < p[1] + p[3] + 3 && r[1] + r[3] + 3 > p[1])

  // incident tags, highest risk first, stacked upward when they share a spot
  for (const inc of [...incidents].reverse()) {
    if (!inc.loc) continue
    const [x, y] = toXY(inc.loc.lat, inc.loc.lng)
    const ground = P.point(x, y, 0), top = P.point(x, y, 260)
    if (!ground || !top) continue
    const col = SEV[inc.risk.severity]
    const isSel = selInc?.id === inc.id || hovered === inc.id
    lx.font = '600 11.5px "Segoe UI", system-ui, sans-serif'
    const idW = lx.measureText(inc.id).width
    lx.font = '700 12px "Segoe UI", system-ui, sans-serif'
    const scW = lx.measureText(String(inc.risk.score)).width
    const w = idW + scW + 23, h = 21
    let rect = null
    for (let k = 0; k < 9 && !rect; k++) {
      for (const dx of k === 0 ? [0] : [0, -(w * 0.6 + 6), w * 0.6 + 6]) {
        const r = [top[0] - w / 2 + dx, top[1] - h - k * (h + 4), w, h]
        if (fits(r)) { rect = r; break }
      }
    }
    if (!rect) continue
    placed.push(rect)
    lx.beginPath()
    lx.moveTo(ground[0], ground[1])
    lx.lineTo(rect[0] + w / 2, rect[1] + h)
    lx.strokeStyle = rgba(col, 0.55)
    lx.lineWidth = 1
    lx.stroke()
    lx.beginPath()
    lx.roundRect(rect[0], rect[1], w, h, 4)
    lx.fillStyle = isSel ? rgba(col, 0.95) : 'rgba(3,14,26,0.94)'
    lx.fill()
    lx.strokeStyle = rgba(col, 1)
    lx.lineWidth = isSel ? 2 : 1.2
    lx.stroke()
    lx.font = '600 11.5px "Segoe UI", system-ui, sans-serif'
    lx.fillStyle = isSel ? '#04101c' : '#d7ecf8'
    lx.fillText(inc.id, rect[0] + 7, rect[1] + h / 2 + 0.5)
    lx.font = '700 12px "Segoe UI", system-ui, sans-serif'
    lx.fillStyle = isSel ? '#04101c' : rgba(col, 1)
    lx.fillText(String(inc.risk.score), rect[0] + 7 + idW + 8, rect[1] + h / 2 + 0.5)
    s.hits.push({ type: 'incident', id: inc.id, rect, z: 2 })
  }

  // asset names: trouble first, the rest only when there is room
  const rankOf = (a) => (selAsset === a.id || s.hover === `asset:${a.id}` ? 0 : STATUS[a.status].tone === 'bad' ? 1 : a.forecast || a.clock || a.status !== 'ok' ? 2 : 3)
  for (const a of [...snap.assets].sort((p, q) => rankOf(p) - rankOf(q))) {
    const head = assetScreen[a.id]
    if (!head) continue
    const rank = rankOf(a)
    if (rank === 3 && pxPerM < 0.2) continue
    const tone = STATUS[a.status].tone
    const coming = a.forecast && (a.forecast.state === 'due' || a.forecast.eta <= until)
    const col = tone === 'ok' && coming ? C.amber : TONE[tone]
    let extra = ''
    if (coming && tone !== 'bad') extra = a.forecast.state === 'due' ? ' · due, unconfirmed' : ` · hit ~${hm(a.forecast.eta)}`
    else if (a.clock) extra = a.clock.emptyAt > now ? ` · empty ~${hm(a.clock.emptyAt)}` : ` · empty since ~${hm(a.clock.emptyAt)}?`
    else if (a.status !== 'ok') extra = ` · ${STATUS[a.status].label.toLowerCase()}`
    const text = shortName(a.name) + extra
    lx.font = `${rank < 2 ? 600 : 500} 11px "Segoe UI", system-ui, sans-serif`
    const w = lx.measureText(text).width + 10, h = 17
    const spots = [[headR + 5, -h / 2], [-(w + headR + 5), -h / 2], [-w / 2, headR + 4], [-w / 2, -(headR + 4 + h)]]
    const rect = spots.map(([dx, dy]) => [head[0] + dx, head[1] + dy, w, h]).find(fits)
    if (!rect) continue
    placed.push(rect)
    lx.fillStyle = 'rgba(2,10,20,0.78)'
    lx.beginPath()
    lx.roundRect(rect[0], rect[1], w, h, 3)
    lx.fill()
    lx.fillStyle = rank === 3 ? rgba(C.cyan, 0.75) : rgba(col, 1)
    lx.fillText(text, rect[0] + 5, rect[1] + h / 2 + 0.5)
  }

  // neighbourhood and road names
  lx.textAlign = 'center'
  for (const [i, h] of HOODS.entries()) {
    const p = P.point(h.xy[0], h.xy[1] - h.r * 0.78)
    if (!p) continue
    const text = dark.has(i) ? `${h.name} · no power` : h.name
    lx.font = '500 11px "Segoe UI", system-ui, sans-serif'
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
      lx.font = 'italic 10.5px "Segoe UI", system-ui, sans-serif'
      const w = lx.measureText(r.name).width
      const rect = [p[0] - w / 2, p[1] - 6, w, 12]
      if (!fits(rect)) continue
      placed.push(rect)
      lx.fillStyle = 'rgba(86,214,255,0.5)'
      lx.fillText(r.name, p[0], p[1])
    }
  }
  for (const z of ZONE_LABELS) {
    const p = P.point(...toXY(z.lat, z.lng))
    if (!p) continue
    lx.font = '600 12px "Segoe UI", system-ui, sans-serif'
    const text = `${z.name} zone`
    const w = lx.measureText(text).width
    const rect = [p[0] - w / 2, p[1] - 7, w, 14]
    if (!fits(rect)) continue
    lx.fillStyle = 'rgba(126,163,190,0.42)'
    lx.fillText(text, p[0], p[1])
  }
  if (alert) {
    lx.textAlign = 'left'
    lx.font = '600 11px "Segoe UI", system-ui, sans-serif'
    const text = 'Alert area: stay in protected spaces'
    const w = lx.measureText(text).width
    // slide along the edge of the alert area until the caption finds a free spot
    for (const x of [-2600, -3400, -1800, -4200, 2600, 3400]) {
      const p = P.point(x, edgeY + 90)
      const rect = p && [p[0], p[1] - 7, w, 14]
      if (!rect || !fits(rect)) continue
      lx.fillStyle = rgba(C.red, 0.85)
      lx.fillText(text, p[0], p[1])
      break
    }
  }
  lx.textAlign = 'left'
}

// clip a ground polygon against the near plane and project it
function clipPolygon(corners, P) {
  const out = []
  const steps = 24
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length]
    for (let k = 0; k < steps; k++) {
      const p = P.point(a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps)
      if (p) out.push(p)
    }
  }
  return out
}
