import { describe, expect, it } from 'vitest'
import type { Connection, Machine, Network, NetworkSegment, TopologyType } from '../../models'
import { generateTopology } from '../network'
import {
  analyzeNetworkCriticality,
  buildAnalysisGraph,
  countReachablePairs,
} from './index'
import type { NetworkCriticalityProfile } from './index'

function makeMachine(
  id: string,
  type: Machine['type'] = 'workstation',
  role: Machine['role'] = 'employee',
): Machine {
  return {
    id,
    name: id,
    type,
    role,
    privilegeLevel: type === 'switch' ? 'admin' : 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 0.3,
    exposureLevel: 0.3,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
  }
}

function makeSegment(id: string): NetworkSegment {
  return { id, name: id, type: 'bus' }
}

function makeConnection(
  id: string,
  sourceId: string,
  targetId: string,
  allowsCommunication = true,
): Connection {
  return {
    id,
    sourceId,
    targetId,
    type: 'ethernet',
    allowsCommunication,
  }
}

function makeNetwork(
  id: string,
  machines: Machine[],
  connections: Connection[],
  segments: NetworkSegment[] = [],
  topology: TopologyType = 'hybrid',
): Network {
  return {
    id,
    name: id,
    topology,
    machines,
    segments,
    connections,
  }
}

function getProfile(
  profiles: NetworkCriticalityProfile[],
  machineId: string,
): NetworkCriticalityProfile {
  const found = profiles.find((p) => p.machineId === machineId)
  if (!found) {
    throw new Error(`Profile not found for machine "${machineId}".`)
  }
  return found
}

function assertAllFinite(profiles: NetworkCriticalityProfile[]): void {
  for (const p of profiles) {
    expect(Number.isFinite(p.degree)).toBe(true)
    expect(Number.isFinite(p.normalizedDegree)).toBe(true)
    expect(Number.isFinite(p.betweenness)).toBe(true)
    expect(Number.isFinite(p.closeness)).toBe(true)
    expect(Number.isFinite(p.connectivityImpact)).toBe(true)
    expect(Number.isFinite(p.connectivityImpactRatio)).toBe(true)
  }
}

