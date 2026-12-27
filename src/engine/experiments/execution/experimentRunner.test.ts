import { describe, expect, it } from 'vitest'

import type {
  Connection,
  Machine,
  Network,
  Scenario,
} from '../../../models'

import type { PropagationConfig } from '../../propagation'
import type { Experiment } from '../models'
import { runExperiment } from './experimentRunner'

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

function makeNetwork(): Network {
  return {
    id: 'network-1',
    name: 'Test Network',
    topology: 'hybrid',
    machines: [
      makeMachine('A'),
      makeMachine('B'),
      makeMachine('C'),
    ],
    segments: [],
    connections: [
      makeConnection('AB', 'A', 'B'),
      makeConnection('BC', 'B', 'C'),
    ],
  }
}

function makeScenario(): Scenario {
   return {
    id: 'scenario-1',
    name: 'Test Scenario',
    description: 'A test incident scenario',
    network: makeNetwork(),
    services: [],
    dependencies: [],
    initialInfectedMachineId: 'A',
    simulationDuration: 3,
    randomSeed: 12345,
    priorityServiceIds: [],
  }
}

function makePropagationConfig(): PropagationConfig {
  return {
    baseProbability: 0.5,
    connectionTypeMultipliers: {
      ethernet: 1,
    },
  }
}

function makeExperiment(
  overrides: Partial<Experiment> = {},
): Experiment {
  return {
    id: 'experiment-1',
    name: 'Test Experiment',
    description: 'Compare defensive strategies',
    scenario: makeScenario(),
    propagation: makePropagationConfig(),
    numberOfRuns: 2,
    baseSeed: 12345,
    configurations: [
      {
        id: 'baseline',
        name: 'Baseline',
        description: 'No defensive interventions',
        interventions: [],
      },
      {
        id: 'defensive',
        name: 'Defensive',
        description: 'Isolate machine B',
        interventions: [
          {
            id: 'isolate-B',
            type: 'isolate-machine',
            step: 1,
            label: 'Isolate machine B',
            machineId: 'B',
          },
        ],
      },
    ],
    ...overrides,
  }
}

describe('runExperiment', () => {
  it('executes the requested number of runs for every configuration', () => {
    const result = runExperiment(makeExperiment())

    expect(result.completedConfigurations).toBe(2)
    expect(result.requestedRunsPerConfiguration).toBe(2)

    expect(
      result.configurationResults.map(
        (configuration) => configuration.runs.length,
      ),
    ).toEqual([2, 2])
  })

  it('uses the same seed for comparable runs across configurations', () => {
    const result = runExperiment(makeExperiment())

    const baselineRuns = result.configurationResults[0].runs
    const defensiveRuns = result.configurationResults[1].runs

    expect(baselineRuns[0].seed).toBe(defensiveRuns[0].seed)
    expect(baselineRuns[1].seed).toBe(defensiveRuns[1].seed)
  })

  it('uses different seeds for different run indices', () => {
    const result = runExperiment(makeExperiment())

    const runs = result.configurationResults[0].runs

    expect(runs[0].seed).not.toBe(runs[1].seed)
  })

  it('records defensive interventions in the run history', () => {
    const result = runExperiment(makeExperiment())

    const defensiveRuns = result.configurationResults[1].runs

    for (const run of defensiveRuns) {
      expect(run.interventionHistory).toHaveLength(1)
      expect(run.interventionHistory[0]).toMatchObject({
        interventionId: 'isolate-B',
        type: 'isolate-machine',
        scheduledStep: 1,
        executedStep: 1,
        status: 'applied',
      })
    }
  })

  it('applies interventions before propagation at their scheduled step', () => {
    const result = runExperiment(makeExperiment())

    const defensiveRun = result.configurationResults[1].runs[0]

    expect(
      defensiveRun.simulation.finalMachines.find(
        (machine) => machine.id === 'B',
      )?.infectionState,
    ).toBe('healthy')
  })

  it('executes multiple same-step interventions in deterministic ID order', () => {
    const experiment = makeExperiment({
      configurations: [
        {
          id: 'multiple',
          name: 'Multiple Interventions',
          description: 'Apply two interventions',
          interventions: [
            {
              id: 'second',
              type: 'restrict-connection',
              step: 1,
              label: 'Restrict AB',
              connectionId: 'AB',
            },
            {
              id: 'first',
              type: 'isolate-machine',
              step: 1,
              label: 'Isolate B',
              machineId: 'B',
            },
          ],
        },
      ],
    })

    const result = runExperiment(experiment)
    const history =
      result.configurationResults[0].runs[0].interventionHistory

    expect(
      history.map((execution) => execution.interventionId),
    ).toEqual(['first', 'second'])
  })

  it('does not mutate the original scenario network', () => {
    const experiment = makeExperiment()
    const originalNetwork = structuredClone(
      experiment.scenario.network,
    )

    runExperiment(experiment)

    expect(experiment.scenario.network).toEqual(originalNetwork)
  })

  it('returns the experiment identity in its result', () => {
    const result = runExperiment(makeExperiment())

    expect(result.experimentId).toBe('experiment-1')
    expect(result.experimentName).toBe('Test Experiment')
  })

  it('rejects an experiment without a valid scenario or network', () => {
    const experiment = makeExperiment({
      scenario: undefined as unknown as Experiment['scenario'],
    })

    expect(() => runExperiment(experiment)).toThrow(
      'Invalid experiment: scenario with a valid network is required.',
    )
  })

  it('rejects an experiment without configurations', () => {
    const experiment = makeExperiment({
      configurations: [],
    })

    expect(() => runExperiment(experiment)).toThrow(
      'Invalid experiment: at least one configuration is required.',
    )
  })

  it('rejects an invalid number of runs', () => {
    const experiment = makeExperiment({
      numberOfRuns: 0,
    })

    expect(() => runExperiment(experiment)).toThrow(
      'Invalid experiment: numberOfRuns must be a positive integer.',
    )
  })

  it('rejects duplicate configuration IDs', () => {
    const experiment = makeExperiment({
      configurations: [
        {
          id: 'duplicate',
          name: 'First',
          description: '',
          interventions: [],
        },
        {
          id: 'duplicate',
          name: 'Second',
          description: '',
          interventions: [],
        },
      ],
    })

    expect(() => runExperiment(experiment)).toThrow(
      'Invalid experiment: duplicate configuration ID "duplicate".',
    )
  })

  it('rejects interventions scheduled outside the simulation duration', () => {
    const experiment = makeExperiment({
      configurations: [
        {
          id: 'invalid',
          name: 'Invalid',
          description: '',
          interventions: [
            {
              id: 'late',
              type: 'isolate-machine',
              step: 4,
              label: 'Late isolation',
              machineId: 'B',
            },
          ],
        },
      ],
    })

    expect(() => runExperiment(experiment)).toThrow(
      'Invalid experiment: intervention "late" has an invalid scheduled step.',
    )
  })
})