// Dependency graph helpers: how far a failure travels, and a fixed layout for drawing the graph.

import { assets, deps, dependentsOf } from './model.js'

// "What if this asset fails now?" Follows the dependency edges downstream and returns, for every asset
// that would be reached, the shortest time to impact and the path it took.
export function whatIf(sourceId) {
  const best = { [sourceId]: { minutes: 0, path: [sourceId], coupling: 1 } }
  const queue = [sourceId]
  while (queue.length) {
    queue.sort((a, b) => best[a].minutes - best[b].minutes)
    const id = queue.shift()
    for (const d of dependentsOf(id)) {
      const minutes = best[id].minutes + d.tti
      if (!best[d.asset] || minutes < best[d.asset].minutes) {
        best[d.asset] = { minutes, path: [...best[id].path, d.asset], coupling: Math.min(best[id].coupling, d.coupling) }
        queue.push(d.asset)
      }
    }
  }
  return Object.entries(best)
    .filter(([id]) => id !== sourceId)
    .map(([asset, v]) => ({ asset, ...v }))
    .sort((a, b) => a.minutes - b.minutes)
}

// Layered layout, top to bottom: an asset sits below the deepest thing it depends on.
// Assets that nothing depends on are spread over the lower rows so that no row gets too wide.
export function graphLayout(maxPerRow = 4) {
  const linked = [...new Set(deps.flatMap((d) => [d.on, d.asset]))]
  const depthOf = {}
  const depth = (id, seen = new Set()) => {
    if (depthOf[id] != null) return depthOf[id]
    if (seen.has(id)) return 0
    seen.add(id)
    const ups = deps.filter((d) => d.asset === id)
    return (depthOf[id] = ups.length ? 1 + Math.max(...ups.map((d) => depth(d.on, seen))) : 0)
  }
  linked.forEach((id) => depth(id))

  const isLeaf = (id) => !deps.some((d) => d.on === id)
  const soonest = (id) => Math.min(...deps.filter((d) => d.asset === id).map((d) => d.tti))
  const reach = (id) => whatIf(id).length
  const rows = []
  for (const id of linked.filter((x) => !isLeaf(x))) (rows[depthOf[id]] ??= []).push(id)
  const lastRow = Math.max(...Object.values(depthOf))
  for (const id of linked.filter(isLeaf).sort((a, b) => depthOf[a] - depthOf[b] || soonest(a) - soonest(b))) {
    let r = depthOf[id]
    while (r < lastRow && (rows[r]?.length ?? 0) >= maxPerRow) r++
    ;(rows[r] ??= []).push(id)
  }

  // order each row by where its upstream assets sit, to keep the lines from crossing
  const x = {}
  rows.forEach((row, r) => {
    if (r === 0) row.sort((a, b) => reach(b) - reach(a))
    else {
      const centre = (id) => {
        const ups = deps.filter((d) => d.asset === id).map((d) => x[d.on])
        return ups.reduce((sum, v) => sum + v, 0) / ups.length
      }
      row.sort((a, b) => centre(a) - centre(b))
    }
    row.forEach((id, i) => (x[id] = (i + 0.5) / row.length))
  })

  return {
    rows,
    widest: Math.max(...rows.map((r) => r.length)),
    nodes: rows.flatMap((row, r) => row.map((id) => ({ id, row: r, x: x[id] }))),
    alone: assets.filter((a) => !linked.includes(a.id)).map((a) => a.id),
  }
}
