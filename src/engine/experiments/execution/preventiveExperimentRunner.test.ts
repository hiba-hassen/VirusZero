import { describe, expect, it } from 'vitest'
import type { Connection, Machine, Network, Scenario } from '../../../models'
import { analyzeSecurityGraph, buildSecurityGraph } from '../../security'
import type {
  PreventiveProtectionExperiment,
  PreventiveStrategyType,
} from '../models/preventiveProtection'
import {
  runAndAnalyzePreventiveExperiment,
  runPreventiveExperiment,
} from './preventiveExperimentRunner'
import { applyPreventiveStrategy } from './preventiveStrategyApplicator'

function makeMachine(id: string, overrides: Partial<Machine> = {}): Machine {
  return {
    id,
    name: id,
    type: 'workstation',
    role: 'employee',
    privilegeLevel: 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 0.8,
    exposureLevel: 0.8,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
    ...overrides,
  }
}

function makeConnection(
  id: string,
  sourceId: string,
  targetId: string,
): Connection {
  return {
    id,
    sourceId,
    targetId,
    type: 'ethernet',
    allowsCommunication: true,
  }
}

function makeScenario(): Scenario {
  // hub is the sole articulation point (high network criticality, standard security).
  // auth is a leaf node (low network criticality, high security criticality).
  const machines: Machine[] = [
    makeMachine('hub', {
      type: 'switch',
      role: 'network',
      privilegeLevel: 'standard',
      isAuthenticationProvider: false,
    }),
    makeMachine('auth', {
      role: 'authentication',
      privilegeLevel: 'admin',
      isAuthenticationProvider: true,
      accessScope: ['identity', 'directory', 'audit'],
    }),
    makeMachine('leaf-1'),
    makeMachine('leaf-2'),
  ]

  const network: Network = {
    id: 'preventive-net',
    name: 'Preventive Test LAN',
    topology: 'star',
    machines,
    segments: [],
    connections: [
      makeConnection('c1', 'hub', 'auth'),
      makeConnection('c2', 'hub', 'leaf-1'),
      makeConnection('c3', 'hub', 'leaf-2'),
    ],
  }

  return {
    id: 'preventive-scenario',
    name: 'Preventive Scenario',
    description: 'Separates network and security criticality cleanly.',
    network,
    services: [
      {
        id: 'svc-auth',
        name: 'Auth Service',
        hostMachineId: 'auth',
        dependencyIds: [],
        priority: 'critical',
        isOperational: true,
      },
    ],
    dependencies: [],
    initialInfectedMachineId: 'leaf-1',
    priorityServiceIds: ['svc-auth'],
    randomSeed: 42,
    simulationDuration: 4,
  }
}

function makeExperiment(
  overrides: Partial<PreventiveProtectionExperiment> = {},
): PreventiveProtectionExperiment {
  return {
    id: 'prev-exp-1',
    name: 'Preventive Comparison',
    description: 'Compare initial Section 9.1 strategies.',
    scenario: makeScenario(),
    propagation: { baseProbability: 0.6 },
    numberOfRuns: 3,
    baseSeed: 42,
    strategies: ['baseline', 'uniform', 'network-aware', 'security-aware'],
    parameters: {
      protectedMachineCount: 1,
      vulnerabilityReduction: 0.5,
      exposureReduction: 0.5,
    },
    ...overrides,
  }
}

