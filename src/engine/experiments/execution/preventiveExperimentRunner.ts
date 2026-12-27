import { runIncidentSimulation } from '../../simulation'
import { calculateExperimentRunMetrics } from '../analysis/experimentMetricsCalculator'
import type { MetricAverage } from '../analysis/experimentMetrics'
import type {
  PreventiveExperimentAnalysisResult,
  PreventiveExperimentResult,
  PreventiveExperimentWorkflowResult,
  PreventiveProtectionExperiment,
  PreventiveStrategyMetrics,
  PreventiveStrategyResult,
  PreventiveStrategyRun,
  PreventiveStrategyType,
} from '../models/preventiveProtection'
import {
  PREVENTIVE_STRATEGY_META,
  applyPreventiveStrategy,
} from './preventiveStrategyApplicator'
import { generateExperimentSeed } from './seedGenerator'

const VALID_STRATEGIES: ReadonlySet<PreventiveStrategyType> = new Set([
  'baseline',
  'uniform',
  'network-aware',
  'security-aware',
])

function averageMetric(values: readonly number[]): MetricAverage {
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

function validatePreventiveExperiment(
  experiment: PreventiveProtectionExperiment,
): void {
  if (!experiment || typeof experiment !== 'object') {
    throw new Error('Invalid preventive experiment: expected an object.')
  }

  if (!experiment.id.trim()) {
    throw new Error('Invalid preventive experiment: ID cannot be empty.')
  }

  if (
    !experiment.scenario ||
    typeof experiment.scenario !== 'object' ||
    !experiment.scenario.network
  ) {
    throw new Error(
      'Invalid preventive experiment: scenario with a valid network is required.',
    )
  }

  if (
    !Number.isInteger(experiment.numberOfRuns) ||
    experiment.numberOfRuns < 1
  ) {
    throw new Error(
      'Invalid preventive experiment: numberOfRuns must be a positive integer.',
    )
  }

  if (
    !Number.isFinite(experiment.baseSeed) ||
    !Number.isInteger(experiment.baseSeed)
  ) {
    throw new Error(
      'Invalid preventive experiment: baseSeed must be a finite integer.',
    )
  }

  if (!experiment.strategies.length) {
    throw new Error(
      'Invalid preventive experiment: at least one strategy is required.',
    )
  }

  const seenStrategies = new Set<PreventiveStrategyType>()
  for (const strategy of experiment.strategies) {
    if (!VALID_STRATEGIES.has(strategy)) {
      throw new Error(
        `Invalid preventive experiment: unsupported strategy "${String(strategy)}".`,
      )
    }
    if (seenStrategies.has(strategy)) {
      throw new Error(
        `Invalid preventive experiment: duplicate strategy "${strategy}".`,
      )
    }
    seenStrategies.add(strategy)
  }

  const { protectedMachineCount, vulnerabilityReduction, exposureReduction } =
    experiment.parameters

  if (
    !Number.isInteger(protectedMachineCount) ||
    protectedMachineCount < 0
  ) {
    throw new Error(
      'Invalid preventive experiment: protectedMachineCount must be a non-negative integer.',
    )
  }

  if (
    typeof vulnerabilityReduction !== 'number' ||
    !Number.isFinite(vulnerabilityReduction) ||
    vulnerabilityReduction < 0 ||
    vulnerabilityReduction > 1
  ) {
    throw new Error(
      'Invalid preventive experiment: vulnerabilityReduction must be a finite number in [0, 1].',
    )
  }

  if (
    typeof exposureReduction !== 'number' ||
    !Number.isFinite(exposureReduction) ||
    exposureReduction < 0 ||
    exposureReduction > 1
  ) {
    throw new Error(
      'Invalid preventive experiment: exposureReduction must be a finite number in [0, 1].',
    )
  }
}

/**
 * Executes pre-incident preventive protection strategies using paired seeds
 * and identical initial conditions. Reactive containment interventions are
 * never applied during these runs.
 */
export function runPreventiveExperiment(
  experiment: PreventiveProtectionExperiment,
): PreventiveExperimentResult {
  validatePreventiveExperiment(experiment)

  const strategyResults: PreventiveStrategyResult[] = []

  for (const strategy of experiment.strategies) {
    const application = applyPreventiveStrategy(
      experiment.scenario.network,
      strategy,
      experiment.parameters,
      { securityAnalysis: experiment.securityAnalysis },
    )

    const runs: PreventiveStrategyRun[] = []

    for (
      let runIndex = 0;
      runIndex < experiment.numberOfRuns;
      runIndex += 1
    ) {
      const seed = generateExperimentSeed(experiment.baseSeed, runIndex)
      const simulation = runIncidentSimulation(application.network, {
        initialInfectedMachineId: experiment.scenario.initialInfectedMachineId,
        simulationDuration: experiment.scenario.simulationDuration,
        randomSeed: seed,
        propagation: experiment.propagation,
      })

      runs.push({
        id: `${strategy}-run-${runIndex + 1}`,
        strategy,
        runIndex,
        seed,
        simulation,
      })
    }

    const meta = PREVENTIVE_STRATEGY_META[strategy]
    strategyResults.push({
      strategy,
      label: meta.label,
      description: meta.description,
      protectedMachineIds: application.protectedMachineIds,
      decisions: application.decisions,
      evidenceSummary: application.evidenceSummary,
      runs,
    })
  }

  return {
    experimentId: experiment.id,
    experimentName: experiment.name,
    requestedRunsPerStrategy: experiment.numberOfRuns,
    parameters: { ...experiment.parameters },
    strategyResults,
  }
}

export function analyzePreventiveExperiment(
  experiment: PreventiveProtectionExperiment,
  execution: PreventiveExperimentResult,
): PreventiveExperimentAnalysisResult {
  if (experiment.id !== execution.experimentId) {
    throw new Error(
      `Preventive experiment ID mismatch: expected "${experiment.id}", received "${execution.experimentId}".`,
    )
  }

  const strategyMetrics: PreventiveStrategyMetrics[] =
    execution.strategyResults.map((strategyResult) => {
      const runMetrics = strategyResult.runs.map((run) =>
        calculateExperimentRunMetrics(
          {
            id: run.id,
            configurationId: run.strategy,
            runIndex: run.runIndex,
            seed: run.seed,
            simulation: run.simulation,
            interventionHistory: [],
          },
          experiment.scenario,
        ),
      )

      return {
        strategy: strategyResult.strategy,
        label: strategyResult.label,
        completedRuns: runMetrics.length,
        protectedMachineCount: strategyResult.protectedMachineIds.length,
        infection: {
          averageFinalInfectedCount: averageMetric(
            runMetrics.map((metric) => metric.infection.finalInfectedCount),
          ),
          averageInfectionRate: averageMetric(
            runMetrics.map((metric) => metric.infection.infectionRate),
          ),
          averagePeakInfectedCount: averageMetric(
            runMetrics.map((metric) => metric.infection.peakInfectedCount),
          ),
        },
        network: {
          averageIsolatedMachineCount: averageMetric(
            runMetrics.map((metric) => metric.network.isolatedMachineCount),
          ),
          averageDisconnectedMachineCount: averageMetric(
            runMetrics.map((metric) => metric.network.disconnectedMachineCount),
          ),
          averageDisabledConnectionCount: averageMetric(
            runMetrics.map((metric) => metric.network.disabledConnectionCount),
          ),
        },
        security: {
          averageCompromisedPrivilegedMachineCount: averageMetric(
            runMetrics.map(
              (metric) => metric.security.compromisedPrivilegedMachineCount,
            ),
          ),
          averageCompromisedAuthenticationProviderCount: averageMetric(
            runMetrics.map(
              (metric) =>
                metric.security.compromisedAuthenticationProviderCount,
            ),
          ),
        },
        services: {
          averageAvailableServiceCount: averageMetric(
            runMetrics.map((metric) => metric.services.availableServiceCount),
          ),
          averageUnavailableServiceCount: averageMetric(
            runMetrics.map((metric) => metric.services.unavailableServiceCount),
          ),
          averageServiceAvailabilityRate: averageMetric(
            runMetrics.map(
              (metric) => metric.services.serviceAvailabilityRate,
            ),
          ),
          averagePriorityServicesUnavailableCount: averageMetric(
            runMetrics.map(
              (metric) => metric.services.priorityServicesUnavailableCount,
            ),
          ),
        },
      }
    })

  return {
    experimentId: execution.experimentId,
    experimentName: execution.experimentName,
    strategyMetrics,
  }
}

export function runAndAnalyzePreventiveExperiment(
  experiment: PreventiveProtectionExperiment,
): PreventiveExperimentWorkflowResult {
  const execution = runPreventiveExperiment(experiment)
  const analysis = analyzePreventiveExperiment(experiment, execution)
  return { execution, analysis }
}
