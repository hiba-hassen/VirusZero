
import { describe, expect, it, vi } from 'vitest'

import type {
  Connection,
  Machine,
  Network,
} from '../../models'

import { runIncidentSimulation } from './simulationEngine'
import type {
  IncidentSimulationConfig,
} from './simulationTypes'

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
  allowsCommunication = true,
): Connection {
  return {
    id,
    sourceId,
    targetId,
    type: 'ethernet',
    allowsCommunication,
  }
}

function makeNetwork(
  machines: Machine[],
  connections: Connection[],
): Network {
  return {
    id: 'network-1',
    name: 'Test Network',
    topology: 'hybrid',
    machines,
    segments: [],
    connections,
  }
}

function makeConfig(
  overrides: Partial<IncidentSimulationConfig> = {},
): IncidentSimulationConfig {
  return {
    initialInfectedMachineId: 'A',
    simulationDuration: 2,
    randomSeed: 12345,
    propagation: {
      baseProbability: 1,
      connectionTypeMultipliers: {
        ethernet: 1,
      },
    },
    ...overrides,
  }
}

describe('simulation step network updater', () => {
  it('applies a connection restriction before propagation in the same step', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 1 }),
      (currentNetwork, step) => {
        expect(step).toBe(1)

        return {
          ...currentNetwork,
          connections: currentNetwork.connections.map(
            (connection) => ({
              ...connection,
              allowsCommunication: false,
            }),
          ),
        }
      },
    )

    expect(result.attempts).toHaveLength(0)

    expect(
      result.finalMachines.find((machine) => machine.id === 'B')
        ?.infectionState,
    ).toBe('healthy')
  })

  it('applies machine isolation before propagation', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 1 }),
      (currentNetwork) => ({
        ...currentNetwork,
        machines: currentNetwork.machines.map((machine) =>
          machine.id === 'A'
            ? { ...machine, networkState: 'isolated' }
            : machine,
        ),
      }),
    )

    expect(result.attempts).toHaveLength(0)

    expect(
      result.finalMachines.find((machine) => machine.id === 'A')
        ?.infectionState,
    ).toBe('infected')

    expect(
      result.finalMachines.find((machine) => machine.id === 'A')
        ?.networkState,
    ).toBe('isolated')
  })

  it('preserves infection states when the updater changes network data', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 1 }),
      (currentNetwork) => ({
        ...currentNetwork,
        machines: currentNetwork.machines.map((machine) => ({
          ...machine,
          infectionState: 'healthy',
        })),
      }),
    )

    expect(
      result.finalMachines.find((machine) => machine.id === 'A')
        ?.infectionState,
    ).toBe('infected')

    expect(
      result.finalMachines.find((machine) => machine.id === 'B')
        ?.infectionState,
    ).toBe('infected')
  })

  it('calls the updater once before each requested step', () => {
    const network = makeNetwork(
      [makeMachine('A')],
      [],
    )

const updater = vi.fn(
  (currentNetwork: Network, _step: number) => currentNetwork,
)
    runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 3 }),
      updater,
    )

    expect(updater).toHaveBeenCalledTimes(3)
    expect(updater.mock.calls.map((call) => call[1])).toEqual([
      1,
      2,
      3,
    ])
  })

  it('does not call the updater when the simulation duration is zero', () => {
    const network = makeNetwork(
      [makeMachine('A')],
      [],
    )

    const updater = vi.fn((currentNetwork: Network) => currentNetwork)

    runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 0 }),
      updater,
    )

    expect(updater).not.toHaveBeenCalled()
  })

  it('does not mutate the original network', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('AB', 'A', 'B')],
    )

    const originalNetwork = structuredClone(network)

    runIncidentSimulation(
      network,
      makeConfig({ simulationDuration: 1 }),
      (currentNetwork) => ({
        ...currentNetwork,
        connections: currentNetwork.connections.map(
          (connection) => ({
            ...connection,
            allowsCommunication: false,
          }),
        ),
      }),
    )

    expect(network).toEqual(originalNetwork)
  })

  it('rejects an invalid network returned by the updater', () => {
    const network = makeNetwork(
      [makeMachine('A')],
      [],
    )

    expect(() =>
      runIncidentSimulation(
        network,
        makeConfig({ simulationDuration: 1 }),
        () => null as unknown as Network,
      ),
    ).toThrow('Network updater returned an invalid network at step 1.')
  })

it('keeps the same random value for a propagation pair when unrelated attempts are added', () => {
  const baseNetwork = makeNetwork(
    [
      makeMachine('A'),
      makeMachine('B'),
      makeMachine('C'),
    ],
    [
      makeConnection('AB', 'A', 'B'),
    ],
  )

  const expandedNetwork = makeNetwork(
    [
      makeMachine('A'),
      makeMachine('B'),
      makeMachine('C'),
      makeMachine('D'),
    ],
    [
      makeConnection('AA', 'A', 'C'),
      makeConnection('AB', 'A', 'B'),
    ],
  )

  const config = makeConfig({
    simulationDuration: 1,
    randomSeed: 24680,
    propagation: {
      baseProbability: 0.5,
      connectionTypeMultipliers: { ethernet: 1 },
    },
  })

  const baseResult = runIncidentSimulation(baseNetwork, config)
  const expandedResult = runIncidentSimulation(expandedNetwork, config)

  const baseAttempt = baseResult.attempts.find(
    (attempt) =>
      attempt.sourceMachineId === 'A' &&
      attempt.targetMachineId === 'B',
  )

  const expandedAttempt = expandedResult.attempts.find(
    (attempt) =>
      attempt.sourceMachineId === 'A' &&
      attempt.targetMachineId === 'B',
  )

  expect(baseAttempt).toBeDefined()
  expect(expandedAttempt).toBeDefined()

  expect(expandedAttempt?.randomValue).toBe(baseAttempt?.randomValue)
})

})
