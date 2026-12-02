// Stand-in for Team 2's scoring rule, used only when a score record arrives without p_attack:
// log-odds = prior + the strongest signal of each group (not the sum of all of them).
// It also marks which signal of each group was the one that counted, for display.
//
// A signal may name an item of the evidence catalog instead of giving its own numbers:
//   { "evidence": "E3", "text": "No Home Front Command alert for Be'er Sheva" }
// It then counts ln(LR) of that item, in a group of its own (see CONFIG.EVIDENCE).

import { CONFIG } from './config.js'

// ODNI ICD 203 words for a probability ("very likely", "almost no chance")
export function icdWords(p) {
  return CONFIG.ICD203.find(([upper]) => p < upper)?.[1] ?? 'almost certain'
}

function resolveSignal(s) {
  const item = s.evidence ? CONFIG.EVIDENCE[s.evidence] : null
  if (!item) return s
  return { ...s, group: s.group ?? s.evidence, llr: s.llr ?? Math.log(item.lr), lr: item.lr, text: s.text ?? item.text, catalog: item.text }
}

export function priorOf(rec) {
  if (rec.prior_p != null) return rec.prior_p
  return CONFIG.PRIOR[rec.prior] ?? 0.03
}

export function scoreRecord(rec) {
  const prior = priorOf(rec)
  const signals = (rec.signals ?? []).map(resolveSignal)
  const strongest = {}
  for (const s of signals) {
    if (!strongest[s.group] || Math.abs(s.llr) > Math.abs(strongest[s.group].llr)) strongest[s.group] = s
  }
  const logOdds = Math.log(prior / (1 - prior)) + Object.values(strongest).reduce((sum, s) => sum + s.llr, 0)
  const p = rec.p_attack ?? 1 / (1 + Math.exp(-logOdds))
  return {
    p,
    words: icdWords(p),
    label: rec.label ?? (p >= CONFIG.ATTACK_AT ? 'attack' : p <= CONFIG.FAULT_AT ? 'fault' : 'unclear'),
    prior,
    logOdds,
    signals: signals.map((s) => ({ ...s, counted: strongest[s.group] === s })),
  }
}
