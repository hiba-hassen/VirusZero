import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateTopology } from '../engine/network'
import { useScenarioStore } from './scenarioStore'

describe('useScenarioStore.removeService', () => {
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
    })
    useScenarioStore.setState({ scenarios: [] })
  })

  afterEach(() => {
    useScenarioStore.setState({ scenarios: [] })
    vi.unstubAllGlobals()
  })

  it('removes deleted service IDs from remaining services dependencyIds, dependencies, and priorityServiceIds', () => {
    const network = generateTopology({
      topology: 'star',
      endpointCount: 2,
      networkName: 'Store Test LAN',
      seed: 42,
    })

    const store = useScenarioStore.getState()
    const scenarioId = store.createScenario(network, 'Dep cleanup')

    store.addService(scenarioId, {
      id: 'svc-app',
      name: 'App',
      hostMachineId: network.machines[0].id,
      dependencyIds: [],
      priority: 'high',
      isOperational: true,
    })
    store.addService(scenarioId, {
      id: 'svc-db',
      name: 'DB',
      hostMachineId: network.machines[1].id,
      dependencyIds: [],
      priority: 'critical',
      isOperational: true,
    })
    store.addDependency(scenarioId, {
      id: 'dep-1',
      sourceServiceId: 'svc-app',
      requiredServiceId: 'svc-db',
      isEnabled: true,
      isMandatory: true,
    })
    store.updateScenario(scenarioId, {
      priorityServiceIds: ['svc-app', 'svc-db'],
    })

    useScenarioStore.getState().removeService(scenarioId, 'svc-db')

    const updated = useScenarioStore
      .getState()
      .scenarios.find((scenario) => scenario.id === scenarioId)

    expect(updated?.services).toHaveLength(1)
    expect(updated?.services[0].dependencyIds).toEqual([])
    expect(updated?.dependencies).toEqual([])
    expect(updated?.priorityServiceIds).toEqual(['svc-app'])
  })
})
