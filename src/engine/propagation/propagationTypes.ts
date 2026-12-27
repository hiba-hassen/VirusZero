import type { ConnectionType } from '../../models'

/**
 * Abstract stochastic propagation parameters for a fictional, offline simulation.
 *
 * Connection multipliers default to `1.0` for all connection types unless
 * explicitly overridden.
 */
export interface PropagationConfig {
  /** Baseline probability in `[0, 1]` for an eligible step transition. */
  readonly baseProbability: number
  /** Optional explicit per-connection-type multipliers (finite numbers >= 0; default `1.0`). */
  readonly connectionTypeMultipliers?: Readonly<Partial<Record<ConnectionType, number>>>
}

/**
 * Record of a single abstract propagation attempt evaluated during a simulation step.
 */
export interface PropagationAttempt {
  readonly step: number
  readonly sourceMachineId: string
  readonly targetMachineId: string
  readonly baseProbability: number
  readonly sourceExposure: number
  readonly targetVulnerability: number
  readonly targetExposure: number
  readonly connectionMultiplier: number
  /** Final clamped probability in `[0, 1]` used for this transition attempt. */
  readonly probability: number
  /** Seeded PRNG sample in `[0, 1)` drawn for this attempt. */
  readonly randomValue: number
  /** True iff `randomValue < probability`. */
  readonly succeeded: boolean
}

export const DEFAULT_CONNECTION_TYPE_MULTIPLIERS: Readonly<Record<ConnectionType, number>> = {
  ethernet: 1,
  wireless: 1,
  virtual: 1,
}
