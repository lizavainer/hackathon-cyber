// Loads the database once and indexes it. Everything here is static: it does not depend on the clock.

import raw from '../data/db.js'
import { ts, MIN } from './time.js'

const byId = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], r]))

const rawById = byId(raw.raw_reports, 'raw_id')

export const reports = raw.reports
  .map((r) => ({
    ...r,
    id: r.report_id,
    reportedAt: ts(r.report_time),
    ingestedAt: ts(rawById[r.raw_id]?.ingested_at) ?? ts(r.report_time),
    processedAt: ts(r.processed_at),
  }))
  .sort((a, b) => a.ingestedAt - b.ingestedAt)

export const assets = raw.assets.map((a) => ({ ...a, id: a.asset_id }))
export const assetById = byId(assets, 'id')

// "asset_id depends on depends_on_id": when the upstream asset fails, the dependent
// asset is hit after time_to_impact_min. coupling 1 = tight (no backup), 0.4 = loose.
export const deps = raw.dependencies.map((d) => ({
  asset: d.asset_id,
  on: d.depends_on_id,
  coupling: d.coupling,
  tti: d.time_to_impact_min,
}))
export const dependentsOf = (id) => deps.filter((d) => d.on === id)
export const upstreamOf = (id) => deps.filter((d) => d.asset === id)

export const teams = raw.teams.map((t) => ({
  ...t,
  id: t.team_id,
  skills: t.capabilities.split(',').map((s) => s.trim()),
}))
export const teamById = byId(teams, 'id')

export const tasks = raw.tasks.map((t) => ({
  ...t,
  id: t.task_id,
  createdAt: ts(t.created_at),
  assignedAt: ts(t.assigned_at),
  ackAt: ts(t.acknowledged_at),
  dueAt: ts(t.due_at),
  doneAt: ts(t.completed_at),
}))

export const directives = raw.directives.map((d) => ({ ...d, id: d.directive_id, issuedAt: ts(d.issued_at) }))

export const events = raw.timeline_events
  .map((e) => ({ ...e, id: e.event_id, at: ts(e.at) }))
  .sort((a, b) => a.at - b.at)

const severityRow = byId(raw.severity_calc, 'incident_id')

// when the system linked an incident to its parent, and when it detected each conflict
const parentLinkedAt = {}
const conflictSeen = {}
let campaignHint = null
for (const e of events) {
  if (e.kind === 'incidents_linked') parentLinkedAt[e.incident_id] = e.at
  if (e.kind === 'conflict_detected') {
    const id = e.summary.match(/CF-\d+/)?.[0]
    if (id) conflictSeen[id] = { at: e.at, incident: e.incident_id }
  }
  if (e.kind === 'merge_suggested') {
    campaignHint = { at: e.at, incidents: [...new Set(e.summary.match(/INC-\d+/g) ?? [])], text: e.summary }
  }
}
export { campaignHint }

export const incidents = raw.incidents.map((i) => ({
  ...i,
  id: i.incident_id,
  openedAt: ts(i.opened_at),
  resolvedAt: ts(i.resolved_at),
  parent: i.parent_incident_id,
  parentAt: parentLinkedAt[i.incident_id] ?? ts(i.opened_at),
  sheet: severityRow[i.incident_id] ?? null, // the team's own severity sheet, kept for cross-checking
}))
export const incidentById = byId(incidents, 'id')

export const conflicts = raw.conflicts.map((c) => ({
  ...c,
  id: c.conflict_id,
  detectedAt: conflictSeen[c.conflict_id]?.at ?? null,
  incident: conflictSeen[c.conflict_id]?.incident ?? null,
  deadlineAt: ts(c.deadline),
}))

export const severityNotes = raw.severity_notes ?? []

// scenario window
export const T_START = Math.floor((reports[0].ingestedAt - 3 * MIN) / MIN) * MIN
export const T_DATA_END = Math.max(...events.map((e) => e.at), ...reports.map((r) => r.processedAt))
// the clock may run half an hour past the last report, so deadlines and forecasts can be watched arriving
export const T_END = Math.ceil((T_DATA_END + 30 * MIN) / (10 * MIN)) * 10 * MIN

export const CATEGORY = {
  cyber: { label: 'Cyber', glyph: 'C' },
  power: { label: 'Power', glyph: 'P' },
  water: { label: 'Water', glyph: 'W' },
  communications: { label: 'Comms', glyph: 'T' },
  public_safety: { label: 'Public safety', glyph: 'S' },
  transport: { label: 'Transport', glyph: 'R' },
  health: { label: 'Health', glyph: 'H' },
  it_service: { label: 'IT service', glyph: 'I' },
}
export const categoryLabel = (c) => CATEGORY[c]?.label ?? c

// Sources that speak with authority about a zone or an asset
export const SOURCE_LABEL = {
  soc: 'SOC',
  home_front_command: 'Home Front Command',
  resident_call: 'Resident call',
  police: 'Police',
  iec_utility: 'Electric company',
  traffic_system: 'Traffic system',
  fire_rescue: 'Fire & Rescue',
  social_media: 'Social media',
  mda_ems: 'MDA',
  security_patrol: 'Security patrol',
  scada_water: 'Water SCADA',
  mayor_office: "Mayor's office",
  cellular_operator: 'Cellular operator',
  field_team: 'Field team',
  soroka: 'Soroka',
}
export const sourceLabel = (s) => SOURCE_LABEL[s] ?? s
