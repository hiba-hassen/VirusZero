import type { Machine, Service } from '../../models'
import { compareIds } from './graphBuilder'
import type {
  ServiceDependency,
  ServiceDependencyGraph,
  ServiceDependencyGraphInput,
} from './serviceDependencyTypes'

function cloneMachine(machine: Machine): Readonly<Machine> {
  return {
    ...machine,
    accessScope: [...machine.accessScope],
    hostedServiceIds: [...machine.hostedServiceIds],
  }
}

function cloneService(service: Service): Readonly<Service> {
  return {
    ...service,
    dependencyIds: [...service.dependencyIds],
  }
}

function cloneDependency(dependency: ServiceDependency): Readonly<ServiceDependency> {
  return { ...dependency }
}

/**
 * Formats detected active dependency cycles into a deterministic human-readable string.
 */
export function formatDependencyCycles(cycles: readonly (readonly string[])[]): string {
  return cycles.map((cycle) => `[${cycle.join(' <-> ')}]`).join(', ')
}

/**
 * Detects directed cycles among active (`isEnabled === true`) dependencies using
 * Tarjan's strongly connected components (SCC) algorithm.
 *
 * Since self-dependencies are rejected during validation, a directed cycle exists
 * if and only if an SCC contains at least 2 services.
 */
function detectActiveDependencyCycles(
  serviceIds: readonly string[],
  dependenciesByService: ReadonlyMap<string, readonly ServiceDependency[]>,
): string[][] {
  let nextIndex = 0
  const indices = new Map<string, number>()
  const lowlink = new Map<string, number>()
  const onStack = new Set<string>()
  const stack: string[] = []
  const cycles: string[][] = []

  function strongConnect(serviceId: string): void {
    indices.set(serviceId, nextIndex)
    lowlink.set(serviceId, nextIndex)
    nextIndex += 1
    stack.push(serviceId)
    onStack.add(serviceId)

    const deps = dependenciesByService.get(serviceId) ?? []
    for (const dep of deps) {
      const targetId = dep.requiredServiceId
      if (!indices.has(targetId)) {
        strongConnect(targetId)
        lowlink.set(serviceId, Math.min(lowlink.get(serviceId)!, lowlink.get(targetId)!))
      } else if (onStack.has(targetId)) {
        lowlink.set(serviceId, Math.min(lowlink.get(serviceId)!, indices.get(targetId)!))
      }
    }

    if (lowlink.get(serviceId) === indices.get(serviceId)) {
      const component: string[] = []
      let member: string
      do {
        member = stack.pop()!
        onStack.delete(member)
        component.push(member)
      } while (member !== serviceId)

      if (component.length >= 2) {
        component.sort(compareIds)
        cycles.push(component)
      }
    }
  }

  for (const serviceId of serviceIds) {
    if (!indices.has(serviceId)) {
      strongConnect(serviceId)
    }
  }

  cycles.sort((a, b) => compareIds(a[0], b[0]))
  return cycles
}

/**
 * Builds an immutable, directed operational `ServiceDependencyGraph` without
 * mutating any input `Machine`, `Service`, or `ServiceDependency` objects.
 *
 * Validation rules:
 * - Machine IDs, service IDs, and dependency IDs must be unique non-empty strings.
 * - Every service's `hostMachineId` must reference an existing machine.
 * - Every dependency's `sourceServiceId` and `requiredServiceId` must exist.
 * - Self-dependencies (`sourceServiceId === requiredServiceId`) are rejected.
 * - Duplicate dependency pairs `(sourceServiceId, requiredServiceId)` are rejected
 *   deterministically so dependency metadata is never ambiguous.
 * - Directed cycles among active dependencies are detected via Tarjan's SCC
 *   algorithm and exposed via `hasCycles` and `cycles` (never silently removed).
 */
