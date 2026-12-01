// Street-level model for the 3D drill-down: one street in Shkhunat Dalet.
// The street itself is illustrative (the data has no per-light records); whether the lights are dark,
// and since when, comes from the live state of the asset named in the data (meta.street_view_asset).
// Statuses: 'ok' | 'offline' | 'flicker'

export const STREET = {
  name: 'Dalet, street view',
  district: "Shkhunat Dalet · Be'er Sheva",
  // the road runs along the X axis, the cross street along Z
  length: 84,
  roadWidth: 8,
}

// Streetlights along both sidewalks, every 7 units, skipping the intersection at x = 0
const SPACING = 7
const SIDEWALK_Z = STREET.roadWidth / 2 + 0.6

// outageSince: "19:15" when the lighting on the west half of the street is out, otherwise null.
// West of the junction hangs on the failed cabinets; east of it is on a cabinet that still works.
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
        issue: dark ? 'Lighting cabinet is out' : edge ? 'Unstable supply on the neighbouring cabinet' : null,
        since: dark || edge ? outageSince : null,
      })
      n++
    }
  }
  return lights
}

export const LIGHTS = buildLights()
