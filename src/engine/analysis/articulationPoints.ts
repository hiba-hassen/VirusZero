import type { NetworkAnalysisGraph } from './graphBuilder'

/**
 * Identifies machine articulation points (cut vertices) using Tarjan's DFS algorithm
 * on the undirected `logicalAdjacency` graph.
 *
 * A machine is an articulation point if and only if removing it strictly increases the
 * number of connected components among the remaining machines. Handles disconnected
 * graphs and shared-segment networks accurately.
 */
export function findArticulationPoints(graph: NetworkAnalysisGraph): Set<string> {
  const articulationPoints = new Set<string>()
  const visited = new Set<string>()
  const discovery = new Map<string, number>()
  const low = new Map<string, number>()
  const parent = new Map<string, string | null>()
  let timer = 0

  function dfs(u: string): void {
    visited.add(u)
    timer += 1
    discovery.set(u, timer)
    low.set(u, timer)
    let childCount = 0

    const neighbors = graph.logicalAdjacency.get(u)
    if (neighbors) {
      for (const v of neighbors) {
        if (!visited.has(v)) {
          childCount += 1
          parent.set(v, u)
          dfs(v)

          low.set(u, Math.min(low.get(u)!, low.get(v)!))

          if (parent.get(u) === null && childCount > 1) {
            articulationPoints.add(u)
          } else if (parent.get(u) !== null && low.get(v)! >= discovery.get(u)!) {
            articulationPoints.add(u)
          }
        } else if (v !== parent.get(u)) {
          low.set(u, Math.min(low.get(u)!, discovery.get(v)!))
        }
      }
    }
  }

  for (const machineId of graph.machineIds) {
    if (!visited.has(machineId)) {
      parent.set(machineId, null)
      dfs(machineId)
    }
  }

  return articulationPoints
}
