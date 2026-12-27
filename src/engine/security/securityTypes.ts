import type { Machine, PrivilegeLevel, Service } from '../../models'

/**
 * Kind of domain entity that may participate as a node in the directed security graph.
 */
export type SecurityEntityKind = 'machine' | 'service'

/**
 * Unambiguous internal node identifier ensuring machine IDs and service IDs never collide.
 */
export type SecurityNodeId = `machine:${string}` | `service:${string}`

/**
 * Typed reference to a fictional `Machine` or `Service` entity.
 */
export interface SecurityEntityRef {
  readonly kind: SecurityEntityKind
  readonly id: string
}

/**
 * Supported directed security relationship types between fictional entities.
 */
export type SecurityRelationshipType =
  | 'authenticates_to'
  | 'administers'
  | 'accesses'
  | 'trusts'

/**
 * Qualitative trust level assigned to a security relationship.
 */
export type SecurityTrustLevel = 'low' | 'medium' | 'high'

/**
 * Directed security relationship between a source entity and a target entity.
 *
 * Relationships are strictly directional: an edge from `source` to `target`
 * never implies a reverse relationship from `target` to `source`.
 */
export interface SecurityRelationship {
  readonly id: string
  readonly source: SecurityEntityRef
  readonly target: SecurityEntityRef
  readonly type: SecurityRelationshipType
  readonly accessLevel: PrivilegeLevel
  readonly trustLevel: SecurityTrustLevel
  readonly requiresAuthentication: boolean
  readonly isEnabled: boolean
}

/**
 * Input bundle used to construct a directed security graph.
 *
 * Reuses the existing `Machine` and `Service` domain models without duplicating
 * their security-relevant attributes (`privilegeLevel`, `role`,
 * `isAuthenticationProvider`, `accessScope`, `vulnerabilityScore`, `exposureLevel`).
 */
export interface SecurityGraphInput {
  readonly machines: readonly Machine[]
  readonly services: readonly Service[]
  readonly relationships: readonly SecurityRelationship[]
}
