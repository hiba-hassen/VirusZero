import type {
  Connection,
  Machine,
  Network,
  NetworkSegment,
  TopologyType,
} from '../../models'
import { MIN_ENDPOINT_COUNTS } from './topologyTypes'
import type { TopologyGeneratorConfig } from './topologyTypes'

const VALID_TOPOLOGIES: ReadonlySet<TopologyType> = new Set([
  'bus',
  'star',
  'ring',
  'mesh',
  'tree',
  'hybrid',
])

/**
 * Deterministic 32-bit PRNG (Mulberry32) used so identical seeds always
 * yield identical network structures and fictional machine attributes.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100
}

function sampleDefaultScore(random: () => number): number {
  // Produces a deterministic fictional score in [0.10, 0.90]
  return roundScore(0.1 + random() * 0.8)
}

function validateConfig(config: TopologyGeneratorConfig): void {
  if (!VALID_TOPOLOGIES.has(config.topology)) {
    throw new Error(`Unsupported topology type: "${String(config.topology)}".`)
  }

  if (typeof config.networkName !== 'string' || config.networkName.trim() === '') {
    throw new Error('Network name must be a non-empty string.')
  }

  if (!Number.isInteger(config.endpointCount) || config.endpointCount < 1) {
    throw new Error(
      `Invalid endpointCount (${String(config.endpointCount)}): expected a positive integer.`,
    )
  }

  const minEndpoints = MIN_ENDPOINT_COUNTS[config.topology]
  if (config.endpointCount < minEndpoints) {
    throw new Error(
      `Topology "${config.topology}" requires at least ${minEndpoints} endpoint machines, received ${config.endpointCount}.`,
    )
  }

  if (!Number.isFinite(config.seed) || !Number.isInteger(config.seed)) {
    throw new Error(`Invalid seed (${String(config.seed)}): expected a finite integer.`)
  }
}

interface BuildContext {
  networkId: string
  random: () => number
  machines: Machine[]
  segments: NetworkSegment[]
  connections: Connection[]
  edgePairs: Set<string>
  nextEndpointNumber: number
  nextSwitchNumber: number
  nextSegmentNumber: number
  nextConnectionNumber: number
}

function createBuildContext(networkId: string, seed: number): BuildContext {
  return {
    networkId,
    random: createSeededRandom(seed),
    machines: [],
    segments: [],
    connections: [],
    edgePairs: new Set<string>(),
    nextEndpointNumber: 1,
    nextSwitchNumber: 1,
    nextSegmentNumber: 1,
    nextConnectionNumber: 1,
  }
}

function addEndpoint(ctx: BuildContext, label?: string): Machine {
  const num = ctx.nextEndpointNumber++
  const machine: Machine = {
    id: `${ctx.networkId}-ep-${num}`,
    name: label ?? `Workstation ${num}`,
    type: 'workstation',
    role: 'employee',
    privilegeLevel: 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: sampleDefaultScore(ctx.random),
    exposureLevel: sampleDefaultScore(ctx.random),
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
  }
  ctx.machines.push(machine)
  return machine
}

function addSwitch(ctx: BuildContext, name: string): Machine {
  const num = ctx.nextSwitchNumber++
  const machine: Machine = {
    id: `${ctx.networkId}-sw-${num}`,
    name,
    type: 'switch',
    role: 'network',
    privilegeLevel: 'admin',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 0.2,
    exposureLevel: 0.3,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
  }
  ctx.machines.push(machine)
  return machine
}

function addSegment(
  ctx: BuildContext,
  name: string,
  type: NetworkSegment['type'],
): NetworkSegment {
  const num = ctx.nextSegmentNumber++
  const segment: NetworkSegment = {
    id: `${ctx.networkId}-seg-${num}`,
    name,
    type,
  }
  ctx.segments.push(segment)
  return segment
}

function connect(ctx: BuildContext, sourceId: string, targetId: string): Connection {
  if (sourceId === targetId) {
    throw new Error(`Cannot create self-referencing connection on "${sourceId}".`)
  }

  const pairKey = sourceId < targetId ? `${sourceId}::${targetId}` : `${targetId}::${sourceId}`
  if (ctx.edgePairs.has(pairKey)) {
    throw new Error(`Duplicate connection attempted between "${sourceId}" and "${targetId}".`)
  }
  ctx.edgePairs.add(pairKey)

  const num = ctx.nextConnectionNumber++
  const connection: Connection = {
    id: `${ctx.networkId}-conn-${num}`,
    sourceId,
    targetId,
    type: 'ethernet',
    allowsCommunication: true,
  }
  ctx.connections.push(connection)
  return connection
}

/**
 * Bus topology:
 * One shared bus NetworkSegment; every endpoint machine connects to it.
 */
function buildBus(ctx: BuildContext, endpointCount: number): void {
  const busSegment = addSegment(ctx, 'Main Bus Segment', 'bus')
  for (let i = 0; i < endpointCount; i++) {
    const endpoint = addEndpoint(ctx)
    connect(ctx, endpoint.id, busSegment.id)
  }
}

/**
 * Star topology:
 * One central switch; every endpoint machine connects to that switch.
 */
