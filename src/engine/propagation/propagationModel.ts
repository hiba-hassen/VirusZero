
import type { ConnectionType, Machine, Network } from '../../models'
import { DEFAULT_CONNECTION_TYPE_MULTIPLIERS } from './propagationTypes'
import type { PropagationConfig } from './propagationTypes'

const VALID_CONNECTION_TYPES: readonly ConnectionType[] = [
  'ethernet',
  'wireless',
  'virtual',
]

export function validatePropagationConfig(config: PropagationConfig): void {
  if (!config || typeof config !== 'object') {
    throw new Error('Propagation config must be a valid object.')
  }

  if (
    typeof config.baseProbability !== 'number' ||
    !Number.isFinite(config.baseProbability) ||
    config.baseProbability < 0 ||
    config.baseProbability > 1
  ) {
    throw new Error(
      `Invalid baseProbability (${String(config.baseProbability)}): expected a finite number in [0, 1].`,
    )
  }

  if (config.connectionTypeMultipliers !== undefined) {
    if (
      !config.connectionTypeMultipliers ||
      typeof config.connectionTypeMultipliers !== 'object' ||
      Array.isArray(config.connectionTypeMultipliers)
    ) {
      throw new Error('connectionTypeMultipliers must be a valid object.')
    }

    for (const [key, value] of Object.entries(config.connectionTypeMultipliers)) {
      if (!VALID_CONNECTION_TYPES.includes(key as ConnectionType)) {
        throw new Error(`Unsupported connectionTypeMultiplier key: "${key}".`)
      }

      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(
          `Invalid connectionTypeMultipliers.${key} (${String(value)}): expected a finite number >= 0.`,
        )
      }
    }
  }
}

export function validateMachineScores(machine: Machine): void {
  if (
    typeof machine.vulnerabilityScore !== 'number' ||
    !Number.isFinite(machine.vulnerabilityScore) ||
    machine.vulnerabilityScore < 0 ||
    machine.vulnerabilityScore > 1
  ) {
    throw new Error(
      `Machine "${machine.id}" has invalid vulnerabilityScore (${String(machine.vulnerabilityScore)}): expected a finite number in [0, 1].`,
    )
  }

  if (
    typeof machine.exposureLevel !== 'number' ||
    !Number.isFinite(machine.exposureLevel) ||
    machine.exposureLevel < 0 ||
    machine.exposureLevel > 1
  ) {
    throw new Error(
      `Machine "${machine.id}" has invalid exposureLevel (${String(machine.exposureLevel)}): expected a finite number in [0, 1].`,
    )
  }
}

export function resolveConnectionMultiplierMap(
  config: PropagationConfig,
): Readonly<Record<ConnectionType, number>> {
  return {
    ethernet:
      config.connectionTypeMultipliers?.ethernet ??
      DEFAULT_CONNECTION_TYPE_MULTIPLIERS.ethernet,
    wireless:
      config.connectionTypeMultipliers?.wireless ??
      DEFAULT_CONNECTION_TYPE_MULTIPLIERS.wireless,
    virtual:
      config.connectionTypeMultipliers?.virtual ??
      DEFAULT_CONNECTION_TYPE_MULTIPLIERS.virtual,
  }
}

/**
 * Resolves the strongest valid connection multiplier between two machines.
 *
 * Direct machine-to-machine connections are preferred.
 * Otherwise, machines must share an actual network segment.
 * Disabled connections are ignored.
 *
 * Returns 0 when no valid connection path exists.
 */
export function resolvePairConnectionMultiplier(
  network: Network,
  sourceId: string,
  targetId: string,
  multipliers: Readonly<Record<ConnectionType, number>>,
): number {
  const segmentIds = new Set(network.segments.map((segment) => segment.id))

  const directMultipliers: number[] = []
  const sourceAttachments = new Map<string, number[]>()
  const targetAttachments = new Map<string, number[]>()

  for (const conn of network.connections) {
    if (!conn.allowsCommunication) continue

    const multiplier = multipliers[conn.type]

    const matchesDirect =
      (conn.sourceId === sourceId && conn.targetId === targetId) ||
      (conn.sourceId === targetId && conn.targetId === sourceId)

    if (matchesDirect) {
      directMultipliers.push(multiplier)
      continue
    }

    if (conn.sourceId === sourceId && segmentIds.has(conn.targetId)) {
      const values = sourceAttachments.get(conn.targetId) ?? []
      values.push(multiplier)
      sourceAttachments.set(conn.targetId, values)
    } else if (conn.targetId === sourceId && segmentIds.has(conn.sourceId)) {
      const values = sourceAttachments.get(conn.sourceId) ?? []
      values.push(multiplier)
      sourceAttachments.set(conn.sourceId, values)
    }

    if (conn.sourceId === targetId && segmentIds.has(conn.targetId)) {
      const values = targetAttachments.get(conn.targetId) ?? []
      values.push(multiplier)
      targetAttachments.set(conn.targetId, values)
    } else if (conn.targetId === targetId && segmentIds.has(conn.sourceId)) {
      const values = targetAttachments.get(conn.sourceId) ?? []
      values.push(multiplier)
      targetAttachments.set(conn.sourceId, values)
    }
  }

  if (directMultipliers.length > 0) {
    return Math.max(...directMultipliers)
  }

  let bestMultiplier = 0

  for (const [segmentId, sourceValues] of sourceAttachments) {
    const targetValues = targetAttachments.get(segmentId)

    if (!targetValues) continue

    const pathMultiplier = Math.min(
      Math.max(...sourceValues),
      Math.max(...targetValues),
    )

    bestMultiplier = Math.max(bestMultiplier, pathMultiplier)
  }

  return bestMultiplier
}

/**
 * Calculates an abstract stochastic transition probability.
 *
 * Formula:
 *
 * p = clamp01(
 *   baseProbability
 *   * source.exposureLevel
 *   * target.vulnerabilityScore
 *   * target.exposureLevel
 *   * connectionMultiplier
 * )
 *
 * All factors are explicit and independently configurable.
 * No composite criticality score is used.
 */
export function calculatePropagationProbability(
  source: Machine,
  target: Machine,
  baseProbability: number,
  connectionMultiplier = 1,
): number {
  if (
    !Number.isFinite(baseProbability) ||
    baseProbability < 0 ||
    baseProbability > 1
  ) {
    throw new Error(
      'baseProbability must be a finite number in [0, 1].',
    )
  }

  if (
    !Number.isFinite(connectionMultiplier) ||
    connectionMultiplier < 0
  ) {
    throw new Error(
      'connectionMultiplier must be a finite number >= 0.',
    )
  }

  validateMachineScores(source)
  validateMachineScores(target)

  const raw =
    baseProbability *
    source.exposureLevel *
    target.vulnerabilityScore *
    target.exposureLevel *
    connectionMultiplier

  return Math.min(1, Math.max(0, raw))
}
