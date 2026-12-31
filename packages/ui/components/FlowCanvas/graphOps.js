import { NODE_WIDTH, layoutFlow } from './geometry'

const ROW = 188

/**
 * Edits every flow builder needs, for any saved graph shape { nodes: [{ id, position }], edges }.
 *   keys   { source, handle, target }: names of those fields on a saved edge
 *   first  handle used when an edge does not name one
 *   outs   (node) => handle ids, in order; [] when nothing can follow
 *   make   (type, position) => a new node
 *   line   (source, handle, target) => a new edge
 *   draw   (graph) => { nodes, edges } as FlowCanvas takes them (for tidying up)
 *   ends   (node) => true when joining around it makes no sense (a start, a branch)
 * All functions return a new graph.
 */
export function createGraphOps({ keys, first, outs, make, line, draw, ends }) {
  const from = (e) => e[keys.source]
  const via = (e) => e[keys.handle] || first
  const into = (e) => e[keys.target]
  const free = (g, n) => outs(n).find((h) => !g.edges.some((e) => from(e) === n.id && via(e) === h))
  const byId = (g, id) => g.nodes.find((n) => n.id === id)

  const below = (g, id, seen = new Set()) => {
    if (seen.has(id)) return seen
    seen.add(id)
    g.edges.filter((e) => from(e) === id).forEach((e) => below(g, into(e), seen))
    return seen
  }
  const under = (node, handle) => {
    const all = outs(node)
    const { x, y } = node.position || { x: 0, y: 0 }
    return { x: x + (all.indexOf(handle) - (all.length - 1) / 2) * (NODE_WIDTH + 48), y: y + ROW }
  }
  const connect = (g, source, handle, target) => ({ ...g, edges: [...g.edges.filter((e) => !(from(e) === source && via(e) === handle)), line(source, handle, target)] })

  return {
    connect,

    tidy(g, sizes = {}) {
      const { nodes, edges } = draw(g)
      const at = layoutFlow(nodes, edges, sizes)
      return { ...g, nodes: g.nodes.map((n) => (at[n.id] ? { ...n, position: at[n.id] } : n)) }
    },

    /** True when saved places would put cards on top of each other. */
    crowded(g) {
      const p = g.nodes.map((n) => n.position)
      return p.some((a) => !a) || p.some((a, i) => p.some((b, j) => j > i && Math.abs(a.x - b.x) < NODE_WIDTH && Math.abs(a.y - b.y) < 150))
    },

    /** at: { edgeId } to go between two steps, { source, handle } to follow one, null to continue the path. */
    add(g, type, at, point, selectedId) {
      const edge = at?.edgeId ? g.edges.find((e) => e.id === at.edgeId) : null
      if (edge) {
        const node = make(type, { ...byId(g, into(edge)).position })
        const push = below(g, into(edge))
        push.delete(from(edge)) // a loop back up must not drag the step above it down
        const kept = g.edges.filter((e) => e !== edge)
        const next = outs(node)[0]
        return {
          id: node.id,
          graph: {
            nodes: [...g.nodes.map((n) => (push.has(n.id) ? { ...n, position: { x: n.position.x, y: n.position.y + ROW } } : n)), node],
            edges: [...kept, line(from(edge), via(edge), node.id), ...(next ? [line(node.id, next, into(edge))] : [])],
          },
        }
      }
      let link = at?.source ? at : null
      if (!link && !point) {
        const picked = byId(g, selectedId)
        const open = picked && free(g, picked) ? picked : [...g.nodes].reverse().find((n) => free(g, n))
        link = open ? { source: open.id, handle: free(g, open) } : null
      }
      const source = link && byId(g, link.source)
      const lowest = Math.max(0, ...g.nodes.map((n) => n.position?.y || 0))
      const spot = point && !at?.source ? { x: point.x - NODE_WIDTH / 2, y: point.y } : source ? under(source, link.handle) : { x: 0, y: lowest + ROW }
      const node = make(type, spot)
      const next = { ...g, nodes: [...g.nodes, node] }
      return { id: node.id, graph: source ? connect(next, source.id, link.handle, node.id) : next }
    },

    /** Removes a step and joins what was above it to what was below, so the path stays whole. */
    remove(g, id) {
      const node = byId(g, id)
      const next = g.edges.find((e) => from(e) === id)
      const kept = g.edges.filter((e) => from(e) !== id && into(e) !== id)
      const bridge = node && !ends(node) && next && into(next) !== id ? g.edges.filter((e) => into(e) === id).map((e) => line(from(e), via(e), into(next))) : []
      return { ...g, nodes: g.nodes.filter((n) => n.id !== id), edges: [...kept, ...bridge] }
    },
  }
}
