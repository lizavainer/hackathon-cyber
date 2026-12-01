// Stand-in for Team 2's scoring rule, used only when a score record arrives without p_attack:
// log-odds = prior + the strongest signal of each group (not the sum of all of them).
// It also marks which signal of each group was the one that counted, for display.

import { CONFIG } from './config.js'

export function scoreRecord(rec) {
  const prior = rec.prior_p ?? 0.03
  const strongest = {}
  for (const s of rec.signals ?? []) {
    if (!strongest[s.group] || Math.abs(s.llr) > Math.abs(strongest[s.group].llr)) strongest[s.group] = s
  }
  const logOdds = Math.log(prior / (1 - prior)) + Object.values(strongest).reduce((sum, s) => sum + s.llr, 0)
  const p = rec.p_attack ?? 1 / (1 + Math.exp(-logOdds))
  return {
    p,
    label: rec.label ?? (p >= CONFIG.ATTACK_AT ? 'attack' : p <= CONFIG.FAULT_AT ? 'fault' : 'unclear'),
    prior,
    logOdds,
    signals: (rec.signals ?? []).map((s) => ({ ...s, counted: strongest[s.group] === s })),
  }
}
