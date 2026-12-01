// Reads the operational state of each asset out of the report text.
// In production this is the classification step (rules or an LLM); here it is a small rule set
// that is checked against all 36 reports of the Be'er Sheva scenario in tools/check-engine.mjs.

import { atClock, MIN } from './time.js'

// A report that names several assets but carries only one asset_id in the database
export const ALSO_AFFECTS = {
  'REP-0008': ['A-TRF-DALET'], // "Signals offline at 6 junctions on Rager Blvd and in Dalet"
}

const RULES = [
  [/operating normally|\bER open\b/i, 'ok'],
  [/battery/i, 'backup'],
  [/ransomware|encrypt|phish|credentials/i, 'compromised'],
  [/lateral movement/i, 'threatened'],
  [/\d+ of \d+ .*down|tripped/i, 'degraded'],
  [/no power|pumps are stopped|offline|burst|no electricity|lights dead/i, 'down'],
  [/dropping|unstable|falling|disconnect|barely|no water pressure/i, 'degraded'],
  [/leaving|gathered|outside protected/i, 'exposed'],
  [/impact|explosion|injured|wounded|fire/i, 'impacted'],
]

export const classify = (text) => RULES.find(([re]) => re.test(text))?.[1] ?? null

export const STATUS = {
  ok: { label: 'Operating', tone: 'ok', failed: false },
  backup: { label: 'On backup', tone: 'warn', failed: false },
  threatened: { label: 'Threatened', tone: 'warn', failed: false },
  exposed: { label: 'People exposed', tone: 'bad', failed: false },
  impacted: { label: 'Impact zone', tone: 'bad', failed: false },
  degraded: { label: 'Degraded', tone: 'bad', failed: true },
  compromised: { label: 'Compromised', tone: 'bad', failed: true },
  down: { label: 'Down', tone: 'bad', failed: true },
}

const RANK = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 }

// reports: processed by now, oldest first. Returns { assetId: state }.
// A weaker source never overrides what a stronger source said about the same asset.
export function assetStates(reports) {
  const states = {}
  for (const r of reports) {
    if (r.verification_status === 'debunked') continue
    const status = classify(r.description)
    if (!status) continue
    for (const id of [r.asset_id, ...(ALSO_AFFECTS[r.id] ?? [])]) {
      if (!id) continue
      const rank = RANK[r.source_reliability] ?? 5
      const prev = states[id]
      if (prev && rank > prev.rank) continue
      const stated = r.description.match(/since (\d\d:\d\d)/)
      const same = prev?.status === status
      // an unrelated incident in the same place (a kitchen fire in the impact zone) adds nothing new
      if (same && prev.incident !== r.incident_id) continue
      const since = same ? prev.since : stated ? atClock(r.reportedAt, stated[1]) : r.reportedAt
      const wasFailed = prev && STATUS[prev.status].failed
      states[id] = {
        status,
        rank: Math.min(rank, prev?.rank ?? 5),
        // when it actually started (the report may say "since 10:19"), and when we learned it
        since,
        knownAt: same ? prev.knownAt : r.processedAt,
        // start of the current failure, kept when "degraded" turns into "down"
        failedSince: STATUS[status].failed ? (wasFailed ? prev.failedSince : since) : null,
        failedKnownAt: STATUS[status].failed ? (wasFailed ? prev.failedKnownAt : r.processedAt) : null,
        note: r.description,
        report: r.id,
        incident: r.incident_id,
        source: r.source,
      }
    }
  }
  return states
}

// Things that are running out: a reservoir draining, a battery discharging.
// Extracted from the numbers in the reports and extrapolated in a straight line.
export function resourceClocks(reports) {
  const clocks = {}
  for (const r of reports) {
    if (r.verification_status === 'debunked' || !r.asset_id) continue
    const drain = r.description.match(/level (\d+)% and falling about ([\d.]+)% per minute/i)
    if (drain) {
      clocks[r.asset_id] = {
        asset: r.asset_id,
        kind: 'Reservoir level',
        level: +drain[1],
        readAt: r.reportedAt,
        emptyAt: r.reportedAt + (+drain[1] / +drain[2]) * MIN,
        basis: `${drain[1]}% and falling ${drain[2]}% per minute`,
        report: r.id,
      }
    }
    const start = r.description.match(/battery backup since (\d\d:\d\d), estimated (\d+) h/i)
    if (start) {
      const startAt = atClock(r.reportedAt, start[1])
      clocks[r.asset_id] = {
        asset: r.asset_id,
        kind: 'Battery',
        level: 100,
        readAt: startAt,
        startAt,
        emptyAt: startAt + +start[2] * 60 * MIN,
        statedEmptyAt: startAt + +start[2] * 60 * MIN,
        basis: `operator estimate ${start[2]} h`,
        report: r.id,
      }
    }
    const level = r.description.match(/battery at (\d+)%/i)
    const prev = clocks[r.asset_id]
    if (level && prev?.startAt) {
      const used = 100 - +level[1]
      const perMin = used / ((r.reportedAt - prev.startAt) / MIN)
      clocks[r.asset_id] = {
        ...prev,
        level: +level[1],
        readAt: r.reportedAt,
        emptyAt: r.reportedAt + (+level[1] / perMin) * MIN,
        basis: `${level[1]}% left after ${Math.round((r.reportedAt - prev.startAt) / MIN)} min, straight-line`,
        report: r.id,
      }
    }
  }
  return clocks
}