export function buildServiceDependencyGraph(
  input: ServiceDependencyGraphInput,
): ServiceDependencyGraph {
  if (!input || typeof input !== 'object') {
    throw new Error('Service dependency graph input must be a valid object.')
  }
  if (
    !Array.isArray(input.machines) ||
    !Array.isArray(input.services) ||
    !Array.isArray(input.dependencies)
  ) {
    throw new Error(
      'Service dependency graph input must define machines, services, and dependencies arrays.',
    )
  }

  const machines = new Map<string, Readonly<Machine>>()
  for (const machine of input.machines) {
    if (!machine || typeof machine.id !== 'string' || machine.id.trim() === '') {
      throw new Error('Every machine must have a non-empty string id.')
    }
    if (machines.has(machine.id)) {
      throw new Error(`Duplicate machine id detected: "${machine.id}".`)
    }
    machines.set(machine.id, cloneMachine(machine))
  }

  const services = new Map<string, Readonly<Service>>()
  for (const service of input.services) {
    if (!service || typeof service.id !== 'string' || service.id.trim() === '') {
      throw new Error('Every service must have a non-empty string id.')
    }
    if (services.has(service.id)) {
      throw new Error(`Duplicate service id detected: "${service.id}".`)
    }
    if (!machines.has(service.hostMachineId)) {
      throw new Error(
        `Service "${service.id}" references missing hostMachineId "${service.hostMachineId}".`,
      )
    }
    services.set(service.id, cloneService(service))
  }

  const machineIds = Array.from(machines.keys()).sort(compareIds)
  const serviceIds = Array.from(services.keys()).sort(compareIds)

  const dependenciesByService = new Map<string, ServiceDependency[]>()
  const dependentsByService = new Map<string, ServiceDependency[]>()
  for (const serviceId of serviceIds) {
    dependenciesByService.set(serviceId, [])
    dependentsByService.set(serviceId, [])
  }

  const seenDependencyIds = new Set<string>()
  const seenPairs = new Map<string, string>()
  const dependencies: ServiceDependency[] = []

  for (const rawDependency of input.dependencies) {
    if (
      !rawDependency ||
      typeof rawDependency.id !== 'string' ||
      rawDependency.id.trim() === ''
    ) {
      throw new Error('Every service dependency must have a non-empty string id.')
    }
    if (seenDependencyIds.has(rawDependency.id)) {
      throw new Error(`Duplicate service dependency id detected: "${rawDependency.id}".`)
    }
    seenDependencyIds.add(rawDependency.id)

    if (!services.has(rawDependency.sourceServiceId)) {
      throw new Error(
        `Service dependency "${rawDependency.id}" references missing sourceServiceId "${rawDependency.sourceServiceId}".`,
      )
    }
    if (!services.has(rawDependency.requiredServiceId)) {
      throw new Error(
        `Service dependency "${rawDependency.id}" references missing requiredServiceId "${rawDependency.requiredServiceId}".`,
      )
    }
    if (rawDependency.sourceServiceId === rawDependency.requiredServiceId) {
      throw new Error(
        `Service dependency "${rawDependency.id}" cannot define a self-dependency on "${rawDependency.sourceServiceId}".`,
      )
    }
    if (typeof rawDependency.isEnabled !== 'boolean') {
      throw new Error(
        `Service dependency "${rawDependency.id}" requires a boolean isEnabled field.`,
      )
    }
    if (typeof rawDependency.isMandatory !== 'boolean') {
      throw new Error(
        `Service dependency "${rawDependency.id}" requires a boolean isMandatory field.`,
      )
    }

    const pairKey = `${rawDependency.sourceServiceId}->${rawDependency.requiredServiceId}`
    const existingId = seenPairs.get(pairKey)
    if (existingId !== undefined) {
      throw new Error(
        `Duplicate service dependency definition for "${pairKey}": "${existingId}" and "${rawDependency.id}".`,
      )
    }
    seenPairs.set(pairKey, rawDependency.id)

    const dependency = cloneDependency(rawDependency)
    dependencies.push(dependency)

    if (dependency.isEnabled) {
      dependenciesByService.get(dependency.sourceServiceId)!.push(dependency)
      dependentsByService.get(dependency.requiredServiceId)!.push(dependency)
    }
  }

  dependencies.sort((a, b) => compareIds(a.id, b.id))
  for (const list of dependenciesByService.values()) {
    list.sort((a, b) => {
      const byTarget = compareIds(a.requiredServiceId, b.requiredServiceId)
      return byTarget !== 0 ? byTarget : compareIds(a.id, b.id)
    })
  }
  for (const list of dependentsByService.values()) {
    list.sort((a, b) => {
      const bySource = compareIds(a.sourceServiceId, b.sourceServiceId)
      return bySource !== 0 ? bySource : compareIds(a.id, b.id)
    })
  }

  const cycles = detectActiveDependencyCycles(serviceIds, dependenciesByService)

  return {
    machines,
    machineIds,
    services,
    serviceIds,
    dependencies,
    dependenciesByService,
    dependentsByService,
    cycles,
    hasCycles: cycles.length > 0,
  }
}
