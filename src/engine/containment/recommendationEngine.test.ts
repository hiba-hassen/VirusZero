import { describe, expect, it } from 'vitest'
import type { Connection, Machine, Network, Service } from '../../models'
import {
  analyzeNetworkCriticality,
  buildServiceDependencyGraph,
} from '../analysis'
import type { ServiceDependency } from '../analysis'
import {
  analyzeSecurityGraph,
  analyzeSecurityPaths,
  buildSecurityGraph,
} from '../security'
import type { SecurityRelationship } from '../security'
import {
  generateContainmentRecommendations,
  generateProtectionRecommendations,
  generateRecommendations,
} from './index'
import type {
  ContainmentRecommendation,
  ProtectionRecommendation,
} from './index'

function makeMachine(id: string, overrides: Partial<Machine> = {}): Machine {
  return {
    id,
    name: `Machine ${id}`,
    type: 'workstation',
    role: 'employee',
    privilegeLevel: 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 0.2,
    exposureLevel: 0.2,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
    ...overrides,
  }
}

function makeConnection(id: string, sourceId: string, targetId: string): Connection {
  return {
    id,
    sourceId,
    targetId,
    type: 'ethernet',
    allowsCommunication: true,
  }
}

function makeService(id: string, hostMachineId: string, overrides: Partial<Service> = {}): Service {
  return {
    id,
    name: `Service ${id}`,
    hostMachineId,
    dependencyIds: [],
    priority: 'low',
    isOperational: true,
    ...overrides,
  }
}

function makeDependency(
  id: string,
  sourceServiceId: string,
  requiredServiceId: string,
  overrides: Partial<ServiceDependency> = {},
): ServiceDependency {
  return {
    id,
    sourceServiceId,
    requiredServiceId,
    isEnabled: true,
    isMandatory: true,
    ...overrides,
  }
}

function makeRelationship(
  id: string,
  source: SecurityRelationship['source'],
  target: SecurityRelationship['target'],
  overrides: Partial<SecurityRelationship> = {},
): SecurityRelationship {
  return {
    id,
    source,
    target,
    type: 'accesses',
    accessLevel: 'standard',
    trustLevel: 'medium',
    requiresAuthentication: true,
    isEnabled: true,
    ...overrides,
  }
}

function findProtection(
  list: readonly ProtectionRecommendation[],
  machineId: string,
): ProtectionRecommendation {
  const found = list.find((item) => item.machineId === machineId)
  if (!found) {
    throw new Error(`Protection recommendation not found for "${machineId}".`)
  }
  return found
}

function findContainment(
  list: readonly ContainmentRecommendation[],
  machineId: string,
): ContainmentRecommendation {
  const found = list.find((item) => item.machineId === machineId)
  if (!found) {
    throw new Error(`Containment recommendation not found for "${machineId}".`)
  }
  return found
}

