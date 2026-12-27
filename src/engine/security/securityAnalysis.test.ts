import { describe, expect, it } from 'vitest'
import type { Machine, Service } from '../../models'
import {
  analyzeDirectedReachability,
  analyzeSecurityGraph,
  buildSecurityGraph,
} from './index'
import type { MachineSecurityAnalysis, SecurityRelationship } from './index'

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

function makeService(id: string, hostMachineId: string, overrides: Partial<Service> = {}): Service {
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

function makeRelationship(
  id: string,
  source: SecurityRelationship['source'],
  target: SecurityRelationship['target'],
  overrides: Partial<SecurityRelationship> = {},
): SecurityRelationship {
  return {
    id,
    source,
    target,
    type: 'accesses',
    accessLevel: 'standard',
    trustLevel: 'medium',
    requiresAuthentication: true,
    isEnabled: true,
    ...overrides,
  }
}

function getMachineMetrics(
  machines: readonly MachineSecurityAnalysis[],
  machineId: string,
): MachineSecurityAnalysis {
  const entry = machines.find((m) => m.machineId === machineId)
  if (!entry) {
    throw new Error(`Security analysis missing machine "${machineId}".`)
  }
  return entry
}

describe('analyzeSecurityGraph', () => {
  it('computes incoming/outgoing counts, preserves machine attributes, and groups trust levels', () => {
    const graph = buildSecurityGraph({
      machines: [
        makeMachine('ws-1', {
          type: 'workstation',
          role: 'employee',
          privilegeLevel: 'standard',
          accessScope: ['portal'],
        }),
        makeMachine('auth-1', {
          role: 'authentication',
          privilegeLevel: 'admin',
          isAuthenticationProvider: true,
          accessScope: ['directory', 'tokens'],
        }),
        makeMachine('db-1', {
          role: 'database',
          privilegeLevel: 'elevated',
          accessScope: ['records'],
        }),
      ],
      services: [makeService('idp', 'auth-1', { priority: 'critical' })],
      relationships: [
        makeRelationship(
          'r-ws-auth',
          { kind: 'machine', id: 'ws-1' },
          { kind: 'machine', id: 'auth-1' },
          { type: 'authenticates_to', trustLevel: 'low', accessLevel: 'standard' },
        ),
        makeRelationship(
          'r-auth-db',
          { kind: 'machine', id: 'auth-1' },
          { kind: 'machine', id: 'db-1' },
          { type: 'administers', trustLevel: 'high', accessLevel: 'admin' },
        ),
        makeRelationship(
          'r-auth-idp',
          { kind: 'machine', id: 'auth-1' },
          { kind: 'service', id: 'idp' },
          { type: 'trusts', trustLevel: 'medium', accessLevel: 'elevated' },
        ),
        makeRelationship(
          'r-idp-db',
          { kind: 'service', id: 'idp' },
          { kind: 'machine', id: 'db-1' },
          { type: 'accesses', trustLevel: 'high', accessLevel: 'elevated' },
        ),
        makeRelationship(
          'r-disabled',
          { kind: 'machine', id: 'ws-1' },
          { kind: 'machine', id: 'db-1' },
          { type: 'trusts', trustLevel: 'high', isEnabled: false },
        ),
      ],
    })

    const analysis = analyzeSecurityGraph(graph)
    expect(analysis.machineCount).toBe(3)
    expect(analysis.serviceCount).toBe(1)
    expect(analysis.activeRelationshipCount).toBe(4)
    expect(analysis.machines.map((m) => m.machineId)).toEqual(['auth-1', 'db-1', 'ws-1'])

    const auth = getMachineMetrics(analysis.machines, 'auth-1')
    expect(auth.nodeId).toBe('machine:auth-1')
    expect(auth.incomingRelationshipCount).toBe(1)
    expect(auth.outgoingRelationshipCount).toBe(2)
    expect(auth.privilegeLevel).toBe('admin')
    expect(auth.isAuthenticationProvider).toBe(true)
    expect(auth.accessScope).toEqual(['directory', 'tokens'])
    expect(auth.trustRelationships.incoming.low.map((r) => r.id)).toEqual(['r-ws-auth'])
    expect(auth.trustRelationships.incoming.medium).toEqual([])
    expect(auth.trustRelationships.incoming.high).toEqual([])
    expect(auth.trustRelationships.outgoing.low).toEqual([])
    expect(auth.trustRelationships.outgoing.medium.map((r) => r.id)).toEqual(['r-auth-idp'])
    expect(auth.trustRelationships.outgoing.high.map((r) => r.id)).toEqual(['r-auth-db'])
    expect(auth.connectedServiceIds).toEqual(['idp'])
    expect(auth.serviceRelationships).toHaveLength(1)
    expect(auth.serviceRelationships[0].direction).toBe('outgoing')
    expect(auth.serviceRelationships[0].serviceNodeId).toBe('service:idp')

    const db = getMachineMetrics(analysis.machines, 'db-1')
    expect(db.incomingRelationshipCount).toBe(2)
    expect(db.outgoingRelationshipCount).toBe(0)
    expect(db.trustRelationships.incoming.high.map((r) => r.id)).toEqual(['r-auth-db', 'r-idp-db'])
    expect(db.connectedServiceIds).toEqual(['idp'])
    expect(db.serviceRelationships[0].direction).toBe('incoming')
    expect(db.serviceRelationships[0].relationship.id).toBe('r-idp-db')

    const ws = getMachineMetrics(analysis.machines, 'ws-1')
    expect(ws.incomingRelationshipCount).toBe(0)
    // Disabled r-disabled must be excluded
    expect(ws.outgoingRelationshipCount).toBe(1)
    expect(ws.trustRelationships.outgoing.high).toEqual([])
    expect(ws.trustRelationships.outgoing.low.map((r) => r.id)).toEqual(['r-ws-auth'])
    expect(ws.connectedServiceIds).toEqual([])
  })

  it('handles empty security graphs cleanly', () => {
    const graph = buildSecurityGraph({
      machines: [],
      services: [],
      relationships: [],
    })

    const analysis = analyzeSecurityGraph(graph)
    expect(analysis).toEqual({
      machineCount: 0,
      serviceCount: 0,
      activeRelationshipCount: 0,
      machines: [],
    })
  })

  it('returns deterministic results regardless of input ordering', () => {
    const mA = makeMachine('m-a', { accessScope: ['s1'] })
    const mB = makeMachine('m-b', { accessScope: ['s2'] })
    const svc = makeService('svc-1', 'm-b')
    const r1 = makeRelationship('r1', { kind: 'machine', id: 'm-a' }, { kind: 'service', id: 'svc-1' }, { trustLevel: 'low' })
    const r2 = makeRelationship('r2', { kind: 'machine', id: 'm-a' }, { kind: 'machine', id: 'm-b' }, { trustLevel: 'high' })

    const graph1 = buildSecurityGraph({ machines: [mA, mB], services: [svc], relationships: [r1, r2] })
    const graph2 = buildSecurityGraph({ machines: [mB, mA], services: [svc], relationships: [r2, r1] })

    expect(analyzeSecurityGraph(graph1)).toEqual(analyzeSecurityGraph(graph2))
  })

  it('does not mutate the graph or allow returned copies to leak mutations', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('m-1', { accessScope: ['finance'] }), makeMachine('m-2')],
      services: [],
      relationships: [
        makeRelationship('r1', { kind: 'machine', id: 'm-1' }, { kind: 'machine', id: 'm-2' }, { trustLevel: 'high' }),
      ],
    })

    const before = analyzeSecurityGraph(graph)
    // Mutate returned arrays/objects
    ;(before.machines[0].accessScope as string[]).push('tampered')
    ;(before.machines[0].trustRelationships.outgoing.high[0] as { trustLevel: SecurityRelationship['trustLevel'] }).trustLevel = 'low'

    const after = analyzeSecurityGraph(graph)
    expect(after.machines[0].accessScope).toEqual(['finance'])
    expect(after.machines[0].trustRelationships.outgoing.high[0].trustLevel).toBe('high')
    expect(graph.relationships[0].trustLevel).toBe('high')
  })
})

