// The cascade model: a Dynamic Inoperability Input-output Model (DIIM) with reserves.
//
// Every asset has an inoperability q between 0 (working) and 1 (out). One step moves it toward
//
//     target_i = min(1, c*_i + sum over suppliers j of  strength_ij x q_j)
//     q_i(t+1) = q_i(t) + K_i x (target_i - q_i(t))
//
// where c*_i is what a report says happened to the asset itself. Three things are added on top:
//   - reserves: a consumer with a tank, battery or fuel stock draws it down while its supply is
//     short, and feels nothing until the stock is empty. That is the "reservoir clock".
//   - hops: an incident's effects are followed CASCADE_HOPS dependency steps, not further.
//   - spread links ("network"): they carry an attack only, weighted by how likely the incident is
//     an attack, and only after a delay.

import { CONFIG } from './config.js'
import { MIN } from './time.js'

export const keyOf = (asset, resource) => `${asset}|${resource}`

export function initState(world) {
  return {
    q: Object.fromEntries(world.assets.map((a) => [a.id, 0])),
    stock: Object.fromEntries(Object.entries(world.bufferOf).map(([k, b]) => [k, b.stock])),
    emptyAt: {}, // key -> when the reserve ran out
    lossAt: {}, // key -> when the consumer actually lost that supply
    draining: {}, // key -> true while the reserve is being used
    short: {}, // key -> share of that supply missing right now
    bridged: {}, // key -> since when a protect task covers this supply
    manual: {}, // asset -> since when it runs on manual control
    since: {}, // asset -> since when it is degraded
    downAt: {}, // asset -> since when it is down
    inc: [], // open incidents: { id, asset, impact, p, endAt }
    effects: [], // scheduled results of dispatched tasks: { at, kind, asset?, key?, done }
    cstar: {},
    attack: {},
    hops: {},
  }
}

export const cloneState = (S) => ({
  ...S,
  q: { ...S.q }, stock: { ...S.stock }, emptyAt: { ...S.emptyAt }, lossAt: { ...S.lossAt }, draining: { ...S.draining }, short: { ...S.short },
  bridged: { ...S.bridged }, manual: { ...S.manual }, since: { ...S.since }, downAt: { ...S.downAt },
  inc: S.inc.map((i) => ({ ...i })), effects: S.effects.map((e) => ({ ...e })),
})

// which assets an incident can reach, and in how many steps
export function reachOf(world, inc) {
  const hop = new Map()
  if (!inc.asset) return hop
  hop.set(inc.asset, 0)
  let frontier = [inc.asset]
  for (let h = 1; h <= CONFIG.CASCADE_HOPS; h++) {
    const next = []
    for (const id of frontier) {
      for (const e of world.outEdges[id]) {
        if (e.resource === 'network' && !(id === inc.asset && inc.p >= 0.5)) continue
        if (!hop.has(e.to)) {
          hop.set(e.to, h)
          next.push(e.to)
        }
      }
    }
    frontier = next
  }
  return hop
}

// recompute what the open incidents impose directly, and how far each asset is from an incident
export function refresh(world, S) {
  S.cstar = {}
  S.attack = {}
  S.hops = {}
  for (const inc of S.inc) {
    if (!inc.asset) continue
    S.cstar[inc.asset] = Math.max(S.cstar[inc.asset] ?? 0, inc.impact)
    S.attack[inc.asset] = Math.max(S.attack[inc.asset] ?? 0, inc.p)
    for (const [id, h] of reachOf(world, inc)) S.hops[id] = Math.min(S.hops[id] ?? Infinity, h)
  }
}

// results of tasks that were already dispatched, and repairs promised by an external owner
export function applyDue(world, S, t) {
  let changed = false
  for (const e of S.effects) {
    if (e.done || e.at > t) continue
    e.done = true
    changed = true
    if (e.kind === 'bridge') S.bridged[e.key] = e.at
    if (e.kind === 'repair') {
      S.manual[e.asset] = e.at
      for (const inc of S.inc) if (inc.asset === e.asset) inc.endAt = Math.min(inc.endAt ?? Infinity, e.at)
    }
  }
  const before = S.inc.length
  S.inc = S.inc.filter((inc) => inc.endAt == null || inc.endAt > t)
  if (S.inc.length !== before) changed = true
  if (changed) refresh(world, S)
  return changed
}

