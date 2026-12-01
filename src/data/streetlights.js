// Street-level model for the 3D drill-down: one street in Shkhunat Dalet at the edge of the Substation 7 outage.
// The street itself is illustrative (the database has no per-light records); whether the lights are dark, and
// since when, comes from the live state of Substation 7 in the database.
// Statuses: 'ok' | 'offline' | 'flicker'

export const STREET = {
  name: 'Dalet, street by Substation 7',
  district: "Shkhunat Dalet · Be'er Sheva North",
  feeder: 'A-PWR-SS7',
  // the road runs along the X axis, the cross street along Z
  length: 84,
  roadWidth: 8,
}

// Streetlights along both sidewalks, every 7 units, skipping the intersection at x = 0
const SPACING = 7
const SIDEWALK_Z = STREET.roadWidth / 2 + 0.6

// outageSince: "10:19" when the substation feeding the west half of the street has tripped, otherwise null.
// West of the junction hangs on a tripped feeder; east of it is on a feeder that is still live.
export function buildLights(outageSince = null) {
  const lights = []
  let n = 1
  for (const side of [-1, 1]) {
    for (let x = -38.5; x <= 38.5; x += SPACING) {
      if (Math.abs(x) < 5) continue
      const id = `SL-${String(n).padStart(2, '0')}`
      const dark = outageSince && x < 0
      const edge = outageSince && x > 0 && x < 12 && side === 1 // first lamp past the junction, on the live feeder
      lights.push({
        id,
        x,
        z: side * SIDEWALK_Z,
        status: dark ? 'offline' : edge ? 'flicker' : 'ok',
        issue: dark ? 'No supply: feeder tripped at Substation 7' : edge ? 'Unstable voltage on the neighbouring feeder' : null,
        since: dark || edge ? outageSince : null,
      })
      n++
    }
  }
  return lights
}

export const LIGHTS = buildLights()
