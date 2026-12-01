// The commander's assistant: reads the snapshot and says in plain sentences what matters now.
// Rule-based and offline. It advises; the commander decides.

import { hm, MIN } from './time.js'
import { duration } from './simulate.js'
import { CONFIG, SKILL_LABEL } from './config.js'

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
export const count = (n, one, many = one + 's') => `${WORDS[n] ?? n} ${n === 1 ? one : many}`
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const pct = (p) => `${Math.round(p * 100)}%`

const teamName = (snap, id) => snap.teamById[id]?.name ?? id
const assetName = (snap, id) => snap.assetById[id]?.name ?? id

export function clockLine(snap, c) {
  const a = snap.assetById[c.asset]
  const left = c.empty ? `${c.resource} reserve is empty` : `${duration(c.minutesLeft)} of ${c.resource} left (${c.label} runs out at about ${hm(c.emptyAt)})`
  const t = c.task
  const cover = t && t.state !== 'waiting'
    ? `${t.id} ${t.state === 'done' ? 'done' : `under way, ready ${hm(t.doneAt)}`}`
    : t
      ? `${t.id} is waiting for a team`
      : c.covered
        ? 'the repair under way should restore supply first'
        : 'nothing is on the way'
  return `${a.name}: ${left}. ${cover[0].toUpperCase() + cover.slice(1)}.`
}

export function explainRisk(snap, i) {
  const r = i.risk
  const lines = [
    `Direct impact D = ${r.D.toFixed(2)}${i.asset ? ` (${assetName(snap, i.asset)})` : ' (no asset is named)'}`,
    `Cascade K = ${r.K.toFixed(2)}${r.cascade.filter((c) => c.weight > 0.005).length ? `: ${list(r.cascade.filter((c) => c.weight > 0.005).slice(0, 4).map((c) => assetName(snap, c.asset)))}` : ': nothing downstream is hit within the forecast'}`,
    `Urgency U = ${r.U}, confidence ${r.conf}`,
    `100 x ${r.conf} x (0.5 x ${r.D.toFixed(2)} + 0.3 x ${Math.min(r.K, 1).toFixed(2)} + 0.2 x ${r.U}) = ${r.base.toFixed(1)}`,
  ]
  if (r.floor) lines.push(floorText(snap, r.floor))
  return lines
}

export function floorText(snap, floor) {
  if (floor.kind === 'life') {
    const c = snap.clocks.find((x) => x.asset === floor.asset && x.resource === floor.resource)
    return `Raised to ${floor.value}: ${assetName(snap, floor.asset)}, a life-saving consumer, is on its ${floor.resource} reserve${c && !c.empty ? ` (${duration(c.minutesLeft)} left)` : ''}`
  }
  return `Raised to ${floor.value}: the report contradicts official directive ${floor.directive}`
}

