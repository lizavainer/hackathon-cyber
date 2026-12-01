#!/usr/bin/env node
// Checks the decision engine against the database.   npm run check
//
// 1. the live risk score must reproduce the team's severity sheet for every incident
// 2. the asset states read out of the report text must match what the reports say
// 3. the assistant must find the facts the challenge brief asks for

import * as M from '../src/engine/model.js'
import { snapshot } from '../src/engine/snapshot.js'
import { brief, decisions, nextHour, unownedTasks, answer, SUGGESTED } from '../src/engine/advisor.js'
import { whatIf } from '../src/engine/cascade.js'
import { hm } from '../src/engine/time.js'

let failed = 0
const check = (ok, label, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${detail ? `  ${detail}` : ''}`)
}

const end = snapshot(M.T_DATA_END)

console.log('\nRisk score against the severity sheet')
for (const i of end.incidents) {
  const sheet = M.incidentById[i.id].sheet
  if (!sheet || sheet.risk_score == null) continue
  const same = Math.abs(i.risk.score - sheet.risk_score) < 0.05 && i.risk.severity === sheet.severity && i.risk.primary === sheet.primary_asset
  check(same, `${i.id} ${String(i.risk.score).padStart(5)} ${i.risk.severity.padEnd(8)}`, same ? '' : `sheet says ${sheet.risk_score} ${sheet.severity} on ${sheet.primary_asset}`)
}

console.log('\nAsset state read from the reports (at the last report)')
const expected = {
  'A-PWR-SS7': 'degraded', 'A-PWR-SS4': 'ok', 'A-WTR-PS3': 'down', 'A-WTR-TANK-N': 'degraded', 'A-WTR-MAIN-NZ': 'down',
  'A-IT-SCADA': 'ok', 'A-IT-MUNI': 'compromised', 'A-IT-MAIL': 'compromised', 'A-COM-106': 'degraded', 'A-COM-CT12': 'backup',
  'A-HLT-SOROKA': 'ok', 'A-SHL-D12': 'exposed', 'A-SCH-DALET': 'exposed', 'A-RES-DALET': 'impacted',
  'A-TRF-RAGER': 'down', 'A-TRF-DALET': 'down', 'A-TRN-NORTH': 'ok',
}
for (const [id, status] of Object.entries(expected)) {
  if (!end.assetById[id]) continue
  check(end.assetById[id].status === status, `${id.padEnd(15)} ${status}`, end.assetById[id].status === status ? '' : `got ${end.assetById[id].status}`)
}

console.log('\nWhat the challenge brief asks the assistant for')
const nh = nextHour(end)
const critical = end.ranked.filter((i) => i.risk.severity === 'Critical')
const unownedCritical = end.unowned.filter((t) => t.priority === 'critical')
check(critical.length === 3, 'three critical incidents', critical.map((i) => i.id).join(', '))
check(nh.services.length === 2, 'two services expected to be hit in the next hour', nh.services.map((f) => `${f.asset} ${hm(f.eta)}`).join(', '))
check(unownedCritical.length === 4, 'four critical tasks with no owner', unownedCritical.map((t) => t.id).join(', '))
check(decisions(end).length === 3, 'three decisions waiting for the commander', decisions(end).map((d) => d.id).join(', '))
check(unownedTasks(end).every((u) => u.options.length > 0), 'every unowned task has a suggested team', unownedTasks(end).map((u) => `${u.task.id}→${u.options[0]?.team}`).join(', '))
check(brief(end).items.length >= 5, 'the brief has its sections', brief(end).items.map((i) => i.key).join(', '))
check(SUGGESTED.every((q) => answer(end, q)?.lines?.length > 0), 'all seven commander questions get an answer')
check(whatIf('A-PWR-SS7').length === 9, 'losing Substation 7 reaches nine assets', whatIf('A-PWR-SS7').map((x) => `${x.asset}+${x.minutes}`).join(' '))

console.log('\nReplay')
const early = snapshot(Date.parse('2026-11-30T10:10:00Z'))
check(early.forecast.some((f) => f.asset === 'A-IT-MUNI'), 'at 10:10 the phishing already flags the municipal network, ten minutes before the ransomware')
let previous = -1
let monotonic = true
for (let t = M.T_START; t <= M.T_END; t += 60_000) {
  const s = snapshot(t)
  if (s.reports.length < previous) monotonic = false
  previous = s.reports.length
  brief(s)
  decisions(s)
  for (const q of SUGGESTED) answer(s, q)
}
check(monotonic, `every minute from ${hm(M.T_START)} to ${hm(M.T_END)} builds a picture without errors`)

// a commander action must show up in the picture
const withAction = snapshot(M.T_DATA_END + 120_000, [{ id: 'ACT-1', type: 'assign', at: M.T_DATA_END, task: 'TSK-08', team: 'T-02' }])
check(withAction.tasks.find((t) => t.id === 'TSK-08').owner === 'T-02', 'assigning a team changes the picture')

console.log(failed ? `\n${failed} check(s) failed\n` : '\nAll checks passed\n')
process.exit(failed ? 1 : 0)
