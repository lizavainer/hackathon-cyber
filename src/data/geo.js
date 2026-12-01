// A schematic base map of Be'er Sheva for the command picture.
// Neighbourhoods and roads are drawn roughly where they are, to give the commander orientation.
// They are NOT survey data. Asset and report positions come from the database coordinates.

export const ORIGIN = { lat: 31.2555, lng: 34.789 }
const M_PER_LAT = 110_540
const M_PER_LNG = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180)

// lat/lng -> metres east (x) and north (y) of the origin
export const toXY = (lat, lng) => [(lng - ORIGIN.lng) * M_PER_LNG, (lat - ORIGIN.lat) * M_PER_LAT]

// name, centre, radius in metres, how built-up it is, and which substation feeds it when the reports say so
export const NEIGHBOURHOODS = [
  { name: 'Dalet', lat: 31.2642, lng: 34.7925, r: 430, density: 1, fedBy: 'A-PWR-SS7' },
  { name: 'Bet', lat: 31.258, lng: 34.784, r: 400, density: 1, fedBy: 'A-PWR-SS7' },
  { name: 'Gimel', lat: 31.2545, lng: 34.8068, r: 380, density: 0.9 },
  { name: 'Ramot', lat: 31.2728, lng: 34.8078, r: 520, density: 0.8 },
  { name: 'Vav', lat: 31.269, lng: 34.781, r: 420, density: 0.8 },
  { name: 'Aleph', lat: 31.2497, lng: 34.7862, r: 370, density: 0.9 },
  { name: 'Hei', lat: 31.2532, lng: 34.7745, r: 380, density: 0.8 },
  { name: 'Yud-Alef', lat: 31.2632, lng: 34.77, r: 420, density: 0.8 },
  { name: 'Tet', lat: 31.2415, lng: 34.777, r: 370, density: 0.8 },
  { name: "Neve Ze'ev", lat: 31.2462, lng: 34.7632, r: 450, density: 0.8 },
  { name: 'Old City', lat: 31.2398, lng: 34.7895, r: 360, density: 1.1 },
  { name: 'City centre', lat: 31.2468, lng: 34.7962, r: 300, density: 1.2, tall: true },
  { name: 'University', lat: 31.2622, lng: 34.8022, r: 260, density: 0.9, tall: true },
  { name: 'Neve Noy', lat: 31.2332, lng: 34.777, r: 380, density: 0.6 },
  { name: 'Nahal Ashan', lat: 31.2555, lng: 34.7525, r: 400, density: 0.6 },
  { name: 'Emek Sara', lat: 31.2335, lng: 34.8135, r: 430, density: 0.5 },
]

export const ROADS = [
  { name: 'Rager Blvd', kind: 'major', label: [31.2508, 34.7962], pts: [[31.2372, 34.7902], [31.244, 34.793], [31.25, 34.7958], [31.256, 34.7988], [31.262, 34.7996], [31.27, 34.7986], [31.281, 34.797]] },
  { name: 'Derekh Metsada', kind: 'major', label: [31.2598, 34.777], pts: [[31.2588, 34.762], [31.2596, 34.773], [31.2602, 34.784], [31.2604, 34.7925], [31.2602, 34.7996], [31.2598, 34.812]] },
  { name: 'Tuviyahu Ave', kind: 'major', label: [31.2448, 34.781], pts: [[31.2438, 34.757], [31.2445, 34.77], [31.245, 34.782], [31.2444, 34.793], [31.2434, 34.7985]] },
  { name: 'Derekh Hevron', kind: 'major', label: [31.2512, 34.8082], pts: [[31.2395, 34.794], [31.2462, 34.802], [31.2535, 34.811], [31.261, 34.82]] },
  { name: 'Route 40', kind: 'highway', label: [31.268, 34.7575], pts: [[31.224, 34.771], [31.238, 34.7585], [31.256, 34.755], [31.273, 34.7615], [31.287, 34.783]] },
  { name: 'Route 25', kind: 'highway', label: [31.2362, 34.767], pts: [[31.2335, 34.748], [31.2362, 34.772], [31.2372, 34.7902], [31.2352, 34.81], [31.2318, 34.83]] },
  { name: 'Israel Railways', kind: 'rail', label: [31.2738, 34.8118], pts: [[31.286, 34.8128], [31.272, 34.8106], [31.262, 34.8088], [31.2522, 34.8036], [31.2432, 34.7988], [31.2358, 34.7952], [31.2275, 34.8]] },
]

// operational zones used by the database (teams and reports carry a zone)
export const ZONE_LABELS = [
  { name: 'North', lat: 31.278, lng: 34.787 },
  { name: 'Centre', lat: 31.2488, lng: 34.8005 },
  { name: 'West', lat: 31.2498, lng: 34.7575 },
  { name: 'South', lat: 31.229, lng: 34.787 },
]
export const NORTH_ZONE_EDGE = 31.2548 // reports north of this line carry zone "North"

export const VIEWS = {
  city: { lat: 31.2562, lng: 34.7885, dist: 7900, az: -0.2, el: 0.96 },
  north: { lat: 31.2648, lng: 34.7965, dist: 2500, az: -0.32, el: 0.82 },
  centre: { lat: 31.2462, lng: 34.7935, dist: 2300, az: 0.25, el: 0.85 },
}
