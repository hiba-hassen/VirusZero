
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import type {
  Network,
  Scenario,
  Service,
  ServiceDependency,
} from '../models'

interface ScenarioStore {
  scenarios: Scenario[]
  createScenario: (network: Network, name?: string) => string
  updateScenario: (scenarioId: string, changes: Partial<Scenario>) => void
  deleteScenario: (scenarioId: string) => void
  duplicateScenario: (scenarioId: string) => string | null
  addService: (scenarioId: string, service: Service) => void
  updateService: (
    scenarioId: string,
    serviceId: string,
    changes: Partial<Service>,
  ) => void
  removeService: (scenarioId: string, serviceId: string) => void
  addDependency: (
    scenarioId: string,
    dependency: ServiceDependency,
  ) => void
  updateDependency: (
    scenarioId: string,
    dependencyId: string,
    changes: Partial<ServiceDependency>,
  ) => void
  removeDependency: (scenarioId: string, dependencyId: string) => void
}

function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

function cloneNetwork(network: Network): Network {
  return JSON.parse(JSON.stringify(network)) as Network
}

function cloneScenario(scenario: Scenario): Scenario {
  return JSON.parse(JSON.stringify(scenario)) as Scenario
}

function updateScenarioInState(
  scenarios: Scenario[],
  scenarioId: string,
  updater: (scenario: Scenario) => Scenario,
): Scenario[] {
  return scenarios.map((scenario) =>
    scenario.id === scenarioId ? updater(scenario) : scenario,
  )
}

export const useScenarioStore = create<ScenarioStore>()(
  persist(
    (set, get) => ({
      scenarios: [],

      createScenario: (network, name) => {
        const scenarioId = createId('scenario')

        const scenario: Scenario = {
          id: scenarioId,
          name: name?.trim() || 'Untitled scenario',
          description: '',
          network: cloneNetwork(network),
          services: [],
          dependencies: [],
          initialInfectedMachineId: network.machines[0]?.id ?? '',
          priorityServiceIds: [],
          randomSeed: 42,
          simulationDuration: 10,
        }

        set((state) => ({
          scenarios: [...state.scenarios, scenario],
        }))

        return scenarioId
      },

      updateScenario: (scenarioId, changes) =>
        set((state) => ({
          scenarios: updateScenarioInState(
            state.scenarios,
            scenarioId,
            (scenario) => ({
              ...scenario,
              ...changes,
              id: scenario.id,
            }),
          ),
        })),

      deleteScenario: (scenarioId) =>
        set((state) => ({
          scenarios: state.scenarios.filter(
            (scenario) => scenario.id !== scenarioId,
          ),
        })),

      duplicateScenario: (scenarioId) => {
        const original = get().scenarios.find(
          (scenario) => scenario.id === scenarioId,
        )

        if (!original) return null

        const duplicate = cloneScenario(original)

        duplicate.id = createId('scenario')
        duplicate.name = `${original.name} (Copy)`

        set((state) => ({
          scenarios: [...state.scenarios, duplicate],
        }))

        return duplicate.id
      },

      addService: (scenarioId, service) =>
        set((state) => ({
          scenarios: updateScenarioInState(
            state.scenarios,
            scenarioId,
            (scenario) => ({
              ...scenario,
              services: [...scenario.services, service],
            }),
          ),
        })),

      updateService: (scenarioId, serviceId, changes) =>
        set((state) => ({
          scenarios: updateScenarioInState(
            state.scenarios,
            scenarioId,
            (scenario) => ({
              ...scenario,
              services: scenario.services.map((service) =>
                service.id === serviceId
                  ? { ...service, ...changes, id: service.id }
                  : service,
              ),
            }),
          ),
        })),

      removeService: (scenarioId, serviceId) =>
        set((state) => ({
          scenarios: updateScenarioInState(
            state.scenarios,
            scenarioId,
            (scenario) => ({
              ...scenario,
              services: scenario.services
                .filter((service) => service.id !== serviceId)
                .map((service) =>
                  service.dependencyIds.includes(serviceId)
                    ? {
                        ...service,
                        dependencyIds: service.dependencyIds.filter(
                          (id) => id !== serviceId,
                        ),
                      }
                    : service,
                ),
              dependencies: scenario.dependencies.filter(
                (dependency) =>
                  dependency.sourceServiceId !== serviceId &&
                  dependency.requiredServiceId !== serviceId,
              ),
              priorityServiceIds: scenario.priorityServiceIds.filter(
                (id) => id !== serviceId,
              ),
            }),
          ),
        })),

      addDependency: (scenarioId, dependency) =>
        set((state) => ({
          scenarios: updateScenarioInState(
            state.scenarios,
            scenarioId,
            (scenario) => {
              const exists = scenario.dependencies.some(
                (item) =>
                  item.sourceServiceId === dependency.sourceServiceId &&
                  item.requiredServiceId === dependency.requiredServiceId,
              )

              if (
                exists ||
                dependency.sourceServiceId === dependency.requiredServiceId
              ) {
                return scenario
              }

              return {
                ...scenario,
                dependencies: [...scenario.dependencies, dependency],
                services: scenario.services.map((service) =>
                  service.id === dependency.sourceServiceId
                    ? {
                        ...service,
                        dependencyIds: service.dependencyIds.includes(
                          dependency.requiredServiceId,
                        )
                          ? service.dependencyIds
                          : [
                              ...service.dependencyIds,
                              dependency.requiredServiceId,
                            ],
                      }
                    : service,
                ),
              }
            },
          ),
        })),

      updateDependency: (scenarioId, dependencyId, changes) =>
        set((state) => ({
          scenarios: updateScenarioInState(
            state.scenarios,
            scenarioId,
            (scenario) => ({
              ...scenario,
              dependencies: scenario.dependencies.map((dependency) =>
                dependency.id === dependencyId
                  ? { ...dependency, ...changes, id: dependency.id }
                  : dependency,
              ),
            }),
          ),
        })),

      removeDependency: (scenarioId, dependencyId) =>
        set((state) => ({
          scenarios: updateScenarioInState(
            state.scenarios,
            scenarioId,
            (scenario) => {
              const removed = scenario.dependencies.find(
                (dependency) => dependency.id === dependencyId,
              )

              return {
                ...scenario,
                dependencies: scenario.dependencies.filter(
                  (dependency) => dependency.id !== dependencyId,
                ),
                services: removed
                  ? scenario.services.map((service) =>
                      service.id === removed.sourceServiceId
                        ? {
                            ...service,
                            dependencyIds: service.dependencyIds.filter(
                              (id) => id !== removed.requiredServiceId,
                            ),
                          }
                        : service,
                    )
                  : scenario.services,
              }
            },
          ),
        })),
    }),
    {
      name: 'viruszero-scenario-workspace',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        scenarios: state.scenarios,
      }),
    },
  ),
)
