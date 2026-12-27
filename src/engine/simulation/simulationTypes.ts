
import type { Machine, Network } from '../../models'
import type { PropagationAttempt, PropagationConfig } from '../propagation'

/**
 * Configuration for a discrete-time simulation.
 */
export interface IncidentSimulationConfig {
  readonly initialInfectedMachineId: string
  readonly simulationDuration: number
  readonly randomSeed: number
  readonly propagation: PropagationConfig
}

/**
 * Optional network update executed immediately before a simulation step.
 *
 * The returned network becomes the active network for that step.
 * Used by experiment execution to apply defensive interventions.
 */
export type SimulationStepNetworkUpdater = (
  currentNetwork: Network,
  step: number,
) => Network

/**
 * Snapshot of machine states at the end of a simulation step.
 *
 * Step 0 represents the initial state before any transitions.
 */
export interface SimulationStepSnapshot {
  readonly step: number
  readonly machines: readonly Readonly<Machine>[]
  readonly newlyInfectedMachineIds: readonly string[]
  readonly infectedMachineIds: readonly string[]
  readonly totalInfectedCount: number
  readonly attempts: readonly PropagationAttempt[]
}

/**
 * Aggregated infection statistics for one simulation step.
 */
export interface InfectedCountPoint {
  readonly step: number
  readonly totalInfectedCount: number
  readonly newlyInfectedCount: number
}

/**
 * Complete output of a deterministic simulation run.
 */
export interface IncidentSimulationResult {
  readonly networkId: string
  readonly seed: number
  readonly config: IncidentSimulationConfig
  readonly isCompleted: boolean
  readonly completedSteps: number
  readonly initialMachines: readonly Readonly<Machine>[]
  readonly finalMachines: readonly Readonly<Machine>[]
  readonly snapshots: readonly SimulationStepSnapshot[]
  readonly attempts: readonly PropagationAttempt[]
  readonly infectedOverTime: readonly InfectedCountPoint[]
}
