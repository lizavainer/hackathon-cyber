// The only place the app reads its input. Team 3 consumes two files:
//   team1-city.json     assets, dependencies, reserves, teams, directives      (from Team 1)
//   team2-reports.json  every report with its attack-or-fault score history     (from Team 2)
// To switch to the real data, replace the two JSON files (see DATA-CONTRACT.md). If the real
// files use different field names, map them here and leave the engine alone.

import city from './team1-city.json'
import classified from './team2-reports.json'

export { city }
export const reports = classified.reports
export const standin = Boolean(city.meta?.standin || classified.meta?.standin)
