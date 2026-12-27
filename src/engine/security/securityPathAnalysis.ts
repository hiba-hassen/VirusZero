import type { PrivilegeLevel } from '../../models'
import { compareSecurityIds, toSecurityNodeId } from './securityGraph'
import type { SecurityGraph, SecurityGraphEdge } from './securityGraph'
import { analyzeDirectedReachability } from './securityReachability'
import type { SecurityEntityRef, SecurityNodeId } from './securityTypes'

export const DEFAULT_MAX_PATHS_PER_DESTINATION = 100

/**
 * Input options for abstract directed security-path analysis.
 * Only entities explicitly listed in `protectedAssets` are evaluated as targets.
 */
export interface SecurityPathAnalysisOptions {
  readonly start: SecurityEntityRef
  readonly protectedAssets: readonly SecurityEntityRef[]
  /**
   * Maximum number of distinct simple directed paths enumerated per protected asset.
   * Must be a positive finite integer. Defaults to `100`.
   */
  readonly maxPathsPerDestination?: number
}

/**
 * A single simple directed path through active security relationships.
 */
export interface SecurityPath {
  readonly start: SecurityEntityRef
  readonly startNodeId: SecurityNodeId
  readonly destination: SecurityEntityRef
  readonly destinationNodeId: SecurityNodeId
  /** Ordered typed entity IDs from start to destination (inclusive). */
  readonly nodeIds: readonly SecurityNodeId[]
  /** Ordered active security relationship IDs traversed along the path. */
  readonly relationshipIds: readonly string[]
  /** Count of changes between consecutive machine privilege levels along the path. */
  readonly privilegeTransitionCount: number
  /** True iff at least one machine on the path has `isAuthenticationProvider === true`. */
  readonly passesThroughAuthenticationProvider: boolean
  /** True iff at least one traversed relationship has `trustLevel === 'high'`. */
  readonly containsHighTrustRelationship: boolean
}

/**
 * Per-asset security-path analysis summary. Dimensions are kept separate
 * without arbitrary weights or composite scores.
 */
export interface ProtectedAssetPathAnalysis {
  readonly asset: SecurityEntityRef
  readonly assetNodeId: SecurityNodeId
  readonly isReachable: boolean
  /** Number of distinct simple directed paths returned (capped if `isTruncated` is true). */
  readonly pathCount: number
  /** True iff at least one additional simple directed path exists beyond `maxPathsPerDestination`. */
  readonly isTruncated: boolean
  readonly paths: readonly SecurityPath[]
  readonly involvesAuthenticationProvider: boolean
  readonly authenticationProviderMachineIds: readonly string[]
  readonly involvesHighTrustRelationship: boolean
  readonly highTrustRelationshipIds: readonly string[]
  readonly participatingMachineIds: readonly string[]
  readonly participatingRelationshipIds: readonly string[]
  /** Privilege transition count for each enumerated path in the same order as `paths`. */
  readonly privilegeTransitionCounts: readonly number[]
}

/**
 * Overall result of analyzing directed security paths from a starting entity
 * to explicitly configured protected assets.
 */
export interface SecurityPathAnalysisResult {
  readonly start: SecurityEntityRef
  readonly startNodeId: SecurityNodeId
  readonly maxPathsPerDestination: number
  /** Per-asset analysis entries ordered deterministically by `assetNodeId` ascending. */
  readonly assets: readonly ProtectedAssetPathAnalysis[]
  /** Sum of enumerated path counts across protected assets (partial when `anyTruncated` is true). */
  readonly totalEnumeratedPathCount: number
  readonly anyTruncated: boolean
  readonly participatingMachineIds: readonly string[]
  readonly participatingRelationshipIds: readonly string[]
  readonly authenticationProviderMachineIds: readonly string[]
  readonly highTrustRelationshipIds: readonly string[]
}

