/** Pure maths for the flow canvas: node sizes, line paths and automatic layout. Coordinates are canvas pixels. */

export const NODE_WIDTH = 264
const HANDLE_ROOM = 96
const RADIUS = 14
const STUB = 26
const GAP_X = 48
const GAP_Y = 84

export const widthOf = (node) => Math.max(NODE_WIDTH, (node?.handles?.length || 0) * HANDLE_ROOM)

/** Where line number `i` of `n` leaves a node of width `w`. */
export const handleX = (i, n, w) => (w * (i + 0.5)) / n

/** Straight segments through `pts`, with every corner rounded. */
function roundedPath(pts) {
  const p = pts.filter((q, i) => !i || Math.abs(q.x - pts[i - 1].x) > 0.5 || Math.abs(q.y - pts[i - 1].y) > 0.5)
  if (p.length < 2) return ''
  let d = `M${p[0].x},${p[0].y}`
  for (let i = 1; i < p.length - 1; i += 1) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]]
    const inLen = Math.hypot(b.x - a.x, b.y - a.y)
    const outLen = Math.hypot(c.x - b.x, c.y - b.y)
    const r = Math.min(RADIUS, inLen / 2, outLen / 2)
    d += ` L${b.x - ((b.x - a.x) / inLen) * r},${b.y - ((b.y - a.y) / inLen) * r}`
    d += ` Q${b.x},${b.y} ${b.x + ((c.x - b.x) / outLen) * r},${b.y + ((c.y - b.y) / outLen) * r}`
  }
  const end = p[p.length - 1]
  return `${d} L${end.x},${end.y}`
}

/**
 * Line from the bottom of one node to the top of another: down, across, down. When the target sits
 * above the source the line goes around the side. Returns the path and the point for its "+" button.
 */
export function linePath(from, to, { labelled = false, sideX } = {}) {
  const drop = labelled ? 44 : STUB
  if (to.y - from.y >= 24) {
    const midY = labelled ? Math.max(from.y + drop, from.y + (to.y - from.y) / 2) : from.y + (to.y - from.y) / 2
    const y = Math.min(midY, to.y - 12)
    return {
      d: roundedPath([from, { x: from.x, y }, { x: to.x, y }, to]),
      mid: Math.abs(from.x - to.x) < 40 ? { x: to.x, y: labelled ? Math.min(y + 14, to.y - 14) : y } : { x: (from.x + to.x) / 2, y },
    }
  }
  const side = sideX ?? Math.max(from.x, to.x) + 180
  const down = from.y + drop
  const up = to.y - STUB
  return {
    d: roundedPath([from, { x: from.x, y: down }, { x: side, y: down }, { x: side, y: up }, { x: to.x, y: up }, to]),
    mid: { x: side, y: (down + up) / 2 },
  }
}

/** Edges that point back to an earlier step (loops), found by walking from the start. */
function backEdges(ids, out) {
  const state = {}
  const back = new Set()
  const visit = (id) => {
    state[id] = 1
    for (const e of out[id] || []) {
      if (state[e.target] === 1) back.add(e.id)
      else if (!state[e.target]) visit(e.target)
    }
    state[id] = 2
  }
  ids.forEach((id) => !state[id] && visit(id))
  return back
}

/** Top-down tree layout. Returns { id: { x, y } }. `sizes` maps id -> { w, h }. */
export function layoutFlow(nodes, edges, sizes = {}) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const size = (id) => ({ w: sizes[id]?.w || widthOf(byId[id]), h: sizes[id]?.h || 96 })
  const order = (n, handle) => Math.max(0, (n.handles || []).findIndex((h) => h.id === handle))
  const out = {}
  for (const e of edges) if (byId[e.source] && byId[e.target]) (out[e.source] ||= []).push(e)
  for (const id of Object.keys(out)) out[id].sort((a, b) => order(byId[id], a.handle) - order(byId[id], b.handle))

  const ids = [...nodes].sort((a, b) => (b.kind === 'start') - (a.kind === 'start')).map((n) => n.id)
  const back = backEdges(ids, out)
  const live = edges.filter((e) => byId[e.source] && byId[e.target] && !back.has(e.id))

  // A step sits below everything that leads to it.
  const depth = Object.fromEntries(ids.map((id) => [id, 0]))
  for (let pass = 0; pass < nodes.length; pass += 1) {
    let moved = false
    for (const e of live) if (depth[e.target] < depth[e.source] + 1) { depth[e.target] = depth[e.source] + 1; moved = true }
    if (!moved) break
  }

  // Each step belongs to the first step that leads to it; that tree decides the columns.
  const parent = {}
  const kids = {}
  for (const id of ids) {
    for (const e of out[id] || []) {
      if (back.has(e.id) || parent[e.target] || depth[e.target] !== depth[id] + 1) continue
      parent[e.target] = id
      ;(kids[id] ||= []).push(e.target)
    }
  }
  const span = {}
  const spanOf = (id) => {
    const below = (kids[id] || []).map(spanOf)
    span[id] = Math.max(size(id).w, below.reduce((a, b) => a + b, 0) + GAP_X * Math.max(0, below.length - 1))
    return span[id]
  }
  const rowH = []
  ids.forEach((id) => { rowH[depth[id]] = Math.max(rowH[depth[id]] || 0, size(id).h) })
  const rowY = rowH.reduce((a, _, i) => [...a, i ? a[i - 1] + rowH[i - 1] + GAP_Y : 0], [])

  const pos = {}
  const place = (id, left) => {
    pos[id] = { x: Math.round(left + (span[id] - size(id).w) / 2), y: rowY[depth[id]] }
    const total = (kids[id] || []).reduce((a, k) => a + span[k], 0) + GAP_X * Math.max(0, (kids[id] || []).length - 1)
    let x = left + (span[id] - total) / 2
    for (const k of kids[id] || []) { place(k, x); x += span[k] + GAP_X }
  }
  let left = 0
  for (const id of ids.filter((i) => !parent[i])) { spanOf(id); place(id, left); left += span[id] + GAP_X }
  return pos
}

export function boundsOf(nodes, pos, sizes) {
  if (!nodes.length) return null
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const n of nodes) {
    const p = pos[n.id] || n
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x + (sizes[n.id]?.w || widthOf(n)))
    y1 = Math.max(y1, p.y + (sizes[n.id]?.h || 96))
  }
  return { x0, y0, x1, y1 }
}
