export type DefensiveInterventionType =
  | 'isolate-machine'
  | 'disconnect-machine'
  | 'restrict-connection'

interface BaseDefensiveIntervention {
  readonly id: string
  readonly step: number
  readonly label: string
}

export interface IsolateMachineIntervention
  extends BaseDefensiveIntervention {
  readonly type: 'isolate-machine'
  readonly machineId: string
}

export interface DisconnectMachineIntervention
  extends BaseDefensiveIntervention {
  readonly type: 'disconnect-machine'
  readonly machineId: string
}

export interface RestrictConnectionIntervention
  extends BaseDefensiveIntervention {
  readonly type: 'restrict-connection'
  readonly connectionId: string
}

export type DefensiveIntervention =
  | IsolateMachineIntervention
  | DisconnectMachineIntervention
  | RestrictConnectionIntervention
