import type { Machine } from '../../models'
import {
  collectMachineEvidence,
  compareIds,
  validateAndSortMachines,
} from './evidenceCollector'
import { RECOMMENDATION_THRESHOLDS } from './recommendationTypes'
import type {
  ContainmentAction,
  ContainmentReasonCode,
  ContainmentRecommendation,
  DisruptionRiskLevel,
  RecommendationEngineInput,
} from './recommendationTypes'

function addUnique<T>(list: T[], item: T): void {
  if (!list.includes(item)) {
    list.push(item)
  }
}

function evaluateContainmentForMachine(
  input: RecommendationEngineInput,
  machine: Machine,
): ContainmentRecommendation {
  const evidence = collectMachineEvidence(input, machine)
  const reasonCodes: ContainmentReasonCode[] = ['INFECTED_MACHINE']
  const operationalConsequences: string[] = []
  const explanations: string[] = [
    `Machine "${machine.id}" is marked as infected in the supplied fictional simulation state.`,
  ]

  const isAuthProvider =
    evidence.security?.isAuthenticationProvider ?? machine.isAuthenticationProvider
  const isArticulationPoint = evidence.network?.isArticulationPoint ?? false
  const isHighConnectivityImpact =
    evidence.network !== null &&
    evidence.network.connectivityImpactRatio >=
      RECOMMENDATION_THRESHOLDS.highConnectivityImpactRatio

  const criticalHostedCount = evidence.services?.criticalHostedServiceIds.length ?? 0
  const highHostedCount = evidence.services?.highHostedServiceIds.length ?? 0
  const dependentCount = evidence.services?.dependentServiceCount ?? null
  const affectedCriticalCount = evidence.services?.affectedCriticalServiceIds?.length ?? 0
  const affectedHighCount = evidence.services?.affectedHighServiceIds?.length ?? 0

  const hasHighDependentImpact =
    dependentCount !== null &&
    (dependentCount >= RECOMMENDATION_THRESHOLDS.highDependentServiceCount ||
      affectedCriticalCount > 0 ||
      affectedHighCount > 0)

  // Operational disruption checks (network, services, auth provider)
  if (isArticulationPoint) {
    addUnique(reasonCodes, 'ARTICULATION_POINT_DISRUPTION_RISK')
    operationalConsequences.push(
      'Isolating this articulation point will split the LAN into additional disconnected components.',
    )
    explanations.push(
      'Network disruption risk: isolating an articulation point severs reachability between separate parts of the network.',
    )
  }

  if (isHighConnectivityImpact) {
    addUnique(reasonCodes, 'NETWORK_CONNECTIVITY_DISRUPTION_RISK')
    operationalConsequences.push(
      `Isolating this machine removes ${evidence.network!.connectivityImpact} indirect reachable pair(s) (ratio ${evidence.network!.connectivityImpactRatio.toFixed(2)}).`,
    )
    explanations.push(
      'High indirect connectivity loss would occur among remaining machines if this node is isolated.',
    )
  }

  if (criticalHostedCount > 0) {
    addUnique(reasonCodes, 'HOSTS_CRITICAL_SERVICE_DISRUPTION_RISK')
    operationalConsequences.push(
      `Critical hosted service(s) would become unavailable: ${evidence.services!.criticalHostedServiceIds.join(', ')}.`,
    )
    explanations.push(
      'Critical service continuity would be disrupted by immediate isolation; coordinate failover or staged containment.',
    )
  }

  if (highHostedCount > 0) {
    addUnique(reasonCodes, 'HOSTS_HIGH_PRIORITY_SERVICE_DISRUPTION_RISK')
    operationalConsequences.push(
      `High-priority hosted service(s) would become unavailable: ${evidence.services!.highHostedServiceIds.join(', ')}.`,
    )
    explanations.push(
      'High-priority services depend on this host and would experience downtime upon isolation.',
    )
  }

  if (hasHighDependentImpact) {
    addUnique(reasonCodes, 'DEPENDENT_SERVICE_DISRUPTION_RISK')
    const detailParts: string[] = [`${dependentCount} total service(s) impacted`]
    if (affectedCriticalCount > 0) {
      detailParts.push(`critical: ${evidence.services!.affectedCriticalServiceIds!.join(', ')}`)
    }
    if (affectedHighCount > 0) {
      detailParts.push(`high: ${evidence.services!.affectedHighServiceIds!.join(', ')}`)
    }
    operationalConsequences.push(
      `Downstream service impact through active mandatory dependencies (${detailParts.join('; ')}).`,
    )
    explanations.push(
      'Dependent services would become unavailable through mandatory dependency chains if this machine is isolated.',
    )
  }

  if (isAuthProvider) {
    addUnique(reasonCodes, 'AUTHENTICATION_PROVIDER_DISRUPTION_RISK')
    operationalConsequences.push(
      'Isolating an authentication provider may interrupt identity verification across the fictional network.',
    )
    explanations.push(
      'Because this machine serves as an authentication provider, assess backup authentication capacity before isolation.',
    )
  }

  // Security-path exposure (adds containment urgency context without fabricating operational disruption)
  if (evidence.securityPaths?.participatesInEnumeratedPath) {
    addUnique(reasonCodes, 'SECURITY_PATH_EXPOSURE')
    explanations.push(
      `Machine participates in ${evidence.securityPaths.participatingPathCount} directed security path(s) toward protected asset(s): ${evidence.securityPaths.affectedProtectedAssetNodeIds.join(', ')}.`,
    )
  }

  // Check whether network or service impact evidence is missing
  const missingOperationalEvidence =
    evidence.network === null ||
    evidence.services === null ||
    (evidence.services.hostedServiceIds.length > 0 && evidence.services.dependentServiceCount === null)

  if (missingOperationalEvidence) {
    addUnique(reasonCodes, 'MISSING_ANALYSIS_EVIDENCE')
  }

  // Categorical disruption risk derived from explicit boolean rules (no numeric weights).
  let disruptionRisk: DisruptionRiskLevel
  if (
    criticalHostedCount > 0 ||
    affectedCriticalCount > 0 ||
    isAuthProvider ||
    (isArticulationPoint && isHighConnectivityImpact)
  ) {
    disruptionRisk = 'high'
  } else if (
    highHostedCount > 0 ||
    hasHighDependentImpact ||
    isArticulationPoint ||
    isHighConnectivityImpact
  ) {
    disruptionRisk = 'moderate'
  } else if (missingOperationalEvidence) {
    disruptionRisk = 'unknown'
    explanations.push(
      'Network or service dependency analysis is incomplete; verify operational dependencies before isolating.',
    )
  } else {
    disruptionRisk = 'low'
    addUnique(reasonCodes, 'LOW_OBSERVED_DISRUPTION_RISK')
    explanations.push(
      'No major connectivity or service disruption indicators were observed in the available evidence.',
    )
  }

  let recommendedAction: ContainmentAction
  if (disruptionRisk === 'high' || disruptionRisk === 'moderate') {
    recommendedAction = 'ISOLATE_WITH_REDUNDANCY_OR_STAGED_PLAN'
  } else if (disruptionRisk === 'unknown') {
    recommendedAction = 'VERIFY_DEPENDENCIES_BEFORE_ISOLATION'
  } else {
    recommendedAction = 'CONSIDER_IMMEDIATE_ISOLATION'
  }

  reasonCodes.sort(compareIds)

  return {
    machineId: machine.id,
    infectionState: machine.infectionState,
    disruptionRisk,
    recommendedAction,
    evidence,
    reasonCodes,
    operationalConsequences,
    explanations,
  }
}

/**
 * Generates advisory-only containment recommendations strictly for machines with
 * `infectionState === 'infected'` in the supplied fictional simulation state.
 *
 * Never mutates machine states or performs automatic isolation.
 * Never recommends isolation solely because a machine has high network criticality.
 */
export function generateContainmentRecommendations(
  input: RecommendationEngineInput,
): ContainmentRecommendation[] {
  const machines = validateAndSortMachines(input)
  return machines
    .filter((machine) => machine.infectionState === 'infected')
    .map((machine) => evaluateContainmentForMachine(input, machine))
}
