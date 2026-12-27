/**
 * Infection outcomes for one simulation run.
 */
export interface InfectionMetrics {
  readonly initialInfectedCount: number
  readonly finalInfectedCount: number
  readonly totalMachines: number
  readonly infectionRate: number
  readonly peakInfectedCount: number
  readonly peakInfectionStep: number
  readonly infectionProgression: readonly {
    readonly step: number
    readonly infectedCount: number
  }[]
}

/**
 * Network connectivity and intervention outcomes.
 */
export interface NetworkImpactMetrics {
  readonly isolatedMachineCount: number
  readonly disconnectedMachineCount: number
  readonly activeConnectionCount: number
  readonly disabledConnectionCount: number
  readonly appliedInterventionCount: number
  readonly skippedInterventionCount: number
}

/**
 * Security consequences of an incident.
 */
export interface SecurityImpactMetrics {
  readonly compromisedPrivilegedMachineCount: number
  readonly compromisedAuthenticationProviderCount: number
  readonly totalPrivilegedMachineCount: number
  readonly totalAuthenticationProviderCount: number
}

/**
 * Service availability and business impact.
 */
export interface ServiceImpactMetrics {
  readonly totalServiceCount: number
  readonly availableServiceCount: number
  readonly unavailableServiceCount: number
  readonly serviceAvailabilityRate: number
  readonly priorityServicesUnavailableCount: number
}

/**
 * All impact categories for one simulation run.
 *
 * Categories remain separate; no composite score is calculated.
 */
export interface ExperimentRunMetrics {
  readonly infection: InfectionMetrics
  readonly network: NetworkImpactMetrics
  readonly security: SecurityImpactMetrics
  readonly services: ServiceImpactMetrics
}

/**
 * Average value of a metric across repeated runs.
 */
export interface MetricAverage {
  readonly average: number
  readonly minimum: number
  readonly maximum: number
}

/**
 * Aggregated metrics for one experiment configuration.
 */
export interface ExperimentConfigurationMetrics {
  readonly configurationId: string
  readonly configurationName: string
  readonly completedRuns: number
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

/**
 * Comparative analysis of all experiment configurations.
 */
export interface ExperimentAnalysisResult {
  readonly experimentId: string
  readonly experimentName: string
  readonly configurationMetrics: readonly ExperimentConfigurationMetrics[]
}