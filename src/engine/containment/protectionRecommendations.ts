import type { Machine } from '../../models'
import {
  collectMachineEvidence,
  compareIds,
  validateAndSortMachines,
} from './evidenceCollector'
import { RECOMMENDATION_THRESHOLDS } from './recommendationTypes'
import type {
  ProtectionAction,
  ProtectionPriorityLevel,
  ProtectionReasonCode,
  ProtectionRecommendation,
  RecommendationEngineInput,
} from './recommendationTypes'

function addUnique<T>(list: T[], item: T): void {
  if (!list.includes(item)) {
    list.push(item)
  }
}

function evaluateProtectionForMachine(
  input: RecommendationEngineInput,
  machine: Machine,
): ProtectionRecommendation {
  const evidence = collectMachineEvidence(input, machine)
  const reasonCodes: ProtectionReasonCode[] = []
  const identifiedRisks: string[] = []
  const recommendedActions: ProtectionAction[] = []
  const explanations: string[] = []

  const isAuthProvider =
    evidence.security?.isAuthenticationProvider ?? machine.isAuthenticationProvider
  const privilegeLevel = evidence.security?.privilegeLevel ?? machine.privilegeLevel
  const accessScope = evidence.security?.accessScope ?? machine.accessScope
  const isElevatedPrivilege = privilegeLevel === 'elevated' || privilegeLevel === 'admin'

  // 1. Security characteristics
  if (isAuthProvider) {
    addUnique(reasonCodes, 'AUTHENTICATION_PROVIDER')
    identifiedRisks.push('Machine acts as an authentication provider.')
    addUnique(recommendedActions, 'STRENGTHEN_ACCESS_CONTROLS_AND_MONITORING')
    explanations.push(
      'Authentication providers centralize identity verification and warrant stronger access controls and monitoring.',
    )
  }

  if (isElevatedPrivilege) {
    addUnique(reasonCodes, 'ELEVATED_OR_ADMIN_PRIVILEGE')
    identifiedRisks.push(`Machine holds "${privilegeLevel}" privilege level.`)
    addUnique(recommendedActions, 'STRENGTHEN_ACCESS_CONTROLS_AND_MONITORING')
    explanations.push(
      `Elevated or administrative privilege ("${privilegeLevel}") increases the potential scope of misuse if compromised.`,
    )
  }

  if (evidence.security !== null) {
    const highTrustCount =
      evidence.security.highTrustIncomingCount + evidence.security.highTrustOutgoingCount
    if (highTrustCount > 0) {
      addUnique(reasonCodes, 'HIGH_TRUST_RELATIONSHIPS')
      identifiedRisks.push(
        `Machine participates in ${highTrustCount} active high-trust security relationship(s).`,
      )
      addUnique(recommendedActions, 'REVIEW_SECURITY_PATH_TRUST')
      explanations.push(
        'Active high-trust relationships warrant periodic verification of least-privilege boundaries.',
      )
    }
  }

  if (accessScope.length >= RECOMMENDATION_THRESHOLDS.broadAccessScopeSize) {
    addUnique(reasonCodes, 'BROAD_ACCESS_SCOPE')
    identifiedRisks.push(`Machine access scope spans ${accessScope.length} entries.`)
    addUnique(recommendedActions, 'STRENGTHEN_ACCESS_CONTROLS_AND_MONITORING')
    explanations.push(
      'A broad configured access scope increases the set of reachable resources requiring oversight.',
    )
  }

  if (evidence.securityPaths?.participatesInEnumeratedPath) {
    addUnique(reasonCodes, 'SECURITY_PATH_PARTICIPATION')
    identifiedRisks.push(
      `Machine participates in ${evidence.securityPaths.participatingPathCount} enumerated directed security path(s) toward protected asset(s).`,
    )
    addUnique(recommendedActions, 'REVIEW_SECURITY_PATH_TRUST')
    explanations.push(
      evidence.securityPaths.anyPathTruncated
        ? 'Path participation was observed in a truncated enumeration; review security relationships leading to protected assets.'
        : 'Machine lies along directed security relationships reaching protected assets; review relationship permissions and monitoring.',
    )
  }

  // 2. Vulnerability and exposure
  const isHighVuln =
    evidence.vulnerabilityAndExposure.vulnerabilityScore >=
    RECOMMENDATION_THRESHOLDS.highVulnerabilityScore
  const isHighExposure =
    evidence.vulnerabilityAndExposure.exposureLevel >=
    RECOMMENDATION_THRESHOLDS.highExposureLevel

  if (isHighVuln && isHighExposure) {
    addUnique(reasonCodes, 'HIGH_VULNERABILITY_AND_EXPOSURE')
    identifiedRisks.push(
      `High vulnerability score (${evidence.vulnerabilityAndExposure.vulnerabilityScore}) combined with high exposure level (${evidence.vulnerabilityAndExposure.exposureLevel}).`,
    )
    addUnique(recommendedActions, 'REMEDIATE_VULNERABILITY_AND_REDUCE_EXPOSURE')
    explanations.push(
      'Both vulnerability and exposure meet or exceed the configured high threshold; prioritize remediation and exposure reduction.',
    )
  } else if (isHighVuln) {
    addUnique(reasonCodes, 'HIGH_VULNERABILITY')
    identifiedRisks.push(
      `High vulnerability score (${evidence.vulnerabilityAndExposure.vulnerabilityScore}).`,
    )
    addUnique(recommendedActions, 'REMEDIATE_VULNERABILITY')
    explanations.push(
      'Vulnerability score meets or exceeds the configured high threshold; prioritize targeted remediation.',
    )
  } else if (isHighExposure) {
    addUnique(reasonCodes, 'HIGH_EXPOSURE')
    identifiedRisks.push(
      `High exposure level (${evidence.vulnerabilityAndExposure.exposureLevel}).`,
    )
    addUnique(recommendedActions, 'REDUCE_EXPOSURE')
    explanations.push(
      'Exposure level meets or exceeds the configured high threshold; reduce unnecessary reachability or exposed surface.',
    )
  }

  // 3. Service importance
  const hostsCritical = (evidence.services?.criticalHostedServiceIds.length ?? 0) > 0
  const hostsHigh = (evidence.services?.highHostedServiceIds.length ?? 0) > 0
  const dependentCount = evidence.services?.dependentServiceCount ?? null
  const highDependentImpact =
    dependentCount !== null &&
    dependentCount >= RECOMMENDATION_THRESHOLDS.highDependentServiceCount

  if (hostsCritical) {
    addUnique(reasonCodes, 'HOSTS_CRITICAL_SERVICE')
    identifiedRisks.push(
      `Hosts critical service(s): ${evidence.services!.criticalHostedServiceIds.join(', ')}.`,
    )
    addUnique(recommendedActions, 'HARDEN_SERVICE_CONTINUITY')
    explanations.push(
      'Hosting critical-priority services warrants continuity planning, backups, and stricter preventive controls.',
    )
  }

  if (hostsHigh) {
    addUnique(reasonCodes, 'HOSTS_HIGH_PRIORITY_SERVICE')
    identifiedRisks.push(
      `Hosts high-priority service(s): ${evidence.services!.highHostedServiceIds.join(', ')}.`,
    )
    addUnique(recommendedActions, 'HARDEN_SERVICE_CONTINUITY')
    explanations.push(
      'Hosting high-priority services warrants proactive continuity and monitoring measures.',
    )
  }

  if (highDependentImpact) {
    addUnique(reasonCodes, 'HIGH_DEPENDENT_SERVICE_IMPACT')
    identifiedRisks.push(
      `Failure of this machine impacts ${dependentCount} total service(s) through active mandatory dependencies.`,
    )
    addUnique(recommendedActions, 'HARDEN_SERVICE_CONTINUITY')
    explanations.push(
      'Multiple services depend directly or transitively on this machine; plan redundancy and failover safeguards.',
    )
  }

  // 4. Network structural criticality (kept distinct from service & security importance)
  const isArticulationPoint = evidence.network?.isArticulationPoint ?? false
  const isHighConnectivityImpact =
    evidence.network !== null &&
    evidence.network.connectivityImpactRatio >=
      RECOMMENDATION_THRESHOLDS.highConnectivityImpactRatio
  const isHighBetweenness =
    evidence.network !== null &&
    evidence.network.betweenness >= RECOMMENDATION_THRESHOLDS.highBetweenness

  if (isArticulationPoint) {
    addUnique(reasonCodes, 'ARTICULATION_POINT')
    identifiedRisks.push('Machine is a structural articulation point in the LAN graph.')
    addUnique(recommendedActions, 'PLAN_REDUNDANCY_AND_SEGMENTATION')
    explanations.push(
      'Removing an articulation point splits connected components; plan redundant paths before any disruptive maintenance or isolation.',
    )
  }

  if (isHighConnectivityImpact) {
    addUnique(reasonCodes, 'HIGH_CONNECTIVITY_IMPACT')
    identifiedRisks.push(
      `High indirect connectivity impact ratio (${evidence.network!.connectivityImpactRatio.toFixed(2)}).`,
    )
    addUnique(recommendedActions, 'PLAN_REDUNDANCY_AND_SEGMENTATION')
    explanations.push(
      'High indirect connectivity loss indicates other machines rely heavily on paths through this node.',
    )
  }

  if (isHighBetweenness) {
    addUnique(reasonCodes, 'HIGH_BETWEENNESS_CENTRALITY')
    identifiedRisks.push(
      `High betweenness centrality (${evidence.network!.betweenness.toFixed(2)}).`,
    )
    addUnique(recommendedActions, 'PLAN_REDUNDANCY_AND_SEGMENTATION')
    explanations.push(
      'Central shortest-path position warrants redundant routing paths rather than assuming maximum protection priority solely from centrality.',
    )
  }

  // 5. Baseline case when no risk indicators fired
  if (reasonCodes.length === 0) {
    reasonCodes.push('NO_SPECIAL_RISK_INDICATORS')
    recommendedActions.push('MAINTAIN_BASELINE_CONTROLS')
    explanations.push(
      evidence.missingEvidence.length > 0
        ? `No elevated risk indicators were observed in the available evidence (missing dimensions: ${evidence.missingEvidence.join(', ')}).`
        : 'No elevated risk indicators were observed across the available network, security, vulnerability, and service evidence.',
    )
  }

  // Categorical advisory priority derived from explicit boolean rules (no numeric weights).
  let priorityLevel: ProtectionPriorityLevel = 'baseline'
  if (
    hostsCritical ||
    (isAuthProvider && isElevatedPrivilege) ||
    (isHighVuln && isHighExposure)
  ) {
    priorityLevel = 'high'
  } else if (
    hostsHigh ||
    highDependentImpact ||
    isAuthProvider ||
    evidence.securityPaths?.participatesInEnumeratedPath ||
    (evidence.security !== null &&
      evidence.security.highTrustIncomingCount + evidence.security.highTrustOutgoingCount > 0) ||
    isHighVuln ||
    isHighExposure ||
    isArticulationPoint ||
    isHighConnectivityImpact
  ) {
    priorityLevel = 'elevated'
  } else if (
    isElevatedPrivilege ||
    accessScope.length >= RECOMMENDATION_THRESHOLDS.broadAccessScopeSize ||
    isHighBetweenness
  ) {
    priorityLevel = 'review'
  }

  reasonCodes.sort(compareIds)
  recommendedActions.sort(compareIds)

  return {
    machineId: machine.id,
    priorityLevel,
    evidence,
    reasonCodes,
    identifiedRisks,
    recommendedActions,
    explanations,
  }
}

/**
 * Generates deterministic, explainable preventive protection recommendations
 * for every machine in `input.machines` without mutating any inputs.
 */
export function generateProtectionRecommendations(
  input: RecommendationEngineInput,
): ProtectionRecommendation[] {
  const machines = validateAndSortMachines(input)
  return machines.map((machine) => evaluateProtectionForMachine(input, machine))
}
