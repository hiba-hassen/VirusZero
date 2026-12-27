import { describe, expect, it } from 'vitest'
import type { Machine, Service } from '../../models'
import {
  analyzeAllUnavailableServiceImpacts,
  analyzeServiceAvailability,
  analyzeServiceImpact,
  buildServiceDependencyGraph,
} from './index'
import type { ServiceAvailabilityEntry, ServiceDependency } from './index'

function makeMachine(id: string, overrides: Partial<Machine> = {}): Machine {
  return {
    id,
    name: `Machine ${id}`,
    type: 'server',
    role: 'application',
    privilegeLevel: 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 0.3,
    exposureLevel: 0.4,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
    ...overrides,
  }
}

function makeService(
  id: string,
  hostMachineId: string,
  overrides: Partial<Service> = {},
): Service {
  return {
    id,
    name: `Service ${id}`,
    hostMachineId,
    dependencyIds: [],
    priority: 'medium',
    isOperational: true,
    ...overrides,
  }
}

function makeDependency(
  id: string,
  sourceServiceId: string,
  requiredServiceId: string,
  overrides: Partial<ServiceDependency> = {},
): ServiceDependency {
  return {
    id,
    sourceServiceId,
    requiredServiceId,
    isEnabled: true,
    isMandatory: true,
    ...overrides,
  }
}

function getServiceEntry(
  services: readonly ServiceAvailabilityEntry[],
  serviceId: string,
): ServiceAvailabilityEntry {
  const found = services.find((s) => s.serviceId === serviceId)
  if (!found) {
    throw new Error(`Service entry "${serviceId}" not found.`)
  }
  return found
}

