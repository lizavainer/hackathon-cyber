// The AI Crisis Commander Assistant.
// It does not replace the commander. It reads the snapshot and says, in plain sentences, what matters now,
// what is coming, what has no owner and which decisions are waiting, with the evidence behind each line.
// Everything is computed from the data, on the device: no network and no API key.

import * as M from './model.js'
import { hm, rel, MIN } from './time.js'
import { STATUS } from './status.js'
import { isDecisionTask } from './snapshot.js'

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
export const count = (n, one, many = one + 's') => `${WORDS[n] ?? n} ${n === 1 ? one : many}`
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const assetName = (id) => M.assetById[id]?.name ?? id
const teamName = (id) => (id === 'COMMANDER' ? 'Commander' : M.teamById[id]?.name ?? id)
const people = (n) => n.toLocaleString('en-US')
const coupling = (c) => (c >= 1 ? 'tight coupling, no backup' : 'loose coupling, backup may hold')
const PRIORITY_RANK = { critical: 0, high: 1, normal: 2 }

// ---------- building blocks ----------

export function nextHour(snap, minutes = 60) {
  const until = snap.now + minutes * MIN
  const ahead = snap.forecast.filter((f) => f.state === 'ahead' && f.eta <= until)
  return {
    until,
    services: ahead.filter((f) => M.assetById[f.asset].is_service),
    infrastructure: ahead.filter((f) => !M.assetById[f.asset].is_service),
    runningOut: Object.values(snap.clocks).filter((c) => c.emptyAt > snap.now && c.emptyAt <= until),
    ranOut: Object.values(snap.clocks).filter((c) => c.emptyAt <= snap.now),
    due: snap.forecast.filter((f) => f.state === 'due'),
  }
}

export function unownedTasks(snap) {
  return snap.unowned
    .filter((t) => !t.decision)
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.dueAt - b.dueAt)
    .map((t) => ({ task: t, options: snap.suggest(t) }))
}

// "INC-01 → INC-02 → INC-03, INC-09, INC-10"
export function chainText(snap, rootId) {
  const kids = (id) => snap.open.filter((i) => i.parent === id).sort((a, b) => a.openedAt - b.openedAt)
  const walk = (id) => {
    const k = kids(id)
    return id + (k.length ? ' → ' + k.map((c) => walk(c.id)).join(', ') : '')
  }
  return walk(rootId)
}

export function chains(snap) {
  const groups = {}
  for (const i of snap.open) (groups[i.root] ??= []).push(i)
  return Object.entries(groups)
    .filter(([, g]) => g.length > 1)
    .map(([root, g]) => ({ root, members: g.sort((a, b) => a.openedAt - b.openedAt) }))
}

// ---------- decisions: open conflicts that only the commander can settle ----------

