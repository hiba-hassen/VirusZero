
import { describe, expect, it } from 'vitest'

import type {
  Connection,
  Machine,
  Network,
  NetworkSegment,
} from '../../models'

import { runIncidentSimulation } from './simulationEngine'
import type { IncidentSimulationConfig } from './simulationTypes'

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
    vulnerabilityScore: 0.3,
    exposureLevel: 0.3,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
    ...overrides,
  }
}

// Used when a test needs propagation to succeed with certainty.
function makeCertainMachine(
  id: string,
  overrides: Partial<Machine> = {},
): Machine {
  return makeMachine(id, {
    vulnerabilityScore: 1,
    exposureLevel: 1,
    ...overrides,
  })
}

function makeSegment(id: string): NetworkSegment {
  return {
    id,
    name: id,
    type: 'bus',
  }
}

function makeConnection(
  id: string,
  sourceId: string,
  targetId: string,
  allowsCommunication = true,
  type: Connection['type'] = 'ethernet',
): Connection {
  return {
    id,
    sourceId,
    targetId,
    type,
    allowsCommunication,
  }
}

function makeNetwork(
  machines: Machine[],
  connections: Connection[],
  segments: NetworkSegment[] = [],
): Network {
  return {
    id: 'network-1',
    name: 'Test Network',
    topology: 'hybrid',
    machines,
    segments,
    connections,
  }
}

function makeConfig(
  overrides: Partial<IncidentSimulationConfig> = {},
): IncidentSimulationConfig {
  return {
    initialInfectedMachineId: 'A',
    simulationDuration: 3,
    randomSeed: 12345,
    propagation: {
      baseProbability: 0.5,
      connectionTypeMultipliers: {
        ethernet: 1,
      },
    },
    ...overrides,
  }
}

