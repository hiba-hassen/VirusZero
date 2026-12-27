import type { Machine, Service } from '../../models'
import type {
  SecurityEntityRef,
  SecurityNodeId,
  SecurityRelationship,
} from './securityTypes'

export interface MachineSecurityNode {
  readonly kind: 'machine'
  readonly id: SecurityNodeId
  readonly ref: { readonly kind: 'machine'; readonly id: string }
  readonly entity: Readonly<Machine>
}

export interface ServiceSecurityNode {
  readonly kind: 'service'
  readonly id: SecurityNodeId
  readonly ref: { readonly kind: 'service'; readonly id: string }
  readonly entity: Readonly<Service>
}

export type SecurityGraphNode = MachineSecurityNode | ServiceSecurityNode

/**
 * Directed edge in the active security graph adjacency representation,
 * preserving full relationship metadata.
 */
export interface SecurityGraphEdge {
  readonly id: string
  readonly sourceId: SecurityNodeId
  readonly targetId: SecurityNodeId
  readonly relationship: Readonly<SecurityRelationship>
}

/**
 * Immutable directed graph modeling security relationships between fictional
 * machines and services.
 *
 * Kept strictly separate from the undirected physical/logical network graph
 * used for topology and structural criticality analysis.
 *
 * - `nodes` holds all machines and services under typed keys (`machine:<id>`, `service:<id>`).
 * - `relationships` retains every validated relationship (enabled and disabled).
 * - `outgoingEdges` and `incomingEdges` contain only enabled relationships
 *   (`isEnabled === true`) and preserve edge direction.
 */
export interface SecurityGraph {
  readonly nodes: ReadonlyMap<SecurityNodeId, SecurityGraphNode>
  readonly nodeIds: readonly SecurityNodeId[]
  readonly machineNodeIds: readonly SecurityNodeId[]
  readonly serviceNodeIds: readonly SecurityNodeId[]
  readonly relationships: readonly SecurityRelationship[]
  readonly outgoingEdges: ReadonlyMap<SecurityNodeId, readonly SecurityGraphEdge[]>
  readonly incomingEdges: ReadonlyMap<SecurityNodeId, readonly SecurityGraphEdge[]>
}

/**
 * Converts a typed entity reference into its unambiguous internal node key.
 */
export function toSecurityNodeId(ref: SecurityEntityRef): SecurityNodeId {
  return `${ref.kind}:${ref.id}`
}

export function compareSecurityIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}
