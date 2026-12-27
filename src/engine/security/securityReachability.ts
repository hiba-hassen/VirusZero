import { compareSecurityIds, toSecurityNodeId } from './securityGraph'
import type { SecurityGraph } from './securityGraph'
import type { SecurityEntityRef, SecurityNodeId } from './securityTypes'

/**
 * Result of directed reachability traversal starting from a single entity
 * in a `SecurityGraph`.
 *
 * Only active (`isEnabled === true`) directed outgoing edges are followed.
 * The starting entity itself is excluded from both reachable and unreachable lists,
 * including when it participates in a directed cycle.
 */
export interface DirectedReachabilityResult {
  readonly start: SecurityEntityRef
  readonly startNodeId: SecurityNodeId
  /** All other node IDs reachable via one or more active directed relationships, sorted ascending. */
  readonly reachableNodeIds: readonly SecurityNodeId[]
  /** Raw IDs of reachable machines (excluding `start`), sorted ascending. */
  readonly reachableMachineIds: readonly string[]
  /** Raw IDs of reachable services (excluding `start`), sorted ascending. */
  readonly reachableServiceIds: readonly string[]
  /** All other node IDs in the graph not reachable from `start`, sorted ascending. */
  readonly unreachableNodeIds: readonly SecurityNodeId[]
}

/**
 * Computes all entities reachable from `start` by following active directed
 * security relationships without mutating the graph.
 *
 * Uses iterative BFS with a visited set to safely handle directed cycles.
 * Throws if `start` does not exist in `graph.nodes`.
 */
export function analyzeDirectedReachability(
  graph: SecurityGraph,
  start: SecurityEntityRef,
): DirectedReachabilityResult {
  const startNodeId = toSecurityNodeId(start)
  if (!graph.nodes.has(startNodeId)) {
    throw new Error(`Starting entity "${startNodeId}" does not exist in the security graph.`)
  }

  const visited = new Set<SecurityNodeId>([startNodeId])
  const queue: SecurityNodeId[] = [startNodeId]
  const reachableNodeIds: SecurityNodeId[] = []
  const reachableMachineIds: string[] = []
  const reachableServiceIds: string[] = []

  while (queue.length > 0) {
    const currentId = queue.shift()!
    const outgoing = graph.outgoingEdges.get(currentId)
    if (!outgoing) continue

    for (const edge of outgoing) {
      const targetId = edge.targetId
      if (visited.has(targetId)) continue

      visited.add(targetId)
      queue.push(targetId)
      reachableNodeIds.push(targetId)

      const targetNode = graph.nodes.get(targetId)
      if (targetNode?.kind === 'machine') {
        reachableMachineIds.push(targetNode.ref.id)
      } else if (targetNode?.kind === 'service') {
        reachableServiceIds.push(targetNode.ref.id)
      }
    }
  }

  const unreachableNodeIds = graph.nodeIds.filter((nodeId) => !visited.has(nodeId))

  reachableNodeIds.sort(compareSecurityIds)
  reachableMachineIds.sort(compareSecurityIds)
  reachableServiceIds.sort(compareSecurityIds)

  return {
    start: { kind: start.kind, id: start.id },
    startNodeId,
    reachableNodeIds,
    reachableMachineIds,
    reachableServiceIds,
    unreachableNodeIds,
  }
}
