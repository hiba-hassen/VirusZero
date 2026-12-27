
import { useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileBarChart,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Target,
  Network,
  Cpu,
} from 'lucide-react'

import { analyzeNetworkCriticality } from '../engine/analysis'
import { generateRecommendations } from '../engine/containment/recommendationEngine'
import type { Machine } from '../models'
import { useScenarioStore } from '../store/scenarioStore'
import {
  getReportFreshness,
  loadLatestReport,
  type StoredReportBundle,
} from '../utils/latestReport'
import './ReportsPage.css'

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function csvCell(value: string | number): string {
  const text = String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export default function ReportsPage({
  onNavigate,
}: {
  onNavigate: (page: 'Simulation') => void
}) {
  const scenarios = useScenarioStore((state) => state.scenarios)
  const [report, setReport] = useState<StoredReportBundle | null>(
    () => loadLatestReport(),
  )

  const [exportMessage, setExportMessage] = useState('')

  const reportFreshness = useMemo(
    () => (report ? getReportFreshness(report, scenarios) : null),
    [report, scenarios],
  )

  const networkAnalysis = useMemo(() => {
    if (!report) return null

    try {
      return analyzeNetworkCriticality(report.scenario.network)
    } catch {
      return null
    }
  }, [report])

  const recommendations = useMemo(() => {
    if (!report) return null

    try {
      const machines: Machine[] = report.result.finalMachines.map(
        (machine) => ({
          ...machine,
          accessScope: [...machine.accessScope],
          hostedServiceIds: [...machine.hostedServiceIds],
        }),
      )

      return generateRecommendations({
        machines,
        networkCriticality: networkAnalysis ?? undefined,
      })
    } catch {
      return null
    }
  }, [report, networkAnalysis])

  const finalMachines = report?.result.finalMachines ?? []
  const totalMachines = report?.scenario.network.machines.length ?? 0
  const finalInfected = finalMachines.filter(
    (machine) => machine.infectionState === 'infected',
  )
  const finalRecovered = finalMachines.filter(
    (machine) => machine.infectionState === 'recovered',
  )
  const finalIsolated = finalMachines.filter(
    (machine) => machine.networkState === 'isolated',
  )
  const initiallyInfected = report?.scenario.initialInfectedMachineId ?? ''

  const successfulAttempts =
    report?.result.attempts.filter((attempt) => attempt.succeeded).length ?? 0

  const failedAttempts =
    report?.result.attempts.filter((attempt) => !attempt.succeeded).length ?? 0

  const totalAttempts = successfulAttempts + failedAttempts

  const finalInfectionRate =
    totalMachines > 0 ? (finalInfected.length / totalMachines) * 100 : 0

  const securityCriticalMachines = finalMachines.filter(
    (machine) =>
      machine.privilegeLevel === 'admin' ||
      machine.privilegeLevel === 'elevated' ||
      machine.isAuthenticationProvider ||
      machine.accessScope.length > 0,
  )

  const highVulnerabilityMachines = finalMachines.filter(
    (machine) => machine.vulnerabilityScore >= 0.7,
  )

  const highExposureMachines = finalMachines.filter(
    (machine) => machine.exposureLevel >= 0.7,
  )

  const profiles = networkAnalysis?.profiles ?? []

  const topNetworkCritical = [...profiles]
    .sort((a, b) => b.betweenness - a.betweenness)
    .slice(0, 5)

  const articulationIds = new Set(
    networkAnalysis?.articulationPointIds ?? [],
  )

  const protectionRecommendations =
    recommendations?.protectionRecommendations ?? []

  const containmentRecommendations =
    recommendations?.containmentRecommendations ?? []

  function refreshReport() {
    setReport(loadLatestReport())
    setExportMessage('')
  }

  function exportCsv() {
    if (!report) return

    const rows: (string | number)[][] = [
      ['Virus Zero - Simulation Report'],
      ['Scenario', report.scenario.name],
      ['Topology', report.scenario.network.topology],
      ['Seed', report.result.seed],
      ['Base propagation probability', report.baseProbability],
      ['Completed steps', report.result.completedSteps],
      ['Total machines', totalMachines],
      ['Final infected machines', finalInfected.length],
      ['Final recovered machines', finalRecovered.length],
      ['Successful attempts', successfulAttempts],
      ['Failed attempts', failedAttempts],
      [],
      ['Infection progression'],
      ['Step', 'Total infected', 'New infections'],
      ...report.result.infectedOverTime.map((point) => [
        point.step,
        point.totalInfectedCount,
        point.newlyInfectedCount,
      ]),
      [],
      ['Final machine states'],
      ['Machine', 'Type', 'Role', 'Infection state', 'Network state'],
      ...finalMachines.map((machine) => [
        machine.name,
        machine.type,
        machine.role,
        machine.infectionState,
        machine.networkState,
      ]),
      [],
      ['Propagation attempts'],
      ['Step', 'Source machine ID', 'Target machine ID', 'Probability', 'Result'],
      ...report.result.attempts.map((attempt) => [
        attempt.step,
        attempt.sourceMachineId,
        attempt.targetMachineId,
        attempt.probability,
        attempt.succeeded ? 'Successful' : 'Failed',
      ]),
    ]

    const csv = rows
      .map((row) => row.map((cell) => csvCell(cell ?? '')).join(','))
      .join('\n')

    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = `virus-zero-report-${report.scenario.name
      .trim()
      .replace(/[^a-z0-9]+/gi, '-')
      .toLowerCase()}.csv`

    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    setExportMessage('CSV report exported successfully.')
  }

  if (!report) {
    return (
      <div className="reports-page">
        <div className="reports-heading">
          <div>
            <div className="reports-eyebrow">
              <FileBarChart size={14} />
              ANALYSIS AND EVIDENCE
            </div>
            <h1>Reports</h1>
            <p>
              Review simulation outcomes, network criticality, and
              security findings.
            </p>
          </div>
        </div>

        <section className="reports-empty">
          <div className="reports-empty-icon">
            <FileBarChart size={30} />
          </div>
          <h2>No simulation report available</h2>
          <p>
            Run a simulation first. Its completed result will be saved
            here automatically.
          </p>
          <button
            className="reports-primary-button"
            onClick={() => onNavigate('Simulation')}
          >
            <Activity size={16} />
            Go to Simulation
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="reports-page">
      <div className="reports-heading">
        <div>
          <div className="reports-eyebrow">
            <FileBarChart size={14} />
            ANALYSIS AND EVIDENCE
          </div>
          <h1>Simulation Report</h1>
          <p>
            Evidence-based analysis of infection propagation,
            network structure, and machine security properties.
          </p>
        </div>

        <div className="reports-heading-actions">
          <button className="reports-secondary-button" onClick={refreshReport}>
            <Activity size={16} />
            Refresh
          </button>
          <button className="reports-secondary-button" onClick={() => window.print()}>
            <Printer size={16} />
            Print / PDF
          </button>
          <button className="reports-primary-button" onClick={exportCsv}>
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </div>

      {exportMessage && (
        <div className="reports-success-message">
          <CheckCircle2 size={16} />
          {exportMessage}
        </div>
      )}

      {reportFreshness && reportFreshness !== 'current' && (
        <div className="reports-method-note">
          <AlertTriangle size={16} />{' '}
          {reportFreshness === 'scenario-deleted'
            ? 'The scenario used for this report has been deleted. Results below reflect the saved historical run.'
            : 'The scenario used for this report has been modified since this run. Re-run the simulation to update the report.'}
        </div>
      )}

      <section className="reports-run-summary">
        <div>
          <span className="reports-label">SCENARIO</span>
          <strong>{report.scenario.name}</strong>
        </div>
        <div>
          <span className="reports-label">TOPOLOGY</span>
          <strong>{report.scenario.network.topology}</strong>
        </div>
        <div>
          <span className="reports-label">RANDOM SEED</span>
          <strong>{report.result.seed}</strong>
        </div>
        <div>
          <span className="reports-label">DURATION</span>
          <strong>{report.result.completedSteps} steps</strong>
        </div>
        <div>
          <span className="reports-label">BASE PROBABILITY</span>
          <strong>{formatPercent(report.baseProbability)}</strong>
        </div>
        <div>
          <span className="reports-label">GENERATED</span>
          <strong>{new Date(report.createdAt).toLocaleString()}</strong>
        </div>
      </section>

      <section className="reports-stat-grid">
        <ReportStat
          icon={<Cpu size={19} />}
          label="Network machines"
          value={String(totalMachines)}
          note="Total configured machines"
          tone="blue"
        />
        <ReportStat
          icon={<ShieldAlert size={19} />}
          label="Final infected"
          value={`${finalInfected.length} / ${totalMachines}`}
          note={`${finalInfectionRate.toFixed(1)}% of the network`}
          tone="red"
        />
        <ReportStat
          icon={<CheckCircle2 size={19} />}
          label="Recovered"
          value={String(finalRecovered.length)}
          note="Machines marked recovered"
          tone="green"
        />
        <ReportStat
          icon={<Activity size={19} />}
          label="Propagation attempts"
          value={String(totalAttempts)}
          note={`${successfulAttempts} successful · ${failedAttempts} failed`}
          tone="purple"
        />
      </section>

      <section className="reports-panel">
        <div className="reports-section-heading">
          <div>
            <h2>Infection progression</h2>
            <p>
              Number of infected machines recorded at each simulation step.
            </p>
          </div>
          <Activity size={19} />
        </div>

        <div className="reports-progression">
          {report.result.infectedOverTime.map((point) => {
            const width =
              totalMachines > 0
                ? (point.totalInfectedCount / totalMachines) * 100
                : 0

            return (
              <div className="reports-progression-row" key={point.step}>
                <span className="reports-progression-step">
                  Step {point.step}
                </span>
                <div className="reports-progression-track">
                  <div
                    className="reports-progression-fill"
                    style={{ width: `${width}%` }}
                  />
                </div>
                <strong>{point.totalInfectedCount}</strong>
                <small>+{point.newlyInfectedCount}</small>
              </div>
            )
          })}
        </div>

        <div className="reports-chart-legend">
          <span>
            <i className="reports-legend-infected" />
            Total infected
          </span>
          <span>
            <i className="reports-legend-new" />
            New infections at step
          </span>
        </div>
      </section>

      <div className="reports-two-column">
        <section className="reports-panel">
          <div className="reports-section-heading">
            <div>
              <h2>Propagation outcomes</h2>
              <p>All evaluated transmission opportunities.</p>
            </div>
            <Target size={19} />
          </div>

          <div className="reports-attempt-summary">
            <div>
              <strong>{successfulAttempts}</strong>
              <span>Successful</span>
            </div>
            <div>
              <strong>{failedAttempts}</strong>
              <span>Failed</span>
            </div>
            <div>
              <strong>
                {totalAttempts > 0
                  ? formatPercent(successfulAttempts / totalAttempts)
                  : '—'}
              </strong>
              <span>Success rate</span>
            </div>
          </div>

          {totalAttempts === 0 ? (
            <div className="reports-inline-empty">
              No propagation attempts were recorded during this run.
            </div>
          ) : (
            <div className="reports-attempt-list">
              {report.result.attempts.slice(0, 12).map((attempt, index) => (
                <div
                  className="reports-attempt-row"
                  key={`${attempt.step}-${attempt.sourceMachineId}-${attempt.targetMachineId}-${index}`}
                >
                  <div>
                    <strong>
                      {attempt.sourceMachineId} → {attempt.targetMachineId}
                    </strong>
                    <span>
                      Step {attempt.step} · {formatPercent(attempt.probability)} probability
                    </span>
                  </div>
                  <span
                    className={
                      attempt.succeeded
                        ? 'reports-result-success'
                        : 'reports-result-failed'
                    }
                  >
                    {attempt.succeeded ? 'Successful' : 'Failed'}
                  </span>
                </div>
              ))}
              {report.result.attempts.length > 12 && (
                <p className="reports-list-note">
                  Showing 12 of {report.result.attempts.length} attempts.
                  Export CSV for the complete list.
                </p>
              )}
            </div>
          )}
        </section>

        <section className="reports-panel">
          <div className="reports-section-heading">
            <div>
              <h2>Machine state summary</h2>
              <p>Final state of each machine in the simulation.</p>
            </div>
            <Network size={19} />
          </div>

          <div className="reports-machine-summary">
            {finalMachines.map((machine) => (
              <div className="reports-machine-row" key={machine.id}>
                <div>
                  <strong>{machine.name}</strong>
                  <span>
                    {machine.type} · {machine.role}
                  </span>
                </div>
                <div className="reports-machine-badges">
                  <span className={`reports-state ${machine.infectionState}`}>
                    {machine.infectionState}
                  </span>
                  <span className={`reports-state network-${machine.networkState}`}>
                    {machine.networkState}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="reports-panel">
        <div className="reports-section-heading">
          <div>
            <h2>Network criticality</h2>
            <p>
              Structural indicators calculated from the scenario network.
              These are separate from security criticality.
            </p>
          </div>
          <Network size={19} />
        </div>

        {!networkAnalysis ? (
          <div className="reports-inline-empty">
            Network criticality analysis could not be calculated for this network.
          </div>
        ) : (
          <>
            <div className="reports-network-summary">
              <div>
                <strong>{networkAnalysis.machineCount}</strong>
                <span>Machines analyzed</span>
              </div>
              <div>
                <strong>{networkAnalysis.segmentCount}</strong>
                <span>Network segments</span>
              </div>
              <div>
                <strong>{networkAnalysis.articulationPointIds.length}</strong>
                <span>Articulation points</span>
              </div>
              <div>
                <strong>{networkAnalysis.baselineReachablePairs}</strong>
                <span>Reachable pairs</span>
              </div>
            </div>

            <h3 className="reports-subheading">
              Highest betweenness centrality
            </h3>

            {topNetworkCritical.length === 0 ? (
              <div className="reports-inline-empty">
                No machine profiles are available.
              </div>
            ) : (
              <div className="reports-criticality-list">
                {topNetworkCritical.map((profile) => {
                  const machine = finalMachines.find(
                    (item) => item.id === profile.machineId,
                  )

                  return (
                    <div className="reports-criticality-row" key={profile.machineId}>
                      <div>
                        <strong>{machine?.name ?? profile.machineId}</strong>
                        <span>
                          {articulationIds.has(profile.machineId)
                            ? 'Articulation point'
                            : 'Network node'}
                        </span>
                      </div>
                      <div className="reports-criticality-values">
                        <span>
                          Betweenness: {profile.betweenness.toFixed(3)}
                        </span>
                        <span>
                          Connectivity impact: {profile.connectivityImpact}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </section>

      <div className="reports-two-column">
        <section className="reports-panel">
          <div className="reports-section-heading">
            <div>
              <h2>Security indicators</h2>
              <p>Machine attributes from the final simulation state.</p>
            </div>
            <ShieldCheck size={19} />
          </div>

          <div className="reports-security-list">
            <div>
              <span>Machines with elevated/admin privilege or authentication responsibility</span>
              <strong>{securityCriticalMachines.length}</strong>
            </div>
            <div>
              <span>Machines with vulnerability score ≥ 0.7</span>
              <strong>{highVulnerabilityMachines.length}</strong>
            </div>
            <div>
              <span>Machines with exposure level ≥ 0.7</span>
              <strong>{highExposureMachines.length}</strong>
            </div>
            <div>
              <span>Initially infected machine</span>
              <strong>
                {report.scenario.network.machines.find(
                  (machine) => machine.id === initiallyInfected,
                )?.name ?? initiallyInfected}
              </strong>
            </div>
          </div>

          <div className="reports-method-note">
            These are configured machine-level indicators. They are not a
            substitute for a complete security-relationship or attack-path analysis.
          </div>
        </section>

        <section className="reports-panel">
          <div className="reports-section-heading">
            <div>
              <h2>Services and containment</h2>
              <p>Configured service context and observed final states.</p>
            </div>
            <ShieldAlert size={19} />
          </div>

          <div className="reports-security-list">
            <div>
              <span>Configured services</span>
              <strong>{report.scenario.services.length}</strong>
            </div>
            <div>
              <span>Priority services configured</span>
              <strong>{report.scenario.priorityServiceIds.length}</strong>
            </div>
            <div>
              <span>Machines isolated in simulation result</span>
              <strong>{finalIsolated.length}</strong>
            </div>
          </div>

          <div className="reports-method-note">
            The current propagation engine does not calculate service
            availability or downtime. It also does not apply containment
            interventions during this run. Those outcomes must not be inferred
            from infection counts.
          </div>
        </section>
      </div>

      <section className="reports-panel">
        <div className="reports-section-heading">
          <div>
            <h2>Engine recommendations</h2>
            <p>
              Explainable recommendations generated from available
              machine and network evidence.
            </p>
          </div>
          <ShieldCheck size={19} />
        </div>

        {!recommendations ? (
          <div className="reports-inline-empty">
            Recommendations could not be generated from this report.
          </div>
        ) : (
          <>
            <div className="reports-evidence-note">
              Network criticality evidence is included. Security relationship,
              attack-path, and service-dependency evidence are not supplied
              to this report calculation.
            </div>

            {protectionRecommendations.length === 0 ? (
              <div className="reports-inline-empty">
                No protection recommendations were returned.
              </div>
            ) : (
              <div className="reports-recommendation-list">
                {protectionRecommendations.map((item) => {
                  const machine = finalMachines.find(
                    (entry) => entry.id === item.machineId,
                  )

                  return (
                    <div className="reports-recommendation-row" key={item.machineId}>
                      <div className="reports-recommendation-title">
                        <div>
                          <strong>{machine?.name ?? item.machineId}</strong>
                          <span>{item.priorityLevel} priority</span>
                        </div>
                      </div>
                      <ul>
                        {item.explanations.map((explanation, index) => (
                          <li key={`${item.machineId}-${index}`}>
                            {explanation}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </div>
            )}

            <h3 className="reports-subheading">Containment considerations</h3>

            {containmentRecommendations.length === 0 ? (
              <div className="reports-inline-empty">
                No infected machines remain in the final simulation state.
              </div>
            ) : (
              <div className="reports-recommendation-list">
                {containmentRecommendations.map((item) => {
                  const machine = finalMachines.find(
                    (entry) => entry.id === item.machineId,
                  )

                  return (
                    <div className="reports-recommendation-row" key={item.machineId}>
                      <div className="reports-recommendation-title">
                        <div>
                          <strong>{machine?.name ?? item.machineId}</strong>
                          <span>Disruption risk: {item.disruptionRisk}</span>
                        </div>
                      </div>
                      <p>{item.recommendedAction.replaceAll('_', ' ')}</p>
                      {item.operationalConsequences.map((consequence, index) => (
                        <p key={`${item.machineId}-impact-${index}`}>
                          {consequence}
                        </p>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </section>

      <section className="reports-methodology">
        <AlertTriangle size={18} />
        <div>
          <strong>Interpretation limits</strong>
          <p>
            This report describes the saved simulation run. Infection count,
            network criticality, security indicators, service availability,
            and containment effectiveness are distinct measurements.
            No combined success score is calculated. Service downtime,
            recovery duration, and intervention comparisons require additional
            engine evidence.
          </p>
        </div>
      </section>

      <footer className="reports-footer">
        <span>VIRUS ZÉRO / SIMULATION EVIDENCE</span>
        <span>Latest saved run · {new Date(report.createdAt).toLocaleString()}</span>
      </footer>
    </div>
  )
}

function ReportStat({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: React.ReactNode
  label: string
  value: string
  note: string
  tone: string
}) {
  return (
    <div className="reports-stat-card">
      <div className="reports-stat-top">
        <span>{label}</span>
        <div className={`reports-stat-icon ${tone}`}>{icon}</div>
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  )
}
