import type { NetworkAnalysisGraph } from './graphBuilder'

export interface ConnectivityImpactMetrics {
  baselineReachablePairs: number
  /** Reachable pairs strictly among remaining machines `M \\ {v}` in the original graph. */
  remainingPairsBeforeRemoval: number
  /** Reachable pairs strictly among remaining machines `M \\ {v}` after removing `v`. */
  remainingPairsAfterRemoval: number
  /** `remainingPairsBeforeRemoval - remainingPairsAfterRemoval`. */
  connectivityImpact: number
  /** `connectivityImpact / remainingPairsBeforeRemoval`, or `0` when the denominator is `0`. */
  connectivityImpactRatio: number
}

export interface NetworkConnectivityImpactResult {
  baselineReachablePairs: number
  impacts: Map<string, ConnectivityImpactMetrics>
}

function computeComponentSizes(
  graph: NetworkAnalysisGraph,
): { baselineReachablePairs: number; machineComponentSize: Map<string, number> } {
  const visited = new Set<string>()
  const machineComponentSize = new Map<string, number>()
  let baselineReachablePairs = 0

  for (const startId of graph.machineIds) {
    if (visited.has(startId)) continue

    const componentMembers: string[] = []
    const queue: string[] = [startId]
    visited.add(startId)

    while (queue.length > 0) {
      const current = queue.shift()!
      componentMembers.push(current)
      const neighbors = graph.logicalAdjacency.get(current)
      if (!neighbors) continue

      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor)
          queue.push(neighbor)
        }
      }
    }

    const size = componentMembers.length
    baselineReachablePairs += (size * (size - 1)) / 2
    for (const memberId of componentMembers) {
      machineComponentSize.set(memberId, size)
    }
  }

  return { baselineReachablePairs, machineComponentSize }
}

/**
 * Counts unordered reachable pairs of machines in the undirected `logicalAdjacency` graph,
 * optionally excluding a single removed machine from both traversal and pair counts.
 *
 * For connected component sizes `c_1, ..., c_k`:
 *   `pairs = sum_i (c_i * (c_i - 1) / 2)`
 */
export function countReachablePairs(
  graph: NetworkAnalysisGraph,
  excludedMachineId?: string,
): number {
  const visited = new Set<string>()
  let pairs = 0

  for (const startId of graph.machineIds) {
    if (startId === excludedMachineId || visited.has(startId)) continue

    let componentSize = 0
    const queue: string[] = [startId]
    visited.add(startId)

    while (queue.length > 0) {
      const current = queue.shift()!
      componentSize += 1
      const neighbors = graph.logicalAdjacency.get(current)
      if (!neighbors) continue

      for (const neighbor of neighbors) {
        if (neighbor !== excludedMachineId && !visited.has(neighbor)) {
          visited.add(neighbor)
          queue.push(neighbor)
        }
      }
    }

    pairs += (componentSize * (componentSize - 1)) / 2
  }

  return pairs
}

/**
 * For every machine `v`, measures connectivity loss strictly among the remaining
 * machines `M \\ {v}` (so pairs directly involving `v` are excluded from both counts):
 * - `remainingPairsBeforeRemoval`: reachable pairs among `M \\ {v}` in the original graph
 *   (paths may still traverse `v`).
 * - `remainingPairsAfterRemoval`: reachable pairs among `M \\ {v}` after removing `v`
 *   and its incident connections.
 * - `connectivityImpact`: `remainingPairsBeforeRemoval - remainingPairsAfterRemoval`.
 * - `connectivityImpactRatio`: `connectivityImpact / remainingPairsBeforeRemoval`, or `0`
 *   when `remainingPairsBeforeRemoval === 0`.
 */
export function calculateConnectivityImpacts(
  graph: NetworkAnalysisGraph,
): NetworkConnectivityImpactResult {
  const { baselineReachablePairs, machineComponentSize } = computeComponentSizes(graph)
  const impacts = new Map<string, ConnectivityImpactMetrics>()

  for (const machineId of graph.machineIds) {
    // Excluding `v` from its own component of size `c` removes exactly `c - 1` direct pairs involving `v`.
    const componentSize = machineComponentSize.get(machineId) ?? 1
    const remainingPairsBeforeRemoval = baselineReachablePairs - (componentSize - 1)
    const remainingPairsAfterRemoval = countReachablePairs(graph, machineId)
    const connectivityImpact = remainingPairsBeforeRemoval - remainingPairsAfterRemoval
    const connectivityImpactRatio =
      remainingPairsBeforeRemoval > 0
        ? connectivityImpact / remainingPairsBeforeRemoval
        : 0

    impacts.set(machineId, {
      baselineReachablePairs,
      remainingPairsBeforeRemoval,
      remainingPairsAfterRemoval,
      connectivityImpact,
      connectivityImpactRatio,
    })
  }

  return { baselineReachablePairs, impacts }
}
