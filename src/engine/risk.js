// Risk / impact score, straight from the team's severity sheet:
//
//   D = (criticality / 5) x log10(1 + population) / log10(1 + max population) x (1 - resilience)
//       for the incident's most-impacted asset
//   K = sum over assets that depend on the affected assets of
//       D_dependent x coupling x e^(-time_to_impact / 60)
//   U = 1.0 if the soonest dependent is hit in < 30 min, 0.7 if < 2 h, 0.4 if < 6 h, else 0.2
//   base = 100 x confidence x (0.5 D + 0.3 min(K, 1) + 0.2 U)
//   risk = max(base, override floor)
//
// The score is recomputed from whatever reports have arrived so far, so it moves as the picture fills in.

import { assets, assetById, deps } from './model.js'

const maxPop = Math.max(...assets.map((a) => a.population_served))

export const directImpact = (asset) =>
  (asset.criticality / 5) *
  (Math.log10(1 + asset.population_served) / Math.log10(1 + maxPop)) *
  (1 - asset.resilience)

export const D = Object.fromEntries(assets.map((a) => [a.id, directImpact(a)]))

export const severityOf = (score) => (score >= 80 ? 'Critical' : score >= 60 ? 'High' : score >= 40 ? 'Medium' : 'Low')
export const SEVERITY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 }

const LIFE_SAFETY = /injured|wounded|rocket impact|explosion|leaving .*shelter|outside protected/i

// reports: the incident's linked reports that have been processed by now
export function scoreIncident(incident, reports) {
  const affected = [...new Set(reports.map((r) => r.asset_id).filter((id) => assetById[id]))]
  const primary = affected.reduce((best, id) => (best == null || D[id] > D[best] ? id : best), null)

  const edges = deps.filter((d) => affected.includes(d.on) && d.asset !== primary)
  const cascade = edges.map((d) => ({
    ...d,
    weight: D[d.asset] * d.coupling * Math.exp(-d.tti / 60),
  }))
  // the sheet carries K with three decimals; do the same so the two always agree
  const K = Math.round(cascade.reduce((sum, c) => sum + c.weight, 0) * 1000) / 1000
  const soonest = cascade.length ? Math.min(...cascade.map((c) => c.tti)) : Infinity
  const U = soonest < 30 ? 1 : soonest < 120 ? 0.7 : soonest < 360 ? 0.4 : 0.2

  // several independent reports raise confidence: 1 - product of (1 - c)
  const conf = reports.length
    ? Math.round(Math.min(0.99, 1 - reports.reduce((p, r) => p * (1 - (r.confidence ?? 0)), 1)) * 100) / 100
    : 0

  const d = primary ? D[primary] : 0
  const base = 100 * conf * (0.5 * d + 0.3 * Math.min(K, 1) + 0.2 * U)

  // Override floors come from the sheet (80 life safety, 60 contradicts an official directive).
  // They apply from the moment a report gives the reason for them.
  let floor = null
  const sheetFloor = incident.sheet?.override_floor
  if (sheetFloor) {
    const live = reports.filter((r) => r.verification_status !== 'debunked')
    const triggered =
      sheetFloor >= 80
        ? live.some((r) => LIFE_SAFETY.test(r.description))
        : reports.some((r) => r.verification_status === 'debunked')
    const neverTriggers = !incident.allReports.some((r) =>
      sheetFloor >= 80 ? LIFE_SAFETY.test(r.description) : r.verification_status === 'debunked',
    )
    if (triggered || neverTriggers) floor = { value: sheetFloor, reason: incident.sheet.override_reason }
  }

  const score = Math.round(Math.max(base, floor?.value ?? 0) * 10) / 10
  return {
    score,
    severity: severityOf(score),
    D: d,
    K,
    U,
    conf,
    base,
    floor,
    primary,
    affected,
    cascade: cascade.sort((a, b) => b.weight - a.weight),
  }
}