function decisionFor(c, snap) {
  const incident = snap.incidentById[c.incident]
  const base = {
    id: c.id,
    conflict: c,
    incident: c.incident,
    deadlineAt: c.deadlineAt,
    overdue: c.overdue,
    policy: c.policy,
  }

  // 7: two possible causes across clusters, e.g. ransomware or call load behind the 106 failure
  if (c.type_no === 7) {
    const asset = snap.assetById[incident?.risk.primary]
    const dep = asset && M.upstreamOf(asset.id).find((d) => snap.assetById[d.on] && STATUS[snap.assetById[d.on].status].failed)
    const decisionTask = incident?.tasks.find(isDecisionTask)
    const fallback = incident?.tasks.find((t) => /backup|phone tree|fallback/i.test(t.title) && t.state !== 'done')
    const pop = asset ? people(asset.population_served) : ''
    const done = decisionTask ? [{ completeTask: decisionTask.id }] : []
    return {
      ...base,
      question: `${asset?.name ?? 'Service'} is failing and the cause is not settled. Isolate it or keep it running?`,
      evidence: [
        c.b && `${hm(c.b.reportedAt)} ${M.sourceLabel(c.b.source)}: ${c.b.description} (${c.b.id})`,
        c.a && `${hm(c.a.reportedAt)} ${M.sourceLabel(c.a.source)}: ${c.a.description} (${c.a.id})`,
        dep && `Dependency model: ${asset.name} depends on ${assetName(dep.on)} (${coupling(dep.coupling)}, about ${dep.tti} min).`,
      ].filter(Boolean),
      options: [
        {
          key: 'fallback-first',
          label: 'Start the phone tree, then isolate the PBX',
          suggested: true,
          gain: `Residents keep a way to reach the city and the ransomware path to the PBX is cut.`,
          cost: `106 runs on a manual line until IT restores the PBX.${fallback ? ` ${fallback.id} must be live first${fallback.state === 'assigned' ? ', and it is not acknowledged yet' : ''}.` : ''}`,
          effects: [
            ...done,
            ...(fallback ? [{ setPriority: { task: fallback.id, priority: 'critical' } }] : []),
            { createTask: { title: 'Isolate 106 PBX from the municipal network once the phone tree is live', priority: 'critical', incident: c.incident, dueIn: 15 } },
          ],
        },
        {
          key: 'isolate-now',
          label: 'Isolate the PBX now',
          gain: 'Stops lateral movement toward the PBX immediately.',
          cost: `106 goes dark for ${pop} residents during an active barrage until the fallback is up.`,
          effects: [...done, { createTask: { title: 'Isolate 106 PBX from the municipal network now', priority: 'critical', incident: c.incident, dueIn: 5 } }],
        },
        {
          key: 'keep',
          label: 'Keep 106 online and monitor',
          gain: 'The hotline stays up, unstable, while calls are peaking.',
          cost: 'If the cause is the ransomware, the PBX can be encrypted and 106 is lost with no fallback ready.',
          effects: [...done, { createTask: { title: 'Monitor PBX sessions and report back in 15 min', priority: 'high', incident: c.incident, dueIn: 15 } }],
        },
      ],
    }
  }

  // 8: the system suspects several incidents are one campaign
  if (c.type_no === 8) {
    const hint = snap.campaignHint
    const ids = hint?.incidents?.length ? hint.incidents : [...new Set([c.a?.incident_id, c.b?.incident_id].filter(Boolean))]
    const members = ids.filter((id) => snap.incidentById[id])
    const under = (id) => [id, ...snap.incidents.filter((i) => i.parent === id).flatMap((i) => under(i.id))]
    const withChildren = [...new Set(members.flatMap(under))]
    const proof = snap.reports.filter((r) => members.includes(r.incident_id) && /credentials|phished|same lure/i.test(r.description)).at(-1)
    return {
      ...base,
      question: `Treat ${list(members)} as one coordinated campaign?`,
      evidence: [
        proof && `${hm(proof.reportedAt)} ${M.sourceLabel(proof.source)}: ${proof.description} (${proof.id})`,
        ...members.map((id) => `${id}: ${snap.incidentById[id].linkReason}`).slice(0, 2),
      ].filter(Boolean),
      options: [
        {
          key: 'merge',
          label: 'Confirm: one campaign',
          suggested: true,
          gain: 'One owner and one picture: the cyber team and the spokesperson desk work from the same facts.',
          cost: 'If the link is wrong, unrelated incidents get tied to one story.',
          effects: [
            { campaign: { ids: withChildren, name: 'Coordinated cyber and influence campaign' } },
            { createTask: { title: 'Brief all desks: one campaign, share indicators (phishing, ransomware, fake messages)', priority: 'high', incident: members.at(-1), dueIn: 15 } },
          ],
        },
        {
          key: 'separate',
          label: 'Keep them separate',
          gain: 'No change in who handles what.',
          cost: 'Each desk keeps working alone and the link stays a suggestion.',
          effects: [],
        },
      ],
    }
  }

  // 4: public guidance that contradicts an official directive
  if (c.type_no === 4) {
    const counter = incident?.tasks.find((t) => /counter-message/i.test(t.title) && t.state !== 'done')
    const crowd = snap.reports
      .filter((r) => snap.incidentById[r.incident_id]?.parent === c.incident)
      .map((r) => ({ at: r.reportedAt, n: +(r.description.match(/(\d+) people/)?.[1] ?? 0) }))
      .filter((x) => x.n)
    const exposed = snap.incidents.find((i) => i.parent === c.incident)
    return {
      ...base,
      question: 'A fake message tells residents to leave the shelters. Push the official message harder?',
      evidence: [
        c.a && `${hm(c.a.reportedAt)} ${M.sourceLabel(c.a.source)}: ${c.a.description} (${c.a.id}, debunked)`,
        c.b && `${hm(c.b.reportedAt)} ${M.sourceLabel(c.b.source)}: ${c.b.description} (${c.b.id})`,
        crowd.length > 1 && `People outside protected space grew from about ${crowd[0].n} at ${hm(crowd[0].at)} to about ${crowd.at(-1).n} at ${hm(crowd.at(-1).at)}.`,
        counter?.overdue && `${counter.id} (counter-message) is ${-counter.minutesLeft} min past its deadline.`,
      ].filter(Boolean),
      options: [
        {
          key: 'escalate',
          label: 'Use every channel now',
          suggested: true,
          gain: 'The official directive reaches people who are already outside, not only those online.',
          cost: 'Takes a field unit in Dalet off other work for a few minutes.',
          effects: [
            { createTask: { title: 'Loudspeaker announcement in Dalet: return to protected spaces, the recording is fake', priority: 'critical', incident: exposed?.id ?? c.incident, dueIn: 10 } },
            { createTask: { title: 'Publish official message on the municipal app and the 106 greeting', priority: 'high', incident: c.incident, dueIn: 10 } },
          ],
        },
        {
          key: 'continue',
          label: 'Keep the current handling',
          gain: 'No extra units are tied up.',
          cost: 'The spokesperson desk continues alone while the crowd outside keeps growing.',
          effects: [],
        },
      ],
    }
  }

  // anything else that is still open: apply the written policy, or wait
  return {
    ...base,
    question: `Conflict between reports (${c.type}). Apply the policy?`,
    evidence: [c.a, c.b].filter(Boolean).map((r) => `${hm(r.reportedAt)} ${M.sourceLabel(r.source)}: ${r.description} (${r.id})`),
    options: [
      { key: 'policy', label: 'Apply the policy', suggested: true, gain: c.policy, cost: 'None recorded.', effects: [] },
      { key: 'hold', label: 'Wait for more information', gain: 'No action on a contested report.', cost: 'The conflict stays open.', effects: [] },
    ],
  }
}

