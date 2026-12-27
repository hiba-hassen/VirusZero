import type { Experiment } from './models'
import { runExperiment } from './execution/experimentRunner'
import { aggregateExperimentMetrics } from './analysis'
import type { ExperimentAnalysisResult } from './analysis'
import type { ExperimentResult } from './models'

export interface ExperimentWorkflowResult {
  readonly execution: ExperimentResult
  readonly analysis: ExperimentAnalysisResult
}

/**
 * Executes an experiment and immediately calculates its comparative metrics.
 */
export function runAndAnalyzeExperiment(
  experiment: Experiment,
): ExperimentWorkflowResult {
  const execution = runExperiment(experiment)

  const analysis = aggregateExperimentMetrics(
    experiment,
    execution,
  )

  return {
    execution,
    analysis,
  }
}