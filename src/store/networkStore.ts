import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type {
  Connection,
  Machine,
  Network,
} from '../models'

interface NodePosition {
  x: number
  y: number
}

interface NetworkStore {
  network: Network | null
  positions: Record<string, NodePosition>
  setNetwork: (network: Network) => void
  updateMachine: (machineId: string, changes: Partial<Machine>) => void
  addMachine: (machine: Machine) => void
  removeMachine: (machineId: string) => void
  addConnection: (connection: Connection) => void
  updateConnection: (connectionId: string, changes: Partial<Connection>) => void
  removeConnection: (connectionId: string) => void
  setNodePosition: (nodeId: string, position: NodePosition) => void
  clearNetwork: () => void
}

export const useNetworkStore = create<NetworkStore>()(
  persist(
    (set) => ({
      network: null,
      positions: {},

      setNetwork: (network) =>
        set({
          network,
          positions: {},
        }),

      updateMachine: (machineId, changes) =>
        set((state) => {
          if (!state.network) return state

          return {
            network: {
              ...state.network,
              machines: state.network.machines.map((machine) =>
                machine.id === machineId
                  ? { ...machine, ...changes }
                  : machine,
              ),
            },
          }
        }),

      addMachine: (machine) =>
        set((state) => {
          if (!state.network) return state

          return {
            network: {
              ...state.network,
              machines: [...state.network.machines, machine],
            },
          }
        }),

      removeMachine: (machineId) =>
        set((state) => {
          if (!state.network) return state

          return {
            network: {
              ...state.network,
              machines: state.network.machines.filter(
                (machine) => machine.id !== machineId,
              ),
              connections: state.network.connections.filter(
                (connection) =>
                  connection.sourceId !== machineId &&
                  connection.targetId !== machineId,
              ),
            },
            positions: Object.fromEntries(
              Object.entries(state.positions).filter(
                ([id]) => id !== machineId,
              ),
            ),
          }
        }),

      addConnection: (connection) =>
        set((state) => {
          if (!state.network) return state

          const exists = state.network.connections.some(
            (item) =>
              (item.sourceId === connection.sourceId &&
                item.targetId === connection.targetId) ||
              (item.sourceId === connection.targetId &&
                item.targetId === connection.sourceId),
          )

          if (exists || connection.sourceId === connection.targetId) {
            return state
          }

          return {
            network: {
              ...state.network,
              connections: [...state.network.connections, connection],
            },
          }
        }),

      updateConnection: (connectionId, changes) =>
        set((state) => {
          if (!state.network) return state

          return {
            network: {
              ...state.network,
              connections: state.network.connections.map((connection) =>
                connection.id === connectionId
                  ? { ...connection, ...changes }
                  : connection,
              ),
            },
          }
        }),

      removeConnection: (connectionId) =>
        set((state) => {
          if (!state.network) return state

          return {
            network: {
              ...state.network,
              connections: state.network.connections.filter(
                (connection) => connection.id !== connectionId,
              ),
            },
          }
        }),

      setNodePosition: (nodeId, position) =>
        set((state) => ({
          positions: {
            ...state.positions,
            [nodeId]: position,
          },
        })),

      clearNetwork: () =>
        set({
          network: null,
          positions: {},
        }),
    }),
    {
      name: 'viruszero-network-workspace',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        network: state.network,
        positions: state.positions,
      }),
    },
  ),
)