export function decisions(snap) {
  return snap.conflicts
    .filter((c) => c.state === 'open')
    .map((c) => decisionFor(c, snap))
    .sort((a, b) => (a.deadlineAt ?? Infinity) - (b.deadlineAt ?? Infinity))
}

// ---------- the standing brief ----------

export function brief(snap) {
  const items = []
  if (!snap.incidents.length) {
    return { headline: 'No incident is open yet.', items }
  }
  const top = snap.ranked.slice(0, 3)
  const critical = snap.ranked.filter((i) => i.risk.severity === 'Critical')
  const nh = nextHour(snap)
  const unowned = unownedTasks(snap)
  const unownedCritical = unowned.filter((u) => u.task.priority === 'critical')
  const waiting = decisions(snap)

  items.push({
    key: 'top',
    tone: critical.length ? 'bad' : 'warn',
    title:
      critical.length === top.length && top.length === 3
        ? 'The three critical incidents right now'
        : critical.length
          ? `${count(critical.length, 'critical incident')}. The top ${top.length} by risk`
          : `No critical incident. The top ${top.length} by risk`,
    lines: top.map((i) => `${i.id} ${i.title}, risk ${i.risk.score}${i.delta > 0 ? `, up ${i.delta} in 5 min` : ''}`),
    go: { view: 'map', incident: top[0]?.id },
  })

  if (nh.services.length || nh.infrastructure.length || nh.runningOut.length || nh.due.length || nh.ranOut.length) {
    const hit = (f) => `${assetName(f.asset)} at about ${hm(f.eta)}: it depends on ${assetName(f.via)} (${coupling(f.coupling)})`
    const also = nh.services.length ? 'Also ' : ''
    const lines = [
      ...nh.services.map(hit),
      ...[
        ...nh.infrastructure.map((f) => [f.eta, `${also}${hit(f)}`]),
        ...nh.runningOut.map((c) => [c.emptyAt, `${also}${assetName(c.asset)} runs out at about ${hm(c.emptyAt)}: ${c.basis}, per ${c.report}`]),
      ].sort((a, b) => a[0] - b[0]).map((x) => x[1]),
    ]
    for (const c of nh.ranOut) {
      lines.push(`${assetName(c.asset)} should have run out at ${hm(c.emptyAt)} going by its last reading (${c.report}), and no report confirms it. Verify.`)
    }
    for (const f of nh.due) {
      lines.push(`${assetName(f.asset)} should already be affected since ${hm(f.eta)} through ${assetName(f.via)}, and no report confirms it. Verify.`)
    }
    const n = nh.services.length
    items.push({
      key: 'forecast',
      tone: 'warn',
      title: n
        ? `${count(n, 'service')} expected to be hit in the next hour`
        : nh.infrastructure.length + nh.runningOut.length
          ? 'Infrastructure expected to be hit in the next hour'
          : 'Expected impact that nobody has confirmed',
      lines,
      go: { view: 'cascade' },
    })
  }

  const decisionTasks = snap.unowned.filter((t) => t.decision)
  if (unowned.length || decisionTasks.length) {
    const criticalCount = unownedCritical.length + decisionTasks.filter((t) => t.priority === 'critical').length
    const shown = criticalCount ? unownedCritical : unowned
    const shownDecisions = criticalCount ? decisionTasks.filter((t) => t.priority === 'critical') : decisionTasks
    const others = unowned.length + decisionTasks.length - shown.length - shownDecisions.length
    items.push({
      key: 'unowned',
      tone: criticalCount ? 'bad' : 'warn',
      title: criticalCount
        ? `${count(criticalCount, 'critical task')} with no owner`
        : `${count(unowned.length + decisionTasks.length, 'task')} with no owner`,
      lines: [
        ...shown.map(({ task, options }) => {
          const o = options[0]
          const due = task.overdue ? `${-task.minutesLeft} min overdue` : `due ${hm(task.dueAt)}`
          return `${task.id} ${task.title} (${due})${o ? `. Suggested: ${teamName(o.team)}` : ''}`
        }),
        ...shownDecisions.map((t) => `${t.id} ${t.title} (due ${hm(t.dueAt)}). Yours to decide.`),
        ...(others ? [`${count(others, 'more task')} of lower priority ${others === 1 ? 'has' : 'have'} no owner either.`] : []),
      ],
      go: { view: 'tasks' },
    })
  }

  if (waiting.length) {
    items.push({
      key: 'decisions',
      tone: 'warn',
      title: `${count(waiting.length, 'decision')} waiting for the commander`,
      lines: waiting.map((d) => `${d.id} ${d.question}${d.deadlineAt ? ` ${d.overdue ? `Deadline ${hm(d.deadlineAt)} has passed.` : `Decide by ${hm(d.deadlineAt)}.`}` : ''}`),
      go: { view: 'assistant-decisions' },
    })
  }

  const ch = chains(snap)
  if (ch.length || snap.campaignHint || snap.campaign) {
    const lines = ch.map(({ root, members }) => `${chainText(snap, root)}. ${members[0].title.replace(/ \(.*\)$/, '')} led to ${list([...new Set(members.slice(1).map((m) => M.categoryLabel(m.category).toLowerCase()))])} incidents.`)
    if (snap.campaign) lines.push(`Confirmed campaign: ${list(snap.campaign.ids)}.`)
    else if (snap.campaignHint) lines.push(`Suspected single campaign: ${list(snap.campaignHint.incidents)} (same lure, timed to the barrage).`)
    items.push({ key: 'links', tone: 'info', title: 'The incidents are linked', lines, go: { view: 'cascade' } })
  }

  const overdue = snap.openTasks.filter((t) => t.overdue && t.state !== 'unassigned')
  if (overdue.length) {
    items.push({
      key: 'overdue',
      tone: 'warn',
      title: `${count(overdue.length, 'assigned task')} past the deadline`,
      lines: overdue
        .sort((a, b) => a.dueAt - b.dueAt)
        .slice(0, 4)
        .map((t) => `${t.id} ${t.title}: ${teamName(t.owner)}, ${-t.minutesLeft} min late`),
      go: { view: 'tasks' },
    })
  }

  const k = snap.kpi
  return {
    headline: `${k.reports} ${k.reports === 1 ? 'report' : 'reports'} from ${k.sources} ${k.sources === 1 ? 'source' : 'sources'}, fused into ${k.open} open ${k.open === 1 ? 'incident' : 'incidents'}. ${k.assetsUp} of ${k.assets} tracked assets are operating.`,
    items,
  }
}

