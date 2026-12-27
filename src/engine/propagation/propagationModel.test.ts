
import { describe, expect, it } from 'vitest'
import type {
  Connection,
  ConnectionType,
  Machine,
  Network,
  NetworkSegment,
} from '../../models'
import {
  calculatePropagationProbability,
  resolveConnectionMultiplierMap,
  resolvePairConnectionMultiplier,
  validateMachineScores,
  validatePropagationConfig,
} from './propagationModel'
import type { PropagationConfig } from './propagationTypes'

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
    vulnerabilityScore: 0.5,
    exposureLevel: 0.5,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
    ...overrides,
  }
}

function makeSegment(id: string): NetworkSegment {
  return { id, name: id, type: 'bus' }
}

function makeConnection(
  id: string,
  sourceId: string,
  targetId: string,
  type: ConnectionType = 'ethernet',
  allowsCommunication = true,
): Connection {
  return { id, sourceId, targetId, type, allowsCommunication }
}

function makeNetwork(
  machines: Machine[],
  connections: Connection[],
  segments: NetworkSegment[] = [],
): Network {
  return {
    id: 'test-network',
    name: 'Test Network',
    topology: 'hybrid',
    machines,
    connections,
    segments,
  }
}

describe('validatePropagationConfig', () => {
  it('accepts a valid baseline probability', () => {
    expect(() =>
      validatePropagationConfig({ baseProbability: 0.5 }),
    ).not.toThrow()
  })

  it('accepts boundary probabilities 0 and 1', () => {
    expect(() =>
      validatePropagationConfig({ baseProbability: 0 }),
    ).not.toThrow()

    expect(() =>
      validatePropagationConfig({ baseProbability: 1 }),
    ).not.toThrow()
  })

  it.each([-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid base probability %s',
    (baseProbability) => {
      expect(() =>
        validatePropagationConfig({ baseProbability }),
      ).toThrow(/baseProbability/)
    },
  )

  it('rejects a non-object configuration', () => {
    expect(() =>
      validatePropagationConfig(null as unknown as PropagationConfig),
    ).toThrow(/valid object/)
  })

  it('accepts valid connection multipliers', () => {
    const config: PropagationConfig = {
      baseProbability: 0.5,
      connectionTypeMultipliers: {
        ethernet: 1,
        wireless: 0.8,
        virtual: 1.2,
      },
    }

    expect(() => validatePropagationConfig(config)).not.toThrow()
  })

  it('accepts zero as a connection multiplier', () => {
    expect(() =>
      validatePropagationConfig({
        baseProbability: 0.5,
        connectionTypeMultipliers: { ethernet: 0 },
      }),
    ).not.toThrow()
  })

  it('rejects negative, infinite, and non-numeric multipliers', () => {
    for (const value of [-1, Number.POSITIVE_INFINITY, Number.NaN, '1']) {
      expect(() =>
        validatePropagationConfig({
          baseProbability: 0.5,
          connectionTypeMultipliers: {
            ethernet: value,
          } as never,
        }),
      ).toThrow(/connectionTypeMultipliers/)
    }
  })

  it('rejects unsupported connection types', () => {
    expect(() =>
      validatePropagationConfig({
        baseProbability: 0.5,
        connectionTypeMultipliers: {
          bluetooth: 1,
        } as never,
      }),
    ).toThrow(/Unsupported connectionTypeMultiplier key/)
  })

  it('rejects arrays as multiplier objects', () => {
    expect(() =>
      validatePropagationConfig({
        baseProbability: 0.5,
        connectionTypeMultipliers: [] as never,
      }),
    ).toThrow(/valid object/)
  })
})

describe('validateMachineScores', () => {
  it('accepts valid vulnerability and exposure scores', () => {
    expect(() => validateMachineScores(makeMachine('A'))).not.toThrow()
  })

  it('accepts score boundaries 0 and 1', () => {
    expect(() =>
      validateMachineScores(
        makeMachine('A', {
          vulnerabilityScore: 0,
          exposureLevel: 1,
        }),
      ),
    ).not.toThrow()
  })

  it('rejects vulnerability scores outside [0, 1]', () => {
    for (const vulnerabilityScore of [-0.1, 1.1, Number.NaN]) {
      expect(() =>
        validateMachineScores(
          makeMachine('A', { vulnerabilityScore }),
        ),
      ).toThrow(/vulnerabilityScore/)
    }
  })

  it('rejects exposure scores outside [0, 1]', () => {
    for (const exposureLevel of [-0.1, 1.1, Number.POSITIVE_INFINITY]) {
      expect(() =>
        validateMachineScores(
          makeMachine('A', { exposureLevel }),
        ),
      ).toThrow(/exposureLevel/)
    }
  })
})

describe('resolveConnectionMultiplierMap', () => {
  it('uses default multipliers when none are configured', () => {
    expect(
      resolveConnectionMultiplierMap({ baseProbability: 0.5 }),
    ).toEqual({
      ethernet: 1,
      wireless: 1,
      virtual: 1,
    })
  })

  it('overrides only explicitly configured connection types', () => {
    expect(
      resolveConnectionMultiplierMap({
        baseProbability: 0.5,
        connectionTypeMultipliers: {
          ethernet: 0.4,
          wireless: 1.5,
        },
      }),
    ).toEqual({
      ethernet: 0.4,
      wireless: 1.5,
      virtual: 1,
    })
  })

  it('preserves an explicit zero multiplier', () => {
    expect(
      resolveConnectionMultiplierMap({
        baseProbability: 0.5,
        connectionTypeMultipliers: {
          ethernet: 0,
        },
      }).ethernet,
    ).toBe(0)
  })
})

describe('resolvePairConnectionMultiplier', () => {
  const multipliers = {
    ethernet: 1,
    wireless: 0.5,
    virtual: 2,
  }

  it('resolves a direct machine-to-machine connection', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('c1', 'A', 'B', 'wireless')],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(0.5)
  })

  it('resolves a direct connection regardless of direction', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('c1', 'B', 'A', 'virtual')],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(2)
  })

  it('uses the strongest direct connection when multiple exist', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [
        makeConnection('c1', 'A', 'B', 'wireless'),
        makeConnection('c2', 'A', 'B', 'virtual'),
        makeConnection('c3', 'B', 'A', 'ethernet'),
      ],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(2)
  })

  it('ignores disabled direct connections', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [makeConnection('c1', 'A', 'B', 'virtual', false)],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(0)
  })

  it('resolves two machines attached to the same segment', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [
        makeConnection('c1', 'A', 'SEG1', 'ethernet'),
        makeConnection('c2', 'B', 'SEG1', 'wireless'),
      ],
      [makeSegment('SEG1')],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(0.5)
  })

  it('does not connect machines attached to different segments', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [
        makeConnection('c1', 'A', 'SEG1'),
        makeConnection('c2', 'B', 'SEG2'),
      ],
      [makeSegment('SEG1'), makeSegment('SEG2')],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(0)
  })

  it('ignores disabled segment attachments', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [
        makeConnection('c1', 'A', 'SEG1', 'ethernet', false),
        makeConnection('c2', 'B', 'SEG1'),
      ],
      [makeSegment('SEG1')],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(0)
  })

  it('uses the strongest valid shared segment path', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [
        makeConnection('c1', 'A', 'SEG1', 'wireless'),
        makeConnection('c2', 'B', 'SEG1', 'wireless'),
        makeConnection('c3', 'A', 'SEG2', 'virtual'),
        makeConnection('c4', 'B', 'SEG2', 'virtual'),
      ],
      [makeSegment('SEG1'), makeSegment('SEG2')],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(2)
  })

  it('prefers direct connections over shared-segment paths', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [
        makeConnection('c1', 'A', 'B', 'wireless'),
        makeConnection('c2', 'A', 'SEG1', 'virtual'),
        makeConnection('c3', 'B', 'SEG1', 'virtual'),
      ],
      [makeSegment('SEG1')],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(0.5)
  })

  it('returns zero when no valid connection exists', () => {
    const network = makeNetwork(
      [makeMachine('A'), makeMachine('B')],
      [],
    )

    expect(
      resolvePairConnectionMultiplier(network, 'A', 'B', multipliers),
    ).toBe(0)
  })
})

