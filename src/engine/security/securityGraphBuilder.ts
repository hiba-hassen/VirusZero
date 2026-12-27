import type { Machine, PrivilegeLevel, Service } from '../../models'
import { compareSecurityIds, toSecurityNodeId } from './securityGraph'
import type {
  SecurityGraph,
  SecurityGraphEdge,
  SecurityGraphNode,
} from './securityGraph'
import type {
  SecurityEntityKind,
  SecurityEntityRef,
  SecurityGraphInput,
  SecurityNodeId,
  SecurityRelationship,
  SecurityRelationshipType,
  SecurityTrustLevel,
} from './securityTypes'

const VALID_ENTITY_KINDS: ReadonlySet<SecurityEntityKind> = new Set([
  'machine',
  'service',
])

const VALID_RELATIONSHIP_TYPES: ReadonlySet<SecurityRelationshipType> = new Set([
  'authenticates_to',
  'administers',
  'accesses',
  'trusts',
])

const VALID_ACCESS_LEVELS: ReadonlySet<PrivilegeLevel> = new Set([
  'standard',
  'elevated',
  'admin',
])

const VALID_TRUST_LEVELS: ReadonlySet<SecurityTrustLevel> = new Set([
  'low',
  'medium',
  'high',
])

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

function cloneRelationship(relationship: SecurityRelationship): Readonly<SecurityRelationship> {
  return {
    ...relationship,
    source: { ...relationship.source },
    target: { ...relationship.target },
  }
}

function assertValidEntityRef(
  ref: SecurityEntityRef,
  label: 'source' | 'target',
  relationshipId: string,
): SecurityNodeId {
  if (!ref || typeof ref !== 'object') {
    throw new Error(`Relationship "${relationshipId}" must define a valid ${label} reference.`)
  }
  if (!VALID_ENTITY_KINDS.has(ref.kind)) {
    throw new Error(
      `Relationship "${relationshipId}" has invalid ${label} kind "${String(ref.kind)}".`,
    )
  }
  if (typeof ref.id !== 'string' || ref.id.trim() === '') {
    throw new Error(
      `Relationship "${relationshipId}" must define a non-empty ${label} id.`,
    )
  }
  return toSecurityNodeId(ref)
}

function validateAndCollectNodes(
  input: SecurityGraphInput,
): {
  nodes: Map<SecurityNodeId, SecurityGraphNode>
  machineNodeIds: SecurityNodeId[]
  serviceNodeIds: SecurityNodeId[]
} {
  if (!input || typeof input !== 'object') {
    throw new Error('Security graph input must be a valid object.')
  }
  if (
    !Array.isArray(input.machines) ||
    !Array.isArray(input.services) ||
    !Array.isArray(input.relationships)
  ) {
    throw new Error(
      'Security graph input must define machines, services, and relationships arrays.',
    )
  }

  const nodes = new Map<SecurityNodeId, SecurityGraphNode>()
  const machineNodeIds: SecurityNodeId[] = []
  const serviceNodeIds: SecurityNodeId[] = []

  for (const machine of input.machines) {
    if (!machine || typeof machine.id !== 'string' || machine.id.trim() === '') {
      throw new Error('Every machine must have a non-empty string id.')
    }
    const nodeId: SecurityNodeId = `machine:${machine.id}`
    if (nodes.has(nodeId)) {
      throw new Error(`Duplicate machine id detected: "${machine.id}".`)
    }
    nodes.set(nodeId, {
      kind: 'machine',
      id: nodeId,
      ref: { kind: 'machine', id: machine.id },
      entity: cloneMachine(machine),
    })
    machineNodeIds.push(nodeId)
  }

  for (const service of input.services) {
    if (!service || typeof service.id !== 'string' || service.id.trim() === '') {
      throw new Error('Every service must have a non-empty string id.')
    }
    const nodeId: SecurityNodeId = `service:${service.id}`
    if (nodes.has(nodeId)) {
      throw new Error(`Duplicate service id detected: "${service.id}".`)
    }
    nodes.set(nodeId, {
      kind: 'service',
      id: nodeId,
      ref: { kind: 'service', id: service.id },
      entity: cloneService(service),
    })
    serviceNodeIds.push(nodeId)
  }

  machineNodeIds.sort(compareSecurityIds)
  serviceNodeIds.sort(compareSecurityIds)

  return { nodes, machineNodeIds, serviceNodeIds }
}

