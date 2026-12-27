import type { Network } from '../../models'

/**
 * Immutable, undirected, unweighted representation of a `Network` for structural analysis.
 *
 * Two distinct adjacency views are maintained so physical link count and logical
 * machine-to-machine reachability are never conflated:
 *
 * - `physicalAdjacency` (vertices = machines ∪ segments):
 *   Contains deduplicated, non-self-loop edges for every connection with
 *   `allowsCommunication === true`. Used strictly for physical degree calculations so
 *   a machine attached to a shared bus segment has degree 1 rather than `k - 1`.
 *
 * - `logicalAdjacency` (vertices = machines only):
 *   Contains direct machine-to-machine active connections, plus clique edges among all
 *   machines attached to the same connected component of network segments. Because a
 *   passive shared segment allows all attached machines to reach one another without an
 *   intermediary machine, active infrastructure devices (switches, routers, firewalls)
 *   remain explicit graph vertices while shared segments are resolved into mutual
 *   machine reachability.
 */
export interface NetworkAnalysisGraph {
  readonly networkId: string
  readonly machineIds: readonly string[]
  readonly segmentIds: readonly string[]
  readonly physicalAdjacency: ReadonlyMap<string, ReadonlySet<string>>
  readonly logicalAdjacency: ReadonlyMap<string, ReadonlySet<string>>
}

export function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

function addUndirectedEdge(
  adjacency: Map<string, Set<string>>,
  a: string,
  b: string,
): void {
  if (a === b) return
  adjacency.get(a)?.add(b)
  adjacency.get(b)?.add(a)
}

function validateNetwork(network: Network): {
  machineIdSet: Set<string>
  segmentIdSet: Set<string>
} {
  if (!network || typeof network !== 'object') {
    throw new Error('Network must be a valid object.')
  }

  if (!Array.isArray(network.machines) || !Array.isArray(network.segments) || !Array.isArray(network.connections)) {
    throw new Error('Network must define machines, segments, and connections arrays.')
  }

  if (network.machines.length === 0) {
    throw new Error('Cannot analyze an empty network: at least one machine is required.')
  }

  const machineIdSet = new Set<string>()
  for (const machine of network.machines) {
    if (!machine || typeof machine.id !== 'string' || machine.id.trim() === '') {
      throw new Error('Every machine must have a non-empty string id.')
    }
    if (machineIdSet.has(machine.id)) {
      throw new Error(`Duplicate machine id detected: "${machine.id}".`)
    }
    machineIdSet.add(machine.id)
  }

  const segmentIdSet = new Set<string>()
  for (const segment of network.segments) {
    if (!segment || typeof segment.id !== 'string' || segment.id.trim() === '') {
      throw new Error('Every network segment must have a non-empty string id.')
    }
    if (segmentIdSet.has(segment.id)) {
      throw new Error(`Duplicate segment id detected: "${segment.id}".`)
    }
    if (machineIdSet.has(segment.id)) {
      throw new Error(`Entity id collision between machine and segment: "${segment.id}".`)
    }
    segmentIdSet.add(segment.id)
  }

  for (const connection of network.connections) {
    if (!connection || typeof connection.id !== 'string' || connection.id.trim() === '') {
      throw new Error('Every connection must have a non-empty string id.')
    }
    const sourceExists = machineIdSet.has(connection.sourceId) || segmentIdSet.has(connection.sourceId)
    const targetExists = machineIdSet.has(connection.targetId) || segmentIdSet.has(connection.targetId)
    if (!sourceExists) {
      throw new Error(
        `Connection "${connection.id}" references unknown sourceId "${connection.sourceId}".`,
      )
    }
    if (!targetExists) {
      throw new Error(
        `Connection "${connection.id}" references unknown targetId "${connection.targetId}".`,
      )
    }
  }

  return { machineIdSet, segmentIdSet }
}

/**
 * Builds an immutable analysis graph from a `Network` without mutating the input.
 *
 * Only connections with `allowsCommunication === true` are included. Self-loops and
 * duplicate undirected connections are ignored.
 */
export function buildAnalysisGraph(network: Network): NetworkAnalysisGraph {
  const { machineIdSet, segmentIdSet } = validateNetwork(network)

  const machineIds = Array.from(machineIdSet).sort(compareIds)
  const segmentIds = Array.from(segmentIdSet).sort(compareIds)

  const physicalAdjacency = new Map<string, Set<string>>()
  const logicalAdjacency = new Map<string, Set<string>>()

  for (const machineId of machineIds) {
    physicalAdjacency.set(machineId, new Set())
    logicalAdjacency.set(machineId, new Set())
  }
  for (const segmentId of segmentIds) {
    physicalAdjacency.set(segmentId, new Set())
  }

  // Populate physical adjacency (machines ∪ segments) and direct machine-to-machine edges.
  for (const connection of network.connections) {
    if (!connection.allowsCommunication) continue
    if (connection.sourceId === connection.targetId) continue

    addUndirectedEdge(physicalAdjacency, connection.sourceId, connection.targetId)

    if (machineIdSet.has(connection.sourceId) && machineIdSet.has(connection.targetId)) {
      addUndirectedEdge(logicalAdjacency, connection.sourceId, connection.targetId)
    }
  }

  // Expand each connected component of shared segments into mutual machine reachability.
  const visitedSegments = new Set<string>()
  for (const startSegmentId of segmentIds) {
    if (visitedSegments.has(startSegmentId)) continue

    const queue: string[] = [startSegmentId]
    visitedSegments.add(startSegmentId)
    const attachedMachines = new Set<string>()

    while (queue.length > 0) {
      const currentSegmentId = queue.shift()!
      const neighbors = physicalAdjacency.get(currentSegmentId)
      if (!neighbors) continue

      for (const neighborId of neighbors) {
        if (machineIdSet.has(neighborId)) {
          attachedMachines.add(neighborId)
        } else if (segmentIdSet.has(neighborId) && !visitedSegments.has(neighborId)) {
          visitedSegments.add(neighborId)
          queue.push(neighborId)
        }
      }
    }

    const machineList = Array.from(attachedMachines).sort(compareIds)
    for (let i = 0; i < machineList.length; i++) {
      for (let j = i + 1; j < machineList.length; j++) {
        addUndirectedEdge(logicalAdjacency, machineList[i], machineList[j])
      }
    }
  }

  return {
    networkId: network.id,
    machineIds,
    segmentIds,
    physicalAdjacency,
    logicalAdjacency,
  }
}
