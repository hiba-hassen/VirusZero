import type { InfectionState, Machine, PrivilegeLevel, Service, ServicePriority } from '../../models'
import type {
  NetworkCriticalityAnalysis,
  ServiceDependencyGraph,
} from '../analysis'
import type {
  SecurityGraphAnalysis,
  SecurityPathAnalysisResult,
} from '../security'

/**
 * Deterministic, transparent thresholds used by the Phase 6 rule engine.
 * Rules remain strictly categorical and never combine metrics into a numeric score.
 */
export const RECOMMENDATION_THRESHOLDS = {
  highVulnerabilityScore: 0.7,
  highExposureLevel: 0.7,
  highBetweenness: 0.5,
  highConnectivityImpactRatio: 0.5,
  broadAccessScopeSize: 3,
  highDependentServiceCount: 2,
} as const

export type EvidenceDimension =
  | 'network_criticality'
  | 'security_analysis'
  | 'security_paths'
  | 'services'
  | 'service_dependencies'

export interface RecommendationEngineInput {
  readonly machines: readonly Machine[]
  readonly services?: readonly Service[]
  readonly networkCriticality?: NetworkCriticalityAnalysis
  readonly securityAnalysis?: SecurityGraphAnalysis
  readonly securityPathAnalysis?: SecurityPathAnalysisResult
  readonly serviceDependencyGraph?: ServiceDependencyGraph
}

export interface NetworkEvidence {
  readonly degree: number
  readonly normalizedDegree: number
  readonly betweenness: number
  readonly closeness: number
  readonly isArticulationPoint: boolean
  readonly connectivityImpact: number
  readonly connectivityImpactRatio: number
}

export interface SecurityEvidence {
  readonly privilegeLevel: PrivilegeLevel
  readonly isAuthenticationProvider: boolean
  readonly accessScope: readonly string[]
  readonly incomingRelationshipCount: number
  readonly outgoingRelationshipCount: number
  readonly highTrustIncomingCount: number
  readonly highTrustOutgoingCount: number
  readonly connectedServiceIds: readonly string[]
}

export interface SecurityPathEvidence {
  readonly participatesInEnumeratedPath: boolean
  readonly affectedProtectedAssetNodeIds: readonly string[]
  readonly participatingPathCount: number
  readonly anyPathTruncated: boolean
}

export interface ServiceEvidence {
  readonly hostedServiceIds: readonly string[]
  readonly hostedServicePriorities: readonly ServicePriority[]
  readonly criticalHostedServiceIds: readonly string[]
  readonly highHostedServiceIds: readonly string[]
  /** Total services impacted if this machine is unavailable; `null` when dependency analysis is unavailable. */
  readonly dependentServiceCount: number | null
  readonly affectedCriticalServiceIds: readonly string[] | null
  readonly affectedHighServiceIds: readonly string[] | null
}

export interface VulnerabilityAndExposureEvidence {
  readonly vulnerabilityScore: number
  readonly exposureLevel: number
}

export interface RecommendationEvidence {
  readonly network: NetworkEvidence | null
  readonly security: SecurityEvidence | null
  readonly securityPaths: SecurityPathEvidence | null
  readonly services: ServiceEvidence | null
  readonly vulnerabilityAndExposure: VulnerabilityAndExposureEvidence
  readonly missingEvidence: readonly EvidenceDimension[]
}

export type ProtectionReasonCode =
  | 'AUTHENTICATION_PROVIDER'
  | 'ELEVATED_OR_ADMIN_PRIVILEGE'
  | 'HIGH_TRUST_RELATIONSHIPS'
  | 'BROAD_ACCESS_SCOPE'
  | 'SECURITY_PATH_PARTICIPATION'
  | 'HIGH_VULNERABILITY'
  | 'HIGH_EXPOSURE'
  | 'HIGH_VULNERABILITY_AND_EXPOSURE'
  | 'ARTICULATION_POINT'
  | 'HIGH_CONNECTIVITY_IMPACT'
  | 'HIGH_BETWEENNESS_CENTRALITY'
  | 'HOSTS_CRITICAL_SERVICE'
  | 'HOSTS_HIGH_PRIORITY_SERVICE'
  | 'HIGH_DEPENDENT_SERVICE_IMPACT'
  | 'NO_SPECIAL_RISK_INDICATORS'

export type ProtectionAction =
  | 'STRENGTHEN_ACCESS_CONTROLS_AND_MONITORING'
  | 'REMEDIATE_VULNERABILITY_AND_REDUCE_EXPOSURE'
  | 'REMEDIATE_VULNERABILITY'
  | 'REDUCE_EXPOSURE'
  | 'PLAN_REDUNDANCY_AND_SEGMENTATION'
  | 'HARDEN_SERVICE_CONTINUITY'
  | 'REVIEW_SECURITY_PATH_TRUST'
  | 'MAINTAIN_BASELINE_CONTROLS'

export type ProtectionPriorityLevel = 'baseline' | 'review' | 'elevated' | 'high'

export interface ProtectionRecommendation {
  readonly machineId: string
  readonly priorityLevel: ProtectionPriorityLevel
  readonly evidence: RecommendationEvidence
  readonly reasonCodes: readonly ProtectionReasonCode[]
  readonly identifiedRisks: readonly string[]
  readonly recommendedActions: readonly ProtectionAction[]
  readonly explanations: readonly string[]
}

export type ContainmentReasonCode =
  | 'INFECTED_MACHINE'
  | 'ARTICULATION_POINT_DISRUPTION_RISK'
  | 'NETWORK_CONNECTIVITY_DISRUPTION_RISK'
  | 'HOSTS_CRITICAL_SERVICE_DISRUPTION_RISK'
  | 'HOSTS_HIGH_PRIORITY_SERVICE_DISRUPTION_RISK'
  | 'DEPENDENT_SERVICE_DISRUPTION_RISK'
  | 'AUTHENTICATION_PROVIDER_DISRUPTION_RISK'
  | 'SECURITY_PATH_EXPOSURE'
  | 'LOW_OBSERVED_DISRUPTION_RISK'
  | 'MISSING_ANALYSIS_EVIDENCE'

export type ContainmentAction =
  | 'CONSIDER_IMMEDIATE_ISOLATION'
  | 'ISOLATE_WITH_REDUNDANCY_OR_STAGED_PLAN'
  | 'VERIFY_DEPENDENCIES_BEFORE_ISOLATION'

export type DisruptionRiskLevel = 'low' | 'unknown' | 'moderate' | 'high'

/**
 * Advisory-only containment recommendation for an infected fictional machine.
 * Never mutates machine states or performs automatic isolation.
 */
export interface ContainmentRecommendation {
  readonly machineId: string
  readonly infectionState: InfectionState
  readonly disruptionRisk: DisruptionRiskLevel
  readonly recommendedAction: ContainmentAction
  readonly evidence: RecommendationEvidence
  readonly reasonCodes: readonly ContainmentReasonCode[]
  readonly operationalConsequences: readonly string[]
  readonly explanations: readonly string[]
}

export interface RecommendationReport {
  readonly protectionRecommendations: readonly ProtectionRecommendation[]
  readonly containmentRecommendations: readonly ContainmentRecommendation[]
  readonly infectedMachineIds: readonly string[]
  readonly availableEvidenceDimensions: readonly EvidenceDimension[]
  readonly missingEvidenceDimensions: readonly EvidenceDimension[]
}
