import type { Scenario } from '../../../models'
import { analyzeServiceAvailability } from '../../analysis/serviceAvailability'
import { buildServiceDependencyGraph } from '../../analysis/serviceDependencyGraph'
import type { ExperimentRun } from '../models'
import type {
  ExperimentRunMetrics,
  InfectionMetrics,
  NetworkImpactMetrics,
  SecurityImpactMetrics,
  ServiceImpactMetrics,
} from './experimentMetrics'

function calculateInfectionMetrics(
  run: ExperimentRun,
): InfectionMetrics {
  const simulation = run.simulation
  const initialInfectedCount = simulation.initialMachines.filter(
    (machine) => machine.infectionState === 'infected',
  ).length

  const finalInfectedCount = simulation.finalMachines.filter(
    (machine) => machine.infectionState === 'infected',
  ).length

  const totalMachines = simulation.finalMachines.length

  let peakInfectedCount = 0
  let peakInfectionStep = 0

  for (const point of simulation.infectedOverTime) {
    if (point.totalInfectedCount > peakInfectedCount) {
      peakInfectedCount = point.totalInfectedCount
      peakInfectionStep = point.step
    }
  }

  return {
    initialInfectedCount,
    finalInfectedCount,
    totalMachines,
    infectionRate:
      totalMachines === 0 ? 0 : finalInfectedCount / totalMachines,
    peakInfectedCount,
    peakInfectionStep,
    infectionProgression: simulation.infectedOverTime.map((point) => ({
      step: point.step,
      infectedCount: point.totalInfectedCount,
    })),
  }
}

function calculateNetworkImpactMetrics(
  run: ExperimentRun,
  scenario: Scenario,
): NetworkImpactMetrics {
  const finalMachines = run.simulation.finalMachines
  const finalMachineById = new Map(
    finalMachines.map((machine) => [machine.id, machine]),
  )

  const restrictedConnectionIds = new Set(
    run.interventionHistory
      .filter(
        (execution) =>
          execution.status === 'applied' &&
          execution.type === 'restrict-connection',
      )
      .map((execution) => execution.targetId),
  )

  let activeConnectionCount = 0

  for (const connection of scenario.network.connections) {
    const source = finalMachineById.get(connection.sourceId)
    const target = finalMachineById.get(connection.targetId)

    const isActive =
      connection.allowsCommunication &&
      !restrictedConnectionIds.has(connection.id) &&
      source?.networkState === 'connected' &&
      target?.networkState === 'connected'

    if (isActive) {
      activeConnectionCount += 1
    }
  }

  const appliedInterventionCount = run.interventionHistory.filter(
    (execution) => execution.status === 'applied',
  ).length

  const skippedInterventionCount =
    run.interventionHistory.length - appliedInterventionCount

  return {
    isolatedMachineCount: finalMachines.filter(
      (machine) => machine.networkState === 'isolated',
    ).length,
    disconnectedMachineCount: finalMachines.filter(
      (machine) => machine.networkState === 'disconnected',
    ).length,
    activeConnectionCount,
    disabledConnectionCount:
      scenario.network.connections.length - activeConnectionCount,
    appliedInterventionCount,
    skippedInterventionCount,
  }
}

function calculateSecurityImpactMetrics(
  run: ExperimentRun,
  scenario: Scenario,
): SecurityImpactMetrics {
  const finalMachines = run.simulation.finalMachines

  const privilegedMachineIds = new Set(
    scenario.network.machines
      .filter((machine) => machine.privilegeLevel !== 'standard')
      .map((machine) => machine.id),
  )

  const authenticationProviderIds = new Set(
    scenario.network.machines
      .filter((machine) => machine.isAuthenticationProvider)
      .map((machine) => machine.id),
  )

  const infectedMachines = finalMachines.filter(
    (machine) => machine.infectionState === 'infected',
  )

  return {
    compromisedPrivilegedMachineCount: infectedMachines.filter(
      (machine) => privilegedMachineIds.has(machine.id),
    ).length,
    compromisedAuthenticationProviderCount: infectedMachines.filter(
      (machine) => authenticationProviderIds.has(machine.id),
    ).length,
    totalPrivilegedMachineCount: privilegedMachineIds.size,
    totalAuthenticationProviderCount: authenticationProviderIds.size,
  }
}

function calculateServiceImpactMetrics(
  run: ExperimentRun,
  scenario: Scenario,
): ServiceImpactMetrics {
  const graph = buildServiceDependencyGraph({
    machines: run.simulation.finalMachines,
    services: scenario.services,
    dependencies: scenario.dependencies,
  })

  const availability = analyzeServiceAvailability(graph)

  const priorityServiceIds = new Set(scenario.priorityServiceIds)

  const priorityServicesUnavailableCount = availability.services.filter(
    (service) =>
      priorityServiceIds.has(service.serviceId) && !service.isAvailable,
  ).length

  return {
    totalServiceCount: availability.serviceCount,
    availableServiceCount: availability.availableCount,
    unavailableServiceCount: availability.unavailableCount,
    serviceAvailabilityRate:
      availability.serviceCount === 0
        ? 0
        : availability.availableCount / availability.serviceCount,
    priorityServicesUnavailableCount,
  }
}

export function calculateExperimentRunMetrics(
  run: ExperimentRun,
  scenario: Scenario,
): ExperimentRunMetrics {
  return {
    infection: calculateInfectionMetrics(run),
    network: calculateNetworkImpactMetrics(run, scenario),
    security: calculateSecurityImpactMetrics(run, scenario),
    services: calculateServiceImpactMetrics(run, scenario),
  }
}