function validateMaxPaths(limit: number | undefined): number {
  const effectiveLimit = limit ?? DEFAULT_MAX_PATHS_PER_DESTINATION
  if (!Number.isFinite(effectiveLimit) || !Number.isInteger(effectiveLimit) || effectiveLimit < 1) {
    throw new Error(
      `Invalid maxPathsPerDestination (${String(limit)}): expected a positive finite integer.`,
    )
  }
  return effectiveLimit
}

function computeReverseReachableSet(
  graph: SecurityGraph,
  destinationNodeId: SecurityNodeId,
): Set<SecurityNodeId> {
  const canReach = new Set<SecurityNodeId>([destinationNodeId])
  const queue: SecurityNodeId[] = [destinationNodeId]

  while (queue.length > 0) {
    const currentId = queue.shift()!
    const incoming = graph.incomingEdges.get(currentId)
    if (!incoming) continue

    for (const edge of incoming) {
      if (!canReach.has(edge.sourceId)) {
        canReach.add(edge.sourceId)
        queue.push(edge.sourceId)
      }
    }
  }

  return canReach
}

function countMachinePrivilegeTransitions(
  graph: SecurityGraph,
  nodeIds: readonly SecurityNodeId[],
): number {
  // Only machine nodes carry a PrivilegeLevel; service nodes are skipped without inventing one.
  let previousLevel: PrivilegeLevel | null = null
  let transitions = 0

  for (const nodeId of nodeIds) {
    const node = graph.nodes.get(nodeId)
    if (node?.kind !== 'machine') continue

    const currentLevel = node.entity.privilegeLevel
    if (previousLevel !== null && currentLevel !== previousLevel) {
      transitions += 1
    }
    previousLevel = currentLevel
  }

  return transitions
}

function buildSecurityPath(
  graph: SecurityGraph,
  start: SecurityEntityRef,
  startNodeId: SecurityNodeId,
  destination: SecurityEntityRef,
  destinationNodeId: SecurityNodeId,
  nodeIds: readonly SecurityNodeId[],
  edges: readonly SecurityGraphEdge[],
): SecurityPath {
  let passesThroughAuthenticationProvider = false
  for (const nodeId of nodeIds) {
    const node = graph.nodes.get(nodeId)
    if (node?.kind === 'machine' && node.entity.isAuthenticationProvider) {
      passesThroughAuthenticationProvider = true
      break
    }
  }

  let containsHighTrustRelationship = false
  for (const edge of edges) {
    if (edge.relationship.trustLevel === 'high') {
      containsHighTrustRelationship = true
      break
    }
  }

  return {
    start: { kind: start.kind, id: start.id },
    startNodeId,
    destination: { kind: destination.kind, id: destination.id },
    destinationNodeId,
    nodeIds: [...nodeIds],
    relationshipIds: edges.map((edge) => edge.id),
    privilegeTransitionCount: countMachinePrivilegeTransitions(graph, nodeIds),
    passesThroughAuthenticationProvider,
    containsHighTrustRelationship,
  }
}

function comparePaths(a: SecurityPath, b: SecurityPath): number {
  if (a.relationshipIds.length !== b.relationshipIds.length) {
    return a.relationshipIds.length - b.relationshipIds.length
  }

  const nodeKeyA = a.nodeIds.join('>')
  const nodeKeyB = b.nodeIds.join('>')
  const byNodes = compareSecurityIds(nodeKeyA, nodeKeyB)
  if (byNodes !== 0) return byNodes

  return compareSecurityIds(a.relationshipIds.join('>'), b.relationshipIds.join('>'))
}

function getSortedOutgoingEdges(
  graph: SecurityGraph,
  nodeId: SecurityNodeId,
): readonly SecurityGraphEdge[] {
  const edges = graph.outgoingEdges.get(nodeId) ?? []
  return [...edges].sort((a, b) => {
    const byTarget = compareSecurityIds(a.targetId, b.targetId)
    if (byTarget !== 0) return byTarget
    return compareSecurityIds(a.id, b.id)
  })
}

