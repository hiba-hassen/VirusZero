import { compareIds } from './graphBuilder'
import { formatDependencyCycles } from './serviceDependencyGraph'
import type {
  ServiceAvailabilityAnalysis,
  ServiceAvailabilityEntry,
  ServiceDependencyGraph,
  ServiceUnavailableReason,
} from './serviceDependencyTypes'

/**
 * Computes a deterministic topological evaluation order (dependencies before dependents)
 * using Kahn's iterative algorithm. Assumes the graph has already been verified acyclic.
 */
function computeTopologicalOrder(graph: ServiceDependencyGraph): string[] {
  // Remaining active dependency count for each service (in-degree in required->dependent direction).
  const remainingDeps = new Map<string, number>()
  const readyQueue: string[] = []

  for (const serviceId of graph.serviceIds) {
    const depCount = (graph.dependenciesByService.get(serviceId) ?? []).length
    remainingDeps.set(serviceId, depCount)
    if (depCount === 0) {
      readyQueue.push(serviceId)
    }
  }

  readyQueue.sort(compareIds)
  const order: string[] = []

  while (readyQueue.length > 0) {
    const currentId = readyQueue.shift()!
    order.push(currentId)

    const dependents = graph.dependentsByService.get(currentId) ?? []
    let inserted = false
    for (const dep of dependents) {
      const nextCount = remainingDeps.get(dep.sourceServiceId)! - 1
      remainingDeps.set(dep.sourceServiceId, nextCount)
      if (nextCount === 0) {
        readyQueue.push(dep.sourceServiceId)
        inserted = true
      }
    }
    if (inserted) {
      readyQueue.sort(compareIds)
    }
  }

  if (order.length !== graph.serviceIds.length) {
    throw new Error(
      `Cannot evaluate service availability: active dependency cycle(s) detected: ${formatDependencyCycles(graph.cycles)}.`,
    )
  }

  return order
}

/**
 * Evaluates operational availability for every service in `graph` without mutating
 * the graph or any original domain objects.
 *
 * Exact availability rules:
 * 1. A host machine is available iff `machine.networkState === 'connected'`
 *    (`'isolated'`, `'disconnected'`, and `'failed'` make hosted services unavailable).
 * 2. A service must have `service.isOperational === true`.
 * 3. Disabled dependencies (`isEnabled === false`) are ignored.
 * 4. An unavailable **mandatory** dependency (`isEnabled && isMandatory`) makes the
 *    dependent service unavailable.
 * 5. An unavailable **optional** dependency (`isEnabled && !isMandatory`) does NOT
 *    make the dependent service unavailable; it is reported under
 *    `unavailableOptionalDependencyIds`.
 *
 * Cycle policy:
 * - Active dependency cycles are never silently ignored or broken. If `graph.hasCycles`
 *   is `true`, an explicit error listing the detected SCC cycle(s) is thrown so
 *   misleading availability results are never produced.
 * - Acyclic graphs are evaluated strictly iteratively via Kahn's topological sort
 *   (no recursion).
 */
export function analyzeServiceAvailability(
  graph: ServiceDependencyGraph,
): ServiceAvailabilityAnalysis {
  if (graph.hasCycles) {
    throw new Error(
      `Cannot evaluate service availability: active dependency cycle(s) detected: ${formatDependencyCycles(graph.cycles)}.`,
    )
  }

  const evaluationOrder = computeTopologicalOrder(graph)
  const entryById = new Map<string, ServiceAvailabilityEntry>()
  let availableCount = 0
  let unavailableCount = 0

  for (const serviceId of evaluationOrder) {
    const service = graph.services.get(serviceId)!
    const hostMachine = graph.machines.get(service.hostMachineId)!
    const isHostAvailable = hostMachine.networkState === 'connected'
    const isServiceOperational = service.isOperational

    const unavailableReasons: ServiceUnavailableReason[] = []
    if (!isHostAvailable) {
      unavailableReasons.push('host_unavailable')
    }
    if (!isServiceOperational) {
      unavailableReasons.push('service_not_operational')
    }

    const unavailableMandatoryDependencyIds: string[] = []
    const unavailableOptionalDependencyIds: string[] = []
    const activeDeps = graph.dependenciesByService.get(serviceId) ?? []

    for (const dep of activeDeps) {
      const requiredEntry = entryById.get(dep.requiredServiceId)!
      if (!requiredEntry.isAvailable) {
        if (dep.isMandatory) {
          unavailableMandatoryDependencyIds.push(dep.requiredServiceId)
        } else {
          unavailableOptionalDependencyIds.push(dep.requiredServiceId)
        }
      }
    }

    unavailableMandatoryDependencyIds.sort(compareIds)
    unavailableOptionalDependencyIds.sort(compareIds)

    if (unavailableMandatoryDependencyIds.length > 0) {
      unavailableReasons.push('mandatory_dependency_unavailable')
    }

    const isAvailable = unavailableReasons.length === 0
    if (isAvailable) {
      availableCount += 1
    } else {
      unavailableCount += 1
    }

    entryById.set(serviceId, {
      serviceId: service.id,
      name: service.name,
      hostMachineId: service.hostMachineId,
      hostNetworkState: hostMachine.networkState,
      priority: service.priority,
      isServiceOperational,
      isHostAvailable,
      isAvailable,
      unavailableReasons,
      unavailableMandatoryDependencyIds,
      unavailableOptionalDependencyIds,
    })
  }

  const services = graph.serviceIds.map((serviceId) => entryById.get(serviceId)!)

  return {
    serviceCount: services.length,
    availableCount,
    unavailableCount,
    evaluationOrder,
    services,
  }
}
