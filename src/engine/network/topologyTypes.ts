import type { TopologyType } from '../../models'

/**
 * Configuration required to deterministically generate a fictional LAN topology.
 */
export interface TopologyGeneratorConfig {
  topology: TopologyType
  endpointCount: number
  networkName: string
  seed: number
}

/**
 * Minimum number of endpoint machines required for each supported topology.
 */
export const MIN_ENDPOINT_COUNTS: Record<TopologyType, number> = {
  bus: 2,
  star: 2,
  ring: 3,
  mesh: 3,
  tree: 4,
  hybrid: 4,
}
