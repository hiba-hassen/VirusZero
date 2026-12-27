import type { Network, Scenario } from '../../../models'
import type { PropagationConfig } from '../../propagation'
import type { SecurityGraphAnalysis } from '../../security'
import type { IncidentSimulationResult } from '../../simulation'
import type { MetricAverage } from '../analysis/experimentMetrics'

/**
 * Initial preventive protection strategies defined in Section 9.1 of the
 * formal methodology. The Combined strategy is explicitly deferred and
 * intentionally excluded here.
 */
export type PreventiveStrategyType =
  | 'baseline'
  | 'uniform'
  | 'network-aware'
  | 'security-aware'

export interface PreventiveProtectionParameters {
  /** Number of machines receiving full targeted reduction (equal-budget basis for uniform). */
  readonly protectedMachineCount: number
  /** Fractional reduction applied to vulnerabilityScore in [0, 1]. */
  readonly vulnerabilityReduction: number
  /** Fractional reduction applied to exposureLevel in [0, 1]. */
  readonly exposureReduction: number
}

export interface PreventiveProtectionExperiment {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly scenario: Scenario
  readonly propagation: PropagationConfig
  readonly numberOfRuns: number
  readonly baseSeed: number
  readonly strategies: readonly PreventiveStrategyType[]
  readonly parameters: PreventiveProtectionParameters
  /** Optional pre-computed security-relationship analysis for security-aware selection. */
  readonly securityAnalysis?: SecurityGraphAnalysis
}

export interface PreventiveProtectionDecision {
  readonly machineId: string
  readonly machineName: string
  readonly previousVulnerabilityScore: number
  readonly newVulnerabilityScore: number
  readonly previousExposureLevel: number
  readonly newExposureLevel: number
  readonly appliedVulnerabilityReduction: number
  readonly appliedExposureReduction: number
  readonly reason: string
}

export interface PreventiveStrategyApplication {
  readonly strategy: PreventiveStrategyType
  readonly network: Network
  readonly decisions: readonly PreventiveProtectionDecision[]
  readonly protectedMachineIds: readonly string[]
  readonly evidenceSummary: string
}

export interface PreventiveStrategyRun {
  readonly id: string
  readonly strategy: PreventiveStrategyType
  readonly runIndex: number
  readonly seed: number
  readonly simulation: IncidentSimulationResult
}

export interface PreventiveStrategyResult {
  readonly strategy: PreventiveStrategyType
  readonly label: string
  readonly description: string
  readonly protectedMachineIds: readonly string[]
  readonly decisions: readonly PreventiveProtectionDecision[]
  readonly evidenceSummary: string
  readonly runs: readonly PreventiveStrategyRun[]
}

export interface PreventiveExperimentResult {
  readonly experimentId: string
  readonly experimentName: string
  readonly requestedRunsPerStrategy: number
  readonly parameters: PreventiveProtectionParameters
  readonly strategyResults: readonly PreventiveStrategyResult[]
}

export interface PreventiveStrategyMetrics {
  readonly strategy: PreventiveStrategyType
  readonly label: string
  readonly completedRuns: number
  readonly protectedMachineCount: number
  readonly infection: {
    readonly averageFinalInfectedCount: MetricAverage
    readonly averageInfectionRate: MetricAverage
    readonly averagePeakInfectedCount: MetricAverage
  }
  readonly network: {
    readonly averageIsolatedMachineCount: MetricAverage
    readonly averageDisconnectedMachineCount: MetricAverage
    readonly averageDisabledConnectionCount: MetricAverage
  }
  readonly security: {
    readonly averageCompromisedPrivilegedMachineCount: MetricAverage
    readonly averageCompromisedAuthenticationProviderCount: MetricAverage
  }
  readonly services: {
    readonly averageAvailableServiceCount: MetricAverage
    readonly averageUnavailableServiceCount: MetricAverage
    readonly averageServiceAvailabilityRate: MetricAverage
    readonly averagePriorityServicesUnavailableCount: MetricAverage
  }
}

export interface PreventiveExperimentAnalysisResult {
  readonly experimentId: string
  readonly experimentName: string
  readonly strategyMetrics: readonly PreventiveStrategyMetrics[]
}

export interface PreventiveExperimentWorkflowResult {
  readonly execution: PreventiveExperimentResult
  readonly analysis: PreventiveExperimentAnalysisResult
}