describe('applyPreventiveStrategy', () => {
  it('baseline applies no additional protection and leaves scores unchanged', () => {
    const scenario = makeScenario()
    const applied = applyPreventiveStrategy(
      scenario.network,
      'baseline',
      {
        protectedMachineCount: 1,
        vulnerabilityReduction: 0.5,
        exposureReduction: 0.5,
      },
    )

    expect(applied.protectedMachineIds).toEqual([])
    expect(applied.decisions).toEqual([])
    expect(applied.network).toEqual(scenario.network)
  })

  it('uniform applies equal-budget reductions consistently across all eligible machines', () => {
    const scenario = makeScenario()
    const applied = applyPreventiveStrategy(
      scenario.network,
      'uniform',
      {
        protectedMachineCount: 1,
        vulnerabilityReduction: 0.8,
        exposureReduction: 0.4,
      },
    )

    expect(applied.protectedMachineIds).toHaveLength(4)
    for (const machine of applied.network.machines) {
      // 1 / 4 budget share -> 0.2 vulnerability reduction, 0.1 exposure reduction
      expect(machine.vulnerabilityScore).toBeCloseTo(0.8 * (1 - 0.2), 6)
      expect(machine.exposureLevel).toBeCloseTo(0.8 * (1 - 0.1), 6)
      expect(machine.networkState).toBe('connected')
    }
  })

  it('network-aware selects the structural articulation point regardless of security attributes', () => {
    const scenario = makeScenario()
    const applied = applyPreventiveStrategy(
      scenario.network,
      'network-aware',
      {
        protectedMachineCount: 1,
        vulnerabilityReduction: 0.5,
        exposureReduction: 0.5,
      },
    )

    expect(applied.protectedMachineIds).toEqual(['hub'])
    expect(applied.decisions[0].reason).toContain('articulation point')
    expect(applied.decisions[0].newVulnerabilityScore).toBeCloseTo(0.4, 6)
    expect(applied.decisions[0].newExposureLevel).toBeCloseTo(0.4, 6)
  })

  it('security-aware selects the auth/admin machine regardless of network centrality', () => {
    const scenario = makeScenario()
    const applied = applyPreventiveStrategy(
      scenario.network,
      'security-aware',
      {
        protectedMachineCount: 1,
        vulnerabilityReduction: 0.5,
        exposureReduction: 0.5,
      },
    )

    expect(applied.protectedMachineIds).toEqual(['auth'])
    expect(applied.decisions[0].reason).toContain('authentication provider')
    expect(applied.evidenceSummary).toContain('not supplied')
  })

  it('security-aware incorporates supplied securityAnalysis relationships for tie-breaking', () => {
    const scenario = makeScenario()
    const graph = buildSecurityGraph({
      machines: scenario.network.machines,
      services: scenario.services,
      relationships: [
        {
          id: 'rel-1',
          source: { kind: 'machine', id: 'leaf-2' },
          target: { kind: 'service', id: 'svc-auth' },
          type: 'accesses',
          accessLevel: 'elevated',
          trustLevel: 'high',
          requiresAuthentication: true,
          isEnabled: true,
        },
      ],
    })
    const securityAnalysis = analyzeSecurityGraph(graph)

    const applied = applyPreventiveStrategy(
      scenario.network,
      'security-aware',
      {
        protectedMachineCount: 2,
        vulnerabilityReduction: 0.5,
        exposureReduction: 0.5,
      },
      { securityAnalysis },
    )

    expect(applied.protectedMachineIds).toEqual(['auth', 'leaf-2'])
    expect(applied.decisions[1].reason).toContain('high-trust relationships: 1')
  })

  it('allocates equivalent total protection budgets across uniform, network-aware, and security-aware without clamping distortion', () => {
    const scenario = makeScenario()
    const parameters = {
      protectedMachineCount: 2,
      vulnerabilityReduction: 0.6,
      exposureReduction: 0.4,
    }

    const baseline = applyPreventiveStrategy(scenario.network, 'baseline', parameters)
    const uniform = applyPreventiveStrategy(scenario.network, 'uniform', parameters)
    const networkAware = applyPreventiveStrategy(scenario.network, 'network-aware', parameters)
    const securityAware = applyPreventiveStrategy(scenario.network, 'security-aware', parameters)

    const sumVulnReduction = (decisions: typeof uniform.decisions) =>
      decisions.reduce((sum, item) => sum + item.appliedVulnerabilityReduction, 0)
    const sumExpReduction = (decisions: typeof uniform.decisions) =>
      decisions.reduce((sum, item) => sum + item.appliedExposureReduction, 0)
    const sumVulnDelta = (decisions: typeof uniform.decisions) =>
      decisions.reduce(
        (sum, item) => sum + (item.previousVulnerabilityScore - item.newVulnerabilityScore),
        0,
      )
    const sumExpDelta = (decisions: typeof uniform.decisions) =>
      decisions.reduce(
        (sum, item) => sum + (item.previousExposureLevel - item.newExposureLevel),
        0,
      )

    expect(sumVulnReduction(baseline.decisions)).toBe(0)
    expect(sumExpReduction(baseline.decisions)).toBe(0)

    const expectedVulnBudget = parameters.protectedMachineCount * parameters.vulnerabilityReduction
    const expectedExpBudget = parameters.protectedMachineCount * parameters.exposureReduction

    for (const result of [uniform, networkAware, securityAware]) {
      expect(sumVulnReduction(result.decisions)).toBeCloseTo(expectedVulnBudget, 10)
      expect(sumExpReduction(result.decisions)).toBeCloseTo(expectedExpBudget, 10)
      // All machines start at 0.8 vulnerability and 0.8 exposure -> absolute deltas match too.
      expect(sumVulnDelta(result.decisions)).toBeCloseTo(expectedVulnBudget * 0.8, 5)
      expect(sumExpDelta(result.decisions)).toBeCloseTo(expectedExpBudget * 0.8, 5)
      for (const machine of result.network.machines) {
        expect(machine.vulnerabilityScore).toBeGreaterThanOrEqual(0)
        expect(machine.vulnerabilityScore).toBeLessThanOrEqual(1)
        expect(machine.exposureLevel).toBeGreaterThanOrEqual(0)
        expect(machine.exposureLevel).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('runPreventiveExperiment', () => {
  it('never mutates the original scenario and keeps machines connected (no containment)', () => {
    const experiment = makeExperiment()
    const originalSnapshot = structuredClone(experiment.scenario)

    const { execution, analysis } = runAndAnalyzePreventiveExperiment(experiment)

    expect(experiment.scenario).toEqual(originalSnapshot)
    expect(execution.strategyResults).toHaveLength(4)
    expect(analysis.strategyMetrics).toHaveLength(4)

    for (const metrics of analysis.strategyMetrics) {
      expect(metrics.network.averageIsolatedMachineCount.maximum).toBe(0)
      expect(metrics.network.averageDisconnectedMachineCount.maximum).toBe(0)
      expect(metrics.network.averageDisabledConnectionCount.maximum).toBe(0)
    }
  })

  it('is reproducible with the same seed and uses paired seeds across strategies', () => {
    const experiment = makeExperiment()
    const first = runPreventiveExperiment(experiment)
    const second = runPreventiveExperiment(experiment)

    expect(first).toEqual(second)

    const baselineSeeds = first.strategyResults[0].runs.map((run) => run.seed)
    for (const strategyResult of first.strategyResults) {
      expect(strategyResult.runs.map((run) => run.seed)).toEqual(baselineSeeds)
    }
  })

  it('produces identical per-strategy results regardless of strategy execution order', () => {
    const forward = runAndAnalyzePreventiveExperiment(
      makeExperiment({
        strategies: ['baseline', 'uniform', 'network-aware', 'security-aware'],
      }),
    )
    const reversed = runAndAnalyzePreventiveExperiment(
      makeExperiment({
        strategies: ['security-aware', 'network-aware', 'uniform', 'baseline'],
      }),
    )

    for (const strategy of [
      'baseline',
      'uniform',
      'network-aware',
      'security-aware',
    ] as const) {
      const fResult = forward.execution.strategyResults.find(
        (item) => item.strategy === strategy,
      )
      const rResult = reversed.execution.strategyResults.find(
        (item) => item.strategy === strategy,
      )
      const fMetrics = forward.analysis.strategyMetrics.find(
        (item) => item.strategy === strategy,
      )
      const rMetrics = reversed.analysis.strategyMetrics.find(
        (item) => item.strategy === strategy,
      )

      expect(rResult).toEqual(fResult)
      expect(rMetrics).toEqual(fMetrics)
    }
  })

  it('rejects unsupported strategies including the deferred combined strategy', () => {
    const experiment = makeExperiment({
      strategies: ['combined' as PreventiveStrategyType],
    })

    expect(() => runPreventiveExperiment(experiment)).toThrow(
      'unsupported strategy "combined"',
    )
  })
})
