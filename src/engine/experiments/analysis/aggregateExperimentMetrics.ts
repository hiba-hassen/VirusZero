import type { Experiment, ExperimentResult } from '../models'
import { calculateExperimentRunMetrics } from './experimentMetricsCalculator'
import type {
  ExperimentAnalysisResult,
  ExperimentConfigurationMetrics,
  ExperimentRunMetrics,
  MetricAverage,
} from './experimentMetrics'

function calculateAverage(values: readonly number[]): MetricAverage {
  if (values.length === 0) {
    throw new Error('Cannot calculate metric averages without completed runs.')
  }

  const sum = values.reduce((total, value) => total + value, 0)

  return {
    average: sum / values.length,
    minimum: Math.min(...values),
    maximum: Math.max(...values),
  }
}

function aggregateConfiguration(
  configurationId: string,
  configurationName: string,
  runs: readonly ExperimentRunMetrics[],
): ExperimentConfigurationMetrics {
  if (runs.length === 0) {
    throw new Error(
      `Configuration "${configurationName}" has no completed runs.`,
    )
  }

  return {
    configurationId,
    configurationName,
    completedRuns: runs.length,

    infection: {
      averageFinalInfectedCount: calculateAverage(
        runs.map((run) => run.infection.finalInfectedCount),
      ),
      averageInfectionRate: calculateAverage(
        runs.map((run) => run.infection.infectionRate),
      ),
      averagePeakInfectedCount: calculateAverage(
        runs.map((run) => run.infection.peakInfectedCount),
      ),
    },

    network: {
      averageIsolatedMachineCount: calculateAverage(
        runs.map((run) => run.network.isolatedMachineCount),
      ),
      averageDisconnectedMachineCount: calculateAverage(
        runs.map((run) => run.network.disconnectedMachineCount),
      ),
      averageDisabledConnectionCount: calculateAverage(
        runs.map((run) => run.network.disabledConnectionCount),
      ),
    },

    security: {
      averageCompromisedPrivilegedMachineCount: calculateAverage(
        runs.map(
          (run) => run.security.compromisedPrivilegedMachineCount,
        ),
      ),
      averageCompromisedAuthenticationProviderCount: calculateAverage(
        runs.map(
          (run) =>
            run.security.compromisedAuthenticationProviderCount,
        ),
      ),
    },

    services: {
      averageAvailableServiceCount: calculateAverage(
        runs.map((run) => run.services.availableServiceCount),
      ),
      averageUnavailableServiceCount: calculateAverage(
        runs.map((run) => run.services.unavailableServiceCount),
      ),
      averageServiceAvailabilityRate: calculateAverage(
        runs.map((run) => run.services.serviceAvailabilityRate),
      ),
      averagePriorityServicesUnavailableCount: calculateAverage(
        runs.map(
          (run) => run.services.priorityServicesUnavailableCount,
        ),
      ),
    },
  }
}

/**
 * Calculates per-run metrics and aggregates them by experiment
 * configuration. Each impact category remains separate.
 */
export function aggregateExperimentMetrics(
  experiment: Experiment,
  result: ExperimentResult,
): ExperimentAnalysisResult {
  if (experiment.id !== result.experimentId) {
    throw new Error(
      `Experiment ID mismatch: expected "${experiment.id}", received "${result.experimentId}".`,
    )
  }

  const configurationMetrics = result.configurationResults.map(
    (configuration) => {
      const runMetrics = configuration.runs.map((run) =>
        calculateExperimentRunMetrics(run, experiment.scenario),
      )

      return aggregateConfiguration(
        configuration.configurationId,
        configuration.configurationName,
        runMetrics,
      )
    },
  )

  return {
    experimentId: result.experimentId,
    experimentName: result.experimentName,
    configurationMetrics,
  }
}