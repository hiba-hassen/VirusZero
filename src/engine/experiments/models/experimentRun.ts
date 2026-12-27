import type { IncidentSimulationResult } from '../../simulation'
import type { DefensiveInterventionType } from './defensiveIntervention'

export interface InterventionExecution {
  readonly interventionId: string
  readonly type: DefensiveInterventionType
  /** Machine ID or connection ID, depending on the intervention type. */
  readonly targetId: string
  readonly scheduledStep: number
  readonly executedStep: number
  readonly status: 'applied' | 'skipped'
  readonly message: string
}

export interface ExperimentRun {
  readonly id: string
  readonly configurationId: string
  readonly runIndex: number
  readonly seed: number
  readonly simulation: IncidentSimulationResult
  readonly interventionHistory: readonly InterventionExecution[]
}