// ---------- questions the commander can ask ----------

export const SUGGESTED = [
  'Are the incidents linked?',
  'What is the most severe incident?',
  'Which service must keep running?',
  'What resources are available?',
  'Who handles what?',
  'What happens in half an hour?',
  'What needs my decision?',
]

const explainRisk = (i) => {
  const r = i.risk
  const lines = [
    `Direct impact D = ${r.D.toFixed(2)}${r.primary ? ` (${assetName(r.primary)}: criticality ${M.assetById[r.primary].criticality}/5, serves ${people(M.assetById[r.primary].population_served)}, resilience ${M.assetById[r.primary].resilience})` : ''}`,
    `Cascade K = ${r.K.toFixed(2)}${r.cascade.length ? ` (${list(r.cascade.slice(0, 4).map((c) => assetName(c.asset)))}${r.cascade.length > 4 ? ` and ${r.cascade.length - 4} more` : ''} depend on it)` : ' (nothing depends on it)'}`,
    `Urgency U = ${r.U}, confidence ${r.conf} from ${count(i.reports.length, 'report').toLowerCase()}`,
    `Base = 100 x ${r.conf} x (0.5 x ${r.D.toFixed(2)} + 0.3 x ${Math.min(r.K, 1).toFixed(2)} + 0.2 x ${r.U}) = ${r.base.toFixed(1)}`,
  ]
  if (r.floor) lines.push(`Floor ${r.floor.value}: ${r.floor.reason}`)
  return lines
}

