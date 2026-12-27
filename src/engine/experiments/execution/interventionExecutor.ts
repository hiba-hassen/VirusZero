import type { Network } from '../../../models'
import type {
  DefensiveIntervention,
  InterventionExecution,
} from '../models'

export interface InterventionApplicationResult {
  readonly network: Network
  readonly execution: InterventionExecution
}

function cloneNetwork(network: Network): Network {
  return {
    ...network,
    machines: network.machines.map((machine) => ({
      ...machine,
      accessScope: [...machine.accessScope],
      hostedServiceIds: [...machine.hostedServiceIds],
    })),
    segments: network.segments.map((segment) => ({ ...segment })),
    connections: network.connections.map((connection) => ({
      ...connection,
    })),
  }
}

function getTargetId(intervention: DefensiveIntervention): string {
  switch (intervention.type) {
    case 'isolate-machine':
    case 'disconnect-machine':
      return intervention.machineId

    case 'restrict-connection':
      return intervention.connectionId
  }
}

function createExecution(
  intervention: DefensiveIntervention,
  executedStep: number,
  status: 'applied' | 'skipped',
  message: string,
): InterventionExecution {
  return {
    interventionId: intervention.id,
    type: intervention.type,
    targetId: getTargetId(intervention),
    scheduledStep: intervention.step,
    executedStep,
    status,
    message,
  }
}

export function applyDefensiveIntervention(
  originalNetwork: Network,
  intervention: DefensiveIntervention,
  executedStep: number,
): InterventionApplicationResult {
  if (!Number.isInteger(executedStep) || executedStep < 0) {
    throw new Error(
      `Invalid executed step (${String(executedStep)}): expected a non-negative integer.`,
    )
  }

  const network = cloneNetwork(originalNetwork)

  switch (intervention.type) {
    case 'isolate-machine': {
      const machine = network.machines.find(
        (item) => item.id === intervention.machineId,
      )

      if (!machine) {
        return {
          network,
          execution: createExecution(
            intervention,
            executedStep,
            'skipped',
            `Machine "${intervention.machineId}" was not found.`,
          ),
        }
      }

      if (machine.networkState === 'isolated') {
        return {
          network,
          execution: createExecution(
            intervention,
            executedStep,
            'skipped',
            `Machine "${machine.name}" is already isolated.`,
          ),
        }
      }

      machine.networkState = 'isolated'

      return {
        network,
        execution: createExecution(
          intervention,
          executedStep,
          'applied',
          `Machine "${machine.name}" was isolated. Its infection state was unchanged.`,
        ),
      }
    }

    case 'disconnect-machine': {
      const machine = network.machines.find(
        (item) => item.id === intervention.machineId,
      )

      if (!machine) {
        return {
          network,
          execution: createExecution(
            intervention,
            executedStep,
            'skipped',
            `Machine "${intervention.machineId}" was not found.`,
          ),
        }
      }

      const wasAlreadyDisconnected = machine.networkState === 'disconnected'
      machine.networkState = 'disconnected'

      let disabledConnections = 0

      network.connections = network.connections.map((connection) => {
        const isConnectedToMachine =
          connection.sourceId === machine.id ||
          connection.targetId === machine.id

        if (isConnectedToMachine && connection.allowsCommunication) {
          disabledConnections += 1

          return {
            ...connection,
            allowsCommunication: false,
          }
        }

        return connection
      })

      if (wasAlreadyDisconnected && disabledConnections === 0) {
        return {
          network,
          execution: createExecution(
            intervention,
            executedStep,
            'skipped',
            `Machine "${machine.name}" is already disconnected.`,
          ),
        }
      }

      return {
        network,
        execution: createExecution(
          intervention,
          executedStep,
          'applied',
          `Machine "${machine.name}" was disconnected. ${disabledConnections} connection(s) disabled. Its infection state was unchanged.`,
        ),
      }
    }

    case 'restrict-connection': {
      const connection = network.connections.find(
        (item) => item.id === intervention.connectionId,
      )

      if (!connection) {
        return {
          network,
          execution: createExecution(
            intervention,
            executedStep,
            'skipped',
            `Connection "${intervention.connectionId}" was not found.`,
          ),
        }
      }

      if (!connection.allowsCommunication) {
        return {
          network,
          execution: createExecution(
            intervention,
            executedStep,
            'skipped',
            `Connection "${intervention.connectionId}" already restricts communication.`,
          ),
        }
      }

      connection.allowsCommunication = false

      return {
        network,
        execution: createExecution(
          intervention,
          executedStep,
          'applied',
          `Communication across connection "${connection.id}" was restricted.`,
        ),
      }
    }

    default: {
      const exhaustiveCheck: never = intervention
      throw new Error(
        `Unsupported intervention: ${String(exhaustiveCheck)}`,
      )
    }
  }
}