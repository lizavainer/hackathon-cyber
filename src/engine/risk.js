// Risk R for one incident:
//
//   D = direct impact of the reported asset (criticality, people served, resilience) x how badly it is hit
//   K = cascade: for every asset the incident reaches within the hop limit,
//       its own D x its peak inoperability in the forecast x e^(-minutes until it is hit / 60)
//   U = urgency: 1.0 if the next asset is hit in < 30 min, 0.7 if < 2 h, 0.4 if < 6 h, else 0.2
//   R = 100 x confidence x (0.5 D + 0.3 min(K, 1) + 0.2 U)
//
// Two floors:
//   80  a life-saving consumer downstream is living on its reserve, or will lose supply in the forecast
//   60  the report contradicts an official directive that is in force

import { CONFIG } from './config.js'
import { MIN } from './time.js'

export const severityOf = (score) => (score >= 80 ? 'Critical' : score >= 60 ? 'High' : score >= 40 ? 'Medium' : 'Low')

export function riskOf(world, S, proj, inc, t) {
  const { wD, wK, wU, FLOOR_LIFE, FLOOR_DIRECTIVE } = CONFIG.RISK
  const D = inc.asset ? world.D[inc.asset] * inc.impact : 0
  const horizon = t + CONFIG.HORIZON_MIN * MIN

  let K = 0
  let soonest = Infinity
  let life = null
  const cascade = []
  for (const [id, hop] of inc.reach) {
    if (hop === 0) continue
    const a = world.assetById[id]
    const hitAt = S.q[id] >= CONFIG.DEGRADED_AT ? t : proj.hitAt[id] ?? null
    const minutes = hitAt == null ? null : Math.max(0, (hitAt - t) / MIN)
    const weight = hitAt == null ? 0 : world.D[id] * proj.peak[id] * Math.exp(-minutes / 60)
    K += weight
    if (minutes != null) soonest = Math.min(soonest, minutes)
    cascade.push({ asset: id, hop, hitAt, peak: proj.peak[id], weight })

    // is a life-saving consumer on its reserve because of this?
    if (a.life_critical) {
      for (const e of world.inEdges[id]) {
        const key = e.key
        // only a supply the consumer holds a reserve for, and that runs from this incident to it
        if (!e.buffer || S.bridged[key] != null || inc.reach.get(e.from) !== hop - 1) continue
        const until = proj.lossAt[key] ?? null
        if (S.draining[key] || (until != null && until <= horizon)) {
          if (!life || (until ?? Infinity) < (life.until ?? Infinity)) life = { asset: id, resource: e.resource, until }
        }
      }
    }
  }
  const U = soonest < 30 ? 1 : soonest < 120 ? 0.7 : soonest < 360 ? 0.4 : 0.2
  const conf = inc.credibility
  const base = 100 * conf * (wD * D + wK * Math.min(K, 1) + wU * U)

  let floor = null
  const directive = world.directiveById[inc.contradicts]
  if (directive && directive.issuedAt <= t) floor = { value: FLOOR_DIRECTIVE, kind: 'directive', directive: directive.id }
  if (life) floor = { value: FLOOR_LIFE, kind: 'life', ...life }

  const score = Math.round(Math.max(base, floor?.value ?? 0) * 10) / 10
  return { score, severity: severityOf(score), D, K, U, conf, base, floor, cascade: cascade.sort((a, b) => a.hop - b.hop || b.weight - a.weight) }
}