/**
 * Builds an immutable, directed `SecurityGraph` from fictional machines, services,
 * and security relationships without mutating the input collections or objects.
 *
 * - Validates unique machine/service/relationship IDs.
 * - Validates that every relationship's typed `source` and `target` exist.
 * - Rejects self-referencing relationships (`source` and `target` resolve to the same node).
 * - Preserves multiple distinct relationships (including different types) between the same pair.
 * - Keeps disabled relationships (`isEnabled === false`) in `relationships` metadata while
 *   excluding them from the active `outgoingEdges` and `incomingEdges` adjacency maps.
 * - Allows empty security models cleanly.
 */
export function buildSecurityGraph(input: SecurityGraphInput): SecurityGraph {
  const { nodes, machineNodeIds, serviceNodeIds } = validateAndCollectNodes(input)
  const nodeIds = [...machineNodeIds, ...serviceNodeIds].sort(compareSecurityIds)

  const outgoingBuckets = new Map<SecurityNodeId, SecurityGraphEdge[]>()
  const incomingBuckets = new Map<SecurityNodeId, SecurityGraphEdge[]>()

  for (const nodeId of nodeIds) {
    outgoingBuckets.set(nodeId, [])
    incomingBuckets.set(nodeId, [])
  }

  const seenRelationshipIds = new Set<string>()
  const relationships: SecurityRelationship[] = []

  for (const rawRelationship of input.relationships) {
    if (
      !rawRelationship ||
      typeof rawRelationship.id !== 'string' ||
      rawRelationship.id.trim() === ''
    ) {
      throw new Error('Every security relationship must have a non-empty string id.')
    }
    if (seenRelationshipIds.has(rawRelationship.id)) {
      throw new Error(`Duplicate security relationship id detected: "${rawRelationship.id}".`)
    }
    seenRelationshipIds.add(rawRelationship.id)

    const sourceId = assertValidEntityRef(rawRelationship.source, 'source', rawRelationship.id)
    const targetId = assertValidEntityRef(rawRelationship.target, 'target', rawRelationship.id)

    if (!nodes.has(sourceId)) {
      throw new Error(
        `Relationship "${rawRelationship.id}" references missing source entity "${sourceId}".`,
      )
    }
    if (!nodes.has(targetId)) {
      throw new Error(
        `Relationship "${rawRelationship.id}" references missing target entity "${targetId}".`,
      )
    }
    if (sourceId === targetId) {
      throw new Error(
        `Relationship "${rawRelationship.id}" cannot reference the same entity "${sourceId}" as both source and target.`,
      )
    }
    if (!VALID_RELATIONSHIP_TYPES.has(rawRelationship.type)) {
      throw new Error(
        `Relationship "${rawRelationship.id}" has unsupported type "${String(rawRelationship.type)}".`,
      )
    }
    if (!VALID_ACCESS_LEVELS.has(rawRelationship.accessLevel)) {
      throw new Error(
        `Relationship "${rawRelationship.id}" has invalid accessLevel "${String(rawRelationship.accessLevel)}".`,
      )
    }
    if (!VALID_TRUST_LEVELS.has(rawRelationship.trustLevel)) {
      throw new Error(
        `Relationship "${rawRelationship.id}" has invalid trustLevel "${String(rawRelationship.trustLevel)}".`,
      )
    }
    if (typeof rawRelationship.requiresAuthentication !== 'boolean') {
      throw new Error(
        `Relationship "${rawRelationship.id}" requires a boolean requiresAuthentication field.`,
      )
    }
    if (typeof rawRelationship.isEnabled !== 'boolean') {
      throw new Error(
        `Relationship "${rawRelationship.id}" requires a boolean isEnabled field.`,
      )
    }

    const relationship = cloneRelationship(rawRelationship)
    relationships.push(relationship)

    if (relationship.isEnabled) {
      const edge: SecurityGraphEdge = {
        id: relationship.id,
        sourceId,
        targetId,
        relationship,
      }
      outgoingBuckets.get(sourceId)!.push(edge)
      incomingBuckets.get(targetId)!.push(edge)
    }
  }

  // Sort deterministically by relationship id for reproducible adjacency ordering.
  relationships.sort((a, b) => compareSecurityIds(a.id, b.id))
  for (const edges of outgoingBuckets.values()) {
    edges.sort((a, b) => compareSecurityIds(a.id, b.id))
  }
  for (const edges of incomingBuckets.values()) {
    edges.sort((a, b) => compareSecurityIds(a.id, b.id))
  }

  return {
    nodes,
    nodeIds,
    machineNodeIds,
    serviceNodeIds,
    relationships,
    outgoingEdges: outgoingBuckets,
    incomingEdges: incomingBuckets,
  }
}
