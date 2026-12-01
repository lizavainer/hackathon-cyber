// Layout for the dependency graph, top to bottom: an asset sits below the deepest thing it depends on.
// Assets that nothing depends on are spread over the lower rows so that no row gets too wide.

export function graphLayout(world, maxPerRow = 4) {
  const deps = world.edges
  const linked = [...new Set(deps.flatMap((d) => [d.from, d.to]))]
  const depthOf = {}
  const depth = (id, seen = new Set()) => {
    if (depthOf[id] != null) return depthOf[id]
    if (seen.has(id)) return 0
    seen.add(id)
    const ups = deps.filter((d) => d.to === id)
    return (depthOf[id] = ups.length ? 1 + Math.max(...ups.map((d) => depth(d.from, seen))) : 0)
  }
  linked.forEach((id) => depth(id))

  const isLeaf = (id) => !deps.some((d) => d.from === id)
  const fanOut = (id) => deps.filter((d) => d.from === id).length
  const rows = []
  for (const id of linked.filter((x) => !isLeaf(x))) (rows[depthOf[id]] ??= []).push(id)
  for (const id of linked.filter(isLeaf).sort((a, b) => depthOf[a] - depthOf[b])) {
    let r = depthOf[id]
    while ((rows[r]?.length ?? 0) >= maxPerRow) r++
    ;(rows[r] ??= []).push(id)
  }

  // order each row by where its suppliers sit, to keep the lines from crossing
  const x = {}
  rows.forEach((row, r) => {
    if (r === 0) row.sort((a, b) => fanOut(b) - fanOut(a))
    else {
      const centre = (id) => {
        const ups = deps.filter((d) => d.to === id && x[d.from] != null).map((d) => x[d.from])
        return ups.length ? ups.reduce((sum, v) => sum + v, 0) / ups.length : 0.5
      }
      row.sort((a, b) => centre(a) - centre(b))
    }
    row.forEach((id, i) => (x[id] = (i + 0.5) / row.length))
  })

  return {
    rows,
    widest: Math.max(...rows.map((r) => r.length)),
    nodes: rows.flatMap((row, r) => row.map((id) => ({ id, row: r, x: x[id] }))),
    alone: world.assets.filter((a) => !linked.includes(a.id)).map((a) => a.id),
  }
}
