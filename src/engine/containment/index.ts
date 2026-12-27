export { RECOMMENDATION_THRESHOLDS } from './recommendationTypes'
export type {
  ContainmentAction,
  ContainmentReasonCode,
  ContainmentRecommendation,
  DisruptionRiskLevel,
  EvidenceDimension,
  NetworkEvidence,
  ProtectionAction,
  ProtectionPriorityLevel,
  ProtectionReasonCode,
  ProtectionRecommendation,
  RecommendationEngineInput,
  RecommendationEvidence,
  RecommendationReport,
  SecurityEvidence,
  SecurityPathEvidence,
  ServiceEvidence,
  VulnerabilityAndExposureEvidence,
} from './recommendationTypes'

export {
  collectMachineEvidence,
  summarizeEvidenceAvailability,
} from './evidenceCollector'

export { generateProtectionRecommendations } from './protectionRecommendations'
export { generateContainmentRecommendations } from './containmentRecommendations'
export { generateRecommendations } from './recommendationEngine'
