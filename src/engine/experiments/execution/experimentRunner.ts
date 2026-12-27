import type { Network } from '../../../models'
import { runIncidentSimulation } from '../../simulation'
import type { IncidentSimulationConfig } from '../../simulation'
import type {
  Experiment,
  ExperimentResult,
  ExperimentRun,
  ExperimentConfigurationResult,
  InterventionExecution,
} from '../models'
import {
  applyDefensiveIntervention,
  generateExperimentSeed,
} from './index'

function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

/**
 * Executes all configurations of an experiment.
 *
 * Each configuration uses:
 * - The same initial scenario.
 * - The same propagation parameters.
 * - The same seed for a given run index.
 *
 * Defensive interventions are applied before propagation
 * at their scheduled simulation step.
 */
export function runExperiment(
  experiment: Experiment,
): ExperimentResult {
  validateExperiment(experiment)

  const configurationResults: ExperimentConfigurationResult[] = []

  for (const configuration of experiment.configurations) {
    const runs: ExperimentRun[] = []

    const scheduledInterventions = [...configuration.interventions]
      .map((intervention, originalIndex) => ({
        intervention,
        originalIndex,
      }))
      .sort(
        (a, b) =>
          a.intervention.step - b.intervention.step ||
          compareIds(a.intervention.id, b.intervention.id) ||
          a.originalIndex - b.originalIndex,
      )

    for (
      let runIndex = 0;
      runIndex < experiment.numberOfRuns;
      runIndex += 1
    ) {
      const seed = generateExperimentSeed(
        experiment.baseSeed,
        runIndex,
      )

      const simulationConfig: IncidentSimulationConfig = {
        initialInfectedMachineId:
          experiment.scenario.initialInfectedMachineId,
        simulationDuration:
          experiment.scenario.simulationDuration,
        randomSeed: seed,
        propagation: experiment.propagation,
      }

      const interventionHistory: InterventionExecution[] = []

      const updateNetworkForStep = (
        currentNetwork: Network,
        step: number,
      ): Network => {
        let activeNetwork = currentNetwork

        const interventionsForStep = scheduledInterventions.filter(
          ({ intervention }) => intervention.step === step,
        )

        for (const { intervention } of interventionsForStep) {
          const result = applyDefensiveIntervention(
            activeNetwork,
            intervention,
            step,
          )

          activeNetwork = result.network
          interventionHistory.push(result.execution)
        }

        return activeNetwork
      }

      const simulation = runIncidentSimulation(
        experiment.scenario.network,
        simulationConfig,
        updateNetworkForStep,
      )

      runs.push({
        id: `${configuration.id}-run-${runIndex + 1}`,
        configurationId: configuration.id,
        runIndex,
        seed,
        simulation,
        interventionHistory: [...interventionHistory],
      })
    }

    configurationResults.push({
      configurationId: configuration.id,
      configurationName: configuration.name,
      runs,
    })
  }

  return {
    experimentId: experiment.id,
    experimentName: experiment.name,
    requestedRunsPerConfiguration: experiment.numberOfRuns,
    completedConfigurations: configurationResults.length,
    configurationResults,
  }
}

/**
 * Validates experiment configuration before execution.
 */
function validateExperiment(experiment: Experiment): void {
  if (!experiment || typeof experiment !== 'object') {
    throw new Error('Invalid experiment: expected an experiment object.')
  }

  if (!experiment.id.trim()) {
    throw new Error('Invalid experiment: ID cannot be empty.')
  }

  if (
    !experiment.scenario ||
    typeof experiment.scenario !== 'object' ||
    !experiment.scenario.network
  ) {
    throw new Error('Invalid experiment: scenario with a valid network is required.')
  }

  if (!Number.isInteger(experiment.numberOfRuns) ||
      experiment.numberOfRuns < 1) {
    throw new Error(
      'Invalid experiment: numberOfRuns must be a positive integer.',
    )
  }

  if (
    !Number.isFinite(experiment.baseSeed) ||
    !Number.isInteger(experiment.baseSeed)
  ) {
    throw new Error(
      'Invalid experiment: baseSeed must be a finite integer.',
    )
  }

  if (!experiment.configurations.length) {
    throw new Error(
      'Invalid experiment: at least one configuration is required.',
    )
  }

  const configurationIds = new Set<string>()

  for (const configuration of experiment.configurations) {
    if (!configuration.id.trim()) {
      throw new Error(
        'Invalid experiment: configuration ID cannot be empty.',
      )
    }

    if (configurationIds.has(configuration.id)) {
      throw new Error(
        `Invalid experiment: duplicate configuration ID "${configuration.id}".`,
      )
    }

    configurationIds.add(configuration.id)

    const interventionIds = new Set<string>()

    for (const intervention of configuration.interventions) {
      if (!intervention.id.trim()) {
        throw new Error(
          'Invalid experiment: intervention ID cannot be empty.',
        )
      }

      if (interventionIds.has(intervention.id)) {
        throw new Error(
          `Invalid experiment: duplicate intervention ID "${intervention.id}" in configuration "${configuration.id}".`,
        )
      }

      interventionIds.add(intervention.id)

      if (
        !Number.isInteger(intervention.step) ||
        intervention.step < 1 ||
        intervention.step > experiment.scenario.simulationDuration
      ) {
        throw new Error(
          `Invalid experiment: intervention "${intervention.id}" has an invalid scheduled step.`,
        )
      }

      if (!intervention.label.trim()) {
        throw new Error(
          `Invalid experiment: intervention "${intervention.id}" has an empty label.`,
        )
      }
    }
  }
}