// words (or "word number" pairs) that point at exactly one asset, e.g. "soroka", "reservoir", "substation 7"
const NAME_KEYS = (() => {
  const words = (name) => name.toLowerCase().replace(/[(),&]/g, ' ').split(/\s+/).filter(Boolean)
  const keysOf = (name) => {
    const w = words(name)
    return [...w.filter((x) => x.length > 3), ...w.slice(0, -1).map((x, i) => `${x} ${w[i + 1]}`).filter((x) => /\d/.test(x))]
  }
  const seen = {}
  for (const a of M.assets) for (const k of new Set(keysOf(a.name))) seen[k] = (seen[k] ?? 0) + 1
  return Object.fromEntries(M.assets.map((a) => [a.id, [...new Set(keysOf(a.name))].filter((k) => seen[k] === 1)]))
})()

// does this task talk about this asset? ("Isolate water SCADA ..." and the SCADA server)
const NAME_HINT = (asset, task) => {
  const t = task.title.toLowerCase()
  return NAME_KEYS[asset.id].some((k) => t.includes(k)) || /\b(106|pbx)\b/i.test(t) === /106/.test(asset.name) && /\b(106|pbx)\b/i.test(t)
}

function entityAnswer(snap, q) {
  const inc = q.match(/inc-?\s?(\d+)/i)
  if (inc) {
    const i = snap.incidentById[`INC-${inc[1].padStart(2, '0')}`]
    if (!i) return { title: 'Not open yet', lines: [`INC-${inc[1].padStart(2, '0')} has not been opened at ${hm(snap.now)}.`] }
    const open = i.tasks.filter((t) => t.state !== 'done')
    return {
      title: `${i.id} ${i.title}`,
      lead: `${i.risk.severity}, risk ${i.risk.score}. Opened ${hm(i.openedAt)}, ${i.status}. ${i.linkReason}`,
      lines: [
        ...explainRisk(i),
        open.length ? `Open tasks: ${list(open.map((t) => `${t.id} (${t.owner ? teamName(t.owner) : 'no owner'})`))}` : 'No open tasks.',
      ],
      go: { incident: i.id },
    }
  }
  const tsk = q.match(/tsk-?\s?(\d+)/i)
  if (tsk) {
    const t = snap.tasks.find((x) => x.id === `TSK-${tsk[1].padStart(2, '0')}`)
    if (!t) return null
    const o = snap.suggest(t)[0]
    return {
      title: `${t.id} ${t.title}`,
      lead: `${t.priority} priority, ${t.state.replace('_', ' ')}${t.owner ? `, owner ${teamName(t.owner)}` : ''}. ${t.overdue ? `${-t.minutesLeft} min overdue` : `Due ${hm(t.dueAt)}`}.`,
      lines: t.state === 'unassigned' && o ? [`Suggested owner: ${teamName(o.team)} (${o.matched.join(', ')}; ${o.state}).`] : [],
      go: { incident: t.incident_id },
    }
  }
  const asset = snap.assets.find((a) => q.includes(a.id.toLowerCase()) || NAME_KEYS[a.id].some((k) => q.includes(k)))
  if (asset) {
    const up = M.upstreamOf(asset.id)
    const down = M.dependentsOf(asset.id)
    return {
      title: asset.name,
      lead: `${STATUS[asset.status].label}${asset.state ? ` since ${hm(asset.state.since)}: ${asset.state.note} (${asset.state.report})` : ', no report says otherwise'}. Serves ${people(asset.population_served)}.`,
      lines: [
        asset.forecast && `Expected impact ${asset.forecast.state === 'due' ? 'since' : 'at about'} ${hm(asset.forecast.eta)} through ${assetName(asset.forecast.via)}.`,
        asset.clock && `${asset.clock.kind} runs out at about ${hm(asset.clock.emptyAt)} (${asset.clock.basis}).`,
        asset.rumor && `A false claim about it was debunked (${asset.rumor}).`,
        up.length && `Depends on: ${list(up.map((d) => `${assetName(d.on)} (${d.tti} min)`))}.`,
        down.length && `Feeds: ${list(down.map((d) => `${assetName(d.asset)} (${d.tti} min)`))}.`,
      ].filter(Boolean),
      go: { asset: asset.id },
    }
  }
  return null
}

