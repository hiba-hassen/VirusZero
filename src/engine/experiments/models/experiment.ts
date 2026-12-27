import type { Scenario } from '../../../models'
import type { PropagationConfig } from '../../propagation'
import type { DefensiveIntervention } from './defensiveIntervention'

export interface ExperimentConfiguration {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly interventions: readonly DefensiveIntervention[]
}

export interface Experiment {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly scenario: Scenario
  readonly propagation: PropagationConfig
  readonly numberOfRuns: number
  readonly baseSeed: number
  readonly configurations: readonly ExperimentConfiguration[]
}