describe('runIncidentSimulation', () => {
  it('infects the initial machine at step zero', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 0 }),
    )

    expect(
      result.initialMachines.find((machine) => machine.id === 'A')
        ?.infectionState,
    ).toBe('infected')

    expect(
      result.initialMachines.find((machine) => machine.id === 'B')
        ?.infectionState,
    ).toBe('healthy')

    expect(result.snapshots).toHaveLength(1)
    expect(result.snapshots[0].step).toBe(0)
    expect(result.completedSteps).toBe(0)
  })

  it('uses only the configured initial machine in the step-zero state', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B', { infectionState: 'infected' }),
        makeMachine('C'),
      ],
      [makeConnection('AB', 'A', 'B'), makeConnection('AC', 'A', 'C')],
    )
    const originalNetwork = JSON.parse(JSON.stringify(network))

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 1, propagation: { baseProbability: 1 } }),
    )

    const initialInfectedIds = result.initialMachines
      .filter((machine) => machine.infectionState === 'infected')
      .map((machine) => machine.id)
    const snapshotInfectedIds = result.snapshots[0].machines
      .filter((machine) => machine.infectionState === 'infected')
      .map((machine) => machine.id)

    expect(initialInfectedIds).toEqual(['A'])
    expect(result.initialMachines.find((machine) => machine.id === 'B')?.infectionState).toBe('healthy')
    expect(snapshotInfectedIds).toEqual(initialInfectedIds)
    expect(result.snapshots[0].infectedMachineIds).toEqual(initialInfectedIds)
    expect(result.snapshots[0].totalInfectedCount).toBe(1)
    expect(network).toEqual(originalNetwork)
    
  })
  it('preserves the initial infection when the initial machine was already infected', () => {
    const network = makeNetwork(
      [
        makeMachine('A', { infectionState: 'infected' }),
        makeMachine('B'),
      ],
      [],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 0 }),
    )

    expect(
      result.finalMachines.find((machine) => machine.id === 'A')
        ?.infectionState,
    ).toBe('infected')
  })

  it('sorts machines deterministically by ID', () => {
    const network = makeNetwork(
      [
        makeMachine('C'),
        makeMachine('A'),
        makeMachine('B'),
      ],
      [],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 0 }),
    )

    expect(
      result.finalMachines.map((machine) => machine.id),
    ).toEqual(['A', 'B', 'C'])
  })

  it('infects a chain progressively over multiple steps', () => {
    const network = makeNetwork(
      [
        makeCertainMachine('A'),
        makeCertainMachine('B'),
        makeCertainMachine('C'),
      ],
      [
        makeConnection('AB', 'A', 'B'),
        makeConnection('BC', 'B', 'C'),
      ],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 3,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(
      result.snapshots[0].infectedMachineIds,
    ).toEqual(['A'])

    expect(
      result.snapshots[1].infectedMachineIds,
    ).toEqual(['A', 'B'])

    expect(
      result.snapshots[2].infectedMachineIds,
    ).toEqual(['A', 'B', 'C'])

    expect(result.completedSteps).toBe(3)
  })

  it('does not allow same-step cascading infections', () => {
    const network = makeNetwork(
      [
        makeCertainMachine('A'),
        makeCertainMachine('B'),
        makeCertainMachine('C'),
      ],
      [
        makeConnection('AB', 'A', 'B'),
        makeConnection('BC', 'B', 'C'),
      ],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 1,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(result.snapshots[1].infectedMachineIds).toEqual([
      'A',
      'B',
    ])

    expect(result.snapshots[1].newlyInfectedMachineIds).toEqual([
      'B',
    ])

    expect(result.attempts).toHaveLength(1)
  })

  it('produces identical results with the same random seed', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B'),
        makeMachine('C'),
      ],
      [
        makeConnection('AB', 'A', 'B'),
        makeConnection('AC', 'A', 'C'),
      ],
    )

    const config = makeConfig({
      simulationDuration: 4,
      randomSeed: 98765,
    })

    const first = runIncidentSimulation(network, config)
    const second = runIncidentSimulation(network, config)

    expect(first).toEqual(second)
  })

  it('can produce different random sequences with different seeds', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B'),
        makeMachine('C'),
      ],
      [
        makeConnection('AB', 'A', 'B'),
        makeConnection('AC', 'A', 'C'),
      ],
    )

    const first = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 1,
        randomSeed: 1,
        propagation: {
          baseProbability: 0.5,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    const second = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 1,
        randomSeed: 2,
        propagation: {
          baseProbability: 0.5,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(
      first.attempts.map((attempt) => attempt.randomValue),
    ).not.toEqual(
      second.attempts.map((attempt) => attempt.randomValue),
    )
  })

  it('does not propagate through a disabled connection', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('AB', 'A', 'B', false)],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 2,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(
      result.finalMachines.find((machine) => machine.id === 'B')
        ?.infectionState,
    ).toBe('healthy')

    expect(result.attempts).toHaveLength(0)
  })

  it('does not propagate from an isolated infected source', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          networkState: 'isolated',
        }),
        makeMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 2,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(
      result.finalMachines.find((machine) => machine.id === 'A')
        ?.infectionState,
    ).toBe('infected')

    expect(
      result.finalMachines.find((machine) => machine.id === 'B')
        ?.infectionState,
    ).toBe('healthy')

    expect(result.attempts).toHaveLength(0)
  })

  it('does not propagate to an isolated target', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B', {
          networkState: 'isolated',
        }),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 2,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(
      result.finalMachines.find((machine) => machine.id === 'B')
        ?.infectionState,
    ).toBe('healthy')

    expect(result.attempts).toHaveLength(0)
  })

  it('does not propagate from a disconnected infected machine', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          infectionState: 'infected',
          networkState: 'disconnected',
        }),
        makeMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 2,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(
      result.finalMachines.find((machine) => machine.id === 'B')
        ?.infectionState,
    ).toBe('healthy')

    expect(result.attempts).toHaveLength(0)
  })

  it('records the factors used for every propagation attempt', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          exposureLevel: 0.7,
        }),
        makeMachine('B', {
          vulnerabilityScore: 0.6,
          exposureLevel: 0.5,
        }),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 1,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 10 },
        },
      }),
    )

    expect(result.attempts).toHaveLength(1)

    expect(result.attempts[0]).toMatchObject({
      step: 1,
      sourceMachineId: 'A',
      targetMachineId: 'B',
      baseProbability: 1,
      sourceExposure: 0.7,
      targetVulnerability: 0.6,
      targetExposure: 0.5,
      connectionMultiplier: 10,
      probability: 1,
      succeeded: true,
    })

    expect(result.attempts[0].randomValue).toBeGreaterThanOrEqual(0)
    expect(result.attempts[0].randomValue).toBeLessThan(1)
  })
   