export function answer(snap, question) {
  const q = question.toLowerCase().trim()
  if (!q) return null
  if (!snap.incidents.length) return { title: 'Nothing to report yet', lines: [`At ${hm(snap.now)} no incident is open. Move the clock forward or press play.`] }

  const wantsWhy = /\bwhy\b|explain|how .*scor/.test(q)
  if (/(inc|tsk)-?\s?\d+/.test(q)) {
    const e = entityAnswer(snap, q)
    if (e) return e
  }

  if (/link|relat|connect|chain|campaign|cascade|same (cause|event)/.test(q)) {
    const ch = chains(snap)
    const inCampaign = snap.campaign?.ids ?? snap.campaignHint?.incidents ?? []
    const rest = snap.open.filter((i) => !ch.some((c) => c.members.includes(i)) && !inCampaign.includes(i.id))
    const undecided = rest.filter((i) => i.conflicts.some((c) => c.type_no === 7 && c.state === 'open'))
    const alone = rest.filter((i) => !undecided.includes(i))
    return {
      title: ch.length ? `Yes. ${count(ch.length, 'chain')} explain most of the picture` : 'No confirmed links yet',
      lines: [
        ...ch.flatMap(({ root, members }) => [
          chainText(snap, root),
          ...members.slice(1).map((m) => `${m.id}: ${m.linkReason}`),
        ]),
        snap.campaign
          ? `Confirmed campaign: ${list(snap.campaign.ids)}.`
          : snap.campaignHint
            ? `Suspected campaign, not confirmed: ${list(snap.campaignHint.incidents)}. Confirm or reject it under decisions.`
            : null,
        ...undecided.map((i) => `Cause not settled: ${i.id}. ${i.linkReason}`),
        ...alone.map((i) => `Stands alone: ${i.id}. ${i.linkReason}`),
      ].filter(Boolean),
      go: { view: 'cascade' },
    }
  }

  if (/half an hour|30 ?min|next hour|\d+ ?min|forecast|expect|predict|will happen|coming|soon/.test(q)) {
    const m = /half an hour|30 ?min/.test(q) ? 30 : +(q.match(/(\d+) ?min/)?.[1] ?? 60)
    const nh = nextHour(snap, m)
    const lines = [
      ...[...nh.services, ...nh.infrastructure].map((f) => `${hm(f.eta)} ${assetName(f.asset)} is hit through ${assetName(f.via)} (${coupling(f.coupling)}).`),
      ...nh.runningOut.map((c) => `${hm(c.emptyAt)} ${assetName(c.asset)} runs out (${c.basis}).`),
      ...snap.openTasks.filter((t) => !t.overdue && t.dueAt <= nh.until && t.state === 'unassigned').map((t) => `${hm(t.dueAt)} ${t.id} reaches its deadline with no owner: ${t.title}.`),
      ...nh.due.map((f) => `Already due and unconfirmed: ${assetName(f.asset)} (since ${hm(f.eta)}).`),
      ...nh.ranOut.map((c) => `Already due and unconfirmed: ${assetName(c.asset)} ran out at about ${hm(c.emptyAt)} by its last reading.`),
    ].sort()
    return {
      title: `By ${hm(nh.until)}`,
      lead: lines.length ? `If nothing changes in the next ${m} min:` : `Nothing new is expected in the next ${m} min.`,
      lines,
      go: { view: 'cascade' },
    }
  }

  if (/decision|decide|approve|from me|my call|commander|sign off/.test(q)) {
    const d = decisions(snap)
    return {
      title: d.length ? `${count(d.length, 'decision')} for you` : 'Nothing is waiting for a decision',
      lines: d.map((x) => `${x.id} ${x.question} ${x.options.find((o) => o.suggested) ? `Suggested: ${x.options.find((o) => o.suggested).label}.` : ''}${x.deadlineAt ? ` ${x.overdue ? 'Deadline passed' : 'Decide by'} ${hm(x.deadlineAt)}.` : ''}`),
      go: { view: 'assistant-decisions' },
    }
  }

  if (/must|keep running|continu|essential|which service|protect/.test(q)) {
    const weight = (a) => a.criticality * Math.log10(1 + a.population_served)
    const ranked = snap.assets
      .filter((a) => a.is_service)
      .map((a) => ({ a, threat: STATUS[a.status].failed ? 3 : a.status === 'threatened' || a.forecast?.state === 'due' ? 2 : a.forecast || a.clock ? 1 : 0 }))
      .filter((x) => x.threat > 0 || x.a.rumor)
      .sort((x, y) => weight(y.a) - weight(x.a) || y.threat - x.threat)
      .slice(0, 5)
    return {
      title: 'Services to protect first',
      lead: 'Ranked by how critical the service is and how many people it serves.',
      lines: ranked.map(({ a }) => {
        const why = STATUS[a.status].failed
          ? `${STATUS[a.status].label.toLowerCase()} since ${hm(a.state.failedSince)}`
          : a.forecast?.state === 'due'
            ? `no report yet, but ${assetName(a.forecast.via)} is ${STATUS[snap.assetById[a.forecast.via].status].label.toLowerCase()} and should have reached it by ${hm(a.forecast.eta)}`
            : a.forecast
              ? `operating; expected impact at about ${hm(a.forecast.eta)} through ${assetName(a.forecast.via)}`
              : a.clock
                ? `operating; ${a.clock.kind.toLowerCase()} runs out at about ${hm(a.clock.emptyAt)}`
                : 'operating; a false claim about it was debunked'
        const open = snap.unowned.filter((t) => t.incident_id === (a.incident ?? snap.assetById[a.forecast?.via]?.incident) && NAME_HINT(a, t))
        return `${a.name} (serves ${people(a.population_served)}): ${why}.${open.length ? ` ${open[0].id} has no owner.` : ''}`
      }),
      go: { view: 'cascade' },
    }
  }

  if (/resource|available|free|spare|capacity|team/.test(q) && !/who (handles|is handling|owns)/.test(q)) {
    const free = snap.teams.filter((t) => t.state === 'available')
    const committed = snap.teams.filter((t) => t.state === 'committed')
    return {
      title: `${count(free.length, 'team')} of ${snap.teams.length} available`,
      lines: [
        ...free.map((t) => `${t.name} (${t.zone}): ${t.skills.join(', ')}${t.queued.length ? `. Queued: ${list(t.queued.map((x) => x.id))}` : ''}`),
        committed.length ? `Finished their tasks but still on scene: ${list(committed.map((t) => t.name))}.` : null,
      ].filter(Boolean),
      go: { view: 'tasks' },
    }
  }

  if (/unassigned|no owner|unowned|without (an )?owner|nobody/.test(q)) {
    const u = unownedTasks(snap)
    return {
      title: u.length ? `${count(u.length, 'task')} with no owner` : 'Every task has an owner',
      lines: u.map(({ task, options }) => `${task.id} ${task.title} (${task.priority}, ${task.overdue ? `${-task.minutesLeft} min overdue` : `due ${hm(task.dueAt)}`})${options[0] ? `. Suggested: ${teamName(options[0].team)}, ${options[0].state}` : ''}`),
      go: { view: 'tasks' },
    }
  }

  if (/who|handl|owner|assigned|responsib/.test(q)) {
    const busy = snap.teams.filter((t) => t.load > 0)
    const unowned = snap.unowned
    return {
      title: 'Who handles what',
      lines: [
        ...busy.map((t) => `${t.name}: ${list([...t.working, ...t.queued].map((x) => `${x.id} ${x.title}${x.overdue ? ' (late)' : ''}`))}`),
        unowned.length ? `Nobody: ${list(unowned.map((t) => t.id))}.` : 'Every open task has an owner.',
      ],
      go: { view: 'tasks' },
    }
  }

  if (/overdue|late|deadline|sla/.test(q)) {
    const o = snap.openTasks.filter((t) => t.overdue).sort((a, b) => a.dueAt - b.dueAt)
    return {
      title: o.length ? `${count(o.length, 'task')} past the deadline` : 'No task is late',
      lines: o.map((t) => `${t.id} ${t.title}: ${t.owner ? teamName(t.owner) : 'no owner'}, ${-t.minutesLeft} min late`),
      go: { view: 'tasks' },
    }
  }

  if (/conflict|contradict|fake|rumou?r|disinfo|false|trust|verif|debunk/.test(q)) {
    const open = snap.conflicts.filter((c) => c.state === 'open')
    const debunked = snap.reports.filter((r) => r.verification_status === 'debunked')
    return {
      title: `${count(snap.conflicts.length, 'conflict')} between reports, ${open.length} still open`,
      lines: [
        ...debunked.map((r) => `Debunked: "${r.description}" (${M.sourceLabel(r.source)}, ${r.id})`),
        ...open.map((c) => `Open: ${c.id} ${c.type}. ${c.policy}`),
      ],
      go: { view: 'reports' },
    }
  }

  if (/severe|critical|worst|top|priorit|biggest|most (serious|urgent|important)/.test(q) || wantsWhy) {
    const top = snap.ranked.slice(0, 3)
    return {
      title: `${top[0].id} ${top[0].title}`,
      lead: `Highest risk right now: ${top[0].risk.score} (${top[0].risk.severity}).${top[1] ? ` Next: ${top.slice(1).map((i) => `${i.id} at ${i.risk.score}`).join(', ')}.` : ''}`,
      lines: explainRisk(top[0]),
      go: { incident: top[0].id },
    }
  }

  const cat = Object.keys(M.CATEGORY).find((c) => q.includes(c.replace('_', ' ')) || q.includes(M.CATEGORY[c].label.toLowerCase()))
  if (cat) {
    const xs = snap.ranked.filter((i) => i.category === cat)
    return {
      title: `${M.categoryLabel(cat)}: ${count(xs.length, 'open incident').toLowerCase()}`,
      lines: xs.map((i) => `${i.id} ${i.title}, risk ${i.risk.score} (${i.risk.severity})`),
      go: xs[0] ? { incident: xs[0].id } : undefined,
    }
  }

  const e = entityAnswer(snap, q)
  if (e) return e

  if (/summary|summar|brief|status|sitrep|situation|what('s| is) (going on|happening)|overview/.test(q)) {
    const b = brief(snap)
    return { title: 'Situation', lead: b.headline, lines: b.items.map((i) => `${i.title}: ${i.lines[0]}${i.lines.length > 1 ? ` (+${i.lines.length - 1} more)` : ''}`) }
  }

  return {
    title: 'I can answer from the incident data',
    lead: 'Try one of these, or name an incident, task or asset (for example "INC-04" or "Soroka").',
    lines: SUGGESTED,
    isHelp: true,
  }
}
