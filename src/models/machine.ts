export type MachineType =
  | 'workstation'
  | 'server'
  | 'router'
  | 'switch'
  | 'firewall'

export type MachineRole =
  | 'employee'
  | 'administrator'
  | 'database'
  | 'authentication'
  | 'application'
  | 'network'

export type PrivilegeLevel = 'standard' | 'elevated' | 'admin'

export type InfectionState = 'healthy' | 'infected' | 'recovering' | 'recovered'

export type NetworkState = 'connected' | 'isolated' | 'disconnected' | 'failed'

export interface Machine {
  id: string
  name: string
  type: MachineType
  role: MachineRole
  privilegeLevel: PrivilegeLevel
  infectionState: InfectionState
  networkState: NetworkState
  vulnerabilityScore: number
  exposureLevel: number
  isAuthenticationProvider: boolean
  accessScope: string[]
  hostedServiceIds: string[]
}
