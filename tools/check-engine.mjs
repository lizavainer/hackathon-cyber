#!/usr/bin/env node
// Checks Team 3's engine against its five tasks.   npm run check   (needs only Node)

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWorld } from '../src/engine/world.js'
import { snapshot, whatIf, duration } from '../src/engine/simulate.js'
import { brief, answer, SUGGESTED } from '../src/engine/advisor.js'
import { CONFIG } from '../src/engine/config.js'
import { hm, MIN } from '../src/engine/time.js'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/data')
const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
const city = read('team1-city.json')
const reports = read('team2-reports.json').reports
const world = createWorld(city, reports)
const day = city.meta.t0.slice(0, 10)
const at = (clock) => Date.parse(`${day}T${clock}:00Z`)

let failed = 0
const check = (ok, label, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${detail ? `  (${detail})` : ''}`)
}

console.log('\n1. DIIM step and reserve clocks, up to 2 hops')
const s1 = snapshot(world, at('18:38'))
const pumps = s1.incidentById['R-04']
const scada = s1.incidentById['R-03']
check(Math.max(...pumps.reach.map((r) => r.hop)) === CONFIG.CASCADE_HOPS, 'an incident is followed exactly 2 dependency steps', pumps.reach.map((r) => `${r.asset}:${r.hop}`).join(' '))
check(pumps.reach.some((r) => r.asset === 'CON-NURSING') && !scada.reach.some((r) => r.asset === 'CON-NURSING'), 'the nursing home is 2 steps from the pumps and out of reach of the SCADA report (3 steps)')
check(s1.assets.every((a) => a.q >= 0 && a.q <= 1), 'every inoperability stays between 0 and 1')
check(s1.clocks.every((c) => c.chain.length <= 3), 'every clock is explained by at most 2 steps upstream')
const spread = snapshot(world, at('18:45')).assetById['IT-MUNI']
check(spread.hitAt != null && Math.abs(spread.hitAt - at('19:01')) <= 10 * MIN, 'the attack is forecast to spread to the municipal network before it is reported', `forecast ${hm(spread.hitAt)}, reported 19:01`)

console.log('\n5. The nursing home gets "about 3 hours of water" from calculation')
const nursing = s1.clocks.find((c) => c.asset === 'CON-NURSING' && c.resource === 'water')
check(nursing && duration(nursing.minutesLeft) === 'about 3 h', 'the clock reads "about 3 h"', nursing ? `${nursing.minutesLeft} min, until ${hm(nursing.emptyAt)}` : 'no clock')
console.log(`         ${nursing.chain.map((c) => c.text + (c.until ? ` → ${hm(c.until)}` : '')).join('\n         ')}`)
const bigger = structuredClone(city)
bigger.assets.find((a) => a.id === 'CON-NURSING').buffers.find((b) => b.resource === 'water').stock *= 2
const n2 = snapshot(createWorld(bigger, reports), at('18:38')).clocks.find((c) => c.asset === 'CON-NURSING' && c.resource === 'water')
check(n2.minutesLeft - nursing.minutesLeft >= 55 && n2.minutesLeft - nursing.minutesLeft <= 68, 'doubling the roof tank in the data adds about an hour: the number is computed, not typed', `${nursing.minutesLeft} → ${n2.minutesLeft} min`)

console.log('\n2. Risk R with the two floors')
check(pumps.risk.score === 80 && pumps.risk.floor?.kind === 'life' && pumps.risk.base < 80, 'life-saving consumer on its reserve: at least 80', `base ${pumps.risk.base.toFixed(1)} raised to ${pumps.risk.score}`)
const fake = snapshot(world, at('18:55')).incidentById['R-05']
check(fake.risk.score === 60 && fake.risk.floor?.kind === 'directive', 'contradicts an official directive: at least 60', `base ${fake.risk.base.toFixed(1)} raised to ${fake.risk.score}`)
const late = snapshot(world, at('19:45'))
const ordinary = late.incidents.filter((i) => ['R-01', 'R-02', 'R-10'].includes(i.id))
check(ordinary.every((i) => i.label === 'fault' && i.risk.score < 20), 'ordinary faults stay low', ordinary.map((i) => `${i.id} ${Math.round(i.p * 100)}% R ${i.risk.score}`).join(', '))
check(late.ranked[0].label === 'attack', 'an attack tops the queue', `${late.ranked[0].id} R ${late.ranked[0].risk.score}`)

console.log('\n3. Repair, protect and alert tasks by owner')
const tasks = late.tasks
const ownerOf = (t) => world.assetById[t.asset]?.owner
check(tasks.filter((t) => t.type === 'repair' && ownerOf(t) === 'municipal').every((t) => t.skill !== 'liaison'), 'city-owned asset: the city sends its own crew')
check(tasks.filter((t) => t.type === 'repair' && ownerOf(t) === 'external').every((t) => t.skill === 'liaison'), 'external owner: the city chases the owner instead of repairing')
check(['repair', 'protect', 'alert'].every((type) => tasks.some((t) => t.type === type)), 'all three kinds of task are created', ['repair', 'protect', 'alert'].map((type) => `${tasks.filter((t) => t.type === type).length} ${type}`).join(', '))
check(tasks.filter((t) => t.type === 'protect').every((t) => world.assetById[t.asset].consumer), 'protect tasks go to critical consumers only')

console.log('\n4. Team matching and greedy dispatch every 10 minutes')
const sent = tasks.filter((t) => t.dispatchedAt != null)
check(sent.every((t) => t.dispatchedAt % (CONFIG.DISPATCH_EVERY_MIN * MIN) === 0), 'teams leave only on the 10-minute round', [...new Set(sent.map((t) => hm(t.dispatchedAt)))].join(' '))
check(sent.every((t) => world.teamById[t.team].skills.includes(t.skill)), 'every team sent has the skill the task needs')
const overlap = sent.some((a) => sent.some((b) => a !== b && a.team === b.team && a.dispatchedAt < b.doneAt && b.dispatchedAt < a.doneAt))
check(!overlap, 'no team is on two tasks at once')
const noSkill = late.escalations.find((t) => t.noSkill)
check(Boolean(noSkill), 'a task no team can do is marked for escalation', noSkill ? `${noSkill.id}: ${noSkill.escalate}` : '')
const busy = snapshot(world, at('19:20')).escalations.find((t) => !t.noSkill)
check(Boolean(busy), 'a task whose teams are all busy for too long is marked too', busy ? `${busy.id}: ${busy.escalate}` : '')
const first = snapshot(world, at('18:41')).tasks.find((t) => t.type === 'protect' && t.asset === 'CON-NURSING')
check(first?.team === 'T-TNK-1' && first.doneAt < first.deadline, 'the tanker reaches the nursing home before its water runs out', `ready ${hm(first.doneAt)}, deadline ${hm(first.deadline)}`)
const override = snapshot(world, at('18:39'), [{ at: at('18:38'), type: 'dispatch', task: 'TSK-07', team: 'T-TNK-1' }]).tasks.find((t) => t.id === 'TSK-07')
check(override.by === 'commander' && override.dispatchedAt === at('18:38'), 'the commander can send a team before the round')

console.log('\nWhole run')
let ok = true
for (let t = world.t0; t <= world.tEnd; t += MIN) {
  try {
    const s = snapshot(world, t)
    brief(s)
    for (const q of SUGGESTED) answer(s, q)
  } catch (e) {
    ok = false
    console.log(`         ${hm(t)}: ${e.message}`)
    break
  }
}
check(ok, `every minute from ${hm(world.t0)} to ${hm(world.tEnd)} builds a picture without errors`)
check(whatIf(world, late, 'PWR-FDR-DALET').length >= 5, '"what if" works for any asset')

console.log(failed ? `\n${failed} check(s) failed\n` : '\nAll checks passed\n')
process.exit(failed ? 1 : 0)
