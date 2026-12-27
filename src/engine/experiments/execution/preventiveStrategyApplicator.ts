import type { Machine, Network, PrivilegeLevel } from '../../../models'
import { analyzeNetworkCriticality } from '../../analysis'
import { RECOMMENDATION_THRESHOLDS } from '../../containment/recommendationTypes'
import type { SecurityGraphAnalysis } from '../../security'
import type {
  PreventiveProtectionDecision,
  PreventiveProtectionParameters,
  PreventiveStrategyApplication,
  PreventiveStrategyType,
} from '../models/preventiveProtection'

const TIE_EPSILON = 1e-12

export const PREVENTIVE_STRATEGY_META: Readonly<
  Record<PreventiveStrategyType, { label: string; description: string }>
> = {
  baseline: {
    label: 'Baseline',
    description: 'No additional pre-incident preventive protection applied.',
  },
  uniform: {
    label: 'Uniform',
    description:
      'Equivalent protection budget spread uniformly across all eligible machines.',
  },
  'network-aware': {
    label: 'Network-aware',
    description:
      'Prioritizes machines using structural network-criticality indicators only.',
  },
  'security-aware': {
    label: 'Security-aware',
    description:
      'Prioritizes machines using security-criticality attributes (and relationship evidence when supplied).',
  },
}

const PRIVILEGE_ORDER: Readonly<Record<PrivilegeLevel, number>> = {
  standard: 0,
  elevated: 1,
  admin: 2,
}

function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

function cloneNetwork(network: Network): Network {
  return {
    ...network,
    machines: network.machines.map((machine) => ({
      ...machine,
      accessScope: [...machine.accessScope],
      hostedServiceIds: [...machine.hostedServiceIds],
    })),
    segments: network.segments.map((segment) => ({ ...segment })),
    connections: network.connections.map((connection) => ({ ...connection })),
  }
}

function clampRoundedScore(value: number): number {
  const clamped = Math.min(1, Math.max(0, value))
  return Math.round(clamped * 1_000_000) / 1_000_000
}

function applyReductionToMachine(
  machine: Machine,
  vulnerabilityReduction: number,
  exposureReduction: number,
  reason: string,
): PreventiveProtectionDecision {
  const previousVulnerabilityScore = machine.vulnerabilityScore
  const previousExposureLevel = machine.exposureLevel

  const newVulnerabilityScore = clampRoundedScore(
    previousVulnerabilityScore * (1 - vulnerabilityReduction),
  )
  const newExposureLevel = clampRoundedScore(
    previousExposureLevel * (1 - exposureReduction),
  )

  machine.vulnerabilityScore = newVulnerabilityScore
  machine.exposureLevel = newExposureLevel

  return {
    machineId: machine.id,
    machineName: machine.name,
    previousVulnerabilityScore,
    newVulnerabilityScore,
    previousExposureLevel,
    newExposureLevel,
    appliedVulnerabilityReduction: vulnerabilityReduction,
    appliedExposureReduction: exposureReduction,
    reason,
  }
}