it('records multiple attempts against the same target but infects it only once', () => {
  const network = makeNetwork(
    [
      makeCertainMachine('A'),
      makeCertainMachine('B'),
      makeCertainMachine('C'),
      makeCertainMachine('D'),
    ],
    [
      makeConnection('AB', 'A', 'B'),
      makeConnection('AC', 'A', 'C'),
      makeConnection('BD', 'B', 'D'),
      makeConnection('CD', 'C', 'D'),
    ],
  )

  const result = runIncidentSimulation(
    network,
    makeConfig({
      initialInfectedMachineId: 'A',
      simulationDuration: 2,
      propagation: {
        baseProbability: 1,
        connectionTypeMultipliers: { ethernet: 1 },
      },
    }),
  )

  const stepTwoAttempts = result.attempts.filter(
    (attempt) => attempt.step === 2,
  )

  expect(stepTwoAttempts).toHaveLength(2)

  expect(
    stepTwoAttempts.map((attempt) => attempt.sourceMachineId),
  ).toEqual(['B', 'C'])

  expect(
    stepTwoAttempts.map((attempt) => attempt.targetMachineId),
  ).toEqual(['D', 'D'])

  expect(
    result.snapshots[2].newlyInfectedMachineIds,
  ).toEqual(['D'])

  expect(
    result.snapshots[2].infectedMachineIds,
  ).toEqual(['A', 'B', 'C', 'D'])
})


  it('keeps infection state independent from network connectivity state', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          infectionState: 'infected',
          networkState: 'isolated',
        }),
        makeMachine('B', {
          networkState: 'connected',
        }),
      ],
      [],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 0 }),
    )

    const machineA = result.finalMachines.find(
      (machine) => machine.id === 'A',
    )

    const machineB = result.finalMachines.find(
      (machine) => machine.id === 'B',
    )

    expect(machineA?.infectionState).toBe('infected')
    expect(machineA?.networkState).toBe('isolated')

    expect(machineB?.infectionState).toBe('healthy')
    expect(machineB?.networkState).toBe('connected')
  })

  it('does not mutate the original network or configuration', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
      [makeSegment('S1')],
    )

    const config = makeConfig({
      simulationDuration: 2,
      propagation: {
        baseProbability: 1,
        connectionTypeMultipliers: { ethernet: 1 },
      },
    })

    const originalNetwork = structuredClone(network)
    const originalConfig = structuredClone(config)

    runIncidentSimulation(network, config)

    expect(network).toEqual(originalNetwork)
    expect(config).toEqual(originalConfig)
  })

  it('creates independent copies of machines in snapshots', () => {
    const network = makeNetwork(
      [
        makeCertainMachine('A', {
          accessScope: ['original'],
        }),
        makeCertainMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 2,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(
      result.snapshots[0].machines[0].accessScope,
    ).toEqual(['original'])

    expect(
      result.snapshots[1].machines[0].accessScope,
    ).toEqual(['original'])

    expect(
      result.finalMachines[0].accessScope,
    ).toEqual(['original'])

    expect(
      result.snapshots[0].machines[0],
    ).not.toBe(result.snapshots[1].machines[0])

    expect(
      result.snapshots[1].machines[0],
    ).not.toBe(result.finalMachines[0])
  })

  it('includes an infection count point for every snapshot', () => {
    const network = makeNetwork(
      [
        makeCertainMachine('A'),
        makeCertainMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 2,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
    )

    expect(result.infectedOverTime).toEqual([
      {
        step: 0,
        totalInfectedCount: 1,
        newlyInfectedCount: 0,
      },
      {
        step: 1,
        totalInfectedCount: 2,
        newlyInfectedCount: 1,
      },
      {
        step: 2,
        totalInfectedCount: 2,
        newlyInfectedCount: 0,
      },
    ])
  })

  it('returns the requested network ID and seed', () => {
    const network = makeNetwork([makeMachine('A')], [])

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 0,
        randomSeed: 456,
      }),
    )

    expect(result.networkId).toBe('network-1')
    expect(result.seed).toBe(456)
    expect(result.isCompleted).toBe(true)
    expect(result.completedSteps).toBe(0)
  })

  it('rejects a negative simulation duration', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ simulationDuration: -1 }),
      ),
    ).toThrow()
  })

  it('rejects a non-integer simulation duration', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ simulationDuration: 1.5 }),
      ),
    ).toThrow()
  })

  it('rejects an invalid random seed', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ randomSeed: 1.5 }),
      ),
    ).toThrow()
  })

  it('rejects an empty initial machine ID', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ initialInfectedMachineId: ' ' }),
      ),
    ).toThrow()
  })

  it('rejects an initial machine ID that does not exist', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ initialInfectedMachineId: 'UNKNOWN' }),
      ),
    ).toThrow()
  })

  it('rejects invalid machine vulnerability scores', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          vulnerabilityScore: 2,
        }),
      ],
      [],
    )

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ simulationDuration: 1 }),
      ),
    ).toThrow()
  })

  it('rejects invalid machine exposure scores', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          exposureLevel: -0.1,
        }),
      ],
      [],
    )

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ simulationDuration: 1 }),
      ),
    ).toThrow()
  })

  it('rejects an invalid propagation configuration', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({
          propagation: {
            baseProbability: 2,
            connectionTypeMultipliers: { ethernet: 1 },
          },
        }),
      ),
    ).toThrow()
  })

  it('produces identical results regardless of input machine order', () => {
    const machines = [
      makeMachine('A', { vulnerabilityScore: 0.9, exposureLevel: 0.8 }),
      makeMachine('B', { vulnerabilityScore: 0.7, exposureLevel: 0.9 }),
      makeMachine('C', { vulnerabilityScore: 0.6, exposureLevel: 0.7 }),
    ]
    const connections = [
      makeConnection('AB', 'A', 'B'),
      makeConnection('AC', 'A', 'C'),
      makeConnection('BC', 'B', 'C'),
    ]

    const forward = runIncidentSimulation(
      makeNetwork(machines, connections),
      makeConfig({ simulationDuration: 3, randomSeed: 777 }),
    )
    const reversed = runIncidentSimulation(
      makeNetwork([...machines].reverse(), [...connections].reverse()),
      makeConfig({ simulationDuration: 3, randomSeed: 777 }),
    )

    expect(reversed).toEqual(forward)
  })

  it('keeps infection state when isolating and restoring connectivity, allowing resumed propagation', () => {
    const network = makeNetwork(
      [makeCertainMachine('A'), makeCertainMachine('B')],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({
        simulationDuration: 2,
        propagation: {
          baseProbability: 1,
          connectionTypeMultipliers: { ethernet: 1 },
        },
      }),
      (currentNetwork, step) => ({
        ...currentNetwork,
        machines: currentNetwork.machines.map((machine) =>
          machine.id === 'A'
            ? {
                ...machine,
                networkState: step === 1 ? 'isolated' : 'connected',
              }
            : machine,
        ),
      }),
    )

    const step1A = result.snapshots[1].machines.find((m) => m.id === 'A')
    const step1B = result.snapshots[1].machines.find((m) => m.id === 'B')
    expect(step1A?.networkState).toBe('isolated')
    expect(step1A?.infectionState).toBe('infected')
    expect(step1B?.infectionState).toBe('healthy')

    const step2A = result.snapshots[2].machines.find((m) => m.id === 'A')
    const step2B = result.snapshots[2].machines.find((m) => m.id === 'B')
    expect(step2A?.networkState).toBe('connected')
    expect(step2A?.infectionState).toBe('infected')
    expect(step2B?.infectionState).toBe('infected')
  })
})