describe('calculatePropagationProbability', () => {
  it('calculates the probability using the documented formula', () => {
    const source = makeMachine('A', { exposureLevel: 0.8 })
    const target = makeMachine('B', {
      vulnerabilityScore: 0.5,
      exposureLevel: 0.4,
    })

    // 0.5 * 0.8 * 0.5 * 0.4 * 2 = 0.16
    expect(
      calculatePropagationProbability(source, target, 0.5, 2),
    ).toBeCloseTo(0.16)
  })

  it('uses a default connection multiplier of 1', () => {
    const source = makeMachine('A', { exposureLevel: 0.8 })
    const target = makeMachine('B', {
      vulnerabilityScore: 0.5,
      exposureLevel: 0.4,
    })

    expect(
      calculatePropagationProbability(source, target, 0.5),
    ).toBeCloseTo(0.08)
  })

  it('returns zero when any probability factor is zero', () => {
    const source = makeMachine('A', { exposureLevel: 0 })
    const target = makeMachine('B')

    expect(
      calculatePropagationProbability(source, target, 0.5),
    ).toBe(0)
  })

  it('clamps probabilities above 1 to 1', () => {
    const source = makeMachine('A', { exposureLevel: 1 })
    const target = makeMachine('B', {
      vulnerabilityScore: 1,
      exposureLevel: 1,
    })

    expect(
      calculatePropagationProbability(source, target, 1, 5),
    ).toBe(1)
  })

  it.each([-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid base probability %s',
    (baseProbability) => {
      expect(() =>
        calculatePropagationProbability(
          makeMachine('A'),
          makeMachine('B'),
          baseProbability,
        ),
      ).toThrow(/baseProbability/)
    },
  )

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid connection multiplier %s',
    (connectionMultiplier) => {
      expect(() =>
        calculatePropagationProbability(
          makeMachine('A'),
          makeMachine('B'),
          0.5,
          connectionMultiplier,
        ),
      ).toThrow(/connectionMultiplier/)
    },
  )

  it('rejects machines with invalid scores', () => {
    expect(() =>
      calculatePropagationProbability(
        makeMachine('A', { exposureLevel: 1.5 }),
        makeMachine('B'),
        0.5,
      ),
    ).toThrow(/exposureLevel/)

    expect(() =>
      calculatePropagationProbability(
        makeMachine('A'),
        makeMachine('B', { vulnerabilityScore: -0.1 }),
        0.5,
      ),
    ).toThrow(/vulnerabilityScore/)
  })
})
