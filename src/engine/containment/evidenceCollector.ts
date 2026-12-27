import type { Machine, Service } from '../../models'
import { analyzeServiceImpact } from '../analysis'
import type {
  EvidenceDimension,
  NetworkEvidence,
  RecommendationEngineInput,
  RecommendationEvidence,
  SecurityEvidence,
  SecurityPathEvidence,
  ServiceEvidence,
} from './recommendationTypes'

export function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

/**
 * Validates the supplied machine list and returns a sorted shallow-cloned array
 * so callers' original objects are never mutated.
 */
export function validateAndSortMachines(
  input: RecommendationEngineInput,
): Machine[] {
  if (!input || typeof input !== 'object') {
    throw new Error('Recommendation engine input must be a valid object.')
  }
  if (!Array.isArray(input.machines)) {
    throw new Error('Recommendation engine input must define a machines array.')
  }

  const seenIds = new Set<string>()
  const clones: Machine[] = []

  for (const machine of input.machines) {
    if (!machine || typeof machine.id !== 'string' || machine.id.trim() === '') {
      throw new Error('Every machine must have a non-empty string id.')
    }
    if (seenIds.has(machine.id)) {
      throw new Error(`Duplicate machine id detected: "${machine.id}".`)
    }
    seenIds.add(machine.id)
    clones.push({
      ...machine,
      accessScope: [...machine.accessScope],
      hostedServiceIds: [...machine.hostedServiceIds],
    })
  }

  clones.sort((a, b) => compareIds(a.id, b.id))
  return clones
}

function getEffectiveServices(input: RecommendationEngineInput): readonly Service[] | null {
  if (input.services) {
    return input.services
  }
  if (input.serviceDependencyGraph) {
    return Array.from(input.serviceDependencyGraph.services.values())
  }
  return null
}

function buildNetworkEvidence(
  input: RecommendationEngineInput,
  machineId: string,
): NetworkEvidence | null {
  const profile = input.networkCriticality?.profiles.find((p) => p.machineId === machineId)
  if (!profile) return null

  return {
    degree: profile.degree,
    normalizedDegree: profile.normalizedDegree,
    betweenness: profile.betweenness,
    closeness: profile.closeness,
    isArticulationPoint: profile.isArticulationPoint,
    connectivityImpact: profile.connectivityImpact,
    connectivityImpactRatio: profile.connectivityImpactRatio,
  }
}

function buildSecurityEvidence(
  input: RecommendationEngineInput,
  machineId: string,
): SecurityEvidence | null {
  const entry = input.securityAnalysis?.machines.find((m) => m.machineId === machineId)
  if (!entry) return null

  return {
    privilegeLevel: entry.privilegeLevel,
    isAuthenticationProvider: entry.isAuthenticationProvider,
    accessScope: [...entry.accessScope],
    incomingRelationshipCount: entry.incomingRelationshipCount,
    outgoingRelationshipCount: entry.outgoingRelationshipCount,
    highTrustIncomingCount: entry.trustRelationships.incoming.high.length,
    highTrustOutgoingCount: entry.trustRelationships.outgoing.high.length,
    connectedServiceIds: [...entry.connectedServiceIds],
  }
}

function buildSecurityPathEvidence(
  input: RecommendationEngineInput,
  machineId: string,
): SecurityPathEvidence | null {
  const pathResult = input.securityPathAnalysis
  if (!pathResult) return null

  const affectedAssets: string[] = []
  let participatingPathCount = 0
  let anyPathTruncated = false

  for (const asset of pathResult.assets) {
    let appearsInAsset = false
    for (const path of asset.paths) {
      if (path.nodeIds.includes(`machine:${machineId}`)) {
        participatingPathCount += 1
        appearsInAsset = true
      }
    }
    if (appearsInAsset) {
      affectedAssets.push(asset.assetNodeId)
    }
    if (asset.isTruncated) {
      anyPathTruncated = true
    }
  }

  affectedAssets.sort(compareIds)

  return {
    participatesInEnumeratedPath: participatingPathCount > 0,
    affectedProtectedAssetNodeIds: affectedAssets,
    participatingPathCount,
    anyPathTruncated,
  }
}

