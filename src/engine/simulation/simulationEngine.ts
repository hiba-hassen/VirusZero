
import type { Machine, Network, Scenario } from '../../models'
import { buildAnalysisGraph } from '../analysis'
import {
  calculatePropagationProbability,
  createSeededRandom,
  resolveConnectionMultiplierMap,
  resolvePairConnectionMultiplier,
  validateMachineScores,
  validatePropagationConfig,
} from '../propagation'
import type { PropagationAttempt, PropagationConfig } from '../propagation'
import type {
  IncidentSimulationConfig,
  IncidentSimulationResult,
  InfectedCountPoint,
  SimulationStepNetworkUpdater,
  SimulationStepSnapshot,
} from './simulationTypes'

function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

function cloneMachine(machine: Machine): Machine {
  return {
    ...machine,
    accessScope: [...machine.accessScope],
    hostedServiceIds: [...machine.hostedServiceIds],
  }
}

function cloneNetwork(network: Network): Network {
  return {
    ...network,
    machines: network.machines.map(cloneMachine),
    segments: network.segments.map((segment) => ({ ...segment })),
    connections: network.connections.map((connection) => ({
      ...connection,
    })),
  }
}

function cloneConfig(
  config: IncidentSimulationConfig,
): IncidentSimulationConfig {
  return {
    initialInfectedMachineId: config.initialInfectedMachineId,
    simulationDuration: config.simulationDuration,
    randomSeed: config.randomSeed,
    propagation: {
      baseProbability: config.propagation.baseProbability,
      ...(config.propagation.connectionTypeMultipliers
        ? {
            connectionTypeMultipliers: {
              ...config.propagation.connectionTypeMultipliers,
            },
          }
        : {}),
    },
  }
}

/**
 * Produces a deterministic random value for one specific propagation attempt.
 *
 * The result depends only on:
 * - experiment/simulation seed
 * - simulation step
 * - source machine ID
 * - target machine ID
 *
 * Therefore, adding or removing other propagation attempts does not change
 * the random value assigned to this source-target pair.
 */
function getAttemptRandomValue(
  seed: number,
  step: number,
  sourceId: string,
  targetId: string,
): number {
  const input = `${seed}|${step}|${sourceId.length}:${sourceId}|${targetId.length}:${targetId}`

  // FNV-1a 32-bit hash.
  let hash = 0x811c9dc5

  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }

  // Mulberry32 generates the final value from the pair-specific hash.
  return createSeededRandom(hash >>> 0)()
}

function validateSimulationConfig(
  network: Network,
  config: IncidentSimulationConfig,
): void {
  if (!config || typeof config !== 'object') {
    throw new Error('Simulation config must be a valid object.')
  }

  if (
    typeof config.initialInfectedMachineId !== 'string' ||
    config.initialInfectedMachineId.trim() === ''
  ) {
    throw new Error('initialInfectedMachineId must be a non-empty string.')
  }

  if (
    !Number.isFinite(config.simulationDuration) ||
    !Number.isInteger(config.simulationDuration) ||
    config.simulationDuration < 0
  ) {
    throw new Error(
      `Invalid simulationDuration (${String(config.simulationDuration)}): expected a non-negative integer.`,
    )
  }

  if (
    !Number.isFinite(config.randomSeed) ||
    !Number.isInteger(config.randomSeed)
  ) {
    throw new Error(
      `Invalid randomSeed (${String(config.randomSeed)}): expected a finite integer.`,
    )
  }

  validatePropagationConfig(config.propagation)

  const hasInitialMachine = network.machines.some(
    (machine) => machine.id === config.initialInfectedMachineId,
  )

  if (!hasInitialMachine) {
    throw new Error(
      `initialInfectedMachineId "${config.initialInfectedMachineId}" does not exist in network "${network.id}".`,
    )
  }

  for (const machine of network.machines) {
    validateMachineScores(machine)
  }
}

function buildSnapshot(
  step: number,
  machines: readonly Machine[],
  newlyInfectedMachineIds: readonly string[],
  attempts: readonly PropagationAttempt[],
): SimulationStepSnapshot {
  const clonedMachines = machines.map(cloneMachine)

  const infectedMachineIds = clonedMachines
    .filter((machine) => machine.infectionState === 'infected')
    .map((machine) => machine.id)
    .sort(compareIds)

  return {
    step,
    machines: clonedMachines,
    newlyInfectedMachineIds: [...newlyInfectedMachineIds].sort(compareIds),
    infectedMachineIds,
    totalInfectedCount: infectedMachineIds.length,
    attempts: attempts.map((attempt) => ({ ...attempt })),
  }
}

/**
 * Executes a deterministic, snapshot-based discrete-time simulation.
 *
 * Random values are generated independently for each source-target pair
 * at each step. This supports fair paired-seed comparisons between
 * experiment configurations with different network interventions.
 *
 * An optional network updater applies changes immediately before propagation.
 */
