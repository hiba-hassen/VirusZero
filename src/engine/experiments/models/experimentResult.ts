
import type { ExperimentRun } from './experimentRun'

/**
 * Results produced by all runs of one defensive configuration.
 */
export interface ExperimentConfigurationResult {
  readonly configurationId: string
  readonly configurationName: string
  readonly runs: readonly ExperimentRun[]
}

/**
 * Complete output of an experiment.
 */
export interface ExperimentResult {
  readonly experimentId: string
  readonly experimentName: string

  /** Number of runs requested per configuration. */
  readonly requestedRunsPerConfiguration: number

  /** Number of configurations successfully evaluated. */
  readonly completedConfigurations: number

  /** Results grouped by defensive configuration. */
  readonly configurationResults: readonly ExperimentConfigurationResult[]
}
