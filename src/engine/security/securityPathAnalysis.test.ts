import { describe, expect, it } from 'vitest'
import type { Machine, Service } from '../../models'
import { analyzeSecurityPaths, buildSecurityGraph } from './index'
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

describe('analyzeSecurityPaths', () => {
  it('finds direct and multi-hop paths to machine and service protected assets', () => {
    const graph = buildSecurityGraph({
      machines: [
        makeMachine('ws', { type: 'workstation', role: 'employee', privilegeLevel: 'standard' }),
        makeMachine('auth', {
          role: 'authentication',
          privilegeLevel: 'elevated',
          isAuthenticationProvider: true,
        }),
        makeMachine('db', { role: 'database', privilegeLevel: 'admin' }),
        makeMachine('unlisted', { privilegeLevel: 'admin' }),
      ],
      services: [makeService('db-api', 'db', { priority: 'critical' })],
      relationships: [
        makeRelationship('r1', { kind: 'machine', id: 'ws' }, { kind: 'machine', id: 'auth' }, {
          type: 'authenticates_to',
          trustLevel: 'medium',
        }),
        makeRelationship('r2', { kind: 'machine', id: 'auth' }, { kind: 'machine', id: 'db' }, {
          type: 'administers',
          accessLevel: 'admin',
          trustLevel: 'high',
        }),
        makeRelationship('r3', { kind: 'machine', id: 'db' }, { kind: 'service', id: 'db-api' }, {
          type: 'accesses',
          trustLevel: 'low',
        }),
        makeRelationship('r4', { kind: 'machine', id: 'ws' }, { kind: 'machine', id: 'unlisted' }),
      ],
    })

    const result = analyzeSecurityPaths(graph, {
      start: { kind: 'machine', id: 'ws' },
      protectedAssets: [
        { kind: 'machine', id: 'db' },
        { kind: 'service', id: 'db-api' },
      ],
    })

    // Unlisted machine is NOT implicitly treated as protected
    expect(result.assets.map((a) => a.assetNodeId)).toEqual(['machine:db', 'service:db-api'])
    expect(result.anyTruncated).toBe(false)
    expect(result.totalEnumeratedPathCount).toBe(2)

    const dbAsset = result.assets[0]
    expect(dbAsset.isReachable).toBe(true)
    expect(dbAsset.pathCount).toBe(1)
    expect(dbAsset.isTruncated).toBe(false)
    expect(dbAsset.paths[0].nodeIds).toEqual(['machine:ws', 'machine:auth', 'machine:db'])
    expect(dbAsset.paths[0].relationshipIds).toEqual(['r1', 'r2'])
    expect(dbAsset.paths[0].privilegeTransitionCount).toBe(2) // standard -> elevated -> admin
    expect(dbAsset.paths[0].passesThroughAuthenticationProvider).toBe(true)
    expect(dbAsset.paths[0].containsHighTrustRelationship).toBe(true)
    expect(dbAsset.involvesAuthenticationProvider).toBe(true)
    expect(dbAsset.authenticationProviderMachineIds).toEqual(['auth'])
    expect(dbAsset.involvesHighTrustRelationship).toBe(true)
    expect(dbAsset.highTrustRelationshipIds).toEqual(['r2'])
    expect(dbAsset.participatingMachineIds).toEqual(['auth', 'db', 'ws'])
    expect(dbAsset.participatingRelationshipIds).toEqual(['r1', 'r2'])
    expect(dbAsset.privilegeTransitionCounts).toEqual([2])

    const apiAsset = result.assets[1]
    expect(apiAsset.isReachable).toBe(true)
    expect(apiAsset.pathCount).toBe(1)
    expect(apiAsset.paths[0].nodeIds).toEqual([
      'machine:ws',
      'machine:auth',
      'machine:db',
      'service:db-api',
    ])
    expect(apiAsset.paths[0].relationshipIds).toEqual(['r1', 'r2', 'r3'])
    // Service node has no privilege level, so transition count remains 2
    expect(apiAsset.paths[0].privilegeTransitionCount).toBe(2)
  })

  it('finds multiple distinct paths including parallel relationships between the same pair', () => {
    const graph = buildSecurityGraph({
      machines: [
        makeMachine('a', { privilegeLevel: 'standard' }),
        makeMachine('b', { privilegeLevel: 'standard' }),
        makeMachine('c', { privilegeLevel: 'admin' }),
      ],
      services: [],
      relationships: [
        makeRelationship('r-ac-1', { kind: 'machine', id: 'a' }, { kind: 'machine', id: 'c' }, { type: 'accesses' }),
        makeRelationship('r-ac-2', { kind: 'machine', id: 'a' }, { kind: 'machine', id: 'c' }, { type: 'trusts', trustLevel: 'high' }),
        makeRelationship('r-ab', { kind: 'machine', id: 'a' }, { kind: 'machine', id: 'b' }),
        makeRelationship('r-bc', { kind: 'machine', id: 'b' }, { kind: 'machine', id: 'c' }),
      ],
    })

    const result = analyzeSecurityPaths(graph, {
      start: { kind: 'machine', id: 'a' },
      protectedAssets: [{ kind: 'machine', id: 'c' }],
    })

    const target = result.assets[0]
    expect(target.pathCount).toBe(3)
    expect(target.isTruncated).toBe(false)
    expect(target.paths.map((p) => p.relationshipIds)).toEqual([
      ['r-ac-1'],
      ['r-ac-2'],
      ['r-ab', 'r-bc'],
    ])
    expect(target.highTrustRelationshipIds).toEqual(['r-ac-2'])
  })

  it('skips service nodes when counting privilege transitions without inventing service privilege levels', () => {
    const graph = buildSecurityGraph({
      machines: [
        makeMachine('m1', { privilegeLevel: 'standard' }),
        makeMachine('m2', { privilegeLevel: 'standard' }),
        makeMachine('m3', { privilegeLevel: 'admin' }),
      ],
      services: [makeService('s1', 'm1'), makeService('s2', 'm2')],
      relationships: [
        makeRelationship('r1', { kind: 'machine', id: 'm1' }, { kind: 'service', id: 's1' }),
        makeRelationship('r2', { kind: 'service', id: 's1' }, { kind: 'machine', id: 'm2' }),
        makeRelationship('r3', { kind: 'machine', id: 'm2' }, { kind: 'service', id: 's2' }),
        makeRelationship('r4', { kind: 'service', id: 's2' }, { kind: 'machine', id: 'm3' }),
      ],
    })

    const result = analyzeSecurityPaths(graph, {
      start: { kind: 'machine', id: 'm1' },
      protectedAssets: [{ kind: 'machine', id: 'm3' }],
    })

    // Machine privilege sequence: standard -> standard -> admin => 1 transition
    expect(result.assets[0].paths[0].privilegeTransitionCount).toBe(1)
  })

  it('handles directed cycles without repeating nodes or infinite loops', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('a'), makeMachine('b'), makeMachine('c'), makeMachine('d')],
      services: [],
      relationships: [
        makeRelationship('r-ab', { kind: 'machine', id: 'a' }, { kind: 'machine', id: 'b' }),
        makeRelationship('r-bc', { kind: 'machine', id: 'b' }, { kind: 'machine', id: 'c' }),
        makeRelationship('r-cb', { kind: 'machine', id: 'c' }, { kind: 'machine', id: 'b' }),
        makeRelationship('r-ca', { kind: 'machine', id: 'c' }, { kind: 'machine', id: 'a' }),
        makeRelationship('r-cd', { kind: 'machine', id: 'c' }, { kind: 'machine', id: 'd' }),
      ],
    })

    const result = analyzeSecurityPaths(graph, {
      start: { kind: 'machine', id: 'a' },
      protectedAssets: [{ kind: 'machine', id: 'd' }],
    })

    const d = result.assets[0]
    expect(d.pathCount).toBe(1)
    expect(d.isTruncated).toBe(false)
    expect(d.paths[0].nodeIds).toEqual(['machine:a', 'machine:b', 'machine:c', 'machine:d'])
    expect(new Set(d.paths[0].nodeIds).size).toBe(d.paths[0].nodeIds.length)
  })

  it('ignores disabled relationships and reports unreachable protected assets accurately', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('src'), makeMachine('mid'), makeMachine('target')],
      services: [],
      relationships: [
        makeRelationship('r1', { kind: 'machine', id: 'src' }, { kind: 'machine', id: 'mid' }),
        makeRelationship(
          'r2-off',
          { kind: 'machine', id: 'mid' },
          { kind: 'machine', id: 'target' },
          { isEnabled: false, trustLevel: 'high' },
        ),
      ],
    })

    const result = analyzeSecurityPaths(graph, {
      start: { kind: 'machine', id: 'src' },
      protectedAssets: [{ kind: 'machine', id: 'target' }],
    })

    expect(result.assets[0]).toEqual({
      asset: { kind: 'machine', id: 'target' },
      assetNodeId: 'machine:target',
      isReachable: false,
      pathCount: 0,
      isTruncated: false,
      paths: [],
      involvesAuthenticationProvider: false,
      authenticationProviderMachineIds: [],
      involvesHighTrustRelationship: false,
      highTrustRelationshipIds: [],
      participatingMachineIds: [],
      participatingRelationshipIds: [],
      privilegeTransitionCounts: [],
    })
    expect(result.totalEnumeratedPathCount).toBe(0)
    expect(result.anyTruncated).toBe(false)
  })

  it('enforces maxPathsPerDestination and reports truncation only when more paths exist', () => {
    // 4 parallel paths from start to dest: r1, r2, r3, r4
    const graph = buildSecurityGraph({
      machines: [makeMachine('start'), makeMachine('dest')],
      services: [],
      relationships: [
        makeRelationship('r1', { kind: 'machine', id: 'start' }, { kind: 'machine', id: 'dest' }),
        makeRelationship('r2', { kind: 'machine', id: 'start' }, { kind: 'machine', id: 'dest' }),
        makeRelationship('r3', { kind: 'machine', id: 'start' }, { kind: 'machine', id: 'dest' }),
        makeRelationship('r4', { kind: 'machine', id: 'start' }, { kind: 'machine', id: 'dest' }),
      ],
    })

    // Limit strictly smaller than total paths => truncated
    const truncated = analyzeSecurityPaths(graph, {
      start: { kind: 'machine', id: 'start' },
      protectedAssets: [{ kind: 'machine', id: 'dest' }],
      maxPathsPerDestination: 2,
    })
    expect(truncated.assets[0].pathCount).toBe(2)
    expect(truncated.assets[0].isTruncated).toBe(true)
    expect(truncated.anyTruncated).toBe(true)
    expect(truncated.totalEnumeratedPathCount).toBe(2)

    // Limit exactly equal to total paths => NOT truncated
    const exactFit = analyzeSecurityPaths(graph, {
      start: { kind: 'machine', id: 'start' },
      protectedAssets: [{ kind: 'machine', id: 'dest' }],
      maxPathsPerDestination: 4,
    })
    expect(exactFit.assets[0].pathCount).toBe(4)
    expect(exactFit.assets[0].isTruncated).toBe(false)
    expect(exactFit.anyTruncated).toBe(false)
  })

  it('rejects invalid path limits, missing entities, and empty graph starts', () => {
    const graph = buildSecurityGraph({
      machines: [makeMachine('a'), makeMachine('b')],
      services: [],
      relationships: [makeRelationship('r1', { kind: 'machine', id: 'a' }, { kind: 'machine', id: 'b' })],
    })

    for (const invalidLimit of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        analyzeSecurityPaths(graph, {
          start: { kind: 'machine', id: 'a' },
          protectedAssets: [{ kind: 'machine', id: 'b' }],
          maxPathsPerDestination: invalidLimit,
        }),
      ).toThrow(/maxPathsPerDestination/)
    }

    expect(() =>
      analyzeSecurityPaths(graph, {
        start: { kind: 'machine', id: 'a' },
        protectedAssets: [{ kind: 'machine', id: 'missing' }],
      }),
    ).toThrow(/Protected asset "machine:missing"/)

    const emptyGraph = buildSecurityGraph({ machines: [], services: [], relationships: [] })
    expect(() =>
      analyzeSecurityPaths(emptyGraph, {
        start: { kind: 'machine', id: 'a' },
        protectedAssets: [],
      }),
    ).toThrow(/does not exist/)
  })

  it('produces deterministic results independent of input ordering and never mutates the graph', () => {
    const m1 = makeMachine('m1', { privilegeLevel: 'standard' })
    const m2 = makeMachine('m2', { privilegeLevel: 'elevated', isAuthenticationProvider: true })
    const m3 = makeMachine('m3', { privilegeLevel: 'admin' })
    const r1 = makeRelationship('r1', { kind: 'machine', id: 'm1' }, { kind: 'machine', id: 'm2' })
    const r2 = makeRelationship('r2', { kind: 'machine', id: 'm2' }, { kind: 'machine', id: 'm3' }, { trustLevel: 'high' })
    const r3 = makeRelationship('r3', { kind: 'machine', id: 'm1' }, { kind: 'machine', id: 'm3' })

    const graphA = buildSecurityGraph({ machines: [m1, m2, m3], services: [], relationships: [r1, r2, r3] })
    const graphB = buildSecurityGraph({ machines: [m3, m1, m2], services: [], relationships: [r3, r1, r2] })
    const snapshot = {
      nodeIds: [...graphA.nodeIds],
      relationships: structuredClone(graphA.relationships),
    }

    const resultA = analyzeSecurityPaths(graphA, {
      start: { kind: 'machine', id: 'm1' },
      protectedAssets: [
        { kind: 'machine', id: 'm3' },
        { kind: 'machine', id: 'm2' },
        { kind: 'machine', id: 'm3' }, // duplicate asset entry
      ],
    })
    const resultB = analyzeSecurityPaths(graphB, {
      start: { kind: 'machine', id: 'm1' },
      protectedAssets: [
        { kind: 'machine', id: 'm2' },
        { kind: 'machine', id: 'm3' },
      ],
    })

    expect(resultA).toEqual(resultB)
    expect(graphA.nodeIds).toEqual(snapshot.nodeIds)
    expect(graphA.relationships).toEqual(snapshot.relationships)
  })
})
