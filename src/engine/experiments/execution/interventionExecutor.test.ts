
import { describe, expect, it } from 'vitest'

import type {
  Connection,
  Machine,
  Network,
  NetworkSegment,
} from '../../../models'

import { applyDefensiveIntervention } from './interventionExecutor'
import type { DefensiveIntervention } from '../models'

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
    accessScope: ['default'],
    hostedServiceIds: [],
    ...overrides,
  }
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

function makeIntervention(
  overrides: Partial<DefensiveIntervention> = {},
): DefensiveIntervention {
  return {
    id: 'intervention-1',
    type: 'isolate-machine',
    step: 2,
    label: 'Isolate machine A',
    machineId: 'A',
    ...overrides,
  } as DefensiveIntervention
}

describe('applyDefensiveIntervention', () => {
  it('isolates a machine without changing its infection state', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          infectionState: 'infected',
        }),
        makeMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention(),
      2,
    )

    const machineA = result.network.machines.find(
      (machine) => machine.id === 'A',
    )

    expect(machineA?.networkState).toBe('isolated')
    expect(machineA?.infectionState).toBe('infected')

    expect(result.execution).toMatchObject({
      interventionId: 'intervention-1',
      type: 'isolate-machine',
      scheduledStep: 2,
      executedStep: 2,
      status: 'applied',
    })
  })

  it('disconnects a machine and disables its active connections', () => {
    const network = makeNetwork(
      [
        makeMachine('A'),
        makeMachine('B'),
        makeMachine('C'),
      ],
      [
        makeConnection('AB', 'A', 'B'),
        makeConnection('AC', 'A', 'C'),
        makeConnection('BC', 'B', 'C'),
      ],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({
        type: 'disconnect-machine',
        machineId: 'A',
      }),
      3,
    )

    expect(
      result.network.machines.find((machine) => machine.id === 'A')
        ?.networkState,
    ).toBe('disconnected')

    expect(
      result.network.connections.find(
        (connection) => connection.id === 'AB',
      )?.allowsCommunication,
    ).toBe(false)

    expect(
      result.network.connections.find(
        (connection) => connection.id === 'AC',
      )?.allowsCommunication,
    ).toBe(false)

    expect(
      result.network.connections.find(
        (connection) => connection.id === 'BC',
      )?.allowsCommunication,
    ).toBe(true)

    expect(result.execution.status).toBe('applied')
    expect(result.execution.executedStep).toBe(3)
  })

  it('does not count already disabled connections when disconnecting a machine', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [
        makeConnection('AB', 'A', 'B', false),
      ],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({
        type: 'disconnect-machine',
        machineId: 'A',
      }),
      2,
    )

    expect(result.execution.status).toBe('applied')
    expect(result.execution.message).toContain('0 connection(s) disabled')
    expect(result.network.connections[0].allowsCommunication).toBe(false)
  })

  it('restricts communication across a connection', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({
        type: 'restrict-connection',
        connectionId: 'AB',
      }),
      4,
    )

    expect(result.network.connections[0].allowsCommunication).toBe(false)

    expect(result.execution).toMatchObject({
      type: 'restrict-connection',
      scheduledStep: 2,
      executedStep: 4,
      status: 'applied',
    })
  })

  it('skips an isolation intervention when the machine is already isolated', () => {
    const network = makeNetwork(
      [makeMachine('A', { networkState: 'isolated', infectionState: 'infected' })],
      [],
    )

    const result = applyDefensiveIntervention(network, makeIntervention(), 2)

    expect(result.execution.status).toBe('skipped')
    expect(result.execution.message).toContain('already isolated')
    expect(result.network.machines[0].infectionState).toBe('infected')
  })

  it('skips a disconnection intervention when the machine is already disconnected with no active connections', () => {
    const network = makeNetwork(
      [makeMachine('A', { networkState: 'disconnected' }), makeMachine('B')],
      [makeConnection('AB', 'A', 'B', false)],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({ type: 'disconnect-machine', machineId: 'A' }),
      2,
    )

    expect(result.execution.status).toBe('skipped')
    expect(result.execution.message).toContain('already disconnected')
  })

  it('skips an isolation intervention when the machine does not exist', () => {
    const network = makeNetwork([makeMachine('A')], [])

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({
        machineId: 'UNKNOWN',
      }),
      2,
    )

    expect(result.execution.status).toBe('skipped')
    expect(result.execution.message).toContain('UNKNOWN')
    expect(
      result.network.machines[0].networkState,
    ).toBe('connected')
  })

  it('skips a disconnection intervention when the machine does not exist', () => {
    const network = makeNetwork([makeMachine('A')], [])

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({
        type: 'disconnect-machine',
        machineId: 'UNKNOWN',
      }),
      2,
    )

    expect(result.execution.status).toBe('skipped')
    expect(result.execution.message).toContain('UNKNOWN')
    expect(result.network.machines[0].networkState).toBe('connected')
  })

  it('skips a restriction intervention when the connection does not exist', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('AB', 'A', 'B')],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({
        type: 'restrict-connection',
        connectionId: 'UNKNOWN',
      }),
      2,
    )

    expect(result.execution.status).toBe('skipped')
    expect(result.execution.message).toContain('UNKNOWN')
    expect(result.network.connections[0].allowsCommunication).toBe(true)
  })

  it('skips a restriction when communication is already disabled', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('AB', 'A', 'B', false)],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention({
        type: 'restrict-connection',
        connectionId: 'AB',
      }),
      2,
    )

    expect(result.execution.status).toBe('skipped')
    expect(result.execution.message).toContain('already restricts')
    expect(result.network.connections[0].allowsCommunication).toBe(false)
  })

  it('does not mutate the original network', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          infectionState: 'infected',
          accessScope: ['admin', 'internal'],
        }),
        makeMachine('B'),
      ],
      [makeConnection('AB', 'A', 'B')],
      [makeSegment('S1')],
    )

    const originalNetwork = structuredClone(network)

    applyDefensiveIntervention(
      network,
      makeIntervention({
        type: 'disconnect-machine',
        machineId: 'A',
      }),
      2,
    )

    expect(network).toEqual(originalNetwork)
  })

  it('creates independent copies of nested network objects', () => {
    const network = makeNetwork(
      [
        makeMachine('A', {
          accessScope: ['admin'],
          hostedServiceIds: ['service-1'],
        }),
      ],
      [makeConnection('AB', 'A', 'B')],
      [makeSegment('S1')],
    )

    const result = applyDefensiveIntervention(
      network,
      makeIntervention(),
      2,
    )

    expect(result.network).not.toBe(network)
    expect(result.network.machines).not.toBe(network.machines)
    expect(result.network.machines[0]).not.toBe(network.machines[0])
    expect(result.network.machines[0].accessScope).not.toBe(
      network.machines[0].accessScope,
    )
    expect(result.network.machines[0].hostedServiceIds).not.toBe(
      network.machines[0].hostedServiceIds,
    )
    expect(result.network.connections).not.toBe(network.connections)
    expect(result.network.connections[0]).not.toBe(
      network.connections[0],
    )
    expect(result.network.segments).not.toBe(network.segments)
    expect(result.network.segments[0]).not.toBe(network.segments[0])
  })

  it('rejects a negative executed step', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      applyDefensiveIntervention(
        network,
        makeIntervention(),
        -1,
      ),
    ).toThrow()
  })

  it('rejects a non-integer executed step', () => {
    const network = makeNetwork([makeMachine('A')], [])

    expect(() =>
      applyDefensiveIntervention(
        network,
        makeIntervention(),
        1.5,
      ),
    ).toThrow()
  })
})
