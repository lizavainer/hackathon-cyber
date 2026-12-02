// Turns the two input files into one indexed "world" the engine can run on.
// Nothing here depends on the clock.

import { ts, MIN } from './time.js'
import { scoreRecord } from './classify.js'
import { ncissOf } from './nciss.js'
import { CONFIG } from './config.js'

export function createWorld(city, rawReports) {
  const assets = city.assets.map((a) => ({ ...a, buffers: a.buffers ?? [] }))
  const assetById = Object.fromEntries(assets.map((a) => [a.id, a]))

  const edges = city.dependencies
    .filter((d) => assetById[d.consumer] && assetById[d.supplier])
    .map((d) => ({ to: d.consumer, from: d.supplier, resource: d.resource, strength: d.strength ?? 1, delay: d.delay_min ?? 0, key: `${d.consumer}|${d.resource}` }))
  const inEdges = Object.fromEntries(assets.map((a) => [a.id, edges.filter((e) => e.to === a.id)]))
  const outEdges = Object.fromEntries(assets.map((a) => [a.id, edges.filter((e) => e.from === a.id)]))

  // reserves: "asset|resource" -> buffer
  const bufferOf = {}
  for (const a of assets) for (const b of a.buffers) bufferOf[`${a.id}|${b.resource}`] = b

  for (const e of edges) e.buffer = bufferOf[e.key] ?? null

  // how fast each asset follows its target, per step length (computed once, the model runs thousands of steps)
  const rateCache = {}
  const rates = (dt) =>
    (rateCache[dt] ??= Object.fromEntries(
      assets.map((a) => [a.id, { up: 1 - Math.exp(-dt / (a.response_min ?? CONFIG.RESPONSE_MIN)), down: 1 - Math.exp(-dt / (a.recovery_min ?? CONFIG.RECOVERY_MIN)) }]),
    ))

  // direct impact weight of each asset, as in the team's severity formula
  const maxPop = Math.max(...assets.map((a) => a.population ?? 0), 1)
  const D = Object.fromEntries(
    assets.map((a) => [a.id, ((a.criticality ?? 3) / 5) * (Math.log10(1 + (a.population ?? 0)) / Math.log10(1 + maxPop)) * (1 - (a.resilience ?? 0.5))]),
  )

  const reports = rawReports
    .map((r) => ({
      id: r.id,
      at: ts(r.time),
      asset: assetById[r.asset_id] ? r.asset_id : null,
      title: r.title ?? r.text,
      text: r.text ?? '',
      source: r.source ?? '',
      impact: r.impact ?? 1,
      credibility: r.credibility ?? 0.8,
      fixMin: r.expected_fix_min ?? null,
      contradicts: r.contradicts_directive ?? null,
      cisa: ncissOf(r.nciss),
      scores: (r.score_history?.length ? r.score_history : [{ at: r.time, p_attack: r.p_attack ?? 0.5, signals: [] }])
        .map((rec) => ({ at: ts(rec.at ?? r.time), ...scoreRecord(rec) }))
        .sort((a, b) => a.at - b.at),
    }))
    .sort((a, b) => a.at - b.at)

  const teams = city.teams.map((t) => ({ ...t, skills: t.skills ?? [] }))
  const directives = (city.directives ?? []).map((d) => ({ ...d, issuedAt: ts(d.issued_at) }))

  const t0 = Math.floor(ts(city.meta?.t0 ?? rawReports[0].time) / MIN) * MIN
  const tDataEnd = Math.max(...reports.map((r) => r.at), ...reports.flatMap((r) => r.scores.map((s) => s.at)))
  return {
    meta: city.meta ?? {},
    assets, assetById, edges, inEdges, outEdges, bufferOf, D, rates,
    reports, teams, teamById: Object.fromEntries(teams.map((t) => [t.id, t])),
    directives, directiveById: Object.fromEntries(directives.map((d) => [d.id, d])),
    t0,
    tDataEnd,
    tEnd: Math.ceil((tDataEnd + 90 * MIN) / (10 * MIN)) * 10 * MIN,
  }
}

// the score record in force at a given moment (Team 2 may rescore a report as context changes)
export const scoreAt = (report, t) => report.scores.filter((s) => s.at <= t).at(-1) ?? report.scores[0]
