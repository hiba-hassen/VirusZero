import type { Network } from './network'
import type { Service } from './service'
import type { ServiceDependency } from './serviceDependency'

export interface Scenario {
  id: string
  name: string
  description: string
  network: Network
  services: Service[]
  dependencies: ServiceDependency[]
  initialInfectedMachineId: string
  priorityServiceIds: string[]
  randomSeed: number
  simulationDuration: number
}