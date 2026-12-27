import type { Machine } from './machine'
import type { Service } from './service'

export interface SimulationState {
  currentTime: number
  machines: Machine[]
  services: Service[]
  isRunning: boolean
  isPaused: boolean
  isCompleted: boolean
}
