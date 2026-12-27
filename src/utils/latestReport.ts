import type { IncidentSimulationResult } from '../engine/simulation'
import type { Machine, Scenario } from '../models'

export const REPORT_STORAGE_KEY = 'viruszero-latest-report'

export interface StoredReportBundle {
  scenario: Scenario
  result: IncidentSimulationResult
  baseProbability: number
  createdAt: string
}

export type ReportFreshness =
  | 'current'
  | 'scenario-modified'
  | 'scenario-deleted'

function isValidReportBundle(value: unknown): value is StoredReportBundle {
  if (!value || typeof value !== 'object') return false

  const candidate = value as Partial<StoredReportBundle>
  const scenario = candidate.scenario
  const result = candidate.result

  if (!scenario?.network || !Array.isArray(scenario.network.machines)) {
    return false
  }

  if (
    !result ||
    !Array.isArray(result.snapshots) ||
    !Array.isArray(result.finalMachines) ||
    !Array.isArray(result.attempts) ||
    !Array.isArray(result.infectedOverTime) ||
    typeof result.seed !== 'number' ||
    !Number.isFinite(result.seed) ||
    typeof result.completedSteps !== 'number' ||
    !Number.isFinite(result.completedSteps)
  ) {
    return false
  }

  return (
    typeof candidate.baseProbability === 'number' &&
    Number.isFinite(candidate.baseProbability) &&
    typeof candidate.createdAt === 'string'
  )
}

export function loadLatestReport(): StoredReportBundle | null {
  try {
    const raw = localStorage.getItem(REPORT_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    return isValidReportBundle(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveLatestReport(bundle: StoredReportBundle): boolean {
  try {
    localStorage.setItem(REPORT_STORAGE_KEY, JSON.stringify(bundle))
    return true
  } catch {
    return false
  }
}

export function getReportFreshness(
  report: StoredReportBundle,
  scenarios: readonly Scenario[],
): ReportFreshness {
  const currentScenario = scenarios.find(
    (scenario) => scenario.id === report.scenario.id,
  )

  if (!currentScenario) {
    return 'scenario-deleted'
  }

  const savedSnapshot = JSON.stringify(report.scenario)
  const currentSnapshot = JSON.stringify(currentScenario)

  return savedSnapshot === currentSnapshot ? 'current' : 'scenario-modified'
}

/**
 * Overlays infection states from the latest simulation report onto the active
 * network's machines while preserving live network connectivity states.
 * Only applies when the report belongs to the same network ID.
 */
export function overlaySimulationInfectionState(
  machines: readonly Machine[],
  report: StoredReportBundle | null,
  networkId: string,
): {
  machines: Machine[]
  matchedReport: StoredReportBundle | null
} {
  if (!report || report.scenario.network.id !== networkId) {
    return {
      machines: machines.map((machine) => ({
        ...machine,
        accessScope: [...machine.accessScope],
        hostedServiceIds: [...machine.hostedServiceIds],
      })),
      matchedReport: null,
    }
  }

  const simulatedById = new Map(
    report.result.finalMachines.map((machine) => [machine.id, machine]),
  )

  return {
    machines: machines.map((machine) => {
      const simulated = simulatedById.get(machine.id)
      return {
        ...machine,
        infectionState: simulated?.infectionState ?? machine.infectionState,
        accessScope: [...machine.accessScope],
        hostedServiceIds: [...machine.hostedServiceIds],
      }
    }),
    matchedReport: report,
  }
}
