// The whole operational picture at one moment.
// snapshot(now, actions) replays the database up to `now` and layers the commander's own actions on top.

import * as M from './model.js'
import { MIN } from './time.js'
import { scoreIncident, D, SEVERITY_RANK } from './risk.js'
import { assetStates, resourceClocks, STATUS } from './status.js'

const R = 6371000
const metersBetween = (a, b) => {
  const x = ((b.lng - a.lng) * Math.PI) / 180 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180)
  const y = ((b.lat - a.lat) * Math.PI) / 180
  return Math.sqrt(x * x + y * y) * R
}

const reportsByIncident = {}
for (const r of M.reports) (reportsByIncident[r.incident_id] ??= []).push(r)
for (const i of M.incidents) i.allReports = reportsByIncident[i.id] ?? []

// where to draw the incident: its most-impacted asset, unless the first report was somewhere else
function locate(incident, risk) {
  const first = incident.allReports[0]
  const asset = M.assetById[risk.primary]
  if (!first) return asset ? { lat: asset.lat, lng: asset.lng } : null
  if (asset && (first.asset_id || metersBetween(first, asset) < 300)) return { lat: asset.lat, lng: asset.lng }
  return { lat: first.lat, lng: first.lng }
}

// ---------- tasks and teams ----------
const SKILL_HINTS = [
  [/generator/i, ['generators']],
  [/elevator|trapped/i, ['rescue']],
  [/isolate|network|scada/i, ['isolation', 'network', 'SCADA field check']],
  [/shelter|protected space|crowd/i, ['shelters', 'vulnerable residents', 'public order']],
  [/traffic/i, ['traffic control']],
  [/\bfire\b/i, ['fire']],
  [/injured|evacuate|treat/i, ['EMS', 'triage', 'evacuation']],
  [/counter-message|publish|loudspeaker|announce|official message/i, ['public messaging', 'social media']],
  [/pump/i, ['pumps']],
  [/\bmain\b|valve|leak|pipe/i, ['mains', 'leak repair']],
  [/password|vpn|restore|phone tree|pbx/i, ['backup restore', 'network', 'PBX']],
  [/cordon|secure/i, ['cordon']],
  [/verify/i, ['verification', 'field verification']],
  [/substation|feeder|power/i, ['power repair', 'substation']],
  [/tower|bs-n/i, ['towers']],
  [/monitor|forensic|indicator/i, ['incident response', 'forensics']],
]
export const skillsFor = (title) => [...new Set(SKILL_HINTS.filter(([re]) => re.test(title)).flatMap(([, s]) => s))]
export const isDecisionTask = (t) => /^decide\b/i.test(t.title)

function taskAt(t, now) {
  const assigned = t.assignedAt != null && t.assignedAt <= now
  const acked = t.ackAt != null && t.ackAt <= now
  const done = t.doneAt != null && t.doneAt <= now
  const state = done
    ? 'done'
    : !assigned || !t.owner_team_id
      ? 'unassigned'
      : acked && (t.status === 'in_progress' || t.status === 'done' || t.byCommander)
        ? 'in_progress'
        : acked
          ? 'acknowledged'
          : 'assigned'
  return {
    ...t,
    state,
    owner: assigned ? t.owner_team_id : null,
    overdue: !done && t.dueAt != null && t.dueAt < now,
    minutesLeft: t.dueAt != null ? Math.round((t.dueAt - now) / MIN) : null,
    decision: isDecisionTask(t),
  }
}