export function brief(snap) {
  const items = []
  const k = snap.kpi
  if (!snap.incidents.length) return { headline: 'No report has arrived yet.', items }

  const top = snap.ranked.slice(0, 3)
  const critical = snap.ranked.filter((i) => i.risk.severity === 'Critical')
  if (top.length) {
    items.push({
      key: 'top',
      tone: critical.length ? 'bad' : 'warn',
      title: critical.length ? `${count(critical.length, 'critical incident')} right now` : `No critical incident. The top ${top.length} by risk`,
      lines: (critical.length ? critical : top).slice(0, 4).map((i) => `${i.id} ${i.title}: R ${i.risk.score}, ${i.label} (${pct(i.p)})`),
      go: { view: 'map', incident: top[0].id },
    })
  }

  const life = snap.clocks.filter((c) => c.life)
  if (life.length) {
    items.push({
      key: 'reserve',
      tone: life.some((c) => !c.covered || c.empty) ? 'bad' : 'warn',
      title: `${count(new Set(life.map((c) => c.asset)).size, 'life-saving consumer')} living on reserve`,
      lines: life.map((c) => clockLine(snap, c)),
      go: { view: 'cascade' },
    })
  }

  const soon = snap.coming.filter((e) => e.at <= snap.at + 60 * MIN && ['forecast_down', 'forecast_hit', 'forecast_empty'].includes(e.kind))
  if (soon.length) {
    items.push({
      key: 'next',
      tone: 'warn',
      title: 'Expected in the next hour if nothing more is done',
      lines: soon.slice(0, 5).map((e) => `${hm(e.at)} ${e.text}`),
      go: { view: 'cascade' },
    })
  }

  if (snap.escalations.length) {
    items.push({
      key: 'escalate',
      tone: 'bad',
      title: `${count(snap.escalations.length, 'task')} to escalate`,
      lines: snap.escalations.map((t) => `${t.id} ${t.title}: ${t.escalate}${t.earliest && !t.noSkill ? ` (first team free at ${hm(t.earliest.startAt)})` : ''}`),
      go: { view: 'tasks' },
    })
  }

  const ready = snap.waiting.filter((t) => t.proposal)
  if (ready.length) {
    items.push({
      key: 'round',
      tone: 'info',
      title: `Dispatch round at ${hm(snap.cycle.next)}: ${count(ready.length, 'team').toLowerCase()} will be sent`,
      lines: ready.map((t) => `${t.id} ${t.title}: ${teamName(snap, t.proposal.team)}${t.proposal.eta ? `, ${t.proposal.eta} min away` : ''}`),
      go: { view: 'tasks' },
    })
  }

  const faults = snap.incidents.filter((i) => i.label === 'fault')
  const attacks = snap.incidents.filter((i) => i.label === 'attack')
  if (attacks.length || faults.length) {
    const unclear = snap.incidents.filter((i) => i.label === 'unclear')
    items.push({
      key: 'kind',
      tone: 'info',
      title: `${count(attacks.length, 'attack')}, ${count(faults.length, 'ordinary fault').toLowerCase()}${unclear.length ? `, ${unclear.length} unclear` : ''}`,
      lines: [
        ...faults.map((i) => `${i.id} ${i.title}: ${pct(i.p)} attack, R ${i.risk?.score ?? '-'}. Handled as routine.`),
        ...unclear.map((i) => `${i.id} ${i.title}: ${pct(i.p)} attack. Not settled yet.`),
      ].slice(0, 4),
      go: { view: 'reports' },
    })
  }

  return {
    headline: `${k.reports} ${k.reports === 1 ? 'report' : 'reports'} so far, ${k.open} open. ${k.assetsUp} of ${k.assets} assets are working. ${k.teamsFree} of ${k.teams} teams are free.`,
    items,
  }
}

export const SUGGESTED = [
  'What is the most severe incident?',
  'Who is running out of what?',
  'What happens in the next hour?',
  'Who is handling what?',
  'What needs escalation?',
  'Which reports are attacks?',
  'Which teams are free?',
]

