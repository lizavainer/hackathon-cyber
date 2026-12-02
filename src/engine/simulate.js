// Team 3's pipeline, replayed minute by minute up to `now`:
//
//   report arrives (already classified)  ->  cascade forecast (DIIM + reserves)  ->  risk R
//   ->  repair / protect / alert tasks  ->  team matching  ->  greedy dispatch every 10 minutes
//
// snapshot(world, now, actions) returns the whole picture at that moment. It is a pure function:
// the same inputs always give the same picture, so the clock can be dragged freely.

import { CONFIG } from './config.js'
import { MIN, hm } from './time.js'
import { scoreAt } from './world.js'
import { initState, refresh, applyDue, step, project, reachOf, keyOf } from './diim.js'
import { riskOf } from './risk.js'
import { tasksForIncident, protectTask, matchTeam, etaMin } from './dispatch.js'

const TYPE_RANK = { protect: 0, repair: 1, alert: 2 }

export function snapshot(world, now, actions = []) {
  const C = CONFIG
  const end = Math.max(world.t0, Math.floor(now / MIN) * MIN)
  const S = initState(world)
  const incidents = []
  const tasks = []
  const events = []
  const teamState = Object.fromEntries(world.teams.map((t) => [t.id, { loc: { lat: t.lat, lng: t.lng }, task: null, freeAt: world.t0 }]))
  const acts = actions.filter((a) => a.at <= now).map((a) => ({ ...a }))
  let proj = null
  let assessedAt = null
  let risks = {}
  let reportIndex = 0
  let lastCycle = null
  const seenDirective = new Set()
  const cycleEvery = C.DISPATCH_EVERY_MIN * MIN

  const openIncidents = () => incidents.filter((i) => i.resolvedAt == null)
  const taskId = () => `TSK-${String(tasks.length + 1).padStart(2, '0')}`

  const addTask = (t, def, inc) => {
    const task = { id: taskId(), incident: inc?.id ?? null, createdAt: t, state: 'waiting', team: null, deadline: null, ...def }
    tasks.push(task)
    events.push({ at: t, kind: 'task_created', incident: task.incident, task: task.id, text: `${task.id} ${task.title}` })
    return task
  }

  const dispatch = (t, task, teamId, by) => {
    const team = world.teamById[teamId]
    const st = teamState[teamId]
    const place = world.assetById[task.asset]
    const eta = etaMin(team, st.loc, place)
    const work = C.WORK_MIN[task.skill] ?? 30
    Object.assign(task, {
      state: eta === 0 ? 'on_site' : 'en_route',
      team: teamId,
      by,
      dispatchedAt: t,
      arriveAt: t + eta * MIN,
      doneAt: t + (eta + work) * MIN,
      from: { ...st.loc },
      eta,
    })
    st.task = task.id
    st.freeAt = task.doneAt
    st.nextLoc = place ? { lat: place.lat, lng: place.lng } : st.loc
    if (task.effect) S.effects.push({ ...task.effect, at: task.doneAt, task: task.id })
    events.push({
      at: t, kind: 'dispatched', incident: task.incident, task: task.id,
      text: `${team.name} sent to ${task.id}${eta ? `, ${eta} min away` : ''}${by === 'commander' ? ' (by the commander)' : ''}`,
    })
  }

  // forecast, protect tasks for consumers about to lose a supply, and the risk of every open incident
  const assess = (t) => {
    assessedAt = t
    refresh(world, S)
    proj = project(world, S, t)
    const horizon = t + C.HORIZON_MIN * MIN

    const threatened = {}
    for (const a of world.assets) {
      if (!a.consumer) continue
      for (const resource of new Set(world.inEdges[a.id].map((e) => e.resource))) {
        const key = keyOf(a.id, resource)
        const lossAt = proj.lossAt[key]
        if (S.bridged[key] == null && lossAt != null && lossAt <= horizon && C.PROTECT_SKILL[resource]) threatened[key] = { asset: a, resource, lossAt }
      }
    }
    for (const inc of openIncidents()) risks[inc.id] = riskOf(world, S, proj, inc, t)

    for (const [key, th] of Object.entries(threatened)) {
      const existing = tasks.find((x) => x.type === 'protect' && x.effect.key === key && x.state !== 'cancelled')
      if (existing) {
        if (existing.state === 'waiting') existing.deadline = th.lossAt
        continue
      }
      // the incident whose cascade cuts this particular supply
      const feeds = (i) => world.inEdges[th.asset.id].some((e) => e.resource === th.resource && i.reach.has(th.asset.id) && i.reach.get(e.from) === i.reach.get(th.asset.id) - 1)
      const cause = openIncidents()
        .filter(feeds)
        .sort((a, b) => (risks[b.id]?.score ?? 0) - (risks[a.id]?.score ?? 0))[0]
      addTask(t, protectTask(world, th.asset, th.resource, th.lossAt), cause)
    }
    // a protect task nobody has left for yet is dropped when the threat is gone
    for (const task of tasks) {
      if (task.type === 'protect' && task.state === 'waiting' && !threatened[task.effect.key]) {
        task.state = 'cancelled'
        task.cancelledAt = t
        events.push({ at: t, kind: 'task_cancelled', incident: task.incident, task: task.id, text: `${task.id} no longer needed: the supply is covered` })
      }
    }
  }

  // the greedy round: highest risk first, each task takes the closest free team that has the skill
  const allocate = (t) => {
    const queue = tasks
      .filter((x) => x.state === 'waiting')
      .sort((a, b) => (risks[b.incident]?.score ?? 0) - (risks[a.incident]?.score ?? 0) || TYPE_RANK[a.type] - TYPE_RANK[b.type] || (a.deadline ?? Infinity) - (b.deadline ?? Infinity))
    let sent = 0
    for (const task of queue) {
      const m = matchTeam(world, teamState, task, t)
      if (m.team) {
        dispatch(t, task, m.team, 'dispatch round')
        sent++
      }
    }
    return sent
  }

  // ---------- the replay ----------
  for (let t = world.t0; t <= end; t += MIN) {
    let dirty = t === world.t0

    while (reportIndex < world.reports.length && world.reports[reportIndex].at <= t) {
      const r = world.reports[reportIndex++]
      const score = scoreAt(r, t)
      const inc = {
        id: r.id, report: r, asset: r.asset, impact: r.impact, credibility: r.credibility, contradicts: r.contradicts,
        openedAt: r.at, p: score.p, label: score.label, scoreAt: score.at,
        endAt: r.fixMin != null ? r.at + r.fixMin * MIN : null, resolvedAt: null,
      }
      inc.reach = reachOf(world, inc)
      incidents.push(inc)
      S.inc.push(inc)
      if (inc.asset) S.q[inc.asset] = Math.max(S.q[inc.asset], inc.impact)
      events.push({ at: r.at, kind: 'report', incident: r.id, text: r.title })
      events.push({ at: r.at, kind: score.label, incident: r.id, text: `Classified as ${score.label}, ${Math.round(score.p * 100)}% attack` })
      for (const def of tasksForIncident(world, inc)) addTask(t, def, inc)
      dirty = true
    }

    for (const inc of openIncidents()) {
      const score = scoreAt(inc.report, t)
      if (score.at !== inc.scoreAt) {
        events.push({ at: score.at, kind: 'rescored', incident: inc.id, text: `Rescored: ${Math.round(inc.p * 100)}% to ${Math.round(score.p * 100)}% attack` })
        Object.assign(inc, { p: score.p, label: score.label, scoreAt: score.at })
        const live = S.inc.find((x) => x.id === inc.id)
        if (live) live.p = score.p
        inc.reach = reachOf(world, inc)
        dirty = true
      }
    }

    for (const d of world.directives) {
      if (d.issuedAt <= t && !seenDirective.has(d.id)) {
        seenDirective.add(d.id)
        events.push({ at: d.issuedAt, kind: 'directive', incident: null, text: `${d.source}: ${d.text}` })
        dirty = true
      }
    }

    for (const task of tasks) {
      if (task.state === 'en_route' && task.arriveAt <= t) {
        task.state = 'on_site'
        events.push({ at: task.arriveAt, kind: 'arrived', incident: task.incident, task: task.id, text: `${world.teamById[task.team].name} arrived for ${task.id}` })
      }
      if (task.state === 'on_site' && task.doneAt <= t) {
        task.state = 'done'
        const st = teamState[task.team]
        st.task = null
        st.loc = st.nextLoc ?? st.loc
        events.push({ at: task.doneAt, kind: 'task_done', incident: task.incident, task: task.id, text: `${task.id} done: ${task.title}` })
        dirty = true
      }
    }

    if (applyDue(world, S, t)) dirty = true
    for (const inc of incidents) {
      if (inc.resolvedAt == null && !S.inc.some((x) => x.id === inc.id)) {
        inc.resolvedAt = t
        const owner = inc.report.fixMin != null && inc.endAt != null && inc.endAt <= t && !tasks.some((x) => x.incident === inc.id && x.effect?.kind === 'repair' && x.state === 'done')
        events.push({ at: t, kind: 'resolved', incident: inc.id, text: owner ? `${world.assetById[inc.asset].owner_name} restored ${world.assetById[inc.asset].name}` : `${inc.id} resolved` })
      }
    }
    // an incident with no asset (a false message) closes when its alert has gone out
    for (const inc of openIncidents()) {
      if (!inc.asset && tasks.some((x) => x.incident === inc.id) && tasks.filter((x) => x.incident === inc.id).every((x) => x.state === 'done')) {
        S.inc = S.inc.filter((x) => x.id !== inc.id)
        inc.resolvedAt = t
        events.push({ at: t, kind: 'resolved', incident: inc.id, text: `${inc.id} answered: the counter-message is out` })
        dirty = true
      }
    }

    for (const a of acts) {
      if (a.applied || a.at > t + MIN - 1) continue
      a.applied = true
      const task = tasks.find((x) => x.id === a.task)
      if (a.type === 'dispatch' && task?.state === 'waiting' && teamState[a.team]?.task == null) {
        dispatch(t, task, a.team, 'commander')
        dirty = true
      }
    }

    const isRound = t % cycleEvery === 0
    if (dirty || (isRound && S.inc.length)) assess(t)
    if (isRound) {
      lastCycle = t
      if (allocate(t)) assess(t)
    }
    if (t < end) step(world, S, t)
  }

  // ---------- the picture ----------
  if (assessedAt !== end) {
    refresh(world, S)
    proj = project(world, S, end)
    for (const inc of openIncidents()) risks[inc.id] = riskOf(world, S, proj, inc, end)
  }
  // the same forecast, but counting on the tasks already under way and the owners' promised times
  const plan = project(world, S, end, { plan: true })
  const horizon = end + C.HORIZON_MIN * MIN
  const nextCycle = (Math.floor(end / cycleEvery) + 1) * cycleEvery

  // Rehearse the next round on a copy of the teams, in the same order the real round will use,
  // so that each waiting task shows the team it will actually get (one team is never promised twice).
  const rehearsal = Object.fromEntries(Object.entries(teamState).map(([id, st]) => [id, { ...st }]))
  const round = {}
  for (const task of tasks
    .filter((x) => x.state === 'waiting')
    .sort((a, b) => (risks[b.incident]?.score ?? 0) - (risks[a.incident]?.score ?? 0) || TYPE_RANK[a.type] - TYPE_RANK[b.type] || (a.deadline ?? Infinity) - (b.deadline ?? Infinity))) {
    const m = matchTeam(world, rehearsal, task, end)
    round[task.id] = m
    if (m.team) {
      const place = world.assetById[task.asset]
      Object.assign(rehearsal[m.team], { task: task.id, freeAt: m.option.doneAt, nextLoc: place ? { lat: place.lat, lng: place.lng } : rehearsal[m.team].loc })
    }
  }
  const taskView = tasks.map((task) => {
    const out = { ...task, late: task.deadline != null && task.doneAt != null && task.doneAt > task.deadline && task.state !== 'done' }
    const m = round[task.id]
    if (m) {
      out.proposal = m.option ?? null // the team the next round will send
      out.earliest = m.best ?? null // otherwise, the first team that frees up
      out.escalate = m.reason
      out.noSkill = Boolean(m.noSkill)
    }
    return out
  })

  const teams = world.teams.map((team) => {
    const st = teamState[team.id]
    const task = taskView.find((x) => x.id === st.task) ?? null
    let pos = st.loc
    if (task?.state === 'en_route') {
      const k = Math.min(1, Math.max(0, (now - task.dispatchedAt) / Math.max(1, task.arriveAt - task.dispatchedAt)))
      const to = world.assetById[task.asset] ?? st.loc
      pos = { lat: task.from.lat + (to.lat - task.from.lat) * k, lng: task.from.lng + (to.lng - task.from.lng) * k }
    } else if (task?.state === 'on_site') pos = st.nextLoc ?? st.loc
    return { ...team, state: !task ? 'free' : task.state, task, freeAt: task ? task.doneAt : null, pos, done: taskView.filter((x) => x.team === team.id && x.state === 'done').length }
  })

  const directIncidents = (id) => openIncidents().filter((i) => i.asset === id).map((i) => i.id)
  const assets = world.assets.map((a) => {
    const q = S.q[a.id]
    const buffers = a.buffers.map((b) => {
      const key = keyOf(a.id, b.resource)
      const draining = Boolean(S.draining[key]) && S.bridged[key] == null
      // beyond the forecast horizon, extend the current drain rate in a straight line
      const estimate = draining ? end + (S.stock[key] / (b.use_per_hour * S.short[key])) * 60 * MIN : null
      return {
        ...b, key,
        left: S.stock[key],
        hoursWhenFull: b.stock / b.use_per_hour,
        draining,
        emptyAt: S.emptyAt[key] ?? proj.emptyAt[key] ?? estimate,
        empty: S.stock[key] <= 0,
        bridgedAt: S.bridged[key] ?? null,
      }
    })
    const onReserve = buffers.some((b) => b.draining)
    const downAt = proj.downAt[a.id] ?? null
    const hitAt = proj.hitAt[a.id] ?? null
    const status = q >= C.DOWN_AT ? 'down' : q >= C.DEGRADED_AT ? 'degraded' : onReserve ? 'reserve' : hitAt != null && hitAt <= horizon ? 'at_risk' : 'ok'
    return {
      ...a, q, status, buffers, onReserve,
      hop: S.hops[a.id] ?? null,
      incidents: directIncidents(a.id),
      since: S.since[a.id] ?? null,
      hitAt: q >= C.DEGRADED_AT ? null : hitAt,
      downAt: q >= C.DOWN_AT ? null : downAt,
      upAt: plan.upAt[a.id] ?? null,
      manualAt: S.manual[a.id] ?? null,
      D: world.D[a.id],
    }
  })
  const assetById = Object.fromEntries(assets.map((a) => [a.id, a]))

  // reserve clocks for the consumers that matter, each with the chain that explains the number
  const clocks = []
  for (const a of assets) {
    if (!a.consumer && !a.buffers.length) continue
    for (const b of a.buffers) {
      const lossAt = proj.lossAt[b.key] ?? null
      if (!b.draining && !(lossAt != null && lossAt <= horizon) && !b.empty) continue
      if (b.bridgedAt != null) continue
      const supplier = world.inEdges[a.id].filter((e) => e.resource === b.resource).sort((x, y) => y.strength - x.strength)[0]
      const chain = []
      const up = supplier && assetById[supplier.from]
      if (up) {
        // a reserve of the same resource one step upstream (the reservoir behind the roof tank)
        const upBuffer = up.buffers.find((x) => x.resource === b.resource && (x.draining || x.empty))
        if (upBuffer) {
          const cause = world.inEdges[up.id].filter((e) => e.resource === upBuffer.resource).map((e) => assetById[e.from]).find((x) => x.q >= C.DEGRADED_AT)
          if (cause) chain.push({ asset: cause.id, text: `${cause.name} is ${cause.q >= C.DOWN_AT ? 'out' : 'degraded'} since ${hm(cause.since)}` })
          chain.push({ asset: up.id, text: `${up.name}: ${fmt(upBuffer.left)} ${upBuffer.unit} left at ${fmt(upBuffer.use_per_hour)} ${upBuffer.unit}/h`, until: upBuffer.emptyAt })
        } else {
          chain.push({ asset: up.id, text: `${up.name} is ${up.q >= C.DOWN_AT ? 'out' : up.q >= C.DEGRADED_AT ? 'degraded' : 'failing'}${up.since ? ` since ${hm(up.since)}` : ''}` })
        }
      }
      chain.push({ asset: a.id, text: `${b.label}: ${fmt(b.left)} ${b.unit} at ${fmt(b.use_per_hour)} ${b.unit}/h`, until: b.emptyAt })
      const task = taskView.find((x) => x.type === 'protect' && x.effect.key === b.key && x.state !== 'cancelled') ?? null
      clocks.push({
        asset: a.id, resource: b.resource, label: b.label, key: b.key,
        emptyAt: b.emptyAt ?? lossAt, lossAt, minutesLeft: (b.emptyAt ?? lossAt) != null ? Math.round(((b.emptyAt ?? lossAt) - end) / MIN) : null,
        draining: b.draining, empty: b.empty, life: Boolean(a.life_critical), consumer: Boolean(a.consumer), chain, task,
        // "covered" means the plan in motion prevents the loss, if it holds
        covered: plan.lossAt[b.key] == null,
      })
    }
  }
  clocks.sort((x, y) => Number(y.life) - Number(x.life) || (x.emptyAt ?? Infinity) - (y.emptyAt ?? Infinity))

  const incidentView = incidents.map((inc) => {
    const r = inc.report
    const risk = inc.resolvedAt == null ? risks[inc.id] ?? riskOf(world, S, proj, inc, end) : inc.lastRisk ?? risks[inc.id] ?? null
    return {
      id: inc.id, title: r.title, text: r.text, source: r.source, openedAt: inc.openedAt, asset: inc.asset,
      sector: world.assetById[inc.asset]?.sector ?? 'influence',
      impact: inc.impact, p: inc.p, label: inc.label, score: scoreAt(r, end), scores: r.scores.filter((s) => s.at <= end),
      status: inc.resolvedAt == null ? 'open' : 'resolved', resolvedAt: inc.resolvedAt,
      ownerFixAt: inc.endAt != null && r.fixMin != null ? inc.openedAt + r.fixMin * MIN : null,
      contradicts: inc.contradicts, risk, cisa: r.cisa,
      reach: [...inc.reach].filter(([, h]) => h > 0).map(([id, hop]) => ({ asset: id, hop })),
      tasks: taskView.filter((x) => x.incident === inc.id),
    }
  })
  const open = incidentView.filter((i) => i.status === 'open')
  const ranked = [...open].sort((a, b) => b.risk.score - a.risk.score || a.openedAt - b.openedAt)

  // what the forecast expects next, for the timeline and the brief
  const coming = []
  for (const a of assets) {
    if (a.downAt != null && a.downAt > end) coming.push({ at: a.downAt, kind: 'forecast_down', asset: a.id, text: `${a.name} expected to go down` })
    else if (a.hitAt != null && a.hitAt > end) coming.push({ at: a.hitAt, kind: 'forecast_hit', asset: a.id, text: `${a.name} expected to be affected` })
    for (const b of a.buffers) if (b.emptyAt != null && b.emptyAt > end && b.bridgedAt == null) coming.push({ at: b.emptyAt, kind: 'forecast_empty', asset: a.id, text: `${a.name}: ${b.label} runs out` })
    if (a.upAt != null && a.upAt > end) coming.push({ at: a.upAt, kind: 'forecast_up', asset: a.id, text: `${a.name} expected back` })
  }
  for (const task of taskView) {
    if (task.state === 'en_route') coming.push({ at: task.arriveAt, kind: 'forecast_arrive', task: task.id, incident: task.incident, text: `${world.teamById[task.team].name} arrives for ${task.id}` })
    if (task.state === 'en_route' || task.state === 'on_site') coming.push({ at: task.doneAt, kind: 'forecast_done', task: task.id, incident: task.incident, text: `${task.id} finished` })
  }
  coming.sort((a, b) => a.at - b.at)

  const waiting = taskView.filter((x) => x.state === 'waiting')
  return {
    now, at: end, world,
    incidents: incidentView, incidentById: Object.fromEntries(incidentView.map((i) => [i.id, i])), open, ranked,
    assets, assetById, clocks,
    tasks: taskView, waiting, escalations: waiting.filter((x) => x.escalate),
    teams, teamById: Object.fromEntries(teams.map((t) => [t.id, t])),
    directives: world.directives.filter((d) => d.issuedAt <= end),
    events: events.sort((a, b) => a.at - b.at).map((e, i) => ({ ...e, id: `E${i}` })),
    coming,
    cycle: { last: lastCycle, next: nextCycle, every: C.DISPATCH_EVERY_MIN },
    kpi: {
      reports: incidentView.length,
      open: open.length,
      critical: open.filter((i) => i.risk.severity === 'Critical').length,
      attacks: open.filter((i) => i.label === 'attack').length,
      faults: open.filter((i) => i.label === 'fault').length,
      onReserve: clocks.filter((c) => c.life && !c.empty).length,
      escalations: waiting.filter((x) => x.escalate).length,
      waiting: waiting.length,
      teamsFree: teams.filter((t) => t.state === 'free').length,
      teams: teams.length,
      assetsUp: assets.filter((a) => a.q < C.DEGRADED_AT).length,
      assets: assets.length,
    },
  }
}