// ---------- the snapshot ----------
export function snapshot(now, actions = []) {
  const acts = actions.filter((a) => a.at <= now)

  // reports
  const linked = M.reports.filter((r) => r.processedAt <= now)
  const incoming = M.reports.filter((r) => r.ingestedAt <= now && r.processedAt > now)

  // asset state, read from the reports
  const states = assetStates(linked)
  const clocks = resourceClocks(linked)

  // tasks: database rows, then tasks created and assignments made by the commander
  let taskRows = M.tasks.filter((t) => t.createdAt <= now).map((t) => ({ ...t }))
  const campaign = { ids: [], name: null, at: null }
  const decided = {}
  const extraEvents = []
  for (const a of acts) {
    if (a.type === 'assign') {
      const t = taskRows.find((x) => x.id === a.task)
      if (!t) continue
      Object.assign(t, { owner_team_id: a.team, assignedAt: a.at, ackAt: a.at + MIN, byCommander: true })
      extraEvents.push({
        id: `${a.id}-a`, at: a.at, kind: 'task_assigned', actor: 'commander', incident_id: t.incident_id,
        summary: `${t.id} assigned to ${a.team} by the commander`,
      })
      if (a.at + MIN <= now) {
        extraEvents.push({
          id: `${a.id}-k`, at: a.at + MIN, kind: 'task_acknowledged', actor: a.team, incident_id: t.incident_id,
          summary: `${a.team} acknowledged ${t.id} (simulated)`,
        })
      }
    }
    if (a.type === 'decide') {
      decided[a.conflict] = a
      extraEvents.push({
        id: `${a.id}-d`, at: a.at, kind: 'decision', actor: 'commander', incident_id: a.incident,
        summary: `${a.conflict} decided: ${a.label}`,
      })
      for (const e of a.effects ?? []) {
        if (e.completeTask) {
          const t = taskRows.find((x) => x.id === e.completeTask)
          if (t) Object.assign(t, { doneAt: a.at, owner_team_id: t.owner_team_id ?? 'COMMANDER', assignedAt: t.assignedAt ?? a.at })
        }
        if (e.setPriority) {
          const t = taskRows.find((x) => x.id === e.setPriority.task)
          if (t) t.priority = e.setPriority.priority
        }
        if (e.createTask) {
          taskRows.push({
            id: e.createTask.id, task_id: e.createTask.id, incident_id: e.createTask.incident,
            title: e.createTask.title, priority: e.createTask.priority, status: 'todo', owner_team_id: null,
            createdAt: a.at, assignedAt: null, ackAt: null, dueAt: a.at + e.createTask.dueIn * MIN, doneAt: null,
            fromDecision: a.conflict,
          })
          extraEvents.push({
            id: `${a.id}-${e.createTask.id}`, at: a.at, kind: 'task_created', actor: 'commander',
            incident_id: e.createTask.incident,
            summary: `${e.createTask.id} (${e.createTask.priority}): ${e.createTask.title}`,
          })
        }
        if (e.campaign) Object.assign(campaign, { ids: e.campaign.ids, name: e.campaign.name, at: a.at })
      }
    }
  }
  const tasks = taskRows.map((t) => taskAt(t, now))

  // incidents with a live risk score
  const incidents = M.incidents
    .filter((i) => i.openedAt <= now)
    .map((i) => {
      const reps = i.allReports.filter((r) => r.processedAt <= now)
      const risk = scoreIncident(i, reps)
      const resolved = i.resolvedAt != null && i.resolvedAt <= now
      const earlier = i.allReports.filter((r) => r.processedAt <= now - 5 * MIN)
      // only for incidents that have been open a while: a brand-new incident always "rises"
      const before = i.openedAt <= now - 10 * MIN ? scoreIncident(i, earlier).score : null
      return {
        id: i.id,
        title: i.title,
        category: i.infra_category,
        status: resolved ? 'resolved' : i.status === 'resolved' ? 'open' : i.status,
        openedAt: i.openedAt,
        resolvedAt: resolved ? i.resolvedAt : null,
        parent: i.parent && i.parentAt <= now ? i.parent : null,
        linkReason: i.link_reason,
        risk,
        delta: before == null ? null : Math.round((risk.score - before) * 10) / 10,
        loc: locate(i, risk),
        zone: M.assetById[risk.primary]?.zone ?? reps[0]?.zone ?? null,
        reports: reps,
        tasks: tasks.filter((t) => t.incident_id === i.id),
        campaign: campaign.ids.includes(i.id) ? campaign.name : null,
      }
    })
  const incidentById = Object.fromEntries(incidents.map((i) => [i.id, i]))
  for (const i of incidents) i.children = incidents.filter((c) => c.parent === i.id).map((c) => c.id)
  const rootOf = (i) => (i.parent && incidentById[i.parent] ? rootOf(incidentById[i.parent]) : i)
  for (const i of incidents) i.root = rootOf(i).id

  const open = incidents.filter((i) => i.status !== 'resolved')
  const ranked = [...open].sort(
    (a, b) => b.risk.score - a.risk.score || SEVERITY_RANK[a.risk.severity] - SEVERITY_RANK[b.risk.severity] || a.openedAt - b.openedAt,
  )

  // which incident explains each asset's state
  const incidentOfAsset = {}
  for (const [id, s] of Object.entries(states)) {
    if (incidentById[s.incident]?.status !== 'resolved') incidentOfAsset[id] = s.incident
  }

  // cascade forecast: every dependent of a failed asset gets an expected time of impact
  const failed = Object.entries(states).filter(([, s]) => STATUS[s.status].failed)
  const best = {}
  const confirmed = []
  for (const [src, s] of failed) {
    for (const d of M.dependentsOf(src)) {
      const eta = s.failedSince + d.tti * MIN
      const ds = states[d.asset]
      if (ds && (STATUS[ds.status].failed || ds.status === 'threatened')) {
        confirmed.push({ asset: d.asset, via: src, eta, observedAt: ds.failedSince ?? ds.since, knownAt: ds.failedKnownAt ?? ds.knownAt, coupling: d.coupling, tti: d.tti })
        continue
      }
      if (!best[d.asset] || eta < best[d.asset].eta) {
        best[d.asset] = { asset: d.asset, via: src, eta, coupling: d.coupling, tti: d.tti, onBackup: ds?.status === 'backup' }
      }
    }
  }
  const forecast = Object.values(best)
    .map((f) => ({
      ...f,
      // "due": the model says it should already be hit, but no report confirms it yet
      state: f.eta <= now ? 'due' : 'ahead',
      incident: incidentOfAsset[f.via] ?? null,
    }))
    .sort((a, b) => a.eta - b.eta)

  const assetsNow = M.assets.map((a) => {
    const s = states[a.id]
    const f = forecast.find((x) => x.asset === a.id)
    return {
      ...a,
      D: D[a.id],
      state: s ?? null,
      status: s?.status ?? 'ok',
      forecast: f ?? null,
      clock: clocks[a.id] ?? null,
      incident: incidentOfAsset[a.id] ?? null,
      // a false claim about this asset was debunked (e.g. "Soroka is full")
      rumor: linked.find((r) => r.asset_id === a.id && r.verification_status === 'debunked' && r.source === 'social_media')?.id ?? null,
    }
  })

  // teams: busy if they are working a task right now
  const teams = M.teams.map((t) => {
    const mine = tasks.filter((x) => x.owner === t.id)
    const working = mine.filter((x) => x.state === 'in_progress')
    const queued = mine.filter((x) => x.state === 'assigned' || x.state === 'acknowledged')
    const started = M.tasks.some((x) => x.owner_team_id === t.id && x.assignedAt != null && x.assignedAt <= now)
    const state = working.length ? 'engaged' : started && t.status === 'busy' ? 'committed' : 'available'
    return { ...t, state, working, queued, done: mine.filter((x) => x.state === 'done'), load: working.length + queued.length }
  })
  const teamById = Object.fromEntries(teams.map((t) => [t.id, t]))

  // who should take a task: skills first, then availability, zone and load
  const suggest = (task) => {
    const want = skillsFor(task.title)
    const zone = incidentById[task.incident_id]?.zone
    return teams
      .map((t) => {
        const matched = want.filter((w) => t.skills.some((s) => s.toLowerCase() === w.toLowerCase() || w.toLowerCase().startsWith(s.toLowerCase())))
        if (!matched.length) return null
        const score =
          matched.length * 10 + (t.state === 'available' ? 6 : 0) + (t.zone === zone ? 2 : 0) - t.load * 2
        return { team: t.id, score, matched, state: t.state, load: t.load, sameZone: t.zone === zone }
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || a.load - b.load)
  }

  // conflicts between reports
  const conflicts = M.conflicts
    .filter((c) => c.detectedAt != null && c.detectedAt <= now)
    .map((c) => {
      const d = decided[c.id]
      return {
        ...c,
        state: d ? 'decided' : c.status,
        decision: d ?? null,
        overdue: !d && c.status === 'open' && c.deadlineAt != null && c.deadlineAt < now,
        a: M.reports.find((r) => r.id === c.report_a) ?? null,
        b: M.reports.find((r) => r.id === c.report_b) ?? null,
      }
    })
  for (const i of incidents) i.conflicts = conflicts.filter((c) => c.incident === i.id)

  const directives = M.directives.filter((d) => d.issuedAt <= now && d.status === 'active')

  const events = [...M.events.filter((e) => e.at <= now), ...extraEvents].sort((a, b) => a.at - b.at)

  const openTasks = tasks.filter((t) => t.state !== 'done')
  const unowned = openTasks.filter((t) => t.state === 'unassigned')
  const servicesUp = assetsNow.filter((a) => !STATUS[a.status].failed).length

  return {
    now,
    reports: linked,
    incoming,
    incidents,
    incidentById,
    ranked,
    open,
    assets: assetsNow,
    assetById: Object.fromEntries(assetsNow.map((a) => [a.id, a])),
    forecast,
    confirmed,
    clocks,
    tasks,
    openTasks,
    unowned,
    teams,
    teamById,
    suggest,
    conflicts,
    directives,
    events,
    campaign: campaign.name ? campaign : null,
    campaignHint: M.campaignHint && M.campaignHint.at <= now ? M.campaignHint : null,
    kpi: {
      reports: linked.length + incoming.length,
      sources: new Set([...linked, ...incoming].map((r) => r.source)).size,
      open: open.length,
      critical: open.filter((i) => i.risk.severity === 'Critical').length,
      unownedCritical: unowned.filter((t) => t.priority === 'critical').length,
      overdue: openTasks.filter((t) => t.overdue).length,
      decisions: conflicts.filter((c) => c.state === 'open').length,
      teamsFree: teams.filter((t) => t.state === 'available').length,
      teams: teams.length,
      assetsUp: servicesUp,
      assets: assetsNow.length,
      debunked: linked.filter((r) => r.verification_status === 'debunked').length,
    },
  }
}

// next free task id, counting tasks the commander has already created
export const nextTaskId = (snap, offset = 0) => {
  const max = Math.max(0, ...[...M.tasks, ...snap.tasks].map((t) => +t.id.replace(/\D/g, '')))
  return `TSK-${String(max + 1 + offset).padStart(2, '0')}`
}
