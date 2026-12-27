import type { NetworkAnalysisGraph } from './graphBuilder'

export interface DegreeMetrics {
  degree: number
  normalizedDegree: number
}

/**
 * Computes direct physical degree and normalized degree for every machine.
 *
 * Uses `physicalAdjacency` so a connection to a shared `NetworkSegment` counts as a
 * single physical link rather than one link per peer on that segment.
 *
 * Normalization:
 *   `normalizedDegree(v) = degree(v) / (|M| + |S| - 1)`  when `|M| + |S| > 1`, else `0`.
 * When `|S| === 0`, this reduces to the standard `degree(v) / (|M| - 1)`.
 */
export function calculateDegrees(
  graph: NetworkAnalysisGraph,
): Map<string, DegreeMetrics> {
  const totalEntities = graph.machineIds.length + graph.segmentIds.length
  const maxPossibleDegree = totalEntities > 1 ? totalEntities - 1 : 0
  const result = new Map<string, DegreeMetrics>()

  for (const machineId of graph.machineIds) {
    const degree = graph.physicalAdjacency.get(machineId)?.size ?? 0
    const normalizedDegree = maxPossibleDegree > 0 ? degree / maxPossibleDegree : 0
    result.set(machineId, { degree, normalizedDegree })
  }

  return result
}

/**
 * Computes normalized betweenness centrality for every machine using Brandes' algorithm
 * on the unweighted, undirected `logicalAdjacency` graph.
 *
 * Normalization (Freeman normalization for undirected graphs):
 *   `betweenness(v) = cb[v] / ((n - 1) * (n - 2) / 2)`  when `n >= 3`, else `0`,
 * where `cb[v]` already divides ordered `(s, t)` pair accumulations by 2.
 * Unreachable pairs contribute 0, so disconnected graphs yield finite values in `[0, 1]`.
 */
export function calculateBetweenness(
  graph: NetworkAnalysisGraph,
): Map<string, number> {
  const nodes = graph.machineIds
  const n = nodes.length
  const cb = new Map<string, number>()

  for (const node of nodes) {
    cb.set(node, 0)
  }

  if (n < 3) {
    return cb
  }

  for (const source of nodes) {
    const stack: string[] = []
    const predecessors = new Map<string, string[]>()
    const sigma = new Map<string, number>()
    const distance = new Map<string, number>()

    for (const node of nodes) {
      predecessors.set(node, [])
      sigma.set(node, 0)
      distance.set(node, -1)
    }

    sigma.set(source, 1)
    distance.set(source, 0)
    const queue: string[] = [source]

    // BFS shortest-path discovery from `source`
    while (queue.length > 0) {
      const v = queue.shift()!
      stack.push(v)
      const distV = distance.get(v)!
      const sigmaV = sigma.get(v)!
      const neighbors = graph.logicalAdjacency.get(v)
      if (!neighbors) continue

      for (const w of neighbors) {
        if (distance.get(w) === -1) {
          queue.push(w)
          distance.set(w, distV + 1)
        }
        if (distance.get(w) === distV + 1) {
          sigma.set(w, sigma.get(w)! + sigmaV)
          predecessors.get(w)!.push(v)
        }
      }
    }

    // Back-propagation of pair dependencies
    const dependency = new Map<string, number>()
    for (const node of nodes) {
      dependency.set(node, 0)
    }

    while (stack.length > 0) {
      const w = stack.pop()!
      const sigmaW = sigma.get(w)!
      const depW = dependency.get(w)!
      for (const v of predecessors.get(w)!) {
        const contribution = (sigma.get(v)! / sigmaW) * (1 + depW)
        dependency.set(v, dependency.get(v)! + contribution)
      }
      if (w !== source) {
        cb.set(w, cb.get(w)! + depW)
      }
    }
  }

  // Divide by 2 for undirected graphs, then by maximum possible pairs (n - 1)(n - 2) / 2.
  const normFactor = ((n - 1) * (n - 2)) / 2
  const normalized = new Map<string, number>()
  for (const node of nodes) {
    normalized.set(node, cb.get(node)! / 2 / normFactor)
  }

  return normalized
}

/**
 * Computes normalized harmonic closeness centrality for every machine on the
 * unweighted, undirected `logicalAdjacency` graph.
 *
 * Formula (suitable for both connected and disconnected graphs):
 *   `H(v) = (1 / (n - 1)) * sum_{u != v, d(v, u) < infinity} (1 / d(v, u))`
 * when `n > 1`, else `0`. Unreachable machines contribute 0, guaranteeing finite
 * results in `[0, 1]` without `NaN` or `Infinity`.
 */
export function calculateHarmonicCloseness(
  graph: NetworkAnalysisGraph,
): Map<string, number> {
  const nodes = graph.machineIds
  const n = nodes.length
  const closeness = new Map<string, number>()

  if (n <= 1) {
    for (const node of nodes) {
      closeness.set(node, 0)
    }
    return closeness
  }

  const denominator = n - 1

  for (const source of nodes) {
    const distance = new Map<string, number>()
    distance.set(source, 0)
    const queue: string[] = [source]
    let reciprocalSum = 0

    while (queue.length > 0) {
      const current = queue.shift()!
      const nextDist = distance.get(current)! + 1
      const neighbors = graph.logicalAdjacency.get(current)
      if (!neighbors) continue

      for (const neighbor of neighbors) {
        if (!distance.has(neighbor)) {
          distance.set(neighbor, nextDist)
          reciprocalSum += 1 / nextDist
          queue.push(neighbor)
        }
      }
    }

    closeness.set(source, reciprocalSum / denominator)
  }

  return closeness
}
