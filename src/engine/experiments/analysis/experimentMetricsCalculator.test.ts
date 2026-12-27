
import { describe, expect, it } from 'vitest'

import type {
  Connection,
  Machine,
  Network,
  Scenario,
  Service,
} from '../../../models'

import type { Experiment } from '../models'
import { runExperiment } from '../execution/experimentRunner'
import { calculateExperimentRunMetrics } from './experimentMetricsCalculator'
import { aggregateExperimentMetrics } from './aggregateExperimentMetrics'

function makeMachine(
  id: string,
  overrides: Partial<Machine> = {},
): Machine {
  return {
    id,
    name: id,
    type: 'workstation',
    role: 'employee',
    privilegeLevel: 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 1,
    exposureLevel: 1,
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

function makeService(
  id: string,
  hostMachineId: string,
): Service {
  return {
    id,
    name: id,
    hostMachineId,
    dependencyIds: [],
    priority: 'high',
    isOperational: true,
  }
}

function makeScenario(): Scenario {
  const machines = [
    makeMachine('A', {
      privilegeLevel: 'admin',
      isAuthenticationProvider: true,
    }),
    makeMachine('B'),
    makeMachine('C'),
  ]

  const network: Network = {
    id: 'network-1',
    name: 'Metrics Test Network',
    topology: 'hybrid',
    machines,
    segments: [],
    connections: [
      makeConnection('AB', 'A', 'B'),
      makeConnection('BC', 'B', 'C'),
    ],
  }

  return {
    id: 'scenario-1',
    name: 'Metrics Test Scenario',
    description: 'Scenario for experiment metrics tests',
    network,
    services: [
      makeService('service-A', 'A'),
      makeService('service-B', 'B'),
    ],
    dependencies: [],
    initialInfectedMachineId: 'A',
    priorityServiceIds: ['service-B'],
    randomSeed: 12345,
    simulationDuration: 3,
  }
}

function makeExperiment(
  scenario: Scenario = makeScenario(),
  interventions: Experiment['configurations'][number]['interventions'] = [],
): Experiment {
  return {
    id: 'metrics-experiment',
    name: 'Metrics Experiment',
    description: 'Test metrics and aggregation',
    scenario,
    propagation: {
      baseProbability: 0,
      connectionTypeMultipliers: {
        ethernet: 1,
      },
    },
    numberOfRuns: 2,
    baseSeed: 12345,
    configurations: [
      {
        id: 'test-config',
        name: 'Test Configuration',
        description: 'Metrics test configuration',
        interventions,
      },
    ],
  }
}

describe('calculateExperimentRunMetrics', () => {
  it('calculates infection counts and progression', () => {
    const experiment = makeExperiment()
    const result = runExperiment(experiment)
    const run = result.configurationResults[0].runs[0]

    const metrics = calculateExperimentRunMetrics(
      run,
      experiment.scenario,
    )

    expect(metrics.infection.initialInfectedCount).toBe(1)
    expect(metrics.infection.finalInfectedCount).toBe(1)
    expect(metrics.infection.totalMachines).toBe(3)
    expect(metrics.infection.infectionRate).toBeCloseTo(1 / 3)
    expect(metrics.infection.peakInfectedCount).toBe(1)
    expect(metrics.infection.infectionProgression.length).toBeGreaterThan(0)
  })

  it('counts isolated machines and their inactive connections', () => {
    const experiment = makeExperiment(
      makeScenario(),
      [
        {
          id: 'isolate-B',
          type: 'isolate-machine',
          step: 1,
          label: 'Isolate B',
          machineId: 'B',
        },
      ],
    )

    const result = runExperiment(experiment)
    const run = result.configurationResults[0].runs[0]

    const metrics = calculateExperimentRunMetrics(
      run,
      experiment.scenario,
    )

    expect(metrics.network.isolatedMachineCount).toBe(1)
    expect(metrics.network.disconnectedMachineCount).toBe(0)
    expect(metrics.network.activeConnectionCount).toBe(0)
    expect(metrics.network.disabledConnectionCount).toBe(2)
    expect(metrics.network.appliedInterventionCount).toBe(1)
  })

  it('counts restricted connections correctly', () => {
    const experiment = makeExperiment(
      makeScenario(),
      [
        {
          id: 'restrict-AB',
          type: 'restrict-connection',
          step: 1,
          label: 'Restrict AB',
          connectionId: 'AB',
        },
      ],
    )

    const result = runExperiment(experiment)
    const run = result.configurationResults[0].runs[0]

    expect(run.interventionHistory[0].targetId).toBe('AB')

    const metrics = calculateExperimentRunMetrics(
      run,
      experiment.scenario,
    )

    expect(metrics.network.activeConnectionCount).toBe(1)
    expect(metrics.network.disabledConnectionCount).toBe(1)
  })

  it('counts compromised privileged and authentication machines', () => {
    const experiment = makeExperiment()
    const result = runExperiment(experiment)
    const run = result.configurationResults[0].runs[0]

    const metrics = calculateExperimentRunMetrics(
      run,
      experiment.scenario,
    )

    expect(
      metrics.security.compromisedPrivilegedMachineCount,
    ).toBe(1)

    expect(
      metrics.security.compromisedAuthenticationProviderCount,
    ).toBe(1)

    expect(metrics.security.totalPrivilegedMachineCount).toBe(1)
    expect(metrics.security.totalAuthenticationProviderCount).toBe(1)
  })

  it('calculates service availability and priority service impact', () => {
    const experiment = makeExperiment(
      makeScenario(),
      [
        {
          id: 'isolate-B',
          type: 'isolate-machine',
          step: 1,
          label: 'Isolate B',
          machineId: 'B',
        },
      ],
    )

    const result = runExperiment(experiment)
    const run = result.configurationResults[0].runs[0]

    const metrics = calculateExperimentRunMetrics(
      run,
      experiment.scenario,
    )

    expect(metrics.services.totalServiceCount).toBe(2)
    expect(metrics.services.availableServiceCount).toBe(1)
    expect(metrics.services.unavailableServiceCount).toBe(1)
    expect(metrics.services.serviceAvailabilityRate).toBe(0.5)
    expect(metrics.services.priorityServicesUnavailableCount).toBe(1)
  })

  it('reproduces Section 11.2 A-B-C comparison with same seed, priority service impact, and event differences', () => {
    const scenario = makeScenario()
    const experiment: Experiment = {
      id: 'abc-validation',
      name: 'Official A-B-C Comparison',
      description: 'Compare isolating A vs isolating intermediate host B before propagation.',
      scenario,
      propagation: {
        baseProbability: 1,
        connectionTypeMultipliers: { ethernet: 1 },
      },
      numberOfRuns: 1,
      baseSeed: 42,
      configurations: [
        {
          id: 'run-a',
          name: 'Run A: Isolate A',
          description: 'Isolate initially infected machine A before step 1 propagation.',
          interventions: [
            {
              id: 'isolate-a',
              type: 'isolate-machine',
              step: 1,
              label: 'Isolate A',
              machineId: 'A',
            },
          ],
        },
        {
          id: 'run-b',
          name: 'Run B: Isolate B',
          description: 'Isolate intermediate priority-service host B before step 1 propagation.',
          interventions: [
            {
              id: 'isolate-b',
              type: 'isolate-machine',
              step: 1,
              label: 'Isolate B',
              machineId: 'B',
            },
          ],
        },
      ],
    }

    const result = runExperiment(experiment)
    const repeat = runExperiment(experiment)
    expect(repeat).toEqual(result)

    const runA = result.configurationResults[0].runs[0]
    const runB = result.configurationResults[1].runs[0]

    expect(runA.seed).toBe(runB.seed)

    const metricsA = calculateExperimentRunMetrics(runA, scenario)
    const metricsB = calculateExperimentRunMetrics(runB, scenario)

    expect(metricsA.infection.finalInfectedCount).toBe(1)
    expect(metricsB.infection.finalInfectedCount).toBe(1)

    expect(
      runA.simulation.finalMachines.find((machine) => machine.id === 'A'),
    ).toMatchObject({ infectionState: 'infected', networkState: 'isolated' })
    expect(
      runA.simulation.finalMachines.find((machine) => machine.id === 'C')
        ?.infectionState,
    ).toBe('healthy')
    expect(
      runB.simulation.finalMachines.find((machine) => machine.id === 'B'),
    ).toMatchObject({ infectionState: 'healthy', networkState: 'isolated' })
    expect(
      runB.simulation.finalMachines.find((machine) => machine.id === 'C')
        ?.infectionState,
    ).toBe('healthy')

    expect(metricsA.services.priorityServicesUnavailableCount).toBe(0)
    expect(metricsB.services.priorityServicesUnavailableCount).toBe(1)

    expect(runA.interventionHistory[0].targetId).toBe('A')
    expect(runB.interventionHistory[0].targetId).toBe('B')
    expect(runA.interventionHistory[0].status).toBe('applied')
    expect(runB.interventionHistory[0].status).toBe('applied')
    expect(runA.simulation.attempts).toHaveLength(0)
    expect(runB.simulation.attempts).toHaveLength(0)
  })

  it('handles zero-service scenarios without NaN or Infinity', () => {
    const scenario: Scenario = {
      ...makeScenario(),
      services: [],
      dependencies: [],
      priorityServiceIds: [],
    }
    const experiment = makeExperiment(scenario)
    const result = runExperiment(experiment)
    const run = result.configurationResults[0].runs[0]
    const metrics = calculateExperimentRunMetrics(run, scenario)

    expect(metrics.services).toEqual({
      totalServiceCount: 0,
      availableServiceCount: 0,
      unavailableServiceCount: 0,
      serviceAvailabilityRate: 0,
      priorityServicesUnavailableCount: 0,
    })
    expect(Number.isFinite(metrics.services.serviceAvailabilityRate)).toBe(true)
  })
})

describe('aggregateExperimentMetrics', () => {
  it('aggregates metrics across repeated runs', () => {
    const experiment = makeExperiment()
    const result = runExperiment(experiment)

    const analysis = aggregateExperimentMetrics(experiment, result)

    expect(analysis.experimentId).toBe(experiment.id)
    expect(analysis.experimentName).toBe(experiment.name)
    expect(analysis.configurationMetrics).toHaveLength(1)

    const configuration = analysis.configurationMetrics[0]

    expect(configuration.configurationId).toBe('test-config')
    expect(configuration.completedRuns).toBe(2)

    expect(
      configuration.infection.averageFinalInfectedCount.average,
    ).toBe(1)

    expect(
      configuration.infection.averageFinalInfectedCount.minimum,
    ).toBe(1)

    expect(
      configuration.infection.averageFinalInfectedCount.maximum,
    ).toBe(1)

    expect(
      configuration.services.averageServiceAvailabilityRate.average,
    ).toBe(1)
  })

  it('rejects results belonging to a different experiment', () => {
    const experiment = makeExperiment()
    const result = runExperiment(experiment)

    expect(() =>
      aggregateExperimentMetrics(
        { ...experiment, id: 'different-experiment' },
        result,
      ),
    ).toThrow('Experiment ID mismatch')
  })
})
