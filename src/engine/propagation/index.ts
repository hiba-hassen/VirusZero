export { DEFAULT_CONNECTION_TYPE_MULTIPLIERS } from './propagationTypes'
export type { PropagationAttempt, PropagationConfig } from './propagationTypes'

export { createSeededRandom } from './seededRandom'

export {
  calculatePropagationProbability,
  resolveConnectionMultiplierMap,
  resolvePairConnectionMultiplier,
  validateMachineScores,
  validatePropagationConfig,
} from './propagationModel'
