import { describe, expect, it } from 'vitest'
import type { Network, TopologyType } from '../../models'
import { generateTopology, MIN_ENDPOINT_COUNTS } from './index'

function buildAdjacency(network: Network): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>()

  for (const machine of network.machines) {
    adjacency.set(machine.id, new Set())
  }
  for (const segment of network.segments) {
    adjacency.set(segment.id, new Set())
  }
  for (const connection of network.connections) {
    adjacency.get(connection.sourceId)?.add(connection.targetId)
    adjacency.get(connection.targetId)?.add(connection.sourceId)
  }

  return adjacency
}

function isConnected(network: Network): boolean {
  const adjacency = buildAdjacency(network)
  const nodes = Array.from(adjacency.keys())
  if (nodes.length === 0) return true

  const visited = new Set<string>()
  const queue: string[] = [nodes[0]]
  visited.add(nodes[0])

  while (queue.length > 0) {
    const current = queue.shift()!
    for (const neighbor of adjacency.get(current) ?? []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor)
        queue.push(neighbor)
      }
    }
  }

  return visited.size === nodes.length
}

function hasCycle(network: Network): boolean {
  const adjacency = buildAdjacency(network)
  const visited = new Set<string>()

  function dfs(node: string, parent: string | null): boolean {
    visited.add(node)
    for (const neighbor of adjacency.get(node) ?? []) {
      if (!visited.has(neighbor)) {
        if (dfs(neighbor, node)) return true
      } else if (neighbor !== parent) {
        return true
      }
    }
    return false
  }

  for (const node of adjacency.keys()) {
    if (!visited.has(node) && dfs(node, null)) {
      return true
    }
  }
  return false
}

function assertCommonInvariants(network: Network): void {
  const machineIds = network.machines.map((m) => m.id)
  const segmentIds = network.segments.map((s) => s.id)
  const connectionIds = network.connections.map((c) => c.id)

  // Unique IDs across machines, segments, and connections
  const allEntityIds = [...machineIds, ...segmentIds]
  expect(new Set(machineIds).size).toBe(machineIds.length)
  expect(new Set(segmentIds).size).toBe(segmentIds.length)
  expect(new Set(allEntityIds).size).toBe(allEntityIds.length)
  expect(new Set(connectionIds).size).toBe(connectionIds.length)

  // Valid references, no self-loops, no duplicate undirected connections
  const entityIdSet = new Set(allEntityIds)
  const seenPairs = new Set<string>()

  for (const conn of network.connections) {
    expect(entityIdSet.has(conn.sourceId)).toBe(true)
    expect(entityIdSet.has(conn.targetId)).toBe(true)
    expect(conn.sourceId).not.toBe(conn.targetId)
    expect(conn.allowsCommunication).toBe(true)

    const pair =
      conn.sourceId < conn.targetId
        ? `${conn.sourceId}::${conn.targetId}`
        : `${conn.targetId}::${conn.sourceId}`
    expect(seenPairs.has(pair)).toBe(false)
    seenPairs.add(pair)
  }

  // Entire generated LAN should be connected
  expect(isConnected(network)).toBe(true)
}

const ALL_TOPOLOGIES: TopologyType[] = ['bus', 'star', 'ring', 'mesh', 'tree', 'hybrid']