function enumerateSimplePaths(
  graph: SecurityGraph,
  start: SecurityEntityRef,
  startNodeId: SecurityNodeId,
  destination: SecurityEntityRef,
  destinationNodeId: SecurityNodeId,
  maxPaths: number,
): { paths: SecurityPath[]; isTruncated: boolean } {
  const canReachDestination = computeReverseReachableSet(graph, destinationNodeId)
  const sortedOutgoingCache = new Map<SecurityNodeId, readonly SecurityGraphEdge[]>()
  const visited = new Set<SecurityNodeId>([startNodeId])
  const currentNodes: SecurityNodeId[] = [startNodeId]
  const currentEdges: SecurityGraphEdge[] = []
  const seenPathKeys = new Set<string>()
  const paths: SecurityPath[] = []
  let isTruncated = false

  function getOutgoing(nodeId: SecurityNodeId): readonly SecurityGraphEdge[] {
    let cached = sortedOutgoingCache.get(nodeId)
    if (!cached) {
      cached = getSortedOutgoingEdges(graph, nodeId)
      sortedOutgoingCache.set(nodeId, cached)
    }
    return cached
  }

  function dfs(currentId: SecurityNodeId): void {
    if (isTruncated) return

    for (const edge of getOutgoing(currentId)) {
      if (isTruncated) return

      const nextId = edge.targetId
      if (visited.has(nextId)) continue
      if (!canReachDestination.has(nextId)) continue

      if (nextId === destinationNodeId) {
        const candidateNodes = [...currentNodes, nextId]
        const candidateEdges = [...currentEdges, edge]
        const pathKey = `${candidateNodes.join('>')}|${candidateEdges.map((e) => e.id).join('>')}`

        if (seenPathKeys.has(pathKey)) continue

        if (paths.length >= maxPaths) {
          isTruncated = true
          return
        }

        seenPathKeys.add(pathKey)
        paths.push(
          buildSecurityPath(
            graph,
            start,
            startNodeId,
            destination,
            destinationNodeId,
            candidateNodes,
            candidateEdges,
          ),
        )
        continue
      }

      visited.add(nextId)
      currentNodes.push(nextId)
      currentEdges.push(edge)
      dfs(nextId)
      currentEdges.pop()
      currentNodes.pop()
      visited.delete(nextId)
    }
  }

  dfs(startNodeId)
  paths.sort(comparePaths)

  return { paths, isTruncated }
}

/**
 * Analyzes distinct simple directed paths from `options.start` to each explicitly
 * protected machine or service in `options.protectedAssets`.
 *
 * Reuses Phase 4B directed reachability and active adjacency maps without mutating
 * the `SecurityGraph` or modifying machine/service states.
 *
 * Note on truncation: when `isTruncated` is `true`, `pathCount` reflects only the
 * bounded subset of simple paths collected in deterministic DFS order (up to
 * `maxPathsPerDestination`), not the total number of possible simple paths.
 *
 * Note on authentication-provider participation: a path is flagged when any machine
 * appearing along the path has `isAuthenticationProvider === true`.
 */
