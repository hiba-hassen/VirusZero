import type { Network } from '../../models'
import { findArticulationPoints } from './articulationPoints'
import {
  calculateBetweenness,
  calculateDegrees,
  calculateHarmonicCloseness,
} from './centrality'
import { calculateConnectivityImpacts } from './connectivityImpact'
import { buildAnalysisGraph, compareIds } from './graphBuilder'

const TIE_EPSILON = 1e-12

/**
 * Independent structural-criticality indicators for a single machine.
 * Indicators are intentionally kept separate without arbitrary weights or composite scores.
 */
export interface NetworkCriticalityProfile {
  machineId: string
  degree: number
  normalizedDegree: number
  betweenness: number
  closeness: number
  isArticulationPoint: boolean
  connectivityImpact: number
  connectivityImpactRatio: number
}

export type RankedMetric =
  | 'degree'
  | 'normalizedDegree'
  | 'betweenness'
  | 'closeness'
  | 'connectivityImpact'
  | 'connectivityImpactRatio'

export interface MetricRankingEntry {
  machineId: string
  value: number
  /**
   * Standard competition rank ("1224"):
   * machines whose values differ by at most `1e-12` share the same rank,
   * and the next strictly lower entry receives `index + 1`.
   * Ties are ordered stably by `machineId` ascending.
   */
  rank: number
}

export interface NetworkCriticalityAnalysis {
  networkId: string
  machineCount: number
  segmentCount: number
  baselineReachablePairs: number
  /** Complete profiles for every machine, ordered by `machineId` ascending. */
  profiles: NetworkCriticalityProfile[]
  /** Machine IDs that are articulation points, ordered by `machineId` ascending. */
  articulationPointIds: string[]
  /** Individual rankings for each numeric criticality indicator. */
  rankings: Record<RankedMetric, MetricRankingEntry[]>
}

function rankByMetric(
  profiles: readonly NetworkCriticalityProfile[],
  metric: RankedMetric,
): MetricRankingEntry[] {
  const sorted = [...profiles].sort((a, b) => {
    const diff = b[metric] - a[metric]
    if (Math.abs(diff) > TIE_EPSILON) {
      return diff
    }
    return compareIds(a.machineId, b.machineId)
  })

  const entries: MetricRankingEntry[] = []
  for (let i = 0; i < sorted.length; i++) {
    const value = sorted[i][metric]
    const rank =
      i > 0 && Math.abs(value - sorted[i - 1][metric]) <= TIE_EPSILON
        ? entries[i - 1].rank
        : i + 1
    entries.push({
      machineId: sorted[i].machineId,
      value,
      rank,
    })
  }

  return entries
}

/**
 * Evaluates structural network metrics for every machine in a fictional `Network`
 * without mutating the input network.
 *
 * Network segments are excluded from machine profiles and rankings, but are used when
 * computing machine-to-machine reachability, shortest paths, articulation points, and
 * connectivity impact.
 */
export function analyzeNetworkCriticality(
  network: Network,
): NetworkCriticalityAnalysis {
  const graph = buildAnalysisGraph(network)
  const degrees = calculateDegrees(graph)
  const betweenness = calculateBetweenness(graph)
  const closeness = calculateHarmonicCloseness(graph)
  const articulationPoints = findArticulationPoints(graph)
  const { baselineReachablePairs, impacts } = calculateConnectivityImpacts(graph)

  const profiles: NetworkCriticalityProfile[] = graph.machineIds.map((machineId) => {
    const degreeMetrics = degrees.get(machineId)!
    const impactMetrics = impacts.get(machineId)!

    return {
      machineId,
      degree: degreeMetrics.degree,
      normalizedDegree: degreeMetrics.normalizedDegree,
      betweenness: betweenness.get(machineId)!,
      closeness: closeness.get(machineId)!,
      isArticulationPoint: articulationPoints.has(machineId),
      connectivityImpact: impactMetrics.connectivityImpact,
      connectivityImpactRatio: impactMetrics.connectivityImpactRatio,
    }
  })

  const articulationPointIds = Array.from(articulationPoints).sort(compareIds)

  return {
    networkId: graph.networkId,
    machineCount: graph.machineIds.length,
    segmentCount: graph.segmentIds.length,
    baselineReachablePairs,
    profiles,
    articulationPointIds,
    rankings: {
      degree: rankByMetric(profiles, 'degree'),
      normalizedDegree: rankByMetric(profiles, 'normalizedDegree'),
      betweenness: rankByMetric(profiles, 'betweenness'),
      closeness: rankByMetric(profiles, 'closeness'),
      connectivityImpact: rankByMetric(profiles, 'connectivityImpact'),
      connectivityImpactRatio: rankByMetric(profiles, 'connectivityImpactRatio'),
    },
  }
}
