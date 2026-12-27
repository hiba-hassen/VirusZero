import type { PrivilegeLevel } from '../../models'
import { compareSecurityIds } from './securityGraph'
import type { SecurityGraph, SecurityGraphEdge } from './securityGraph'
import type {
  SecurityNodeId,
  SecurityRelationship,
  SecurityTrustLevel,
} from './securityTypes'

/**
 * Active incoming and outgoing security relationships grouped by trust level.
 */
export interface GroupedTrustRelationships {
  readonly incoming: Readonly<Record<SecurityTrustLevel, readonly SecurityRelationship[]>>
  readonly outgoing: Readonly<Record<SecurityTrustLevel, readonly SecurityRelationship[]>>
}

/**
 * Active security relationship connecting a machine directly to a service.
 */
export interface DirectServiceRelationship {
  readonly serviceId: string
  readonly serviceNodeId: SecurityNodeId
  readonly direction: 'outgoing' | 'incoming'
  readonly relationship: Readonly<SecurityRelationship>
}

/**
 * Separate, unweighted security metrics computed for a single machine.
 *
 * Dimensions are intentionally kept distinct without composite scores,
 * arbitrary weights, or mixed rankings.
 */
export interface MachineSecurityAnalysis {
  readonly machineId: string
  readonly nodeId: SecurityNodeId
  readonly incomingRelationshipCount: number
  readonly outgoingRelationshipCount: number
  readonly privilegeLevel: PrivilegeLevel
  readonly isAuthenticationProvider: boolean
  readonly accessScope: readonly string[]
  readonly trustRelationships: GroupedTrustRelationships
  readonly connectedServiceIds: readonly string[]
  readonly serviceRelationships: readonly DirectServiceRelationship[]
}

/**
 * Complete Phase 4B analysis summary for a directed `SecurityGraph`.
 */
export interface SecurityGraphAnalysis {
  readonly machineCount: number
  readonly serviceCount: number
  readonly activeRelationshipCount: number
  /** Per-machine security analysis entries, ordered deterministically by `machineId` ascending. */
  readonly machines: readonly MachineSecurityAnalysis[]
}

function cloneRelationship(relationship: Readonly<SecurityRelationship>): Readonly<SecurityRelationship> {
  return {
    ...relationship,
    source: { ...relationship.source },
    target: { ...relationship.target },
  }
}

function groupByTrustLevel(
  edges: readonly SecurityGraphEdge[],
): Record<SecurityTrustLevel, SecurityRelationship[]> {
  const grouped: Record<SecurityTrustLevel, SecurityRelationship[]> = {
    low: [],
    medium: [],
    high: [],
  }

  for (const edge of edges) {
    grouped[edge.relationship.trustLevel].push(cloneRelationship(edge.relationship))
  }

  grouped.low.sort((a, b) => compareSecurityIds(a.id, b.id))
  grouped.medium.sort((a, b) => compareSecurityIds(a.id, b.id))
  grouped.high.sort((a, b) => compareSecurityIds(a.id, b.id))

  return grouped
}

function collectServiceRelationships(
  graph: SecurityGraph,
  outgoing: readonly SecurityGraphEdge[],
  incoming: readonly SecurityGraphEdge[],
): {
  connectedServiceIds: string[]
  serviceRelationships: DirectServiceRelationship[]
} {
  const serviceIdSet = new Set<string>()
  const serviceRelationships: DirectServiceRelationship[] = []

  for (const edge of outgoing) {
    const targetNode = graph.nodes.get(edge.targetId)
    if (targetNode?.kind === 'service') {
      serviceIdSet.add(targetNode.ref.id)
      serviceRelationships.push({
        serviceId: targetNode.ref.id,
        serviceNodeId: targetNode.id,
        direction: 'outgoing',
        relationship: cloneRelationship(edge.relationship),
      })
    }
  }

  for (const edge of incoming) {
    const sourceNode = graph.nodes.get(edge.sourceId)
    if (sourceNode?.kind === 'service') {
      serviceIdSet.add(sourceNode.ref.id)
      serviceRelationships.push({
        serviceId: sourceNode.ref.id,
        serviceNodeId: sourceNode.id,
        direction: 'incoming',
        relationship: cloneRelationship(edge.relationship),
      })
    }
  }

  const connectedServiceIds = Array.from(serviceIdSet).sort(compareSecurityIds)
  serviceRelationships.sort((a, b) => {
    const byId = compareSecurityIds(a.relationship.id, b.relationship.id)
    if (byId !== 0) return byId
    return compareSecurityIds(a.direction, b.direction)
  })

  return { connectedServiceIds, serviceRelationships }
}

/**
 * Computes separate security graph metrics for every machine in `graph`
 * without mutating the graph. Only enabled relationships present in the
 * graph's active adjacency maps contribute to relationship metrics.
 */
export function analyzeSecurityGraph(graph: SecurityGraph): SecurityGraphAnalysis {
  const machines: MachineSecurityAnalysis[] = []
  let activeRelationshipCount = 0

  for (const nodeId of graph.machineNodeIds) {
    const node = graph.nodes.get(nodeId)
    if (!node || node.kind !== 'machine') continue

    const incoming = graph.incomingEdges.get(nodeId) ?? []
    const outgoing = graph.outgoingEdges.get(nodeId) ?? []
    activeRelationshipCount += outgoing.length

    const { connectedServiceIds, serviceRelationships } = collectServiceRelationships(
      graph,
      outgoing,
      incoming,
    )

    machines.push({
      machineId: node.ref.id,
      nodeId,
      incomingRelationshipCount: incoming.length,
      outgoingRelationshipCount: outgoing.length,
      privilegeLevel: node.entity.privilegeLevel,
      isAuthenticationProvider: node.entity.isAuthenticationProvider,
      accessScope: [...node.entity.accessScope],
      trustRelationships: {
        incoming: groupByTrustLevel(incoming),
        outgoing: groupByTrustLevel(outgoing),
      },
      connectedServiceIds,
      serviceRelationships,
    })
  }

  // Include active relationships originating from service nodes in the global count.
  for (const serviceNodeId of graph.serviceNodeIds) {
    activeRelationshipCount += (graph.outgoingEdges.get(serviceNodeId) ?? []).length
  }

  machines.sort((a, b) => compareSecurityIds(a.machineId, b.machineId))

  return {
    machineCount: graph.machineNodeIds.length,
    serviceCount: graph.serviceNodeIds.length,
    activeRelationshipCount,
    machines,
  }
}
