// Mock data for the street view. Replace with live data from your backend / SOC feed.
// Statuses: 'ok' | 'offline' | 'flicker'

export const STREET = {
  name: 'Herzl St.',
  district: 'Sector 3 · Downtown',
  // the road runs along the X axis, the cross street along Z
  length: 84,
  roadWidth: 8,
}

// Known issues, keyed by light ID. Anything not listed here is 'ok'.
export const ISSUES = {
  'SL-04': { status: 'offline', issue: 'No power on circuit C-2', since: '10:22' },
  'SL-05': { status: 'offline', issue: 'No power on circuit C-2', since: '10:22' },
  'SL-06': { status: 'offline', issue: 'No power on circuit C-2', since: '10:23' },
  'SL-15': { status: 'flicker', issue: 'Unstable voltage', since: '10:31' },
}

// The incident these faults roll up into. This is what the command center cares about.
export const INCIDENT = {
  id: 'INC-2041',
  title: 'Street lighting outage, circuit C-2',
  severity: 'HIGH',
  riskScore: 78,
  opened: '10:22',
  linked: [
    { time: '10:20', source: 'SOC', text: 'Malware alert on lighting controller LC-2' },
    { time: '10:24', source: '106 hotline', text: '3 reports of a dark intersection on Herzl St.' },
  ],
  actions: [
    'Isolate controller LC-2 from the network (cyber team)',
    'Dispatch an electrical crew to circuit C-2',
    'Send a police patrol to the dark intersection until power is back',
  ],
}

// Streetlights along both sidewalks, every 7 units, skipping the intersection at x = 0
const SPACING = 7
const SIDEWALK_Z = STREET.roadWidth / 2 + 0.6

function buildLights() {
  const lights = []
  let n = 1
  for (const side of [-1, 1]) {
    for (let x = -38.5; x <= 38.5; x += SPACING) {
      if (Math.abs(x) < 5) continue
      const id = `SL-${String(n).padStart(2, '0')}`
      const issue = ISSUES[id]
      lights.push({
        id,
        x,
        z: side * SIDEWALK_Z,
        status: issue?.status ?? 'ok',
        issue: issue?.issue ?? null,
        since: issue?.since ?? null,
      })
      n++
    }
  }
  return lights
}

export const LIGHTS = buildLights()