describe('generateTopology', () => {
  it('generates all six topology types with valid invariants', () => {
    for (const topology of ALL_TOPOLOGIES) {
      const network = generateTopology({
        topology,
        endpointCount: 6,
        networkName: `Test ${topology} LAN`,
        seed: 100,
      })

      expect(network.topology).toBe(topology)
      expect(network.name).toBe(`Test ${topology} LAN`)
      expect(network.id.length).toBeGreaterThan(0)
      assertCommonInvariants(network)
    }
  })

  it('builds a valid bus topology with one shared network segment', () => {
    const endpointCount = 5
    const network = generateTopology({
      topology: 'bus',
      endpointCount,
      networkName: 'Bus Lab',
      seed: 1,
    })

    assertCommonInvariants(network)
    expect(network.segments).toHaveLength(1)
    expect(network.segments[0].type).toBe('bus')
    expect(network.machines).toHaveLength(endpointCount)
    expect(network.connections).toHaveLength(endpointCount)

    const busId = network.segments[0].id
    for (const conn of network.connections) {
      expect([conn.sourceId, conn.targetId]).toContain(busId)
    }
  })

  it('builds a valid star topology with one central switch', () => {
    const endpointCount = 6
    const network = generateTopology({
      topology: 'star',
      endpointCount,
      networkName: 'Star Lab',
      seed: 2,
    })

    assertCommonInvariants(network)
    expect(network.segments).toHaveLength(0)

    const switches = network.machines.filter((m) => m.type === 'switch')
    const endpoints = network.machines.filter((m) => m.type === 'workstation')
    expect(switches).toHaveLength(1)
    expect(switches[0].role).toBe('network')
    expect(endpoints).toHaveLength(endpointCount)
    expect(network.connections).toHaveLength(endpointCount)

    const centralSwitchId = switches[0].id
    const adjacency = buildAdjacency(network)
    expect(adjacency.get(centralSwitchId)?.size).toBe(endpointCount)
    for (const endpoint of endpoints) {
      expect(adjacency.get(endpoint.id)?.size).toBe(1)
      expect(adjacency.get(endpoint.id)?.has(centralSwitchId)).toBe(true)
    }
  })

  it('builds a valid ring topology where every machine has two neighbors', () => {
    const endpointCount = 5
    const network = generateTopology({
      topology: 'ring',
      endpointCount,
      networkName: 'Ring Lab',
      seed: 3,
    })

    assertCommonInvariants(network)
    expect(network.segments).toHaveLength(0)
    expect(network.machines).toHaveLength(endpointCount)
    expect(network.connections).toHaveLength(endpointCount)

    const adjacency = buildAdjacency(network)
    for (const machine of network.machines) {
      expect(adjacency.get(machine.id)?.size).toBe(2)
    }
  })

  it('builds a valid full mesh topology with no duplicate edges', () => {
    const endpointCount = 5
    const network = generateTopology({
      topology: 'mesh',
      endpointCount,
      networkName: 'Mesh Lab',
      seed: 4,
    })

    assertCommonInvariants(network)
    expect(network.segments).toHaveLength(0)
    expect(network.machines).toHaveLength(endpointCount)
    expect(network.connections).toHaveLength((endpointCount * (endpointCount - 1)) / 2)

    const adjacency = buildAdjacency(network)
    for (const machine of network.machines) {
      expect(adjacency.get(machine.id)?.size).toBe(endpointCount - 1)
    }
  })

  it('builds a valid acyclic hierarchical tree topology', () => {
    const endpointCount = 9
    const network = generateTopology({
      topology: 'tree',
      endpointCount,
      networkName: 'Tree Lab',
      seed: 5,
    })

    assertCommonInvariants(network)
    expect(network.segments).toHaveLength(0)
    expect(hasCycle(network)).toBe(false)
    expect(network.connections).toHaveLength(network.machines.length - 1)

    const switches = network.machines.filter((m) => m.type === 'switch')
    const endpoints = network.machines.filter((m) => m.type === 'workstation')
    expect(switches.length).toBeGreaterThanOrEqual(3) // 1 root + >= 2 branches
    expect(endpoints).toHaveLength(endpointCount)

    const adjacency = buildAdjacency(network)
    const switchIds = new Set(switches.map((s) => s.id))
    for (const endpoint of endpoints) {
      const neighbors = Array.from(adjacency.get(endpoint.id) ?? [])
      expect(neighbors).toHaveLength(1)
      expect(switchIds.has(neighbors[0])).toBe(true)
    }
  })

  it('builds a valid hybrid topology with 2 interconnected star groups', () => {
    const endpointCount = 6
    const network = generateTopology({
      topology: 'hybrid',
      endpointCount,
      networkName: 'Hybrid 2-Group Lab',
      seed: 6,
    })

    assertCommonInvariants(network)
    expect(network.segments).toHaveLength(0)

    const switches = network.machines.filter((m) => m.type === 'switch')
    const endpoints = network.machines.filter((m) => m.type === 'workstation')
    expect(switches).toHaveLength(2)
    expect(endpoints).toHaveLength(endpointCount)
    expect(network.connections).toHaveLength(endpointCount + 1)

    const adjacency = buildAdjacency(network)
    expect(adjacency.get(switches[0].id)?.has(switches[1].id)).toBe(true)
    for (const endpoint of endpoints) {
      expect(adjacency.get(endpoint.id)?.size).toBe(1)
    }
  })

  it('builds a valid hybrid topology with 3 star groups on a ring backbone', () => {
    const endpointCount = 9
    const network = generateTopology({
      topology: 'hybrid',
      endpointCount,
      networkName: 'Hybrid 3-Group Lab',
      seed: 7,
    })

    assertCommonInvariants(network)
    expect(network.segments).toHaveLength(0)

    const switches = network.machines.filter((m) => m.type === 'switch')
    const endpoints = network.machines.filter((m) => m.type === 'workstation')
    expect(switches).toHaveLength(3)
    expect(endpoints).toHaveLength(endpointCount)
    expect(network.connections).toHaveLength(endpointCount + 3)

    const adjacency = buildAdjacency(network)
    const switchIds = new Set(switches.map((s) => s.id))
    for (const sw of switches) {
      const switchNeighbors = Array.from(adjacency.get(sw.id) ?? []).filter((id) =>
        switchIds.has(id),
      )
      expect(switchNeighbors).toHaveLength(2)
    }
    for (const endpoint of endpoints) {
      expect(adjacency.get(endpoint.id)?.size).toBe(1)
    }
  })

  it('throws meaningful errors for invalid endpoint counts', () => {
    for (const topology of ALL_TOPOLOGIES) {
      const belowMin = MIN_ENDPOINT_COUNTS[topology] - 1
      expect(() =>
        generateTopology({
          topology,
          endpointCount: belowMin,
          networkName: 'Invalid LAN',
          seed: 42,
        }),
      ).toThrow(/at least/)
    }

    expect(() =>
      generateTopology({
        topology: 'star',
        endpointCount: 0,
        networkName: 'Zero Endpoints',
        seed: 42,
      }),
    ).toThrow(/positive integer/)

    expect(() =>
      generateTopology({
        topology: 'star',
        endpointCount: 3.5,
        networkName: 'Fractional Endpoints',
        seed: 42,
      }),
    ).toThrow(/positive integer/)
  })

  it('throws meaningful errors for invalid network name, topology, or seed', () => {
    expect(() =>
      generateTopology({
        topology: 'star',
        endpointCount: 3,
        networkName: '   ',
        seed: 1,
      }),
    ).toThrow(/non-empty/)

    expect(() =>
      generateTopology({
        topology: 'grid' as TopologyType,
        endpointCount: 4,
        networkName: 'Unknown',
        seed: 1,
      }),
    ).toThrow(/Unsupported topology/)

    expect(() =>
      generateTopology({
        topology: 'star',
        endpointCount: 3,
        networkName: 'Bad Seed',
        seed: Number.NaN,
      }),
    ).toThrow(/finite integer/)
  })

  it('is strictly reproducible with identical seeds and varies with different seeds', () => {
    for (const topology of ALL_TOPOLOGIES) {
      const config = {
        topology,
        endpointCount: 6,
        networkName: `Repro ${topology}`,
        seed: 20261220,
      }
      const first = generateTopology(config)
      const second = generateTopology(config)
      expect(second).toEqual(first)

      const differentSeed = generateTopology({
        ...config,
        seed: 20261221,
      })
      expect(differentSeed.id).not.toBe(first.id)
      expect(differentSeed).not.toEqual(first)
    }
  })
})