describe('analyzeDirectedReachability', () => {
  it('follows multi-hop directed relationships across machines and services and respects direction', () => {
    const graph = buildSecurityGraph({
      machines: [
        makeMachine('ws-1'),
        makeMachine('app-1'),
        makeMachine('db-1'),
        makeMachine('isolated'),
      ],
      services: [makeService('api', 'app-1'), makeService('disabled-svc', 'db-1')],
      relationships: [
        makeRelationship('r1', { kind: 'machine', id: 'ws-1' }, { kind: 'service', id: 'api' }),
        makeRelationship('r2', { kind: 'service', id: 'api' }, { kind: 'machine', id: 'app-1' }),
        makeRelationship('r3', { kind: 'machine', id: 'app-1' }, { kind: 'machine', id: 'db-1' }),
        makeRelationship(
          'r4',
          { kind: 'machine', id: 'db-1' },
          { kind: 'service', id: 'disabled-svc' },
          { isEnabled: false },
        ),
      ],
    })

    // Starting from machine ws-1
    const fromWs = analyzeDirectedReachability(graph, { kind: 'machine', id: 'ws-1' })
    expect(fromWs.startNodeId).toBe('machine:ws-1')
    expect(fromWs.reachableNodeIds).toEqual(['machine:app-1', 'machine:db-1', 'service:api'])
    expect(fromWs.reachableMachineIds).toEqual(['app-1', 'db-1'])
    expect(fromWs.reachableServiceIds).toEqual(['api'])
    expect(fromWs.unreachableNodeIds).toEqual(['machine:isolated', 'service:disabled-svc'])

    // Starting from service api (reverse direction to ws-1 must NOT be reachable)
    const fromApi = analyzeDirectedReachability(graph, { kind: 'service', id: 'api' })
    expect(fromApi.startNodeId).toBe('service:api')
    expect(fromApi.reachableNodeIds).toEqual(['machine:app-1', 'machine:db-1'])
    expect(fromApi.unreachableNodeIds).toEqual([
      'machine:isolated',
      'machine:ws-1',
      'service:disabled-svc',
    ])

    // Starting from db-1 (downstream disabled edge must NOT be traversed)
    const fromDb = analyzeDirectedReachability(graph, { kind: 'machine', id: 'db-1' })
    expect(fromDb.reachableNodeIds).toEqual([])
    expect(fromDb.unreachableNodeIds).toEqual([
      'machine:app-1',
      'machine:isolated',
      'machine:ws-1',
      'service:api',
      'service:disabled-svc',
    ])
  })

  it('handles directed cycles without infinite traversal and excludes the starting node', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('a'), makeMachine('b'), makeMachine('c')],
      services: [],
      relationships: [
        makeRelationship('r-ab', { kind: 'machine', id: 'a' }, { kind: 'machine', id: 'b' }, { type: 'trusts' }),
        makeRelationship('r-bc', { kind: 'machine', id: 'b' }, { kind: 'machine', id: 'c' }, { type: 'trusts' }),
        makeRelationship('r-ca', { kind: 'machine', id: 'c' }, { kind: 'machine', id: 'a' }, { type: 'trusts' }),
      ],
    })

    const result = analyzeDirectedReachability(graph, { kind: 'machine', id: 'a' })
    expect(result.reachableNodeIds).toEqual(['machine:b', 'machine:c'])
    expect(result.reachableMachineIds).toEqual(['b', 'c'])
    expect(result.reachableServiceIds).toEqual([])
    expect(result.unreachableNodeIds).toEqual([])
  })

  it('throws a meaningful error when starting entity is missing (including empty graphs)', () => {
    const emptyGraph = buildSecurityGraph({
      machines: [],
      services: [],
      relationships: [],
    })

    expect(() =>
      analyzeDirectedReachability(emptyGraph, { kind: 'machine', id: 'missing' }),
    ).toThrow(/does not exist/)
  })
})