function buildServiceEvidence(
  input: RecommendationEngineInput,
  machineId: string,
): ServiceEvidence | null {
  const services = getEffectiveServices(input)
  if (services === null) return null

  const hostedServices = services
    .filter((s) => s.hostMachineId === machineId)
    .sort((a, b) => compareIds(a.id, b.id))

  const hostedServiceIds = hostedServices.map((s) => s.id)
  const hostedServicePriorities = Array.from(
    new Set(hostedServices.map((s) => s.priority)),
  ).sort(compareIds)
  const criticalHostedServiceIds = hostedServices
    .filter((s) => s.priority === 'critical')
    .map((s) => s.id)
  const highHostedServiceIds = hostedServices
    .filter((s) => s.priority === 'high')
    .map((s) => s.id)

  const depGraph = input.serviceDependencyGraph
  if (!depGraph || depGraph.hasCycles || !depGraph.machines.has(machineId)) {
    return {
      hostedServiceIds,
      hostedServicePriorities,
      criticalHostedServiceIds,
      highHostedServiceIds,
      dependentServiceCount: null,
      affectedCriticalServiceIds: null,
      affectedHighServiceIds: null,
    }
  }

  const impact = analyzeServiceImpact(depGraph, { kind: 'machine', id: machineId })

  return {
    hostedServiceIds,
    hostedServicePriorities,
    criticalHostedServiceIds,
    highHostedServiceIds,
    dependentServiceCount: impact.affectedCount,
    affectedCriticalServiceIds: [...impact.affectedCriticalServiceIds],
    affectedHighServiceIds: [...impact.affectedHighServiceIds],
  }
}

/**
 * Collects per-machine evidence strictly from available Phase 3/4/5 analysis outputs
 * without fabricating values for missing dimensions.
 */
export function collectMachineEvidence(
  input: RecommendationEngineInput,
  machine: Machine,
): RecommendationEvidence {
  const network = buildNetworkEvidence(input, machine.id)
  const security = buildSecurityEvidence(input, machine.id)
  const securityPaths = buildSecurityPathEvidence(input, machine.id)
  const services = buildServiceEvidence(input, machine.id)

  const missingEvidence: EvidenceDimension[] = []
  if (network === null) missingEvidence.push('network_criticality')
  if (security === null) missingEvidence.push('security_analysis')
  if (securityPaths === null) missingEvidence.push('security_paths')
  if (services === null) {
    missingEvidence.push('services')
    missingEvidence.push('service_dependencies')
  } else if (services.dependentServiceCount === null) {
    missingEvidence.push('service_dependencies')
  }

  return {
    network,
    security,
    securityPaths,
    services,
    vulnerabilityAndExposure: {
      vulnerabilityScore: machine.vulnerabilityScore,
      exposureLevel: machine.exposureLevel,
    },
    missingEvidence,
  }
}

/**
 * Reports which top-level analysis dimensions were provided and usable across the input.
 */
export function summarizeEvidenceAvailability(
  input: RecommendationEngineInput,
): {
  availableEvidenceDimensions: EvidenceDimension[]
  missingEvidenceDimensions: EvidenceDimension[]
} {
  const allDimensions: EvidenceDimension[] = [
    'network_criticality',
    'security_analysis',
    'security_paths',
    'services',
    'service_dependencies',
  ]

  const available = new Set<EvidenceDimension>()
  if (input.networkCriticality) available.add('network_criticality')
  if (input.securityAnalysis) available.add('security_analysis')
  if (input.securityPathAnalysis) available.add('security_paths')
  if (getEffectiveServices(input) !== null) available.add('services')
  if (input.serviceDependencyGraph && !input.serviceDependencyGraph.hasCycles) {
    available.add('service_dependencies')
  }

  return {
    availableEvidenceDimensions: allDimensions.filter((d) => available.has(d)),
    missingEvidenceDimensions: allDimensions.filter((d) => !available.has(d)),
  }
}
