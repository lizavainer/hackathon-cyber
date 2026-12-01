#!/usr/bin/env node
// Team 3's output as JSON: the ranked queue, the reserve clocks and the tasks with their team.
//
//   npm run pipeline              picture at the last report
//   npm run pipeline -- 18:38     picture at a given time
//   node tools/run-pipeline.mjs 18:38 city.json reports.json     run on other input files

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWorld } from '../src/engine/world.js'
import { snapshot, duration } from '../src/engine/simulate.js'
import { hm } from '../src/engine/time.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const [clock, cityFile, reportsFile] = process.argv.slice(2)
const city = JSON.parse(readFileSync(cityFile ?? join(root, 'src/data/team1-city.json'), 'utf8'))
const classified = JSON.parse(readFileSync(reportsFile ?? join(root, 'src/data/team2-reports.json'), 'utf8'))
const world = createWorld(city, classified.reports ?? classified)
const now = clock ? Date.parse(`${city.meta.t0.slice(0, 10)}T${clock}:00Z`) : world.tDataEnd
const s = snapshot(world, now)
const iso = (ms) => (ms == null ? null : new Date(ms).toISOString().slice(0, 19))

const out = {
  at: iso(s.at),
  next_dispatch_round: iso(s.cycle.next),
  queue: s.ranked.map((i) => ({
    report_id: i.id, title: i.title, asset_id: i.asset, label: i.label, p_attack: +i.p.toFixed(3),
    risk: i.risk.score, severity: i.risk.severity,
    parts: { D: +i.risk.D.toFixed(3), K: +i.risk.K.toFixed(3), U: i.risk.U, confidence: i.risk.conf, base: +i.risk.base.toFixed(1) },
    floor: i.risk.floor ? { value: i.risk.floor.value, reason: i.risk.floor.kind, asset_id: i.risk.floor.asset ?? null, directive_id: i.risk.floor.directive ?? null } : null,
    cascade: i.risk.cascade.map((c) => ({ asset_id: c.asset, hop: c.hop, hit_at: iso(c.hitAt), peak_inoperability: +c.peak.toFixed(2) })),
  })),
  reserve_clocks: s.clocks.map((c) => ({
    asset_id: c.asset, resource: c.resource, reserve: c.label, runs_out_at: iso(c.emptyAt), minutes_left: c.minutesLeft, text: duration(c.minutesLeft),
    life_saving: c.life, covered_by_plan: c.covered, protect_task: c.task?.id ?? null, how: c.chain.map((x) => x.text),
  })),
  tasks: s.tasks.filter((t) => t.state !== 'cancelled').map((t) => ({
    task_id: t.id, report_id: t.incident, type: t.type, title: t.title, asset_id: t.asset, skill: t.skill, state: t.state,
    team_id: t.team ?? t.proposal?.team ?? null, team_is: t.team ? 'dispatched' : t.proposal ? 'proposed' : null,
    eta_min: t.eta ?? t.proposal?.eta ?? null, arrive_at: iso(t.arriveAt), done_at: iso(t.doneAt), deadline: iso(t.deadline),
    escalate: t.escalate ?? null,
  })),
  assets: s.assets.map((a) => ({ asset_id: a.id, inoperability: +a.q.toFixed(2), status: a.status, expected_down_at: iso(a.downAt), expected_back_at: iso(a.upAt) })),
}

mkdirSync(join(root, 'out'), { recursive: true })
const file = join(root, 'out/team3-output.json')
writeFileSync(file, JSON.stringify(out, null, 2) + '\n')
console.log(`${file}\n  at ${hm(s.at)}: ${out.queue.length} open incidents, ${out.reserve_clocks.length} reserve clocks, ${out.tasks.length} tasks`)
for (const q of out.queue.slice(0, 5)) console.log(`  ${q.report_id}  R ${String(q.risk).padStart(5)}  ${q.label.padEnd(7)} ${q.title}`)