describe('service dependency graph and availability analysis', () => {
  it('marks a service available when its host machine is connected and service is operational', () => {
    const graph = buildServiceDependencyGraph({
      machines: [makeMachine('srv-1', { networkState: 'connected' })],
      services: [makeService('web', 'srv-1', { isOperational: true, priority: 'high' })],
      dependencies: [],
    })

    const availability = analyzeServiceAvailability(graph)
    expect(availability.serviceCount).toBe(1)
    expect(availability.availableCount).toBe(1)
    expect(availability.unavailableCount).toBe(0)
    expect(getServiceEntry(availability.services, 'web')).toMatchObject({
      serviceId: 'web',
      isHostAvailable: true,
      isServiceOperational: true,
      isAvailable: true,
      unavailableReasons: [],
    })
  })

  it('marks services unavailable when their host machine is isolated, disconnected, or failed', () => {
    const graph = buildServiceDependencyGraph({
      machines: [
        makeMachine('m-iso', { networkState: 'isolated' }),
        makeMachine('m-disc', { networkState: 'disconnected' }),
        makeMachine('m-fail', { networkState: 'failed' }),
      ],
      services: [
        makeService('s-iso', 'm-iso'),
        makeService('s-disc', 'm-disc'),
        makeService('s-fail', 'm-fail'),
      ],
      dependencies: [],
    })

    const availability = analyzeServiceAvailability(graph)
    expect(availability.availableCount).toBe(0)
    expect(availability.unavailableCount).toBe(3)
    for (const entry of availability.services) {
      expect(entry.isHostAvailable).toBe(false)
      expect(entry.isAvailable).toBe(false)
      expect(entry.unavailableReasons).toEqual(['host_unavailable'])
    }
  })

  it('distinguishes available mandatory, unavailable mandatory, and unavailable optional dependencies', () => {
    const graph = buildServiceDependencyGraph({
      machines: [makeMachine('m-db'), makeMachine('m-cache', { networkState: 'failed' }), makeMachine('m-app')],
      services: [
        makeService('db', 'm-db', { isOperational: true }),
        makeService('cache', 'm-cache', { isOperational: true }),
        makeService('audit', 'm-db', { isOperational: false }),
        makeService('app-ok', 'm-app'),
        makeService('app-down', 'm-app'),
      ],
      dependencies: [
        makeDependency('d1', 'app-ok', 'db', { isMandatory: true }),
        makeDependency('d2', 'app-ok', 'cache', { isMandatory: false }),
        makeDependency('d3', 'app-down', 'db', { isMandatory: true }),
        makeDependency('d4', 'app-down', 'audit', { isMandatory: true }),
      ],
    })

    const availability = analyzeServiceAvailability(graph)

    const appOk = getServiceEntry(availability.services, 'app-ok')
    expect(appOk.isAvailable).toBe(true)
    expect(appOk.unavailableMandatoryDependencyIds).toEqual([])
    expect(appOk.unavailableOptionalDependencyIds).toEqual(['cache'])

    const appDown = getServiceEntry(availability.services, 'app-down')
    expect(appDown.isAvailable).toBe(false)
    expect(appDown.unavailableReasons).toEqual(['mandatory_dependency_unavailable'])
    expect(appDown.unavailableMandatoryDependencyIds).toEqual(['audit'])
  })

  it('ignores disabled dependencies during availability and impact analysis', () => {
    const graph = buildServiceDependencyGraph({
      machines: [makeMachine('m1'), makeMachine('m2')],
      services: [makeService('db', 'm1', { isOperational: false }), makeService('api', 'm2')],
      dependencies: [makeDependency('d-off', 'api', 'db', { isEnabled: false, isMandatory: true })],
    })

    const availability = analyzeServiceAvailability(graph)
    expect(getServiceEntry(availability.services, 'api').isAvailable).toBe(true)

    const impact = analyzeServiceImpact(graph, { kind: 'service', id: 'db' })
    expect(impact.affectedCount).toBe(0)
  })

  it('evaluates multi-level dependency chains and identifies direct, indirect, critical, and high-priority impacts', () => {
    const graph = buildServiceDependencyGraph({
      machines: [makeMachine('m-db', { networkState: 'failed' }), makeMachine('m-app'), makeMachine('m-edge')],
      services: [
        makeService('db', 'm-db', { priority: 'critical' }),
        makeService('api', 'm-app', { priority: 'high' }),
        makeService('portal', 'm-edge', { priority: 'critical' }),
        makeService('reports', 'm-edge', { priority: 'low' }),
        makeService('telemetry', 'm-edge', { priority: 'low' }),
      ],
      dependencies: [
        makeDependency('d1', 'api', 'db', { isMandatory: true }),
        makeDependency('d2', 'portal', 'api', { isMandatory: true }),
        makeDependency('d3', 'reports', 'api', { isMandatory: true }),
        makeDependency('d4', 'telemetry', 'api', { isMandatory: false }),
      ],
    })

    const availability = analyzeServiceAvailability(graph)
    expect(availability.evaluationOrder.indexOf('db')).toBeLessThan(
      availability.evaluationOrder.indexOf('api'),
    )
    expect(availability.evaluationOrder.indexOf('api')).toBeLessThan(
      availability.evaluationOrder.indexOf('portal'),
    )
    expect(getServiceEntry(availability.services, 'db').isAvailable).toBe(false)
    expect(getServiceEntry(availability.services, 'api').isAvailable).toBe(false)
    expect(getServiceEntry(availability.services, 'portal').isAvailable).toBe(false)
    expect(getServiceEntry(availability.services, 'reports').isAvailable).toBe(false)
    expect(getServiceEntry(availability.services, 'telemetry').isAvailable).toBe(true)
    expect(getServiceEntry(availability.services, 'telemetry').unavailableOptionalDependencyIds).toEqual(['api'])

    // Machine failure impact
    const machineImpact = analyzeServiceImpact(graph, { kind: 'machine', id: 'm-db' })
    expect(machineImpact.directServiceIds).toEqual(['db'])
    expect(machineImpact.indirectServiceIds).toEqual(['api', 'portal', 'reports'])
    expect(machineImpact.totalAffectedServiceIds).toEqual(['api', 'db', 'portal', 'reports'])
    expect(machineImpact.affectedCount).toBe(4)
    expect(machineImpact.affectedCriticalServiceIds).toEqual(['db', 'portal'])
    expect(machineImpact.affectedHighServiceIds).toEqual(['api'])
    expect(machineImpact.affectedServices.find((e) => e.serviceId === 'portal')?.dependencyChain).toEqual([
      'portal',
      'api',
      'db',
    ])

    // Service failure impact (excludes the root failing service itself)
    const serviceImpact = analyzeServiceImpact(graph, { kind: 'service', id: 'db' })
    expect(serviceImpact.directServiceIds).toEqual(['api'])
    expect(serviceImpact.indirectServiceIds).toEqual(['portal', 'reports'])
    expect(serviceImpact.totalAffectedServiceIds).toEqual(['api', 'portal', 'reports'])
    expect(serviceImpact.affectedCriticalServiceIds).toEqual(['portal'])
    expect(serviceImpact.affectedHighServiceIds).toEqual(['api'])
    expect(serviceImpact.affectedServices.find((e) => e.serviceId === 'portal')?.dependencyChain).toEqual([
      'portal',
      'api',
      'db',
    ])

    // Batch report for all currently unavailable machines/services
    const allReports = analyzeAllUnavailableServiceImpacts(graph)
    expect(allReports).toHaveLength(1)
    expect(allReports[0].source).toEqual({ kind: 'machine', id: 'm-db' })
  })

  it('rejects missing host machines, missing dependency references, duplicate IDs, duplicate pairs, and self-dependencies', () => {
    const machines = [makeMachine('m1')]
    const services = [makeService('s1', 'm1'), makeService('s2', 'm1')]

    expect(() =>
      buildServiceDependencyGraph({
        machines,
        services: [makeService('bad-host', 'missing-machine')],
        dependencies: [],
      }),
    ).toThrow(/missing hostMachineId/)

    expect(() =>
      buildServiceDependencyGraph({
        machines,
        services,
        dependencies: [makeDependency('d1', 'missing', 's2')],
      }),
    ).toThrow(/missing sourceServiceId/)

    expect(() =>
      buildServiceDependencyGraph({
        machines,
        services,
        dependencies: [makeDependency('d1', 's1', 'missing')],
      }),
    ).toThrow(/missing requiredServiceId/)

    expect(() =>
      buildServiceDependencyGraph({
        machines,
        services,
        dependencies: [makeDependency('d-self', 's1', 's1')],
      }),
    ).toThrow(/self-dependency/)

    expect(() =>
      buildServiceDependencyGraph({
        machines,
        services,
        dependencies: [makeDependency('dup', 's1', 's2'), makeDependency('dup', 's2', 's1')],
      }),
    ).toThrow(/Duplicate service dependency id/)

    expect(() =>
      buildServiceDependencyGraph({
        machines,
        services,
        dependencies: [makeDependency('d1', 's1', 's2'), makeDependency('d2', 's1', 's2')],
      }),
    ).toThrow(/Duplicate service dependency definition/)
  })

  it('detects active dependency cycles and refuses misleading availability or impact evaluation', () => {
    const cyclicGraph = buildServiceDependencyGraph({
      machines: [makeMachine('m1')],
      services: [makeService('a', 'm1'), makeService('b', 'm1'), makeService('c', 'm1')],
      dependencies: [
        makeDependency('d1', 'a', 'b'),
        makeDependency('d2', 'b', 'c'),
        makeDependency('d3', 'c', 'a'),
      ],
    })

    expect(cyclicGraph.hasCycles).toBe(true)
    expect(cyclicGraph.cycles).toEqual([['a', 'b', 'c']])
    expect(() => analyzeServiceAvailability(cyclicGraph)).toThrow(/cycle/i)
    expect(() =>
      analyzeServiceImpact(cyclicGraph, { kind: 'service', id: 'a' }),
    ).toThrow(/cycle/i)

    // Disabling one edge breaks the active cycle cleanly
    const acyclicGraph = buildServiceDependencyGraph({
      machines: [makeMachine('m1')],
      services: [makeService('a', 'm1'), makeService('b', 'm1'), makeService('c', 'm1')],
      dependencies: [
        makeDependency('d1', 'a', 'b'),
        makeDependency('d2', 'b', 'c'),
        makeDependency('d3', 'c', 'a', { isEnabled: false }),
      ],
    })
    expect(acyclicGraph.hasCycles).toBe(false)
    expect(acyclicGraph.cycles).toEqual([])
    expect(analyzeServiceAvailability(acyclicGraph).availableCount).toBe(3)
  })

  it('produces deterministic results regardless of input ordering and preserves immutability', () => {
    const m1 = makeMachine('m1', { accessScope: ['core'] })
    const m2 = makeMachine('m2')
    const s1 = makeService('s1', 'm1', { dependencyIds: ['orig'] })
    const s2 = makeService('s2', 'm2')
    const d1 = makeDependency('d1', 's2', 's1')

    const snapshot = structuredClone({ machines: [m1, m2], services: [s1, s2], dependencies: [d1] })

    const graphA = buildServiceDependencyGraph({
      machines: [m1, m2],
      services: [s1, s2],
      dependencies: [d1],
    })
    const graphB = buildServiceDependencyGraph({
      machines: [m2, m1],
      services: [s2, s1],
      dependencies: [d1],
    })

    expect({ machines: [m1, m2], services: [s1, s2], dependencies: [d1] }).toEqual(snapshot)
    expect(analyzeServiceAvailability(graphA)).toEqual(analyzeServiceAvailability(graphB))
    expect(analyzeServiceImpact(graphA, { kind: 'service', id: 's1' })).toEqual(
      analyzeServiceImpact(graphB, { kind: 'service', id: 's1' }),
    )

    // Later mutations to input objects must not affect the built graph
    m1.networkState = 'failed'
    s1.isOperational = false
    expect(analyzeServiceAvailability(graphA).availableCount).toBe(2)
  })

  it('handles empty service models cleanly', () => {
    const emptyGraph = buildServiceDependencyGraph({
      machines: [],
      services: [],
      dependencies: [],
    })

    expect(emptyGraph.hasCycles).toBe(false)
    expect(emptyGraph.cycles).toEqual([])
    expect(analyzeServiceAvailability(emptyGraph)).toEqual({
      serviceCount: 0,
      availableCount: 0,
      unavailableCount: 0,
      evaluationOrder: [],
      services: [],
    })
    expect(analyzeAllUnavailableServiceImpacts(emptyGraph)).toEqual([])
  })
})
