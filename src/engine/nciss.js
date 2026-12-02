// CISA-style severity of one report, shown beside Team 3's risk R (it does not replace R).
//
//   score = 100 x sum over factors of weight x level / highest level      (weights sum to 1)
//
// The six factors and their levels come from CISA's National Cyber Incident Scoring System (NCISS), as
// listed in the CISA Federal Incident Notification Guidelines. The score is mapped to the colour levels
// of CISA's Cyber Incident Severity Schema. A report that directly threatens public health or life is
// raised to at least Severe, as the CISA definitions tie Severe and Emergency to health, safety and lives.
//
// Input, on a report:  "nciss": { "functional": 6, "location": 7, "information": 6, "recoverability": 1,
//                                 "cross_sector": 3, "people": 3, "life_safety": false }

import { CONFIG } from './config.js'

const bandOf = (score) => CONFIG.NCISS.BANDS.find((b) => score >= b.min)
const bandByLevel = (level) => CONFIG.NCISS.BANDS.find((b) => b.level === level)

export function ncissOf(levels) {
  if (!levels) return null
  const parts = CONFIG.NCISS.FACTORS.map((f) => {
    const max = f.levels.length - 1
    const level = Math.min(max, Math.max(0, levels[f.key] ?? 0))
    return { key: f.key, name: f.name, weight: f.weight, level, max, label: f.levels[level], points: 100 * f.weight * (level / max) }
  })
  const score = Math.round(parts.reduce((sum, p) => sum + p.points, 0) * 10) / 10
  const base = bandOf(score)
  const floor = bandByLevel(CONFIG.NCISS.LIFE_SAFETY_MIN)
  const raised = Boolean(levels.life_safety) && score < floor.min
  const band = raised ? floor : base
  return { score, level: band.level, color: band.color, baseLevel: base.level, raised, lifeSafety: Boolean(levels.life_safety), parts }
}
