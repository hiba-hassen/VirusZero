import { compareIds } from './graphBuilder'
import { formatDependencyCycles } from './serviceDependencyGraph'
import type {
  AffectedServiceEntry,
  ImpactSourceRef,
  ServiceDependencyGraph,
  ServiceImpactReport,
} from './serviceDependencyTypes'

/**
 * Evaluates direct and indirect service unavailability impact caused by a single
 * unavailable machine or service, following active mandatory dependencies only.
 *
 * - For a `machine` source:
 *   - Services hosted directly on that machine are **directly** affected
 *     (`dependencyChain: [serviceId]`).
 *   - Services depending transitively on those hosted services through active
 *     mandatory dependencies are **indirectly** affected.
 * - For a `service` source:
 *   - Services with an active mandatory dependency directly on that service are
 *     **directly** affected (`dependencyChain: [dependentId, source.id]`).
 *   - Services depending transitively further downstream are **indirectly** affected.
 *   - The failing source service itself is excluded from the downstream affected lists.
 *
 * Optional and disabled dependencies do not propagate service unavailability.
 * Throws explicitly if `graph.hasCycles` is `true`.
 */
export function analyzeServiceImpact(
  graph: ServiceDependencyGraph,
  source: ImpactSourceRef,
): ServiceImpactReport {
  if (graph.hasCycles) {
    throw new Error(
      `Cannot evaluate service impact: active dependency cycle(s) detected: ${formatDependencyCycles(graph.cycles)}.`,
    )
  }

  if (source.kind === 'machine' && !graph.machines.has(source.id)) {
    throw new Error(`Machine "${source.id}" does not exist in the service dependency graph.`)
  }
  if (source.kind === 'service' && !graph.services.has(source.id)) {
    throw new Error(`Service "${source.id}" does not exist in the service dependency graph.`)
  }

  const affectedMap = new Map<string, AffectedServiceEntry>()
  const queue: string[] = []

  if (source.kind === 'machine') {
    for (const serviceId of graph.serviceIds) {
      const service = graph.services.get(serviceId)!
      if (service.hostMachineId === source.id) {
        affectedMap.set(serviceId, {
          serviceId,
          name: service.name,
          priority: service.priority,
          impactType: 'direct',
          dependencyChain: [serviceId],
        })
        queue.push(serviceId)
      }
    }
  } else {
    const directDependents = graph.dependentsByService.get(source.id) ?? []
    for (const dep of directDependents) {
      if (!dep.isEnabled || !dep.isMandatory) continue
      const service = graph.services.get(dep.sourceServiceId)!
      if (!affectedMap.has(service.id)) {
        affectedMap.set(service.id, {
          serviceId: service.id,
          name: service.name,
          priority: service.priority,
          impactType: 'direct',
          dependencyChain: [service.id, source.id],
        })
        queue.push(service.id)
      }
    }
  }

  // Propagate indirect impact iteratively along active mandatory reverse dependencies.
  const visited = new Set<string>(affectedMap.keys())
  if (source.kind === 'service') {
    visited.add(source.id)
  }

  while (queue.length > 0) {
    const currentServiceId = queue.shift()!
    const currentChain = affectedMap.get(currentServiceId)!.dependencyChain
    const dependents = graph.dependentsByService.get(currentServiceId) ?? []

    for (const dep of dependents) {
      if (!dep.isEnabled || !dep.isMandatory) continue
      const dependentId = dep.sourceServiceId
      if (visited.has(dependentId)) continue

      const dependentService = graph.services.get(dependentId)!
      visited.add(dependentId)
      affectedMap.set(dependentId, {
        serviceId: dependentId,
        name: dependentService.name,
        priority: dependentService.priority,
        impactType: 'indirect',
        dependencyChain: [dependentId, ...currentChain],
      })
      queue.push(dependentId)
    }
  }

  const affectedServices = Array.from(affectedMap.values()).sort((a, b) =>
    compareIds(a.serviceId, b.serviceId),
  )

  const directServiceIds = affectedServices
    .filter((entry) => entry.impactType === 'direct')
    .map((entry) => entry.serviceId)
  const indirectServiceIds = affectedServices
    .filter((entry) => entry.impactType === 'indirect')
    .map((entry) => entry.serviceId)
  const totalAffectedServiceIds = affectedServices.map((entry) => entry.serviceId)
  const affectedCriticalServiceIds = affectedServices
    .filter((entry) => entry.priority === 'critical')
    .map((entry) => entry.serviceId)
  const affectedHighServiceIds = affectedServices
    .filter((entry) => entry.priority === 'high')
    .map((entry) => entry.serviceId)

  return {
    source: { kind: source.kind, id: source.id },
    directServiceIds,
    indirectServiceIds,
    totalAffectedServiceIds,
    affectedCount: affectedServices.length,
    affectedCriticalServiceIds,
    affectedHighServiceIds,
    affectedServices,
  }
}

/**
 * Generates service impact reports for every currently unavailable machine
 * (`networkState !== 'connected'`) and every non-operational service
 * (`isOperational === false`) in deterministic order.
 */
export function analyzeAllUnavailableServiceImpacts(
  graph: ServiceDependencyGraph,
): ServiceImpactReport[] {
  if (graph.hasCycles) {
    throw new Error(
      `Cannot evaluate service impact: active dependency cycle(s) detected: ${formatDependencyCycles(graph.cycles)}.`,
    )
  }

  const reports: ServiceImpactReport[] = []

  for (const machineId of graph.machineIds) {
    const machine = graph.machines.get(machineId)!
    if (machine.networkState !== 'connected') {
      reports.push(analyzeServiceImpact(graph, { kind: 'machine', id: machineId }))
    }
  }

  for (const serviceId of graph.serviceIds) {
    const service = graph.services.get(serviceId)!
    if (!service.isOperational) {
      reports.push(analyzeServiceImpact(graph, { kind: 'service', id: serviceId }))
    }
  }

  return reports
}
