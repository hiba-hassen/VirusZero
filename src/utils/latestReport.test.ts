import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateTopology } from '../engine/network'
import { runIncidentSimulation } from '../engine/simulation'
import type { Scenario } from '../models'
import {
  REPORT_STORAGE_KEY,
  getReportFreshness,
  loadLatestReport,
  overlaySimulationInfectionState,
  saveLatestReport,
  type StoredReportBundle,
} from './latestReport'

function createScenario(seed = 42, networkName = 'Test LAN'): Scenario {
  const network = generateTopology({
    topology: 'star',
    endpointCount: 3,
    networkName,
    seed,
  })

  return {
    id: `scenario-${seed}`,
    name: 'Test Scenario',
    description: 'Regression test scenario',
    network,
    services: [],
    dependencies: [],
    initialInfectedMachineId: network.machines[0].id,
    priorityServiceIds: [],
    randomSeed: seed,
    simulationDuration: 3,
  }
}

function createReportBundle(scenario: Scenario): StoredReportBundle {
  const result = runIncidentSimulation(scenario.network, {
    initialInfectedMachineId: scenario.initialInfectedMachineId,
    simulationDuration: scenario.simulationDuration,
    randomSeed: scenario.randomSeed,
    propagation: { baseProbability: 0.5 },
  })

  return {
    scenario,
    result,
    baseProbability: 0.5,
    createdAt: '2026-12-27T12:00:00.000Z',
  }
}

describe('latestReport helpers', () => {
  const storage = new Map<string, string>()

  beforeEach(() => {
    storage.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value)
      },
      removeItem: (key: string) => {
        storage.delete(key)
      },
      clear: () => {
        storage.clear()
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('round-trips a valid simulation report bundle', () => {
    const scenario = createScenario(42)
    const bundle = createReportBundle(scenario)

    expect(saveLatestReport(bundle)).toBe(true)
    const loaded = loadLatestReport()

    expect(loaded).not.toBeNull()
    expect(loaded?.scenario.id).toBe(scenario.id)
    expect(loaded?.result.seed).toBe(42)
    expect(loaded?.result.finalMachines).toHaveLength(
      scenario.network.machines.length,
    )
  })

  it('returns null for corrupted or incomplete stored report bundles', () => {
    storage.set(REPORT_STORAGE_KEY, '{not valid json')
    expect(loadLatestReport()).toBeNull()

    storage.set(
      REPORT_STORAGE_KEY,
      JSON.stringify({
        scenario: { network: { machines: [] } },
        result: { snapshots: [] },
        createdAt: '2026-12-27T12:00:00.000Z',
      }),
    )
    expect(loadLatestReport()).toBeNull()

    const bundle = createReportBundle(createScenario(12))
    storage.set(
      REPORT_STORAGE_KEY,
      JSON.stringify({
        ...bundle,
        baseProbability: null,
      }),
    )
    expect(loadLatestReport()).toBeNull()
  })

  it('returns false without throwing when storage writes fail', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    })

    const bundle = createReportBundle(createScenario(7))
    expect(saveLatestReport(bundle)).toBe(false)
  })

  it('detects current, modified, and deleted scenarios accurately', () => {
    const scenario = createScenario(42)
    const bundle = createReportBundle(scenario)

    expect(getReportFreshness(bundle, [scenario])).toBe('current')
    expect(
      getReportFreshness(bundle, [{ ...scenario, randomSeed: 99 }]),
    ).toBe('scenario-modified')
    expect(getReportFreshness(bundle, [])).toBe('scenario-deleted')
  })

  it('overlays simulated infection states only for matching networks and preserves live networkState', () => {
    const scenario = createScenario(42)
    const bundle = createReportBundle(scenario)
    const initialInfectedId = scenario.initialInfectedMachineId

    const liveMachines = scenario.network.machines.map((machine) =>
      machine.id === initialInfectedId
        ? { ...machine, infectionState: 'healthy' as const, networkState: 'isolated' as const }
        : { ...machine, infectionState: 'healthy' as const },
    )

    const matched = overlaySimulationInfectionState(
      liveMachines,
      bundle,
      scenario.network.id,
    )

    expect(matched.matchedReport).not.toBeNull()
    const overlaidInitial = matched.machines.find(
      (machine) => machine.id === initialInfectedId,
    )
    expect(overlaidInitial?.infectionState).toBe('infected')
    expect(overlaidInitial?.networkState).toBe('isolated')
    expect(
      liveMachines.find((machine) => machine.id === initialInfectedId)
        ?.infectionState,
    ).toBe('healthy')

    const mismatched = overlaySimulationInfectionState(
      liveMachines,
      bundle,
      'different-network-id',
    )
    expect(mismatched.matchedReport).toBeNull()
    expect(
      mismatched.machines.find((machine) => machine.id === initialInfectedId)
        ?.infectionState,
    ).toBe('healthy')
  })
})