function selectNetworkAwareTargets(
  network: Network,
  budget: number,
): { selectedIds: string[]; reasons: Map<string, string> } {
  const analysis = analyzeNetworkCriticality(network)
  const profileById = new Map(
    analysis.profiles.map((profile) => [profile.machineId, profile]),
  )

  const orderedIds = analysis.profiles
    .slice()
    .sort((a, b) => {
      if (a.isArticulationPoint !== b.isArticulationPoint) {
        return a.isArticulationPoint ? -1 : 1
      }

      const aHighImpact =
        a.connectivityImpactRatio >=
        RECOMMENDATION_THRESHOLDS.highConnectivityImpactRatio
      const bHighImpact =
        b.connectivityImpactRatio >=
        RECOMMENDATION_THRESHOLDS.highConnectivityImpactRatio
      if (aHighImpact !== bHighImpact) {
        return aHighImpact ? -1 : 1
      }

      if (Math.abs(b.betweenness - a.betweenness) > TIE_EPSILON) {
        return b.betweenness - a.betweenness
      }

      if (b.connectivityImpact !== a.connectivityImpact) {
        return b.connectivityImpact - a.connectivityImpact
      }

      if (Math.abs(b.normalizedDegree - a.normalizedDegree) > TIE_EPSILON) {
        return b.normalizedDegree - a.normalizedDegree
      }

      return compareIds(a.machineId, b.machineId)
    })
    .map((profile) => profile.machineId)

  const selectedIds = orderedIds.slice(0, budget)
  const reasons = new Map<string, string>()

  for (const machineId of selectedIds) {
    const profile = profileById.get(machineId)!
    const tags: string[] = []
    if (profile.isArticulationPoint) tags.push('articulation point')
    if (
      profile.connectivityImpactRatio >=
      RECOMMENDATION_THRESHOLDS.highConnectivityImpactRatio
    ) {
      tags.push(
        `high connectivity impact ratio (${profile.connectivityImpactRatio.toFixed(2)})`,
      )
    }
    tags.push(`betweenness ${profile.betweenness.toFixed(3)}`)
    tags.push(`connectivity impact ${profile.connectivityImpact}`)
    tags.push(`degree ${profile.degree}`)
    reasons.set(
      machineId,
      `Selected by network-criticality evidence: ${tags.join(', ')}.`,
    )
  }

  return { selectedIds, reasons }
}

function selectSecurityAwareTargets(
  machines: readonly Machine[],
  budget: number,
  securityAnalysis?: SecurityGraphAnalysis,
): { selectedIds: string[]; reasons: Map<string, string>; usedGraph: boolean } {
  const analysisById = new Map(
    (securityAnalysis?.machines ?? []).map((entry) => [entry.machineId, entry]),
  )

  const ordered = machines.slice().sort((a, b) => {
    const entryA = analysisById.get(a.id)
    const entryB = analysisById.get(b.id)

    const authA = entryA?.isAuthenticationProvider ?? a.isAuthenticationProvider
    const authB = entryB?.isAuthenticationProvider ?? b.isAuthenticationProvider
    if (authA !== authB) return authA ? -1 : 1

    const privA = PRIVILEGE_ORDER[entryA?.privilegeLevel ?? a.privilegeLevel]
    const privB = PRIVILEGE_ORDER[entryB?.privilegeLevel ?? b.privilegeLevel]
    if (privB !== privA) return privB - privA

    const highTrustA = entryA
      ? entryA.trustRelationships.incoming.high.length +
        entryA.trustRelationships.outgoing.high.length
      : 0
    const highTrustB = entryB
      ? entryB.trustRelationships.incoming.high.length +
        entryB.trustRelationships.outgoing.high.length
      : 0
    if (highTrustB !== highTrustA) return highTrustB - highTrustA

    const scopeA = (entryA?.accessScope ?? a.accessScope).length
    const scopeB = (entryB?.accessScope ?? b.accessScope).length
    if (scopeB !== scopeA) return scopeB - scopeA

    const relA = entryA
      ? entryA.incomingRelationshipCount + entryA.outgoingRelationshipCount
      : 0
    const relB = entryB
      ? entryB.incomingRelationshipCount + entryB.outgoingRelationshipCount
      : 0
    if (relB !== relA) return relB - relA

    return compareIds(a.id, b.id)
  })

  const selectedIds = ordered.slice(0, budget).map((machine) => machine.id)
  const reasons = new Map<string, string>()

  for (const machine of ordered.slice(0, budget)) {
    const entry = analysisById.get(machine.id)
    const isAuth = entry?.isAuthenticationProvider ?? machine.isAuthenticationProvider
    const privilege = entry?.privilegeLevel ?? machine.privilegeLevel
    const scopeLen = (entry?.accessScope ?? machine.accessScope).length
    const tags: string[] = []
    if (isAuth) tags.push('authentication provider')
    tags.push(`privilege: ${privilege}`)
    if (entry) {
      const highTrust =
        entry.trustRelationships.incoming.high.length +
        entry.trustRelationships.outgoing.high.length
      tags.push(`high-trust relationships: ${highTrust}`)
      tags.push(
        `active relationships: ${entry.incomingRelationshipCount + entry.outgoingRelationshipCount}`,
      )
    }
    if (scopeLen > 0) tags.push(`access scope entries: ${scopeLen}`)
    reasons.set(
      machine.id,
      `Selected by security-criticality evidence: ${tags.join(', ')}.`,
    )
  }

  return {
    selectedIds,
    reasons,
    usedGraph: securityAnalysis !== undefined,
  }
}

