import { describe, expect, it } from 'vitest'
import type { Machine, Service } from '../../models'
import { buildSecurityGraph, toSecurityNodeId } from './index'
import type { SecurityRelationship } from './index'

function makeMachine(id: string, overrides: Partial<Machine> = {}): Machine {
  return {
    id,
    name: `Machine ${id}`,
    type: 'server',
    role: 'application',
    privilegeLevel: 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 0.4,
    exposureLevel: 0.5,
    isAuthenticationProvider: false,
    accessScope: ['internal'],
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
    priority: 'high',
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

describe('buildSecurityGraph', () => {
  it('represents machine and service nodes distinctly even when raw IDs match', () => {
    const graph = buildSecurityGraph({
      machines: [
        makeMachine('auth', {
          role: 'authentication',
          isAuthenticationProvider: true,
          privilegeLevel: 'admin',
        }),
      ],
      services: [makeService('auth', 'auth', { priority: 'critical' })],
      relationships: [
        makeRelationship(
          'rel-1',
          { kind: 'machine', id: 'auth' },
          { kind: 'service', id: 'auth' },
          { type: 'administers', accessLevel: 'admin', trustLevel: 'high' },
        ),
      ],
    })

    expect(graph.machineNodeIds).toEqual(['machine:auth'])
    expect(graph.serviceNodeIds).toEqual(['service:auth'])
    expect(graph.nodeIds).toEqual(['machine:auth', 'service:auth'])

    const machineNode = graph.nodes.get('machine:auth')
    const serviceNode = graph.nodes.get('service:auth')
    expect(machineNode?.ref).toEqual({ kind: 'machine', id: 'auth' })
    expect(machineNode?.kind === 'machine' && machineNode.entity.isAuthenticationProvider).toBe(true)
    expect(serviceNode?.ref).toEqual({ kind: 'service', id: 'auth' })
    expect(serviceNode?.kind === 'service' && serviceNode.entity.priority).toBe('critical')
    expect(toSecurityNodeId({ kind: 'machine', id: 'auth' })).toBe('machine:auth')
    expect(toSecurityNodeId({ kind: 'service', id: 'auth' })).toBe('service:auth')
  })

  it('preserves relationship direction and never creates reverse edges automatically', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('ws-1', { type: 'workstation', role: 'employee' }), makeMachine('srv-1')],
      services: [makeService('db', 'srv-1')],
      relationships: [
        makeRelationship(
          'rel-access',
          { kind: 'machine', id: 'ws-1' },
          { kind: 'service', id: 'db' },
          { type: 'accesses', accessLevel: 'standard', trustLevel: 'low', requiresAuthentication: true },
        ),
      ],
    })

    const wsOut = graph.outgoingEdges.get('machine:ws-1')!
    const wsIn = graph.incomingEdges.get('machine:ws-1')!
    const dbOut = graph.outgoingEdges.get('service:db')!
    const dbIn = graph.incomingEdges.get('service:db')!

    expect(wsOut).toHaveLength(1)
    expect(wsOut[0].sourceId).toBe('machine:ws-1')
    expect(wsOut[0].targetId).toBe('service:db')
    expect(wsOut[0].relationship.type).toBe('accesses')
    expect(wsOut[0].relationship.accessLevel).toBe('standard')
    expect(wsOut[0].relationship.trustLevel).toBe('low')
    expect(wsOut[0].relationship.requiresAuthentication).toBe(true)

    expect(wsIn).toHaveLength(0)
    expect(dbOut).toHaveLength(0)
    expect(dbIn).toHaveLength(1)
    expect(dbIn[0].id).toBe('rel-access')
  })

  it('excludes disabled relationships from active adjacency while keeping metadata', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('admin', { role: 'administrator', privilegeLevel: 'admin' }), makeMachine('db-host')],
      services: [],
      relationships: [
        makeRelationship(
          'rel-enabled',
          { kind: 'machine', id: 'admin' },
          { kind: 'machine', id: 'db-host' },
          { type: 'administers', accessLevel: 'admin', trustLevel: 'high', isEnabled: true },
        ),
        makeRelationship(
          'rel-disabled',
          { kind: 'machine', id: 'admin' },
          { kind: 'machine', id: 'db-host' },
          { type: 'trusts', accessLevel: 'elevated', trustLevel: 'medium', isEnabled: false },
        ),
      ],
    })

    expect(graph.relationships).toHaveLength(2)
    expect(graph.relationships.find((r) => r.id === 'rel-disabled')?.isEnabled).toBe(false)

    const out = graph.outgoingEdges.get('machine:admin')!
    const inc = graph.incomingEdges.get('machine:db-host')!
    expect(out.map((e) => e.id)).toEqual(['rel-enabled'])
    expect(inc.map((e) => e.id)).toEqual(['rel-enabled'])
  })

  it('supports multiple relationship types between the same entities', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('admin'), makeMachine('auth-srv')],
      services: [],
      relationships: [
        makeRelationship(
          'rel-auth',
          { kind: 'machine', id: 'admin' },
          { kind: 'machine', id: 'auth-srv' },
          { type: 'authenticates_to', accessLevel: 'standard', trustLevel: 'high' },
        ),
        makeRelationship(
          'rel-adm',
          { kind: 'machine', id: 'admin' },
          { kind: 'machine', id: 'auth-srv' },
          { type: 'administers', accessLevel: 'admin', trustLevel: 'high' },
        ),
        makeRelationship(
          'rel-trust',
          { kind: 'machine', id: 'admin' },
          { kind: 'machine', id: 'auth-srv' },
          { type: 'trusts', accessLevel: 'elevated', trustLevel: 'medium', requiresAuthentication: false },
        ),
      ],
    })

    const out = graph.outgoingEdges.get('machine:admin')!
    expect(out).toHaveLength(3)
    expect(out.map((e) => e.relationship.type)).toEqual([
      'administers',
      'authenticates_to',
      'trusts',
    ])
  })

  it('rejects missing source or target entities including mismatched entity kinds', () => {
    const machines = [makeMachine('m-1')]
    const services = [makeService('s-1', 'm-1')]

    expect(() =>
      buildSecurityGraph({
        machines,
        services,
        relationships: [
          makeRelationship(
            'missing-src',
            { kind: 'machine', id: 'missing' },
            { kind: 'service', id: 's-1' },
          ),
        ],
      }),
    ).toThrow(/missing source entity "machine:missing"/)

    expect(() =>
      buildSecurityGraph({
        machines,
        services,
        relationships: [
          makeRelationship(
            'missing-tgt',
            { kind: 'machine', id: 'm-1' },
            { kind: 'service', id: 'missing' },
          ),
        ],
      }),
    ).toThrow(/missing target entity "service:missing"/)

    // Referencing a service ID with kind 'machine' must fail
    expect(() =>
      buildSecurityGraph({
        machines,
        services,
        relationships: [
          makeRelationship(
            'wrong-kind',
            { kind: 'machine', id: 'm-1' },
            { kind: 'machine', id: 's-1' },
          ),
        ],
      }),
    ).toThrow(/missing target entity "machine:s-1"/)
  })

  it('rejects duplicate relationship IDs and self-referencing relationships', () => {
    const machines = [makeMachine('m-1'), makeMachine('m-2')]

    expect(() =>
      buildSecurityGraph({
        machines,
        services: [],
        relationships: [
          makeRelationship('dup', { kind: 'machine', id: 'm-1' }, { kind: 'machine', id: 'm-2' }),
          makeRelationship('dup', { kind: 'machine', id: 'm-2' }, { kind: 'machine', id: 'm-1' }),
        ],
      }),
    ).toThrow(/Duplicate security relationship id/)

    expect(() =>
      buildSecurityGraph({
        machines,
        services: [],
        relationships: [
          makeRelationship('self', { kind: 'machine', id: 'm-1' }, { kind: 'machine', id: 'm-1' }),
        ],
      }),
    ).toThrow(/same entity/)
  })

  it('does not mutate input objects and isolates the graph from later external mutations', () => {
    const machines = [makeMachine('m-1', { accessScope: ['finance'] }), makeMachine('m-2')]
    const services = [makeService('s-1', 'm-2', { dependencyIds: ['dep-a'] })]
    const relationships = [
      makeRelationship(
        'rel-1',
        { kind: 'machine', id: 'm-1' },
        { kind: 'service', id: 's-1' },
        { trustLevel: 'high' },
      ),
    ]

    const input = { machines, services, relationships }
    const snapshot = structuredClone(input)
    const graph = buildSecurityGraph(input)

    expect(input).toEqual(snapshot)

    // Mutate inputs after graph construction; graph must stay isolated
    machines[0].accessScope.push('mutated')
    services[0].dependencyIds.push('mutated')
    ;(relationships[0] as { trustLevel: SecurityRelationship['trustLevel'] }).trustLevel = 'low'

    const machineNode = graph.nodes.get('machine:m-1')
    const serviceNode = graph.nodes.get('service:s-1')
    expect(machineNode?.kind === 'machine' && machineNode.entity.accessScope).toEqual(['finance'])
    expect(serviceNode?.kind === 'service' && serviceNode.entity.dependencyIds).toEqual(['dep-a'])
    expect(graph.relationships[0].trustLevel).toBe('high')
  })

  it('handles empty security models cleanly', () => {
    const graph = buildSecurityGraph({
      machines: [],
      services: [],
      relationships: [],
    })

    expect(graph.nodes.size).toBe(0)
    expect(graph.nodeIds).toEqual([])
    expect(graph.machineNodeIds).toEqual([])
    expect(graph.serviceNodeIds).toEqual([])
    expect(graph.relationships).toEqual([])
    expect(graph.outgoingEdges.size).toBe(0)
    expect(graph.incomingEdges.size).toBe(0)
  })
})