const fmt = (n) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toLocaleString('en-US'))

// "about 3 h", "1 h 05 min", "48 min"
export function duration(minutes) {
  if (minutes == null) return 'unknown'
  if (minutes <= 0) return 'none'
  if (minutes < 90) return `${Math.round(minutes)} min`
  const half = Math.round(minutes / 30) / 2
  return `about ${half} h`
}

// "What if this asset fails now?" Runs the forecast with one extra failure and lists what changes.
export function whatIf(world, snap, assetId) {
  const S = initState(world)
  const inc = { id: 'WHAT-IF', asset: assetId, impact: 1, p: world.assetById[assetId].cyber ? 1 : 0, endAt: null }
  inc.reach = reachOf(world, inc)
  S.inc = [inc]
  S.q[assetId] = 1
  refresh(world, S)
  const proj = project(world, S, snap.at)
  return [...inc.reach]
    .filter(([, hop]) => hop > 0)
    .map(([id, hop]) => {
      const a = world.assetById[id]
      const buffer = a.buffers.find((b) => proj.emptyAt[keyOf(id, b.resource)] != null)
      const at = proj.hitAt[id] ?? null
      return {
        asset: id, hop, peak: proj.peak[id],
        minutes: at == null ? null : Math.round((at - snap.at) / MIN),
        reserve: buffer ? { label: buffer.label, minutes: Math.round((proj.emptyAt[keyOf(id, buffer.resource)] - snap.at) / MIN) } : null,
      }
    })
    .sort((a, b) => (a.minutes ?? 1e9) - (b.minutes ?? 1e9))
}

// The app asks for the same minute many times while the clock ticks or is dragged. Remember the answers.
export function createSnapshotter(world, limit = 400) {
  const cache = new Map()
  return (now, actions = []) => {
    const minute = Math.floor(now / MIN)
    const key = `${minute}|${actions.map((a) => `${a.at}:${a.task}:${a.team}`).join(',')}`
    let snap = cache.get(key)
    if (!snap) {
      snap = snapshot(world, minute * MIN, actions)
      cache.set(key, snap)
      if (cache.size > limit) cache.delete(cache.keys().next().value)
    }
    return snap.now === now ? snap : { ...snap, now }
  }
}