/**
 * Applies a pre-incident preventive protection strategy to a deep clone of
 * `originalNetwork`. Never mutates inputs and never modifies `networkState`
 * or `connections` (preventive controls adjust `vulnerabilityScore` and
 * `exposureLevel` only).
 */
export function applyPreventiveStrategy(
  originalNetwork: Network,
  strategy: PreventiveStrategyType,
  parameters: PreventiveProtectionParameters,
  options?: { securityAnalysis?: SecurityGraphAnalysis },
): PreventiveStrategyApplication {
  const network = cloneNetwork(originalNetwork)
  const machines = network.machines
  const effectiveBudget = Math.max(
    0,
    Math.min(parameters.protectedMachineCount, machines.length),
  )

  if (strategy === 'baseline' || effectiveBudget === 0 || machines.length === 0) {
    return {
      strategy,
      network,
      decisions: [],
      protectedMachineIds: [],
      evidenceSummary:
        strategy === 'baseline'
          ? 'Baseline: no additional pre-incident protection applied.'
          : 'Protection budget is 0; no machines were modified.',
    }
  }

  const decisions: PreventiveProtectionDecision[] = []

  if (strategy === 'uniform') {
    const share = effectiveBudget / machines.length
    const vulnReduction = parameters.vulnerabilityReduction * share
    const expReduction = parameters.exposureReduction * share

    const sortedMachines = machines.slice().sort((a, b) => compareIds(a.id, b.id))
    for (const machine of sortedMachines) {
      decisions.push(
        applyReductionToMachine(
          machine,
          vulnReduction,
          expReduction,
          `Uniform equal-budget protection (${effectiveBudget}/${machines.length} share of targeted strength).`,
        ),
      )
    }

    return {
      strategy,
      network,
      decisions,
      protectedMachineIds: decisions.map((decision) => decision.machineId),
      evidenceSummary: `Uniform distribution of total protection budget (${effectiveBudget} equivalent units) across all ${machines.length} machines.`,
    }
  }

  if (strategy === 'network-aware') {
    const { selectedIds, reasons } = selectNetworkAwareTargets(
      network,
      effectiveBudget,
    )
    const machineById = new Map(machines.map((machine) => [machine.id, machine]))

    for (const machineId of selectedIds) {
      const machine = machineById.get(machineId)
      if (!machine) continue
      decisions.push(
        applyReductionToMachine(
          machine,
          parameters.vulnerabilityReduction,
          parameters.exposureReduction,
          reasons.get(machineId)!,
        ),
      )
    }

    return {
      strategy,
      network,
      decisions,
      protectedMachineIds: decisions.map((decision) => decision.machineId),
      evidenceSummary:
        'Targeted selection using structural network-criticality indicators (articulation point, connectivity impact ratio, betweenness, connectivity impact, degree; no security attributes or composite weights).',
    }
  }

  const { selectedIds, reasons, usedGraph } = selectSecurityAwareTargets(
    machines,
    effectiveBudget,
    options?.securityAnalysis,
  )
  const machineById = new Map(machines.map((machine) => [machine.id, machine]))

  for (const machineId of selectedIds) {
    const machine = machineById.get(machineId)
    if (!machine) continue
    decisions.push(
      applyReductionToMachine(
        machine,
        parameters.vulnerabilityReduction,
        parameters.exposureReduction,
        reasons.get(machineId)!,
      ),
    )
  }

  return {
    strategy,
    network,
    decisions,
    protectedMachineIds: decisions.map((decision) => decision.machineId),
    evidenceSummary: usedGraph
      ? 'Targeted selection using security attributes and supplied security-relationship analysis (no network centrality or composite weights).'
      : 'Targeted selection using machine-level security attributes only (authentication provider, privilege level, access scope). Security-relationship graph evidence was not supplied.',
  }
}