export function answer(snap, question) {
  const q = question.toLowerCase().trim()
  if (!q) return null
  if (!snap.incidents.length) return { title: 'Nothing to report yet', lines: [`At ${hm(snap.at)} no report has arrived. Press play or drag the clock forward.`] }

  const rid = q.match(/\br-?\s?(\d+)\b/)
  if (rid) {
    const i = snap.incidentById[`R-${rid[1].padStart(2, '0')}`]
    if (i) {
      return {
        title: `${i.id} ${i.title}`,
        lead: `${i.risk.severity}, R ${i.risk.score}. Classified as ${i.label} (${pct(i.p)} attack). ${i.status === 'resolved' ? `Resolved ${hm(i.resolvedAt)}.` : `Open since ${hm(i.openedAt)}.`}`,
        lines: [...explainRisk(snap, i), ...i.tasks.map((t) => `${t.id} ${t.title}: ${t.team ? `${teamName(snap, t.team)}, ${t.state.replace('_', ' ')}` : t.escalate ?? 'waiting for the next round'}`)],
        go: { incident: i.id },
      }
    }
  }

  if (/running out|reserve|how long|water left|fuel|battery|clock|nursing|dialysis/.test(q)) {
    const cs = snap.clocks
    return {
      title: cs.length ? `${count(cs.length, 'reserve')} being used` : 'Nobody is on reserve',
      lines: cs.flatMap((c) => [clockLine(snap, c), `How it is computed: ${c.chain.map((s) => s.text + (s.until ? `, until ${hm(s.until)}` : '')).join(' → ')}`]),
      go: { view: 'cascade' },
    }
  }

  if (/next hour|half an hour|\d+ ?min|forecast|expect|will happen|coming|soon/.test(q)) {
    const m = /half an hour/.test(q) ? 30 : +(q.match(/(\d+) ?min/)?.[1] ?? 60)
    const es = snap.coming.filter((e) => e.at <= snap.at + m * MIN)
    return {
      title: `By ${hm(snap.at + m * MIN)}`,
      lead: es.length ? 'From the cascade forecast and the teams already on their way:' : `Nothing new is expected in the next ${m} minutes.`,
      lines: es.map((e) => `${hm(e.at)} ${e.text}`),
      go: { view: 'cascade' },
    }
  }

  if (/escalat|stuck|blocked|nobody|no team/.test(q)) {
    const es = snap.escalations
    return {
      title: es.length ? `${count(es.length, 'task')} to escalate` : 'Nothing needs escalation',
      lines: es.map((t) => `${t.id} ${t.title}: ${t.escalate}. Needs ${SKILL_LABEL[t.skill] ?? t.skill}.`),
      go: { view: 'tasks' },
    }
  }

  if (/free|available|spare|resource/.test(q)) {
    const free = snap.teams.filter((t) => t.state === 'free')
    return {
      title: `${count(free.length, 'team')} of ${snap.teams.length} free`,
      lines: [
        ...free.map((t) => `${t.name}: ${t.skills.map((s) => SKILL_LABEL[s] ?? s).join(', ')}`),
        ...snap.teams.filter((t) => t.state !== 'free').map((t) => `Busy until ${hm(t.freeAt)}: ${t.name} (${t.task.id})`),
      ],
      go: { view: 'tasks' },
    }
  }

  if (/who|handl|assign|team|dispatch/.test(q)) {
    const busy = snap.teams.filter((t) => t.task)
    return {
      title: 'Who is handling what',
      lead: `Next dispatch round at ${hm(snap.cycle.next)}.`,
      lines: [
        ...busy.map((t) => `${t.name}: ${t.task.id} ${t.task.title} (${t.state === 'en_route' ? `arrives ${hm(t.task.arriveAt)}` : `on site, done ${hm(t.task.doneAt)}`})`),
        ...snap.waiting.map((t) => `Waiting: ${t.id} ${t.title}${t.proposal ? `. Next round sends ${teamName(snap, t.proposal.team)}` : t.escalate ? `. ${t.escalate}` : ''}`),
      ],
      go: { view: 'tasks' },
    }
  }

  if (/attack|fault|classif|ransom|real/.test(q)) {
    return {
      title: 'Attack or fault',
      lead: 'The score comes from the classification engine. It counts only the strongest signal of each group.',
      lines: snap.incidents.map((i) => `${i.id} ${i.title}: ${i.label}, ${pct(i.p)}. ${i.score.signals.filter((s) => s.counted).sort((a, b) => Math.abs(b.llr) - Math.abs(a.llr))[0]?.text ?? ''}`),
      go: { view: 'reports' },
    }
  }

  if (/severe|critical|worst|top|priorit|urgent|important|why/.test(q)) {
    const top = snap.ranked[0]
    if (!top) return { title: 'No open incident', lines: [] }
    return {
      title: `${top.id} ${top.title}`,
      lead: `Highest risk right now: R ${top.risk.score} (${top.risk.severity}).${snap.ranked[1] ? ` Next: ${snap.ranked.slice(1, 3).map((i) => `${i.id} at ${i.risk.score}`).join(', ')}.` : ''}`,
      lines: explainRisk(snap, top),
      go: { incident: top.id },
    }
  }

  const asset = snap.assets.find((a) => q.includes(a.id.toLowerCase()) || a.name.toLowerCase().split(/[ ,()]+/).some((w) => w.length > 5 && q.includes(w)))
  if (asset) {
    return {
      title: asset.name,
      lead: `${asset.status === 'ok' ? 'Working' : asset.status.replace('_', ' ')}, ${Math.round(asset.q * 100)}% out of service. Owner: ${asset.owner_name}.`,
      lines: [
        ...asset.buffers.map((b) => `${b.label}: ${Math.round(b.left)} ${b.unit} of ${b.stock}, ${b.draining ? `in use, runs out at about ${hm(b.emptyAt)}` : b.bridgedAt ? 'covered by a team' : 'not in use'}`),
        asset.downAt ? `Expected down at about ${hm(asset.downAt)} if nothing more is done.` : null,
        asset.upAt ? `Expected back at about ${hm(asset.upAt)} with the plan in motion.` : null,
      ].filter(Boolean),
      go: { asset: asset.id },
    }
  }

  return { title: 'I can answer from the live picture', lead: 'Try one of these, or name a report or an asset (for example "R-04" or "reservoir").', lines: SUGGESTED, isHelp: true }
}

export const HORIZON_HOURS = CONFIG.HORIZON_MIN / 60
