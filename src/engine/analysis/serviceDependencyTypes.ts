import type { Machine, NetworkState, Service, ServicePriority } from '../../models'

/**
 * Directed functional dependency between two fictional services.
 *
 * Direction: `sourceServiceId` **depends on** `requiredServiceId`.
 * For example, if `portal` requires `auth`, then `sourceServiceId = 'portal'`
 * and `requiredServiceId = 'auth'`.
 */
export interface ServiceDependency {
  readonly id: string
  readonly sourceServiceId: string
  readonly requiredServiceId: string
  readonly isEnabled: boolean
  readonly isMandatory: boolean
}

/**
 * Input bundle used to construct the operational service dependency graph.
 * Kept strictly separate from the security relationship model.
 */
export interface ServiceDependencyGraphInput {
  readonly machines: readonly Machine[]
  readonly services: readonly Service[]
  readonly dependencies: readonly ServiceDependency[]
}

/**
 * Immutable directed operational dependency graph.
 *
 * - `dependenciesByService`: active dependencies required by a service
 *   (`sourceServiceId -> ServiceDependency[]`).
 * - `dependentsByService`: reverse lookup of active dependencies pointing to a service
 *   (`requiredServiceId -> ServiceDependency[]`).
 * - `cycles`: canonical sorted strongly connected components (size >= 2) detected
 *   among active (`isEnabled === true`) dependencies.
 */
export interface ServiceDependencyGraph {
  readonly machines: ReadonlyMap<string, Readonly<Machine>>
  readonly machineIds: readonly string[]
  readonly services: ReadonlyMap<string, Readonly<Service>>
  readonly serviceIds: readonly string[]
  readonly dependencies: readonly ServiceDependency[]
  readonly dependenciesByService: ReadonlyMap<string, readonly ServiceDependency[]>
  readonly dependentsByService: ReadonlyMap<string, readonly ServiceDependency[]>
  readonly cycles: readonly (readonly string[])[]
  readonly hasCycles: boolean
}

export type ServiceUnavailableReason =
  | 'host_unavailable'
  | 'service_not_operational'
  | 'mandatory_dependency_unavailable'

export interface ServiceAvailabilityEntry {
  readonly serviceId: string
  readonly name: string
  readonly hostMachineId: string
  readonly hostNetworkState: NetworkState
  readonly priority: ServicePriority
  readonly isServiceOperational: boolean
  readonly isHostAvailable: boolean
  readonly isAvailable: boolean
  readonly unavailableReasons: readonly ServiceUnavailableReason[]
  readonly unavailableMandatoryDependencyIds: readonly string[]
  /** Unavailable optional dependencies (informational; do not make this service unavailable). */
  readonly unavailableOptionalDependencyIds: readonly string[]
}

export interface ServiceAvailabilityAnalysis {
  readonly serviceCount: number
  readonly availableCount: number
  readonly unavailableCount: number
  /** Evaluation order produced by Kahn's iterative topological sort, sorted deterministically. */
  readonly evaluationOrder: readonly string[]
  /** Per-service availability results ordered deterministically by `serviceId` ascending. */
  readonly services: readonly ServiceAvailabilityEntry[]
}

export type ImpactSourceRef =
  | { readonly kind: 'machine'; readonly id: string }
  | { readonly kind: 'service'; readonly id: string }

export interface AffectedServiceEntry {
  readonly serviceId: string
  readonly name: string
  readonly priority: ServicePriority
  readonly impactType: 'direct' | 'indirect'
  /**
   * Shortest active mandatory dependency chain from the affected service down to
   * the failing root service (e.g. `['portal', 'api', 'db']`).
   */
  readonly dependencyChain: readonly string[]
}

export interface ServiceImpactReport {
  readonly source: ImpactSourceRef
  readonly directServiceIds: readonly string[]
  readonly indirectServiceIds: readonly string[]
  readonly totalAffectedServiceIds: readonly string[]
  readonly affectedCount: number
  readonly affectedCriticalServiceIds: readonly string[]
  readonly affectedHighServiceIds: readonly string[]
  /** Detailed entries sorted deterministically by `serviceId` ascending. */
  readonly affectedServices: readonly AffectedServiceEntry[]
}
