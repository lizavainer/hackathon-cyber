// Tasks and teams: what has to be done for an incident, who can do it, and how fast they get there.

import { CONFIG, SKILL_LABEL } from './config.js'
import { MIN } from './time.js'

const R_EARTH_KM = 6371
export function distanceKm(a, b) {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.sqrt(x * x + y * y) * R_EARTH_KM
}

// minutes from a team's current position to a place; desk teams work from where they are
export function etaMin(team, from, to) {
  if (team.desk || !to) return 0
  const km = distanceKm(from, to) * CONFIG.ROAD_FACTOR
  return Math.round(CONFIG.MOBILIZE_MIN + (km / (team.speed_kmh ?? CONFIG.DEFAULT_SPEED_KMH)) * 60)
}

// Repair and alert tasks, created the moment a report arrives.
// Who repairs depends on who owns the asset: the city sends its own crew; for an external owner the
// city cannot repair, so it chases the owner and protects the people who depend on the asset.
export function tasksForIncident(world, inc) {
  const out = []
  const asset = world.assetById[inc.asset]
  if (asset) {
    if (asset.owner === 'municipal') {
      const attacked = inc.p >= 0.5 && asset.cyber
      const skill = attacked ? CONFIG.CYBER_SKILL : asset.repair_skill ?? CONFIG.REPAIR_SKILL[asset.sector] ?? 'water_repair'
      const onManual = world.inEdges[asset.id].some((e) => e.resource === 'control')
      out.push({
        type: 'repair',
        asset: asset.id,
        skill,
        title: attacked
          ? `Contain the attack and restore ${asset.name}`
          : onManual && inc.p >= 0.5
            ? `Restore ${asset.name} on manual control`
            : `Repair ${asset.name}`,
        effect: { kind: 'repair', asset: asset.id },
      })
    } else {
      out.push({
        type: 'repair',
        asset: asset.id,
        skill: 'liaison',
        external: true,
        title: `Get ${asset.owner_name} to repair ${asset.name} and confirm a time`,
      })
    }
    const reach = [...inc.reach.keys()].map((id) => world.assetById[id])
    const critical = reach.filter((a) => a.life_critical && a.id !== asset.id)
    if ((asset.population ?? 0) * inc.impact >= CONFIG.ALERT_POPULATION || critical.length) {
      out.push({
        type: 'alert',
        asset: asset.id,
        skill: 'public_alert',
        title: critical.length
          ? `Warn ${critical.length} life-saving ${critical.length === 1 ? 'consumer' : 'consumers'} and the residents served by ${asset.name}`
          : `Alert the residents served by ${asset.name}`,
        detail: critical.map((a) => a.name),
      })
    }
  }
  const directive = world.directiveById[inc.contradicts]
  if (directive) {
    out.push({ type: 'alert', asset: null, skill: 'public_alert', title: `Publish a counter-message: "${directive.text}"` })
  }
  return out
}

export function protectTask(world, consumer, resource, deadline) {
  const skill = CONFIG.PROTECT_SKILL[resource] ?? 'liaison'
  const what = { water: 'Bring water to', power: 'Bring a generator to', comms: 'Set up backup communications for' }[resource] ?? `Bridge ${resource} for`
  return {
    type: 'protect',
    asset: consumer.id,
    resource,
    skill,
    deadline,
    title: `${what} ${consumer.name}`,
    effect: { kind: 'bridge', key: `${consumer.id}|${resource}` },
  }
}

// The best team for a task right now: it must have the skill and be free; the closest one wins.
// Also reports why nobody can go, so the task can be escalated.
export function matchTeam(world, teamState, task, t) {
  const place = world.assetById[task.asset]
  const skilled = world.teams.filter((team) => team.skills.includes(task.skill))
  if (!skilled.length) return { team: null, reason: `No team has the skill "${SKILL_LABEL[task.skill] ?? task.skill}"`, noSkill: true }
  const work = CONFIG.WORK_MIN[task.skill] ?? 30
  const options = skilled
    .map((team) => {
      const st = teamState[team.id]
      const free = st.task == null
      const startAt = free ? t : st.freeAt
      const from = free ? st.loc : st.nextLoc ?? st.loc
      const eta = etaMin(team, from, place)
      return { team: team.id, free, startAt, eta, arriveAt: startAt + eta * MIN, doneAt: startAt + (eta + work) * MIN }
    })
    .sort((a, b) => a.arriveAt - b.arriveAt)
  const freeNow = options.filter((o) => o.free).sort((a, b) => a.eta - b.eta)[0] ?? null
  const best = freeNow ?? options[0]
  let reason = null
  if (!freeNow && best.startAt - t > CONFIG.ESCALATE_WAIT_MIN * MIN) {
    reason = `${skilled.length === 1 ? 'The only team' : `All ${skilled.length} teams`} with this skill ${skilled.length === 1 ? 'is' : 'are'} busy`
  }
  if (task.deadline != null && best.doneAt > task.deadline) reason = 'Cannot be finished before the deadline'
  return { team: freeNow?.team ?? null, option: freeNow, best, reason, skilled: skilled.length }
}