describe('analyzeNetworkCriticality', () => {
  it('computes exact metrics for a star network (1 switch + 4 endpoints)', () => {
    const network = generateTopology({
      topology: 'star',
      endpointCount: 4,
      networkName: 'Star Analysis',
      seed: 10,
    })

    const analysis = analyzeNetworkCriticality(network)
    const switchId = network.machines.find((m) => m.type === 'switch')!.id
    const leafIds = network.machines.filter((m) => m.type === 'workstation').map((m) => m.id)

    expect(analysis.machineCount).toBe(5)
    expect(analysis.segmentCount).toBe(0)
    expect(analysis.baselineReachablePairs).toBe(10)
    expect(analysis.articulationPointIds).toEqual([switchId])
    assertAllFinite(analysis.profiles)

    const sw = getProfile(analysis.profiles, switchId)
    expect(sw.degree).toBe(4)
    expect(sw.normalizedDegree).toBeCloseTo(1.0)
    expect(sw.betweenness).toBeCloseTo(1.0)
    expect(sw.closeness).toBeCloseTo(1.0)
    expect(sw.isArticulationPoint).toBe(true)
    // Remaining 4 leaves: 6 pairs before removal, 0 pairs after removal => impact 6, ratio 1.0
    expect(sw.connectivityImpact).toBe(6)
    expect(sw.connectivityImpactRatio).toBeCloseTo(1.0)

    for (const leafId of leafIds) {
      const leaf = getProfile(analysis.profiles, leafId)
      expect(leaf.degree).toBe(1)
      expect(leaf.normalizedDegree).toBeCloseTo(0.25)
      expect(leaf.betweenness).toBeCloseTo(0)
      // (1 + 1/2 + 1/2 + 1/2) / 4 = 0.625
      expect(leaf.closeness).toBeCloseTo(0.625)
      expect(leaf.isArticulationPoint).toBe(false)
      // Remaining 4 machines stay fully connected through switch => impact 0
      expect(leaf.connectivityImpact).toBe(0)
      expect(leaf.connectivityImpactRatio).toBe(0)
    }

    expect(analysis.rankings.betweenness[0]).toEqual({
      machineId: switchId,
      value: 1,
      rank: 1,
    })
  })

  it('computes exact metrics for a 4-node ring network with no articulation points', () => {
    const network = generateTopology({
      topology: 'ring',
      endpointCount: 4,
      networkName: 'Ring Analysis',
      seed: 11,
    })

    const analysis = analyzeNetworkCriticality(network)
    expect(analysis.baselineReachablePairs).toBe(6)
    expect(analysis.articulationPointIds).toEqual([])
    assertAllFinite(analysis.profiles)

    for (const p of analysis.profiles) {
      expect(p.degree).toBe(2)
      expect(p.normalizedDegree).toBeCloseTo(2 / 3)
      // Each node sits on 1 of 2 tied shortest paths between opposite nodes => raw 0.5, norm = 0.5 / 3
      expect(p.betweenness).toBeCloseTo(1 / 6)
      // (1 + 1 + 1/2) / 3 = 5/6
      expect(p.closeness).toBeCloseTo(5 / 6)
      expect(p.isArticulationPoint).toBe(false)
      // Removing a node leaves the other 3 connected as a path => 3 before, 3 after => impact 0
      expect(p.connectivityImpact).toBe(0)
      expect(p.connectivityImpactRatio).toBe(0)
    }
  })

  it('computes exact metrics for a complete 4-node mesh', () => {
    const network = generateTopology({
      topology: 'mesh',
      endpointCount: 4,
      networkName: 'Mesh Analysis',
      seed: 12,
    })

    const analysis = analyzeNetworkCriticality(network)
    expect(analysis.baselineReachablePairs).toBe(6)
    expect(analysis.articulationPointIds).toEqual([])
    assertAllFinite(analysis.profiles)

    for (const p of analysis.profiles) {
      expect(p.degree).toBe(3)
      expect(p.normalizedDegree).toBeCloseTo(1.0)
      expect(p.betweenness).toBeCloseTo(0)
      expect(p.closeness).toBeCloseTo(1.0)
      expect(p.isArticulationPoint).toBe(false)
      // Remaining 3 machines stay directly connected => impact 0
      expect(p.connectivityImpact).toBe(0)
      expect(p.connectivityImpactRatio).toBe(0)
    }
  })

  it('computes exact metrics for a tree network (1 root + 2 branch switches + 4 endpoints)', () => {
    const network = generateTopology({
      topology: 'tree',
      endpointCount: 4,
      networkName: 'Tree Analysis',
      seed: 13,
    })

    const analysis = analyzeNetworkCriticality(network)
    const switches = network.machines.filter((m) => m.type === 'switch')
    const rootSwitch = switches.find((s) => s.name === 'Root Switch')!
    const branchSwitches = switches.filter((s) => s.name.startsWith('Branch Switch'))
    const endpoints = network.machines.filter((m) => m.type === 'workstation')

    expect(analysis.machineCount).toBe(7)
    // 7 * 6 / 2 = 21 pairs
    expect(analysis.baselineReachablePairs).toBe(21)
    expect(analysis.articulationPointIds.sort()).toEqual(
      [rootSwitch.id, ...branchSwitches.map((b) => b.id)].sort(),
    )
    assertAllFinite(analysis.profiles)

    const root = getProfile(analysis.profiles, rootSwitch.id)
    expect(root.degree).toBe(2)
    expect(root.normalizedDegree).toBeCloseTo(2 / 6)
    // Root sits on all 3 * 3 = 9 shortest paths between the two subtrees; norm factor = 6*5/2 = 15
    expect(root.betweenness).toBeCloseTo(9 / 15)
    // Distances from root: 2 at d=1, 4 at d=2 => (2 + 2) / 6 = 4/6
    expect(root.closeness).toBeCloseTo(4 / 6)
    expect(root.isArticulationPoint).toBe(true)
    // Removing root: remaining 6 machines had 15 pairs before, split into two size-3 components (6 pairs) => impact 9
    expect(root.connectivityImpact).toBe(9)
    expect(root.connectivityImpactRatio).toBeCloseTo(9 / 15)

    for (const branchSw of branchSwitches) {
      const branch = getProfile(analysis.profiles, branchSw.id)
      expect(branch.degree).toBe(3)
      expect(branch.isArticulationPoint).toBe(true)
      // Branch separates 2 leaves from {root, otherBranch, 2 other leaves} (4 nodes):
      // 2*4 = 8 paths through branch + 1 path between its 2 leaves = 9 => 9/15
      expect(branch.betweenness).toBeCloseTo(9 / 15)
      // Remaining 6 machines had 15 pairs before; 2 isolated leaves + size-4 component (6 pairs) => impact 9
      expect(branch.connectivityImpact).toBe(9)
      expect(branch.connectivityImpactRatio).toBeCloseTo(9 / 15)
    }

    for (const ep of endpoints) {
      const leaf = getProfile(analysis.profiles, ep.id)
      expect(leaf.degree).toBe(1)
      expect(leaf.betweenness).toBeCloseTo(0)
      expect(leaf.isArticulationPoint).toBe(false)
      // Remaining 6 machines stay fully connected => 15 before, 15 after => impact 0
      expect(leaf.connectivityImpact).toBe(0)
      expect(leaf.connectivityImpactRatio).toBe(0)
    }
  })

  it('handles disconnected networks without NaN or Infinity', () => {
    const network = makeNetwork(
      'net-disconnected',
      [makeMachine('A'), makeMachine('B'), makeMachine('C'), makeMachine('D')],
      [makeConnection('c1', 'A', 'B'), makeConnection('c2', 'B', 'C')],
    )

    const analysis = analyzeNetworkCriticality(network)
    // Component {A,B,C} => 3 pairs; component {D} => 0 pairs
    expect(analysis.baselineReachablePairs).toBe(3)
    expect(analysis.articulationPointIds).toEqual(['B'])
    assertAllFinite(analysis.profiles)

    const b = getProfile(analysis.profiles, 'B')
    // Only pair (A, C) uses B; norm factor for n=4 is 3*2/2 = 3
    expect(b.betweenness).toBeCloseTo(1 / 3)
    // Distances from B: A=1, C=1, D=inf => (1 + 1 + 0) / 3 = 2/3
    expect(b.closeness).toBeCloseTo(2 / 3)
    expect(b.isArticulationPoint).toBe(true)
    // Remaining {A, C, D}: 1 pair ({A, C}) before removal, 0 pairs after => impact 1, ratio 1.0
    expect(b.connectivityImpact).toBe(1)
    expect(b.connectivityImpactRatio).toBeCloseTo(1.0)

    const a = getProfile(analysis.profiles, 'A')
    // Remaining {B, C, D}: 1 pair ({B, C}) before removal, 1 pair after => impact 0
    expect(a.connectivityImpact).toBe(0)
    expect(a.connectivityImpactRatio).toBe(0)

    const d = getProfile(analysis.profiles, 'D')
    expect(d.degree).toBe(0)
    expect(d.normalizedDegree).toBe(0)
    expect(d.betweenness).toBe(0)
    expect(d.closeness).toBe(0)
    expect(d.isArticulationPoint).toBe(false)
    expect(d.connectivityImpact).toBe(0)
    expect(d.connectivityImpactRatio).toBe(0)
  })

  it('handles bus networks with a shared segment correctly and separates physical degree from reachability', () => {
    const network = generateTopology({
      topology: 'bus',
      endpointCount: 5,
      networkName: 'Bus Analysis',
      seed: 14,
    })

    const analysis = analyzeNetworkCriticality(network)
    const busId = network.segments[0].id

    // Segment must NOT appear in profiles or rankings
    expect(analysis.machineCount).toBe(5)
    expect(analysis.segmentCount).toBe(1)
    expect(analysis.profiles).toHaveLength(5)
    expect(analysis.profiles.some((p) => p.machineId === busId)).toBe(false)
    expect(analysis.rankings.degree.some((e) => e.machineId === busId)).toBe(false)

    // 5 mutually reachable machines => 10 pairs
    expect(analysis.baselineReachablePairs).toBe(10)
    expect(analysis.articulationPointIds).toEqual([])
    assertAllFinite(analysis.profiles)

    for (const p of analysis.profiles) {
      // Physical degree counts the single cable to the bus segment, NOT 4 peers
      expect(p.degree).toBe(1)
      // |M| + |S| - 1 = 5 + 1 - 1 = 5
      expect(p.normalizedDegree).toBeCloseTo(1 / 5)
      // Logical reachability through the passive shared bus is 1 hop with no intermediary machine
      expect(p.betweenness).toBeCloseTo(0)
      expect(p.closeness).toBeCloseTo(1.0)
      expect(p.isArticulationPoint).toBe(false)
      // Remaining 4 machines stay mutually reachable via the bus => 6 before, 6 after => impact 0
      expect(p.connectivityImpact).toBe(0)
      expect(p.connectivityImpactRatio).toBe(0)
    }
  })

  it('detects a machine bridging two shared segments as an articulation point', () => {
    const network = makeNetwork(
      'net-bridged-segments',
      [makeMachine('M1'), makeMachine('M2', 'router', 'network'), makeMachine('M3')],
      [
        makeConnection('c1', 'M1', 'SEG1'),
        makeConnection('c2', 'M2', 'SEG1'),
        makeConnection('c3', 'M2', 'SEG2'),
        makeConnection('c4', 'M3', 'SEG2'),
      ],
      [makeSegment('SEG1'), makeSegment('SEG2')],
    )

    const analysis = analyzeNetworkCriticality(network)
    expect(analysis.articulationPointIds).toEqual(['M2'])
    expect(analysis.baselineReachablePairs).toBe(3)

    const m2 = getProfile(analysis.profiles, 'M2')
    expect(m2.degree).toBe(2)
    expect(m2.normalizedDegree).toBeCloseTo(2 / 4) // 3 machines + 2 segments - 1 = 4
    expect(m2.betweenness).toBeCloseTo(1.0)
    expect(m2.closeness).toBeCloseTo(1.0)
    expect(m2.isArticulationPoint).toBe(true)
    // Remaining {M1, M3}: 1 pair before removal, 0 pairs after => impact 1, ratio 1.0
    expect(m2.connectivityImpact).toBe(1)
    expect(m2.connectivityImpactRatio).toBeCloseTo(1.0)

    const m1 = getProfile(analysis.profiles, 'M1')
    expect(m1.degree).toBe(1)
    expect(m1.betweenness).toBeCloseTo(0)
    expect(m1.closeness).toBeCloseTo(0.75) // (1 + 1/2) / 2
    expect(m1.isArticulationPoint).toBe(false)
    // Remaining {M2, M3}: 1 pair before removal, 1 pair after => impact 0
    expect(m1.connectivityImpact).toBe(0)
    expect(m1.connectivityImpactRatio).toBe(0)
  })

  it('does not falsely flag a machine attached to a dead-end segment as an articulation point', () => {
    const network = makeNetwork(
      'net-dead-end-segment',
      [makeMachine('M1'), makeMachine('M2')],
      [makeConnection('c1', 'M1', 'M2'), makeConnection('c2', 'M2', 'SEG_EMPTY')],
      [makeSegment('SEG_EMPTY')],
    )

    const analysis = analyzeNetworkCriticality(network)
    expect(analysis.articulationPointIds).toEqual([])
    expect(getProfile(analysis.profiles, 'M2').isArticulationPoint).toBe(false)
    expect(getProfile(analysis.profiles, 'M2').degree).toBe(2)
  })

  it('identifies articulation points in a two-triangle bridge graph', () => {
    // Triangle (A, B, C) linked via bridge C--D to triangle (D, E, F)
    const network = makeNetwork(
      'net-bridge',
      ['A', 'B', 'C', 'D', 'E', 'F'].map((id) => makeMachine(id)),
      [
        makeConnection('c1', 'A', 'B'),
        makeConnection('c2', 'B', 'C'),
        makeConnection('c3', 'C', 'A'),
        makeConnection('c4', 'C', 'D'),
        makeConnection('c5', 'D', 'E'),
        makeConnection('c6', 'E', 'F'),
        makeConnection('c7', 'F', 'D'),
      ],
    )

    const analysis = analyzeNetworkCriticality(network)
    expect(analysis.articulationPointIds).toEqual(['C', 'D'])
    // 6 * 5 / 2 = 15 pairs
    expect(analysis.baselineReachablePairs).toBe(15)

    // Removing C: remaining 5 machines had 10 pairs before, split into {A, B} (1) and {D, E, F} (3) = 4 after => impact 6
    expect(getProfile(analysis.profiles, 'C').connectivityImpact).toBe(6)
    expect(getProfile(analysis.profiles, 'C').connectivityImpactRatio).toBeCloseTo(6 / 10)
    // Removing A: remaining 5 machines stay connected => 10 before, 10 after => impact 0
    expect(getProfile(analysis.profiles, 'A').connectivityImpact).toBe(0)
    expect(getProfile(analysis.profiles, 'A').connectivityImpactRatio).toBe(0)
  })

  it('handles a single-machine network cleanly with zero denominators', () => {
    const network = makeNetwork('net-single', [makeMachine('ONLY')], [])

    const analysis = analyzeNetworkCriticality(network)
    expect(analysis.machineCount).toBe(1)
    expect(analysis.baselineReachablePairs).toBe(0)
    expect(analysis.articulationPointIds).toEqual([])
    assertAllFinite(analysis.profiles)

    expect(analysis.profiles[0]).toEqual({
      machineId: 'ONLY',
      degree: 0,
      normalizedDegree: 0,
      betweenness: 0,
      closeness: 0,
      isArticulationPoint: false,
      connectivityImpact: 0,
      connectivityImpactRatio: 0,
    })
  })

  it('handles two-machine connected and disconnected edge cases with zero denominator', () => {
    const connected = makeNetwork(
      'net-two-connected',
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('c1', 'A', 'B')],
    )
    const connectedAnalysis = analyzeNetworkCriticality(connected)
    expect(connectedAnalysis.baselineReachablePairs).toBe(1)
    assertAllFinite(connectedAnalysis.profiles)
    for (const p of connectedAnalysis.profiles) {
      // Excluding either machine leaves only 1 remaining machine => 0 pairs before & after
      expect(p.connectivityImpact).toBe(0)
      expect(p.connectivityImpactRatio).toBe(0)
      expect(p.isArticulationPoint).toBe(false)
    }

    const disconnected = makeNetwork(
      'net-two-disconnected',
      [makeMachine('A'), makeMachine('B')],
      [],
    )
    const disconnectedAnalysis = analyzeNetworkCriticality(disconnected)
    expect(disconnectedAnalysis.baselineReachablePairs).toBe(0)
    assertAllFinite(disconnectedAnalysis.profiles)
    for (const p of disconnectedAnalysis.profiles) {
      expect(p.connectivityImpact).toBe(0)
      expect(p.connectivityImpactRatio).toBe(0)
      expect(p.isArticulationPoint).toBe(false)
    }
  })

  it('produces stable competition rankings when metrics are tied regardless of input order', () => {
    // 4-node star with leaves inserted out of alphabetical order
    const netA = makeNetwork(
      'net-ties',
      [
        makeMachine('Z_leaf'),
        makeMachine('M_leaf'),
        makeMachine('SW', 'switch', 'network'),
        makeMachine('A_leaf'),
      ],
      [
        makeConnection('c1', 'SW', 'Z_leaf'),
        makeConnection('c2', 'SW', 'M_leaf'),
        makeConnection('c3', 'SW', 'A_leaf'),
      ],
    )
    const netB = makeNetwork(
      'net-ties',
      [
        makeMachine('A_leaf'),
        makeMachine('SW', 'switch', 'network'),
        makeMachine('Z_leaf'),
        makeMachine('M_leaf'),
      ],
      [...netA.connections],
    )

    const analysisA = analyzeNetworkCriticality(netA)
    const analysisB = analyzeNetworkCriticality(netB)

    expect(analysisA).toEqual(analysisB)
    expect(analysisA.rankings.degree.map((e) => ({ id: e.machineId, rank: e.rank }))).toEqual([
      { id: 'SW', rank: 1 },
      { id: 'A_leaf', rank: 2 },
      { id: 'M_leaf', rank: 2 },
      { id: 'Z_leaf', rank: 2 },
    ])
  })

  it('excludes disabled connections, ignores duplicates and self-loops, and does not mutate input', () => {
    const network = makeNetwork(
      'net-filter',
      [makeMachine('A'), makeMachine('B'), makeMachine('C')],
      [
        makeConnection('c1', 'A', 'B', true),
        makeConnection('c2', 'B', 'A', true), // duplicate undirected edge
        makeConnection('c3', 'A', 'A', true), // self-loop
        makeConnection('c4', 'B', 'C', false), // communication disabled
      ],
    )
    const snapshot = structuredClone(network)

    const graph = buildAnalysisGraph(network)
    expect(countReachablePairs(graph)).toBe(1)

    const analysis = analyzeNetworkCriticality(network)
    expect(getProfile(analysis.profiles, 'A').degree).toBe(1)
    expect(getProfile(analysis.profiles, 'B').degree).toBe(1)
    expect(getProfile(analysis.profiles, 'C').degree).toBe(0)
    expect(network).toEqual(snapshot)
  })

  it('throws meaningful errors for empty or invalid networks', () => {
    expect(() => analyzeNetworkCriticality(makeNetwork('empty', [], []))).toThrow(/empty network/)

    expect(() =>
      analyzeNetworkCriticality(
        makeNetwork('dup-machine', [makeMachine('A'), makeMachine('A')], []),
      ),
    ).toThrow(/Duplicate machine id/)

    expect(() =>
      analyzeNetworkCriticality(
        makeNetwork(
          'id-collision',
          [makeMachine('X')],
          [],
          [makeSegment('X')],
        ),
      ),
    ).toThrow(/collision/)

    expect(() =>
      analyzeNetworkCriticality(
        makeNetwork('bad-ref', [makeMachine('A')], [makeConnection('c1', 'A', 'MISSING')]),
      ),
    ).toThrow(/unknown targetId/)
  })
})