export function analyzeSecurityPaths(
  graph: SecurityGraph,
  options: SecurityPathAnalysisOptions,
): SecurityPathAnalysisResult {
  if (!options || typeof options !== 'object') {
    throw new Error('Security path analysis options must be a valid object.')
  }
  if (!Array.isArray(options.protectedAssets)) {
    throw new Error('protectedAssets must be an array of entity references.')
  }

  const maxPathsPerDestination = validateMaxPaths(options.maxPathsPerDestination)
  const reachability = analyzeDirectedReachability(graph, options.start)
  const reachableSet = new Set<SecurityNodeId>(reachability.reachableNodeIds)

  // Validate and deduplicate explicitly configured protected assets.
  const uniqueAssets = new Map<SecurityNodeId, SecurityEntityRef>()
  for (const asset of options.protectedAssets) {
    const assetNodeId = toSecurityNodeId(asset)
    if (!graph.nodes.has(assetNodeId)) {
      throw new Error(`Protected asset "${assetNodeId}" does not exist in the security graph.`)
    }
    if (!uniqueAssets.has(assetNodeId)) {
      uniqueAssets.set(assetNodeId, { kind: asset.kind, id: asset.id })
    }
  }

  const orderedAssetEntries = Array.from(uniqueAssets.entries()).sort(([a], [b]) =>
    compareSecurityIds(a, b),
  )

  const relationshipById = new Map<string, SecurityGraphEdge['relationship']>()
  for (const relationship of graph.relationships) {
    relationshipById.set(relationship.id, relationship)
  }

  const allMachineIds = new Set<string>()
  const allRelationshipIds = new Set<string>()
  const allAuthProviderIds = new Set<string>()
  const allHighTrustRelIds = new Set<string>()

  const assets: ProtectedAssetPathAnalysis[] = []
  let totalEnumeratedPathCount = 0
  let anyTruncated = false

  for (const [assetNodeId, asset] of orderedAssetEntries) {
    const isReachable = reachableSet.has(assetNodeId)

    if (!isReachable) {
      assets.push({
        asset,
        assetNodeId,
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
      continue
    }

    const { paths, isTruncated } = enumerateSimplePaths(
      graph,
      options.start,
      reachability.startNodeId,
      asset,
      assetNodeId,
      maxPathsPerDestination,
    )

    const machineIds = new Set<string>()
    const relationshipIds = new Set<string>()
    const authProviderIds = new Set<string>()
    const highTrustRelIds = new Set<string>()

    for (const path of paths) {
      for (const nodeId of path.nodeIds) {
        const node = graph.nodes.get(nodeId)
        if (node?.kind === 'machine') {
          machineIds.add(node.ref.id)
          allMachineIds.add(node.ref.id)
          if (node.entity.isAuthenticationProvider) {
            authProviderIds.add(node.ref.id)
            allAuthProviderIds.add(node.ref.id)
          }
        }
      }
      for (const relId of path.relationshipIds) {
        relationshipIds.add(relId)
        allRelationshipIds.add(relId)
        if (relationshipById.get(relId)?.trustLevel === 'high') {
          highTrustRelIds.add(relId)
          allHighTrustRelIds.add(relId)
        }
      }
    }

    totalEnumeratedPathCount += paths.length
    if (isTruncated) {
      anyTruncated = true
    }

    assets.push({
      asset,
      assetNodeId,
      isReachable: true,
      pathCount: paths.length,
      isTruncated,
      paths,
      involvesAuthenticationProvider: authProviderIds.size > 0,
      authenticationProviderMachineIds: Array.from(authProviderIds).sort(compareSecurityIds),
      involvesHighTrustRelationship: highTrustRelIds.size > 0,
      highTrustRelationshipIds: Array.from(highTrustRelIds).sort(compareSecurityIds),
      participatingMachineIds: Array.from(machineIds).sort(compareSecurityIds),
      participatingRelationshipIds: Array.from(relationshipIds).sort(compareSecurityIds),
      privilegeTransitionCounts: paths.map((p) => p.privilegeTransitionCount),
    })
  }

  return {
    start: { kind: options.start.kind, id: options.start.id },
    startNodeId: reachability.startNodeId,
    maxPathsPerDestination,
    assets,
    totalEnumeratedPathCount,
    anyTruncated,
    participatingMachineIds: Array.from(allMachineIds).sort(compareSecurityIds),
    participatingRelationshipIds: Array.from(allRelationshipIds).sort(compareSecurityIds),
    authenticationProviderMachineIds: Array.from(allAuthProviderIds).sort(compareSecurityIds),
    highTrustRelationshipIds: Array.from(allHighTrustRelIds).sort(compareSecurityIds),
  }
}