export function runIncidentSimulation(
  network: Network,
  config: IncidentSimulationConfig,
  updateNetworkForStep?: SimulationStepNetworkUpdater,
): IncidentSimulationResult {
  validateSimulationConfig(network, config)

  const normalizedConfig = cloneConfig(config)

  const multiplierMap = resolveConnectionMultiplierMap(
    normalizedConfig.propagation,
  )

  let currentMachines: Machine[] = [...network.machines]
    .sort((a, b) => compareIds(a.id, b.id))
    .map((machine) => {
      const cloned = cloneMachine(machine)

      cloned.infectionState =
        cloned.id === normalizedConfig.initialInfectedMachineId
          ? 'infected'
          : 'healthy'

      return cloned
    })

  const initialMachines = currentMachines.map(cloneMachine)

  let activeNetwork = cloneNetwork({
    ...network,
    machines: currentMachines,
  })

  const initialSnapshot = buildSnapshot(
    0,
    currentMachines,
    [],
    [],
  )

  const snapshots: SimulationStepSnapshot[] = [initialSnapshot]
  const allAttempts: PropagationAttempt[] = []

  const infectedOverTime: InfectedCountPoint[] = [
    {
      step: 0,
      totalInfectedCount: initialSnapshot.totalInfectedCount,
      newlyInfectedCount: 0,
    },
  ]

  for (
    let step = 1;
    step <= normalizedConfig.simulationDuration;
    step++
  ) {
    if (updateNetworkForStep) {
      const updatedNetwork = updateNetworkForStep(
        activeNetwork,
        step,
      )

      if (
        !updatedNetwork ||
        !Array.isArray(updatedNetwork.machines) ||
        !Array.isArray(updatedNetwork.connections) ||
        !Array.isArray(updatedNetwork.segments)
      ) {
        throw new Error(
          `Network updater returned an invalid network at step ${step}.`,
        )
      }

      const previousMachinesById = new Map(
        currentMachines.map((machine) => [machine.id, machine]),
      )

      currentMachines = updatedNetwork.machines
        .map((machine) => {
          const previousMachine = previousMachinesById.get(machine.id)

          return cloneMachine({
            ...machine,
            infectionState:
              previousMachine?.infectionState ??
              machine.infectionState,
          })
        })
        .sort((a, b) => compareIds(a.id, b.id))

      activeNetwork = cloneNetwork({
        ...updatedNetwork,
        machines: currentMachines,
      })
    } else {
      activeNetwork = cloneNetwork({
        ...activeNetwork,
        machines: currentMachines,
      })
    }

    const analysisGraph = buildAnalysisGraph(activeNetwork)

    const snapshotById = new Map<string, Machine>()

    for (const machine of currentMachines) {
      snapshotById.set(machine.id, machine)
    }

    const eligibleSources = currentMachines
      .filter(
        (machine) =>
          machine.infectionState === 'infected' &&
          machine.networkState === 'connected',
      )
      .map((machine) => machine.id)
      .sort(compareIds)

    const stepAttempts: PropagationAttempt[] = []
    const newlyInfectedSet = new Set<string>()

    for (const sourceId of eligibleSources) {
      const source = snapshotById.get(sourceId)!

      const neighborIds = Array.from(
        analysisGraph.logicalAdjacency.get(sourceId) ?? [],
      ).sort(compareIds)

      for (const targetId of neighborIds) {
        const target = snapshotById.get(targetId)

        if (!target) continue
        if (target.networkState !== 'connected') continue
        if (target.infectionState !== 'healthy') continue

        const connectionMultiplier = resolvePairConnectionMultiplier(
          activeNetwork,
          sourceId,
          targetId,
          multiplierMap,
        )

        const probability = calculatePropagationProbability(
          source,
          target,
          normalizedConfig.propagation.baseProbability,
          connectionMultiplier,
        )

        const randomValue = getAttemptRandomValue(
          normalizedConfig.randomSeed,
          step,
          sourceId,
          targetId,
        )

        const succeeded = randomValue < probability

        const attempt: PropagationAttempt = {
          step,
          sourceMachineId: sourceId,
          targetMachineId: targetId,
          baseProbability: normalizedConfig.propagation.baseProbability,
          sourceExposure: source.exposureLevel,
          targetVulnerability: target.vulnerabilityScore,
          targetExposure: target.exposureLevel,
          connectionMultiplier,
          probability,
          randomValue,
          succeeded,
        }

        stepAttempts.push(attempt)
        allAttempts.push(attempt)

        if (succeeded) {
          newlyInfectedSet.add(targetId)
        }
      }
    }

    const newlyInfectedMachineIds = Array.from(
      newlyInfectedSet,
    ).sort(compareIds)

    currentMachines = currentMachines.map((machine) => {
      if (newlyInfectedSet.has(machine.id)) {
        return {
          ...cloneMachine(machine),
          infectionState: 'infected',
        }
      }

      return cloneMachine(machine)
    })

    const snapshot = buildSnapshot(
      step,
      currentMachines,
      newlyInfectedMachineIds,
      stepAttempts,
    )

    snapshots.push(snapshot)

    infectedOverTime.push({
      step,
      totalInfectedCount: snapshot.totalInfectedCount,
      newlyInfectedCount: newlyInfectedMachineIds.length,
    })
  }

  return {
    networkId: network.id,
    seed: normalizedConfig.randomSeed,
    config: normalizedConfig,
    isCompleted: true,
    completedSteps: normalizedConfig.simulationDuration,
    initialMachines,
    finalMachines: currentMachines.map(cloneMachine),
    snapshots,
    attempts: allAttempts,
    infectedOverTime,
  }
}

export function runScenarioSimulation(
  scenario: Scenario,
  propagation: PropagationConfig,
): IncidentSimulationResult {
  if (!scenario || typeof scenario !== 'object') {
    throw new Error('Scenario must be a valid object.')
  }

  return runIncidentSimulation(scenario.network, {
    initialInfectedMachineId: scenario.initialInfectedMachineId,
    simulationDuration: scenario.simulationDuration,
    randomSeed: scenario.randomSeed,
    propagation,
  })
}
