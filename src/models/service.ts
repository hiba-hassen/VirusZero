export type ServicePriority = 'low' | 'medium' | 'high' | 'critical'

export interface Service {
  id: string
  name: string
  hostMachineId: string
  dependencyIds: string[]
  priority: ServicePriority
  isOperational: boolean
}
