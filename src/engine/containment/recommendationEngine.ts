import { generateContainmentRecommendations } from './containmentRecommendations'
import {
  summarizeEvidenceAvailability,
  validateAndSortMachines,
} from './evidenceCollector'
import { generateProtectionRecommendations } from './protectionRecommendations'
import type {
  RecommendationEngineInput,
  RecommendationReport,
} from './recommendationTypes'

/**
 * Produces separate, explainable protection and containment recommendation sets
 * from existing Phase 3 (network criticality), Phase 4 (security graph and paths),
 * and Phase 5 (service dependencies) outputs without mutating any inputs.
 *
 * All recommendations are advisory only and never alter machine states.
 */
export function generateRecommendations(
  input: RecommendationEngineInput,
): RecommendationReport {
  const machines = validateAndSortMachines(input)
  const infectedMachineIds = machines
    .filter((machine) => machine.infectionState === 'infected')
    .map((machine) => machine.id)

  const { availableEvidenceDimensions, missingEvidenceDimensions } =
    summarizeEvidenceAvailability(input)

  return {
    protectionRecommendations: generateProtectionRecommendations(input),
    containmentRecommendations: generateContainmentRecommendations(input),
    infectedMachineIds,
    availableEvidenceDimensions,
    missingEvidenceDimensions,
  }
}