function buildStar(ctx: BuildContext, endpointCount: number): void {
  const centralSwitch = addSwitch(ctx, 'Central Switch')
  for (let i = 0; i < endpointCount; i++) {
    const endpoint = addEndpoint(ctx)
    connect(ctx, endpoint.id, centralSwitch.id)
  }
}

/**
 * Ring topology:
 * Endpoint machines connected in a closed cycle where each machine has two neighbors.
 */
function buildRing(ctx: BuildContext, endpointCount: number): void {
  const endpoints: Machine[] = []
  for (let i = 0; i < endpointCount; i++) {
    endpoints.push(addEndpoint(ctx))
  }
  for (let i = 0; i < endpointCount; i++) {
    const current = endpoints[i]
    const next = endpoints[(i + 1) % endpointCount]
    connect(ctx, current.id, next.id)
  }
}

/**
 * Mesh topology:
 * Full mesh where every endpoint connects directly to every other endpoint once.
 */
function buildMesh(ctx: BuildContext, endpointCount: number): void {
  const endpoints: Machine[] = []
  for (let i = 0; i < endpointCount; i++) {
    endpoints.push(addEndpoint(ctx))
  }
  for (let i = 0; i < endpointCount; i++) {
    for (let j = i + 1; j < endpointCount; j++) {
      connect(ctx, endpoints[i].id, endpoints[j].id)
    }
  }
}

/**
 * Tree topology:
 * One root switch connected to `branchCount` branch switches, with endpoint
 * machines distributed evenly across the branch switches. No cycles exist.
 *
 * `branchCount = min(max(2, floor(sqrt(endpointCount))), floor(endpointCount / 2))`
 */
function buildTree(ctx: BuildContext, endpointCount: number): void {
  const rootSwitch = addSwitch(ctx, 'Root Switch')
  const branchCount = Math.min(
    Math.max(2, Math.floor(Math.sqrt(endpointCount))),
    Math.floor(endpointCount / 2),
  )

  const branchSwitches: Machine[] = []
  for (let i = 0; i < branchCount; i++) {
    const branchSwitch = addSwitch(ctx, `Branch Switch ${i + 1}`)
    connect(ctx, rootSwitch.id, branchSwitch.id)
    branchSwitches.push(branchSwitch)
  }

  for (let i = 0; i < endpointCount; i++) {
    const endpoint = addEndpoint(ctx)
    const parentSwitch = branchSwitches[i % branchCount]
    connect(ctx, endpoint.id, parentSwitch.id)
  }
}

/**
 * Hybrid topology (interconnected star groups):
 * Endpoints are partitioned evenly across `groupCount` star groups, each centered
 * on its own switch (minimum 2 endpoints per group).
 * - For 2 groups, the two group switches are joined by a single backbone link.
 * - For 3 or more groups, the group switches are connected in a ring backbone.
 *
 * `groupCount = min(max(2, floor(endpointCount / 3)), floor(endpointCount / 2))`
 */
function buildHybrid(ctx: BuildContext, endpointCount: number): void {
  const groupCount = Math.min(
    Math.max(2, Math.floor(endpointCount / 3)),
    Math.floor(endpointCount / 2),
  )

  const groupSwitches: Machine[] = []
  for (let i = 0; i < groupCount; i++) {
    groupSwitches.push(addSwitch(ctx, `Group ${i + 1} Switch`))
  }

  // Interconnect group switches
  if (groupCount === 2) {
    connect(ctx, groupSwitches[0].id, groupSwitches[1].id)
  } else {
    for (let i = 0; i < groupCount; i++) {
      const current = groupSwitches[i]
      const next = groupSwitches[(i + 1) % groupCount]
      connect(ctx, current.id, next.id)
    }
  }

  // Attach endpoints evenly across the star groups
  for (let i = 0; i < endpointCount; i++) {
    const endpoint = addEndpoint(ctx)
    const groupSwitch = groupSwitches[i % groupCount]
    connect(ctx, endpoint.id, groupSwitch.id)
  }
}

/**
 * Deterministically generates a fictional LAN `Network` data structure
 * matching the requested topology and configuration.
 */
export function generateTopology(config: TopologyGeneratorConfig): Network {
  validateConfig(config)

  const seedTag = (config.seed >>> 0).toString(16).padStart(8, '0')
  const networkId = `net-${config.topology}-${seedTag}`
  const ctx = createBuildContext(networkId, config.seed)

  switch (config.topology) {
    case 'bus':
      buildBus(ctx, config.endpointCount)
      break
    case 'star':
      buildStar(ctx, config.endpointCount)
      break
    case 'ring':
      buildRing(ctx, config.endpointCount)
      break
    case 'mesh':
      buildMesh(ctx, config.endpointCount)
      break
    case 'tree':
      buildTree(ctx, config.endpointCount)
      break
    case 'hybrid':
      buildHybrid(ctx, config.endpointCount)
      break
  }

  return {
    id: networkId,
    name: config.networkName.trim(),
    topology: config.topology,
    machines: ctx.machines,
    segments: ctx.segments,
    connections: ctx.connections,
  }
}