describe('Phase 6 — Protection and Containment Recommendations', () => {
  it('separates high network criticality from service/security priority and never isolates healthy central switches', () => {
    const machines = [
      makeMachine('sw', { type: 'switch', role: 'network', privilegeLevel: 'standard' }),
      makeMachine('ws-1'),
      makeMachine('ws-2'),
      makeMachine('db', { type: 'server', role: 'database', privilegeLevel: 'standard' }),
    ]
    const network: Network = {
      id: 'net-star',
      name: 'Star',
      topology: 'star',
      machines,
      segments: [],
      connections: [
        makeConnection('c1', 'sw', 'ws-1'),
        makeConnection('c2', 'sw', 'ws-2'),
        makeConnection('c3', 'sw', 'db'),
      ],
    }
    const services = [makeService('payroll-db', 'db', { priority: 'critical' })]

    const report = generateRecommendations({
      machines,
      services,
      networkCriticality: analyzeNetworkCriticality(network),
      serviceDependencyGraph: buildServiceDependencyGraph({
        machines,
        services,
        dependencies: [],
      }),
    })

    const swProt = findProtection(report.protectionRecommendations, 'sw')
    const dbProt = findProtection(report.protectionRecommendations, 'db')
    const ws1Prot = findProtection(report.protectionRecommendations, 'ws-1')

    // Switch is an articulation point with high connectivity impact, but NOT high protection priority solely from centrality
    expect(swProt.reasonCodes).toContain('ARTICULATION_POINT')
    expect(swProt.reasonCodes).toContain('HIGH_CONNECTIVITY_IMPACT')
    expect(swProt.recommendedActions).toContain('PLAN_REDUNDANCY_AND_SEGMENTATION')
    expect(swProt.priorityLevel).toBe('elevated')

    // Database hosts a critical service => higher protection priority despite being a leaf node
    expect(dbProt.reasonCodes).toContain('HOSTS_CRITICAL_SERVICE')
    expect(dbProt.recommendedActions).toContain('HARDEN_SERVICE_CONTINUITY')
    expect(dbProt.priorityLevel).toBe('high')

    // Healthy leaf with no risk indicators => baseline
    expect(ws1Prot.priorityLevel).toBe('baseline')
    expect(ws1Prot.reasonCodes).toEqual(['NO_SPECIAL_RISK_INDICATORS'])
    expect(ws1Prot.recommendedActions).toEqual(['MAINTAIN_BASELINE_CONTROLS'])

    // No infected machines => containment recommendations must be empty (never isolate solely for centrality)
    expect(report.infectedMachineIds).toEqual([])
    expect(report.containmentRecommendations).toEqual([])
  })

  it('captures high security importance, high trust, security path participation, and vulnerability/exposure', () => {
    const machines = [
      makeMachine('auth', {
        type: 'server',
        role: 'authentication',
        privilegeLevel: 'admin',
        isAuthenticationProvider: true,
        accessScope: ['directory', 'tokens', 'billing'],
      }),
      makeMachine('vuln-both', { vulnerabilityScore: 0.85, exposureLevel: 0.8 }),
      makeMachine('vuln-only', { vulnerabilityScore: 0.9, exposureLevel: 0.3 }),
      makeMachine('exp-only', { vulnerabilityScore: 0.2, exposureLevel: 0.75 }),
    ]
    const services = [makeService('core-api', 'auth', { priority: 'high' })]
    const relationships = [
      makeRelationship(
        'r1',
        { kind: 'machine', id: 'vuln-both' },
        { kind: 'machine', id: 'auth' },
        { type: 'authenticates_to', trustLevel: 'high' },
      ),
      makeRelationship(
        'r2',
        { kind: 'machine', id: 'auth' },
        { kind: 'service', id: 'core-api' },
        { type: 'administers', accessLevel: 'admin', trustLevel: 'high' },
      ),
    ]

    const secGraph = buildSecurityGraph({ machines, services, relationships })
    const securityAnalysis = analyzeSecurityGraph(secGraph)
    const securityPathAnalysis = analyzeSecurityPaths(secGraph, {
      start: { kind: 'machine', id: 'vuln-both' },
      protectedAssets: [{ kind: 'service', id: 'core-api' }],
    })

    const prot = generateProtectionRecommendations({
      machines,
      services,
      securityAnalysis,
      securityPathAnalysis,
    })

    const auth = findProtection(prot, 'auth')
    expect(auth.priorityLevel).toBe('high')
    expect(auth.reasonCodes).toContain('AUTHENTICATION_PROVIDER')
    expect(auth.reasonCodes).toContain('ELEVATED_OR_ADMIN_PRIVILEGE')
    expect(auth.reasonCodes).toContain('HIGH_TRUST_RELATIONSHIPS')
    expect(auth.reasonCodes).toContain('BROAD_ACCESS_SCOPE')
    expect(auth.reasonCodes).toContain('SECURITY_PATH_PARTICIPATION')
    expect(auth.reasonCodes).toContain('HOSTS_HIGH_PRIORITY_SERVICE')
    expect(auth.evidence.securityPaths?.affectedProtectedAssetNodeIds).toEqual(['service:core-api'])

    const vulnBoth = findProtection(prot, 'vuln-both')
    expect(vulnBoth.priorityLevel).toBe('high')
    expect(vulnBoth.reasonCodes).toContain('HIGH_VULNERABILITY_AND_EXPOSURE')
    expect(vulnBoth.recommendedActions).toContain('REMEDIATE_VULNERABILITY_AND_REDUCE_EXPOSURE')

    const vulnOnly = findProtection(prot, 'vuln-only')
    expect(vulnOnly.priorityLevel).toBe('elevated')
    expect(vulnOnly.reasonCodes).toContain('HIGH_VULNERABILITY')
    expect(vulnOnly.recommendedActions).toContain('REMEDIATE_VULNERABILITY')

    const expOnly = findProtection(prot, 'exp-only')
    expect(expOnly.priorityLevel).toBe('elevated')
    expect(expOnly.reasonCodes).toContain('HIGH_EXPOSURE')
    expect(expOnly.recommendedActions).toContain('REDUCE_EXPOSURE')
  })

  it('distinguishes containment consequences across infected machines with low vs high disruption risk', () => {
    const machines = [
      makeMachine('sw', { type: 'switch', role: 'network', infectionState: 'healthy' }),
      makeMachine('leaf-infected', { infectionState: 'infected' }),
      makeMachine('db-infected', {
        type: 'server',
        role: 'database',
        infectionState: 'infected',
      }),
      makeMachine('app', { type: 'server', role: 'application', infectionState: 'healthy' }),
      makeMachine('portal', { type: 'server', role: 'application', infectionState: 'healthy' }),
    ]
    const network: Network = {
      id: 'net-contain',
      name: 'Containment Lab',
      topology: 'star',
      machines,
      segments: [],
      connections: [
        makeConnection('c1', 'sw', 'leaf-infected'),
        makeConnection('c2', 'sw', 'db-infected'),
        makeConnection('c3', 'sw', 'app'),
        makeConnection('c4', 'sw', 'portal'),
      ],
    }
    const services = [
      makeService('db-svc', 'db-infected', { priority: 'medium' }),
      makeService('app-svc', 'app', { priority: 'high' }),
      makeService('portal-svc', 'portal', { priority: 'critical' }),
    ]
    const dependencies = [
      makeDependency('d1', 'app-svc', 'db-svc', { isMandatory: true }),
      makeDependency('d2', 'portal-svc', 'app-svc', { isMandatory: true }),
    ]

    const secGraph = buildSecurityGraph({
      machines,
      services,
      relationships: [
        makeRelationship(
          'r1',
          { kind: 'machine', id: 'leaf-infected' },
          { kind: 'service', id: 'portal-svc' },
        ),
      ],
    })
    const securityPathAnalysis = analyzeSecurityPaths(secGraph, {
      start: { kind: 'machine', id: 'leaf-infected' },
      protectedAssets: [{ kind: 'service', id: 'portal-svc' }],
    })

    const containment = generateContainmentRecommendations({
      machines,
      services,
      networkCriticality: analyzeNetworkCriticality(network),
      serviceDependencyGraph: buildServiceDependencyGraph({ machines, services, dependencies }),
      securityPathAnalysis,
    })

    // Only infected machines receive containment recommendations
    expect(containment.map((c) => c.machineId)).toEqual(['db-infected', 'leaf-infected'])

    const leafRec = findContainment(containment, 'leaf-infected')
    expect(leafRec.disruptionRisk).toBe('low')
    expect(leafRec.recommendedAction).toBe('CONSIDER_IMMEDIATE_ISOLATION')
    expect(leafRec.reasonCodes).toContain('LOW_OBSERVED_DISRUPTION_RISK')
    expect(leafRec.reasonCodes).toContain('SECURITY_PATH_EXPOSURE')

    const dbRec = findContainment(containment, 'db-infected')
    // Downstream mandatory dependency impacts critical service portal-svc => high disruption risk
    expect(dbRec.disruptionRisk).toBe('high')
    expect(dbRec.recommendedAction).toBe('ISOLATE_WITH_REDUNDANCY_OR_STAGED_PLAN')
    expect(dbRec.reasonCodes).toContain('DEPENDENT_SERVICE_DISRUPTION_RISK')
    expect(dbRec.evidence.services?.dependentServiceCount).toBe(3)
    expect(dbRec.evidence.services?.affectedCriticalServiceIds).toEqual(['portal-svc'])
    expect(dbRec.evidence.services?.affectedHighServiceIds).toEqual(['app-svc'])
  })

  it('represents missing optional analysis inputs explicitly without fabricating values', () => {
    const machines = [makeMachine('m-infected', { infectionState: 'infected' })]

    const report = generateRecommendations({ machines })

    expect(report.availableEvidenceDimensions).toEqual([])
    expect(report.missingEvidenceDimensions).toEqual([
      'network_criticality',
      'security_analysis',
      'security_paths',
      'services',
      'service_dependencies',
    ])

    const prot = findProtection(report.protectionRecommendations, 'm-infected')
    expect(prot.evidence.network).toBeNull()
    expect(prot.evidence.security).toBeNull()
    expect(prot.evidence.securityPaths).toBeNull()
    expect(prot.evidence.services).toBeNull()
    expect(prot.evidence.missingEvidence).toHaveLength(5)
    expect(prot.reasonCodes).toEqual(['NO_SPECIAL_RISK_INDICATORS'])

    const cont = findContainment(report.containmentRecommendations, 'm-infected')
    expect(cont.disruptionRisk).toBe('unknown')
    expect(cont.recommendedAction).toBe('VERIFY_DEPENDENCIES_BEFORE_ISOLATION')
    expect(cont.reasonCodes).toContain('MISSING_ANALYSIS_EVIDENCE')
    expect(cont.reasonCodes).not.toContain('LOW_OBSERVED_DISRUPTION_RISK')
  })

  it('handles cyclic service dependency graphs without crashing or fabricating impact counts', () => {
    const machines = [makeMachine('m1', { infectionState: 'infected' })]
    const services = [makeService('a', 'm1'), makeService('b', 'm1')]
    const cyclicGraph = buildServiceDependencyGraph({
      machines,
      services,
      dependencies: [makeDependency('d1', 'a', 'b'), makeDependency('d2', 'b', 'a')],
    })

    const report = generateRecommendations({
      machines,
      services,
      serviceDependencyGraph: cyclicGraph,
    })

    expect(report.missingEvidenceDimensions).toContain('service_dependencies')
    const cont = findContainment(report.containmentRecommendations, 'm1')
    expect(cont.evidence.services?.hostedServiceIds).toEqual(['a', 'b'])
    expect(cont.evidence.services?.dependentServiceCount).toBeNull()
    expect(cont.disruptionRisk).toBe('unknown')
  })

  it('is deterministic regardless of input ordering and never mutates machine or service state', () => {
    const mA = makeMachine('m-a', { infectionState: 'infected', vulnerabilityScore: 0.8 })
    const mB = makeMachine('m-b', { infectionState: 'healthy', privilegeLevel: 'admin' })
    const inputA = { machines: [mA, mB] }
    const inputB = { machines: [mB, mA] }
    const snapshot = structuredClone(inputA)

    const reportA = generateRecommendations(inputA)
    const reportB = generateRecommendations(inputB)

    expect(reportA).toEqual(reportB)
    expect(inputA).toEqual(snapshot)
    // Infection/network states must remain strictly unchanged (advisory only)
    expect(mA.infectionState).toBe('infected')
    expect(mA.networkState).toBe('connected')
    expect(mB.infectionState).toBe('healthy')
  })
})