// one DIIM step of dt minutes, from time t. `rec` (optional) collects first-time events for a forecast.
export function step(world, S, t, dt = 1, rec = null) {
  const C = CONFIG
  const rate = world.rates(dt)
  const after = t + dt * MIN
  const next = {}
  for (const a of world.assets) {
    let sum = S.cstar[a.id] ?? 0
    for (const e of world.inEdges[a.id]) {
      const hop = S.hops[e.from]
      const qj = S.q[e.from]
      const key = e.key
      // how much of this supply is missing right now (0 when the link is not in play)
      let short = 0
      if (hop != null && hop < C.CASCADE_HOPS && qj >= 0.001 && S.bridged[key] == null) {
        if (!e.delay || (S.since[e.from] != null && t - S.since[e.from] >= e.delay * MIN)) {
          short = e.strength * qj
          if (e.resource === 'network') short = (S.attack[e.from] ?? 0) >= 0.5 ? short * S.attack[e.from] : 0
          else if (e.resource === 'control' && S.manual[a.id] != null) short = 0
        }
      }
      const buffer = e.buffer
      if (buffer) {
        const draining = short > 0.02 && S.stock[key] > 0
        S.draining[key] = draining
        S.short[key] = short
        if (draining) {
          S.stock[key] -= (buffer.use_per_hour / 60) * short * dt
          if (S.stock[key] <= 0) {
            S.stock[key] = 0
            S.emptyAt[key] = after
            if (rec) rec.emptyAt[key] ??= after
          }
          continue // the reserve absorbs the shortage
        }
        // supply is back: the reserve fills up again, more slowly than it is used
        if (short <= 0.02 && S.stock[key] < buffer.stock) {
          S.stock[key] = Math.min(buffer.stock, S.stock[key] + (buffer.use_per_hour / 60) * C.REFILL_RATE * dt)
          if (S.emptyAt[key] != null) delete S.emptyAt[key]
        }
      }
      if (short >= C.LOSS_AT) {
        if (S.lossAt[key] == null) S.lossAt[key] = after
        if (rec && rec.lossAt[key] == null) rec.lossAt[key] = S.lossAt[key]
      } else if (short < 0.001 && S.lossAt[key] != null) delete S.lossAt[key]
      sum += short
    }
    const target = sum > 1 ? 1 : sum
    const q = S.q[a.id]
    const v = q + (target >= q ? rate[a.id].up : rate[a.id].down) * (target - q)
    next[a.id] = v < 0.001 ? 0 : v
  }
  for (const a of world.assets) {
    const id = a.id
    const q = (S.q[id] = next[id])
    if (q >= C.DEGRADED_AT) {
      if (S.since[id] == null) S.since[id] = after
    } else if (S.since[id] != null) delete S.since[id]
    if (q >= C.DOWN_AT) {
      if (S.downAt[id] == null) S.downAt[id] = after
    } else if (S.downAt[id] != null) delete S.downAt[id]
    if (rec) {
      if (q > rec.peak[id]) rec.peak[id] = q
      if (q >= C.DEGRADED_AT) {
        if (rec.hitAt[id] == null) rec.hitAt[id] = after
      } else if (rec.wasHit[id] && rec.upAt[id] == null) rec.upAt[id] = after
      if (q >= C.DOWN_AT && rec.downAt[id] == null) rec.downAt[id] = after
    }
  }
}

// Run the model forward from now.
//   plan = false  "if nothing more is done": tasks on their way and owners' promises are ignored.
//                 This is what the reserve clocks and the risk score use.
//   plan = true   with the tasks already dispatched and the repair times owners have promised.
export function project(world, S0, t0, { plan = false } = {}) {
  const S = cloneState(S0)
  if (!plan) {
    S.effects = []
    for (const inc of S.inc) if (inc.endAt != null && inc.endAt > t0) inc.endAt = null
  }
  const rec = { peak: { ...S.q }, hitAt: {}, downAt: {}, lossAt: { ...S.lossAt }, emptyAt: {}, upAt: {}, wasHit: {} }
  for (const a of world.assets) {
    if (S.q[a.id] >= CONFIG.DEGRADED_AT) {
      rec.hitAt[a.id] = S.since[a.id] ?? t0
      rec.wasHit[a.id] = true
    }
    if (S.q[a.id] >= CONFIG.DOWN_AT) rec.downAt[a.id] = S.downAt[a.id] ?? t0
  }
  const dt = CONFIG.FORECAST_STEP_MIN
  for (let m = 0; m < CONFIG.HORIZON_MIN; m += dt) {
    const t = t0 + m * MIN
    if (plan) applyDue(world, S, t)
    step(world, S, t, dt, rec)
  }
  return rec
}
