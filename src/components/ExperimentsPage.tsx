
import { useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Plus,
  Play,
  Shield,
  Trash2,
  X,
} from 'lucide-react'
import {
  PREVENTIVE_STRATEGY_META,
  runAndAnalyzeExperiment,
  runAndAnalyzePreventiveExperiment,
  type Experiment,
  type ExperimentConfiguration,
  type ExperimentWorkflowResult,
  type DefensiveInterventionType,
  type PreventiveExperimentWorkflowResult,
  type PreventiveStrategyType,
} from '../engine/experiments'
import type { Scenario } from '../models'
import { useScenarioStore } from '../store/scenarioStore'
import './ExperimentsPage.css'

type InterventionDraft = {
  type: DefensiveInterventionType
  targetId: string
  step: number
  label: string
}

const createId = () => crypto.randomUUID()

function createConfiguration(
  name: string,
  description: string,
): ExperimentConfiguration {
  return {
    id: createId(),
    name,
    description,
    interventions: [],
  }
}

function formatMetric(value: number, percentage = false) {
  return percentage
    ? `${(value * 100).toFixed(1)}%`
    : value.toFixed(2).replace(/\.00$/, '')
}

function MetricValue({
  label,
  metric,
  percentage = false,
}: {
  label: string
  metric: { average: number; minimum: number; maximum: number }
  percentage?: boolean
}) {
  return (
    <div className="experiment-metric">
      <span>{label}</span>
      <strong>{formatMetric(metric.average, percentage)}</strong>
      <small>
        Range: {formatMetric(metric.minimum, percentage)} –{' '}
        {formatMetric(metric.maximum, percentage)}
      </small>
    </div>
  )
}

function ExperimentResults({
  result,
  scenarioName,
}: {
  result: ExperimentWorkflowResult
  scenarioName: string
}) {
  const { execution, analysis } = result

  return (
    <section className="experiment-results">
      <div className="experiment-section-heading">
        <div>
          <span className="experiment-eyebrow">IN-INCIDENT CONTAINMENT</span>
          <h2>Experiment results</h2>
          <p>
            Scenario: {scenarioName} · {execution.completedConfigurations}{' '}
            configurations evaluated ·{' '}
            {execution.requestedRunsPerConfiguration} runs per configuration
          </p>
        </div>
        <span className="experiment-success">
          <CheckCircle2 size={15} /> Completed
        </span>
      </div>

      {analysis.configurationMetrics.map((configuration) => {
        const configResult = execution.configurationResults.find(
          (item) => item.configurationId === configuration.configurationId,
        )
        const sampleHistory = configResult?.runs[0]?.interventionHistory ?? []

        return (
        <article
          className="experiment-result-card"
          key={configuration.configurationId}
        >
          <div className="experiment-result-title">
            <h3>{configuration.configurationName}</h3>
            <span>{configuration.completedRuns} runs</span>
          </div>

          <div className="experiment-result-group">
            <div className="experiment-result-group-title">
              <Activity size={16} /> Infection impact
            </div>
            <div className="experiment-metric-grid">
              <MetricValue
                label="Average final infected"
                metric={configuration.infection.averageFinalInfectedCount}
              />
              <MetricValue
                label="Average infection rate"
                metric={configuration.infection.averageInfectionRate}
                percentage
              />
              <MetricValue
                label="Average peak infected"
                metric={configuration.infection.averagePeakInfectedCount}
              />
            </div>
          </div>

          <div className="experiment-result-group">
            <div className="experiment-result-group-title">
              <Activity size={16} /> Network impact
            </div>
            <div className="experiment-metric-grid">
              <MetricValue
                label="Isolated machines"
                metric={configuration.network.averageIsolatedMachineCount}
              />
              <MetricValue
                label="Disconnected machines"
                metric={configuration.network.averageDisconnectedMachineCount}
              />
              <MetricValue
                label="Disabled connections"
                metric={configuration.network.averageDisabledConnectionCount}
              />
            </div>
          </div>

          <div className="experiment-result-group">
            <div className="experiment-result-group-title">
              <Shield size={16} /> Security impact
            </div>
            <div className="experiment-metric-grid">
              <MetricValue
                label="Compromised privileged machines"
                metric={
                  configuration.security
                    .averageCompromisedPrivilegedMachineCount
                }
              />
              <MetricValue
                label="Compromised authentication providers"
                metric={
                  configuration.security
                    .averageCompromisedAuthenticationProviderCount
                }
              />
            </div>
          </div>

          <div className="experiment-result-group">
            <div className="experiment-result-group-title">
              <CheckCircle2 size={16} /> Service impact
            </div>
            <div className="experiment-metric-grid">
              <MetricValue
                label="Available services"
                metric={configuration.services.averageAvailableServiceCount}
              />
              <MetricValue
                label="Unavailable services"
                metric={configuration.services.averageUnavailableServiceCount}
              />
              {configuration.services.averageAvailableServiceCount.maximum ===
                0 &&
              configuration.services.averageUnavailableServiceCount.maximum ===
                0 ? (
                <div className="experiment-metric">
                  <span>Service availability</span>
                  <strong>—</strong>
                  <small>No services configured</small>
                </div>
              ) : (
                <MetricValue
                  label="Service availability"
                  metric={
                    configuration.services.averageServiceAvailabilityRate
                  }
                  percentage
                />
              )}
              <MetricValue
                label="Unavailable priority services"
                metric={
                  configuration.services
                    .averagePriorityServicesUnavailableCount
                }
              />
            </div>
          </div>

          {sampleHistory.length > 0 && (
            <div className="experiment-scheduled-list">
              <h3>Recorded interventions (run 1)</h3>
              {sampleHistory.map((entry) => (
                <div
                  className="experiment-scheduled-item"
                  key={`${configuration.configurationId}-${entry.interventionId}`}
                >
                  <div>
                    <strong>
                      Step {entry.executedStep} · {entry.type} · {entry.targetId}{' '}
                      ({entry.status})
                    </strong>
                    <small>{entry.message}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
        )
      })}

      <div className="experiment-run-details">
        <h3>Execution details</h3>
        {execution.configurationResults.map((configuration) => (
          <div className="experiment-run-configuration" key={configuration.configurationId}>
            <strong>{configuration.configurationName}</strong>
            <div>
              {configuration.runs.map((run) => (
                <span key={run.id} className="experiment-seed">
                  Run {run.runIndex + 1}: seed {run.seed}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="experiment-method-note">
        Service availability represents the final simulation state. These
        results do not calculate cumulative downtime or time to containment. No
        configuration is declared superior based solely on infection count.
      </p>
    </section>
  )
}

const PREVENTIVE_STRATEGIES: PreventiveStrategyType[] = [
  'baseline',
  'uniform',
  'network-aware',
  'security-aware',
]

function PreventiveResults({
  result,
  scenarioName,
}: {
  result: PreventiveExperimentWorkflowResult
  scenarioName: string
}) {
  const { execution, analysis } = result
  const eligibleMachineCount =
    execution.strategyResults[0]?.runs[0]?.simulation.initialMachines.length ??
    0

  return (
    <section className="experiment-results">
      <div className="experiment-section-heading">
        <div>
          <span className="experiment-eyebrow">PREVENTIVE COMPARISON</span>
          <h2>Preventive protection results</h2>
          <p>
            Scenario: {scenarioName} · {execution.strategyResults.length}{' '}
            strategies evaluated · {execution.requestedRunsPerStrategy} runs per
            strategy · {eligibleMachineCount} eligible machine(s) · budget{' '}
            {execution.parameters.protectedMachineCount} machine(s) ·{' '}
            {(execution.parameters.vulnerabilityReduction * 100).toFixed(0)}%
            vulnerability /{' '}
            {(execution.parameters.exposureReduction * 100).toFixed(0)}%
            exposure reduction
          </p>
        </div>
        <span className="experiment-success">
          <CheckCircle2 size={15} /> Completed
        </span>
      </div>

      {analysis.strategyMetrics.map((metrics) => {
        const strategyResult = execution.strategyResults.find(
          (item) => item.strategy === metrics.strategy,
        )
        const noServices =
          metrics.services.averageAvailableServiceCount.maximum === 0 &&
          metrics.services.averageUnavailableServiceCount.maximum === 0

        return (
          <article className="experiment-result-card" key={metrics.strategy}>
            <div className="experiment-result-title">
              <h3>{metrics.label}</h3>
              <span>
                {metrics.completedRuns} runs · {metrics.protectedMachineCount}{' '}
                protected
              </span>
            </div>

            {strategyResult && (
              <p className="experiment-inline-hint">
                {strategyResult.evidenceSummary}
              </p>
            )}

            <div className="experiment-result-group">
              <div className="experiment-result-group-title">
                <Activity size={16} /> Infection impact
              </div>
              <div className="experiment-metric-grid">
                <MetricValue
                  label="Average final infected"
                  metric={metrics.infection.averageFinalInfectedCount}
                />
                <MetricValue
                  label="Average infection rate"
                  metric={metrics.infection.averageInfectionRate}
                  percentage
                />
                <MetricValue
                  label="Average peak infected"
                  metric={metrics.infection.averagePeakInfectedCount}
                />
              </div>
            </div>

            <div className="experiment-result-group">
              <div className="experiment-result-group-title">
                <Activity size={16} /> Network impact
              </div>
              <div className="experiment-metric-grid">
                <MetricValue
                  label="Isolated machines"
                  metric={metrics.network.averageIsolatedMachineCount}
                />
                <MetricValue
                  label="Disconnected machines"
                  metric={metrics.network.averageDisconnectedMachineCount}
                />
                <MetricValue
                  label="Disabled connections"
                  metric={metrics.network.averageDisabledConnectionCount}
                />
              </div>
            </div>

            <div className="experiment-result-group">
              <div className="experiment-result-group-title">
                <Shield size={16} /> Security impact
              </div>
              <div className="experiment-metric-grid">
                <MetricValue
                  label="Compromised privileged machines"
                  metric={
                    metrics.security.averageCompromisedPrivilegedMachineCount
                  }
                />
                <MetricValue
                  label="Compromised authentication providers"
                  metric={
                    metrics.security
                      .averageCompromisedAuthenticationProviderCount
                  }
                />
              </div>
            </div>

            <div className="experiment-result-group">
              <div className="experiment-result-group-title">
                <CheckCircle2 size={16} /> Service impact
              </div>
              <div className="experiment-metric-grid">
                <MetricValue
                  label="Available services"
                  metric={metrics.services.averageAvailableServiceCount}
                />
                <MetricValue
                  label="Unavailable services"
                  metric={metrics.services.averageUnavailableServiceCount}
                />
                {noServices ? (
                  <div className="experiment-metric">
                    <span>Service availability</span>
                    <strong>—</strong>
                    <small>No services configured</small>
                  </div>
                ) : (
                  <MetricValue
                    label="Service availability"
                    metric={metrics.services.averageServiceAvailabilityRate}
                    percentage
                  />
                )}
                <MetricValue
                  label="Unavailable priority services"
                  metric={
                    metrics.services.averagePriorityServicesUnavailableCount
                  }
                />
              </div>
            </div>

            {strategyResult && strategyResult.decisions.length > 0 && (
              <div className="experiment-scheduled-list">
                <h3>Pre-incident protection decisions</h3>
                {strategyResult.decisions.map((decision) => (
                  <div
                    className="experiment-scheduled-item"
                    key={`${strategyResult.strategy}-${decision.machineId}`}
                  >
                    <div>
                      <strong>{decision.machineName}</strong>
                      <span>
                        Vulnerability{' '}
                        {decision.previousVulnerabilityScore.toFixed(2)} →{' '}
                        {decision.newVulnerabilityScore.toFixed(2)} · Exposure{' '}
                        {decision.previousExposureLevel.toFixed(2)} →{' '}
                        {decision.newExposureLevel.toFixed(2)}
                      </span>
                      <small>{decision.reason}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>
        )
      })}

      <div className="experiment-run-details">
        <h3>Execution details</h3>
        {execution.strategyResults.map((strategyResult) => (
          <div
            className="experiment-run-configuration"
            key={strategyResult.strategy}
          >
            <strong>{strategyResult.label}</strong>
            <div>
              {strategyResult.runs.map((run) => (
                <span key={run.id} className="experiment-seed">
                  Run {run.runIndex + 1}: seed {run.seed}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="experiment-method-note">
        Preventive controls are modeled strictly by reducing machine
        vulnerabilityScore and exposureLevel before simulation starts; no
        reactive containment is applied. Service availability reflects the final
        simulation state only (no cumulative downtime or time to containment).
        No strategy is declared superior based solely on infection count.
      </p>
    </section>
  )
}

function PreventiveExperimentsSection({
  scenarios,
}: {
  scenarios: Scenario[]
}) {
  const [scenarioId, setScenarioId] = useState('')
  const [experimentName, setExperimentName] = useState(
    'Preventive strategy comparison',
  )
  const [numberOfRuns, setNumberOfRuns] = useState(5)
  const [baseSeed, setBaseSeed] = useState(42)
  const [baseProbability, setBaseProbability] = useState(0.5)
  const [protectedMachineCount, setProtectedMachineCount] = useState(2)
  const [vulnerabilityReduction, setVulnerabilityReduction] = useState(0.5)
  const [exposureReduction, setExposureReduction] = useState(0.5)
  const [selectedStrategies, setSelectedStrategies] = useState<
    PreventiveStrategyType[]
  >(PREVENTIVE_STRATEGIES)
  const [result, setResult] =
    useState<PreventiveExperimentWorkflowResult | null>(null)
  const [error, setError] = useState('')

  const selectedScenario = useMemo(
    () => scenarios.find((scenario) => scenario.id === scenarioId) ?? null,
    [scenarios, scenarioId],
  )

  function toggleStrategy(strategy: PreventiveStrategyType) {
    setResult(null)
    setSelectedStrategies((current) =>
      current.includes(strategy)
        ? current.filter((item) => item !== strategy)
        : PREVENTIVE_STRATEGIES.filter(
            (item) => item === strategy || current.includes(item),
          ),
    )
  }

  function runNow() {
    if (!selectedScenario) {
      setError('Select a saved scenario before running a preventive experiment.')
      return
    }
    if (selectedStrategies.length === 0) {
      setError('Select at least one preventive strategy.')
      return
    }

    setError('')
    setResult(null)

    try {
      const workflowResult = runAndAnalyzePreventiveExperiment({
        id: createId(),
        name: experimentName.trim() || 'Preventive strategy comparison',
        description:
          'Compare pre-incident preventive protection strategies under paired seeds.',
        scenario: selectedScenario,
        propagation: { baseProbability },
        numberOfRuns,
        baseSeed,
        strategies: selectedStrategies,
        parameters: {
          protectedMachineCount,
          vulnerabilityReduction,
          exposureReduction,
        },
      })
      setResult(workflowResult)
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'The preventive experiment could not be completed.',
      )
    }
  }

  const maxMachines = selectedScenario?.network.machines.length ?? 0

  return (
    <>
      <div className="experiment-notice">
        <Shield size={17} />
        <p>
          Pre-incident preventive mode reduces machine vulnerability and
          exposure before step 0 without isolating machines or altering
          connections. The Combined strategy is explicitly deferred and not
          included here.
        </p>
      </div>

      <section className="experiment-panel">
        <div className="experiment-section-heading">
          <div>
            <span className="experiment-eyebrow">01 / PREVENTIVE SETUP</span>
            <h2>Configure preventive comparison</h2>
            <p>
              Equal protection effort is applied across Uniform, Network-aware,
              and Security-aware strategies using paired seeds.
            </p>
          </div>
        </div>

        <div className="experiment-form-grid">
          <label className="experiment-field experiment-field-wide">
            <span>Experiment name</span>
            <input
              value={experimentName}
              onChange={(event) => {
                setExperimentName(event.target.value)
                setResult(null)
              }}
            />
          </label>

          <label className="experiment-field experiment-field-wide">
            <span>Scenario</span>
            <select
              value={scenarioId}
              onChange={(event) => {
                setScenarioId(event.target.value)
                setResult(null)
                setError('')
              }}
            >
              <option value="">Select a saved scenario</option>
              {scenarios.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.name}
                </option>
              ))}
            </select>
          </label>

          <label className="experiment-field">
            <span>Runs per strategy</span>
            <input
              type="number"
              min={1}
              max={100}
              value={numberOfRuns}
              onChange={(event) => {
                setNumberOfRuns(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>

          <label className="experiment-field">
            <span>Base seed</span>
            <input
              type="number"
              value={baseSeed}
              onChange={(event) => {
                setBaseSeed(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>

          <label className="experiment-field">
            <span>Base propagation probability</span>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={baseProbability}
              onChange={(event) => {
                setBaseProbability(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>

          <label className="experiment-field">
            <span>Protection budget (machines)</span>
            <input
              type="number"
              min={0}
              max={Math.max(1, maxMachines)}
              value={protectedMachineCount}
              onChange={(event) => {
                setProtectedMachineCount(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>

          <label className="experiment-field">
            <span>Vulnerability reduction (0–1)</span>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={vulnerabilityReduction}
              onChange={(event) => {
                setVulnerabilityReduction(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>

          <label className="experiment-field">
            <span>Exposure reduction (0–1)</span>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={exposureReduction}
              onChange={(event) => {
                setExposureReduction(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>
        </div>
      </section>

      <section className="experiment-panel">
        <div className="experiment-section-heading">
          <div>
            <span className="experiment-eyebrow">02 / STRATEGIES</span>
            <h2>Select strategies to compare</h2>
            <p>
              Network-aware and Security-aware keep their criticality evidence
              strictly separate without composite weights.
            </p>
          </div>
        </div>

        <div className="experiment-configuration-list">
          {PREVENTIVE_STRATEGIES.map((strategy) => {
            const meta = PREVENTIVE_STRATEGY_META[strategy]
            const active = selectedStrategies.includes(strategy)
            return (
              <button
                key={strategy}
                type="button"
                className={`experiment-configuration-tab ${active ? 'selected' : ''}`}
                onClick={() => toggleStrategy(strategy)}
              >
                <span className="experiment-configuration-number">
                  {active ? 'ON' : 'OFF'}
                </span>
                <span>
                  <strong>{meta.label}</strong>
                  <small>{meta.description}</small>
                </span>
              </button>
            )
          })}
        </div>

        {selectedStrategies.includes('security-aware') && (
          <p className="experiment-inline-hint">
            Security-aware runs from this UI use machine-level evidence only
            (authentication provider, privilege level, access scope).
            Graph-level security relationships and attack paths are not stored
            in scenarios and are not supplied here.
          </p>
        )}
      </section>

      {error && (
        <div className="experiment-error">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      <div className="experiment-run-bar">
        <div>
          <strong>Ready to compare preventive strategies?</strong>
          <span>
            {selectedStrategies.length} strategies · {numberOfRuns} runs each
          </span>
        </div>
        <button
          className="experiment-run-button"
          onClick={runNow}
          disabled={!selectedScenario || selectedStrategies.length === 0}
        >
          <Play size={16} /> Run preventive experiment
        </button>
      </div>

      {result && selectedScenario && (
        <PreventiveResults
          result={result}
          scenarioName={selectedScenario.name}
        />
      )}
    </>
  )
}

export default function ExperimentsPage() {
  const scenarios = useScenarioStore((state) => state.scenarios)
  const [mode, setMode] = useState<'containment' | 'preventive'>('containment')

  const [scenarioId, setScenarioId] = useState('')
  const [experimentName, setExperimentName] = useState('Containment comparison')
  const [description, setDescription] = useState(
    'Compare incident-containment decisions under equivalent simulation conditions.',
  )
  const [numberOfRuns, setNumberOfRuns] = useState(5)
  const [baseSeed, setBaseSeed] = useState(42)
  const [configurations, setConfigurations] = useState<
    ExperimentConfiguration[]
  >(() => [
    createConfiguration('Baseline', 'No additional containment intervention.'),
    createConfiguration(
      'Containment plan',
      'Apply selected containment interventions.',
    ),
  ])
  const [selectedConfigurationId, setSelectedConfigurationId] = useState('')
  const [interventionDraft, setInterventionDraft] =
    useState<InterventionDraft>({
      type: 'isolate-machine',
      targetId: '',
      step: 1,
      label: 'Isolate selected machine',
    })
  const [result, setResult] = useState<ExperimentWorkflowResult | null>(null)
  const [error, setError] = useState('')
  const [isRunning, setIsRunning] = useState(false)

  const selectedScenario = useMemo(
    () => scenarios.find((scenario) => scenario.id === scenarioId) ?? null,
    [scenarios, scenarioId],
  )

  const selectedConfiguration =
    configurations.find((item) => item.id === selectedConfigurationId) ??
    configurations[0] ??
    null

  const machines = selectedScenario?.network.machines ?? []
  const connections = selectedScenario?.network.connections ?? []

  const targetOptions =
    interventionDraft.type === 'restrict-connection'
      ? connections.map((connection) => ({
          id: connection.id,
          name: connection.id,
        }))
      : machines.map((machine) => ({
          id: machine.id,
          name: machine.name,
        }))

  const missingTargetInterventions = useMemo(() => {
    if (!selectedScenario) return []
    const machineIds = new Set(machines.map((machine) => machine.id))
    const connectionIds = new Set(
      connections.map((connection) => connection.id),
    )
    const issues: string[] = []

    for (const configuration of configurations) {
      for (const intervention of configuration.interventions) {
        if (
          intervention.type === 'restrict-connection' &&
          !connectionIds.has(intervention.connectionId)
        ) {
          issues.push(
            `${configuration.name}: connection "${intervention.connectionId}" is not in the selected scenario.`,
          )
        } else if (
          intervention.type !== 'restrict-connection' &&
          !machineIds.has(intervention.machineId)
        ) {
          issues.push(
            `${configuration.name}: machine "${intervention.machineId}" is not in the selected scenario.`,
          )
        }

        if (
          !Number.isInteger(intervention.step) ||
          intervention.step < 1 ||
          intervention.step > selectedScenario.simulationDuration
        ) {
          issues.push(
            `${configuration.name}: step ${intervention.step} is outside scenario duration (1–${selectedScenario.simulationDuration}).`,
          )
        }
      }
    }

    return issues
  }, [selectedScenario, machines, connections, configurations])

  function updateConfiguration(
    configurationId: string,
    changes: Partial<ExperimentConfiguration>,
  ) {
    setResult(null)
    setConfigurations((current) =>
      current.map((configuration) =>
        configuration.id === configurationId
          ? { ...configuration, ...changes }
          : configuration,
      ),
    )
  }

  function addConfiguration() {
    const next = createConfiguration(
      `Configuration ${configurations.length + 1}`,
      'Describe this containment configuration.',
    )
    setResult(null)
    setConfigurations((current) => [...current, next])
    setSelectedConfigurationId(next.id)
  }

  function removeConfiguration(configurationId: string) {
    if (configurations.length <= 1) return

    const next = configurations.filter((item) => item.id !== configurationId)
    setResult(null)
    setConfigurations(next)

    if (selectedConfigurationId === configurationId) {
      setSelectedConfigurationId(next[0]?.id ?? '')
    }
  }

  function addIntervention() {
    if (!selectedConfiguration || !interventionDraft.targetId) {
      setError('Choose a target before adding an intervention.')
      return
    }

    const rawStep = Number.isFinite(interventionDraft.step)
      ? Math.floor(interventionDraft.step)
      : 1

    const step = Math.max(
      1,
      Math.min(
        selectedScenario?.simulationDuration ?? 1,
        rawStep,
      ),
    )

    const base = {
      id: createId(),
      step,
      label: interventionDraft.label.trim() || 'Containment intervention',
    }

    const intervention =
      interventionDraft.type === 'restrict-connection'
        ? {
            ...base,
            type: 'restrict-connection' as const,
            connectionId: interventionDraft.targetId,
          }
        : interventionDraft.type === 'disconnect-machine'
          ? {
              ...base,
              type: 'disconnect-machine' as const,
              machineId: interventionDraft.targetId,
            }
          : {
              ...base,
              type: 'isolate-machine' as const,
              machineId: interventionDraft.targetId,
            }

    updateConfiguration(selectedConfiguration.id, {
      interventions: [...selectedConfiguration.interventions, intervention],
    })
    setError('')
  }

  function removeIntervention(
    configurationId: string,
    interventionId: string,
  ) {
    const configuration = configurations.find(
      (item) => item.id === configurationId,
    )
    if (!configuration) return

    updateConfiguration(configurationId, {
      interventions: configuration.interventions.filter(
        (item) => item.id !== interventionId,
      ),
    })
  }

  function getInterventionTarget(
    intervention: ExperimentConfiguration['interventions'][number],
  ) {
    if (intervention.type === 'restrict-connection') {
      return intervention.connectionId
    }
    return (
      machines.find((machine) => machine.id === intervention.machineId)?.name ??
      intervention.machineId
    )
  }

  function runExperimentNow() {
    if (!selectedScenario) {
      setError('Create or select a scenario before running an experiment.')
      return
    }

    if (!experimentName.trim()) {
      setError('Enter an experiment name.')
      return
    }

    if (configurations.length === 0) {
      setError('Add at least one configuration.')
      return
    }

    if (!Number.isInteger(numberOfRuns) || numberOfRuns < 1) {
      setError('The number of runs must be a positive integer.')
      return
    }

    if (!Number.isInteger(baseSeed)) {
      setError('The base seed must be an integer.')
      return
    }

    if (missingTargetInterventions.length > 0) {
      setError(missingTargetInterventions[0])
      return
    }

    setIsRunning(true)
    setError('')
    setResult(null)

    try {
      const experiment: Experiment = {
        id: createId(),
        name: experimentName.trim(),
        description: description.trim(),
        scenario: selectedScenario,
        propagation: { baseProbability: 0.35 },
        numberOfRuns,
        baseSeed,
        configurations,
      }

      const workflowResult = runAndAnalyzeExperiment(experiment)
      setResult(workflowResult)
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'The experiment could not be completed.',
      )
    } finally {
      setIsRunning(false)
    }
  }

  return (
    <div className="experiments-page">
      <div className="experiments-heading">
        <div>
          <div className="experiment-eyebrow">
            <FlaskConical size={14} /> CONTROLLED COMPARISON
          </div>
          <h1>Experiments</h1>
          <p>
            Compare containment decisions across repeated, reproducible
            simulations.
          </p>
        </div>
        <span className="experiment-engine-status">
          <span /> Experiment engine ready
        </span>
      </div>

      <div className="experiment-configuration-list">
        <button
          type="button"
          className={`experiment-configuration-tab ${mode === 'containment' ? 'selected' : ''}`}
          onClick={() => setMode('containment')}
        >
          <span className="experiment-configuration-number">01</span>
          <span>
            <strong>In-incident containment</strong>
            <small>Reactive isolation and link restrictions during runs.</small>
          </span>
        </button>
        <button
          type="button"
          className={`experiment-configuration-tab ${mode === 'preventive' ? 'selected' : ''}`}
          onClick={() => setMode('preventive')}
        >
          <span className="experiment-configuration-number">02</span>
          <span>
            <strong>Preventive protection</strong>
            <small>Pre-incident vulnerability and exposure reductions.</small>
          </span>
        </button>
      </div>

      {mode === 'preventive' ? (
        <PreventiveExperimentsSection scenarios={scenarios} />
      ) : (
      <>
      <div className="experiment-notice">
        <AlertTriangle size={17} />
        <p>
          This mode evaluates reactive interventions applied during an incident.
          Use the Preventive protection tab to compare pre-incident controls.
        </p>
      </div>

      <section className="experiment-panel">
        <div className="experiment-section-heading">
          <div>
            <span className="experiment-eyebrow">01 / EXPERIMENT SETUP</span>
            <h2>Define your experiment</h2>
            <p>Choose a scenario and control the repeated-run settings.</p>
          </div>
        </div>

        <div className="experiment-form-grid">
          <label className="experiment-field experiment-field-wide">
            <span>Experiment name</span>
            <input
              value={experimentName}
              onChange={(event) => setExperimentName(event.target.value)}
              placeholder="e.g. Network containment comparison"
            />
          </label>

          <label className="experiment-field experiment-field-wide">
            <span>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
            />
          </label>

          <label className="experiment-field experiment-field-wide">
            <span>Scenario</span>
            <select
              value={scenarioId}
              onChange={(event) => {
                setScenarioId(event.target.value)
                setResult(null)
                setError('')
                setInterventionDraft((current) => ({
                  ...current,
                  targetId: '',
                  step: 1,
                }))
              }}
            >
              <option value="">Select a saved scenario</option>
              {scenarios.map((scenario: Scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.name}
                </option>
              ))}
            </select>
          </label>

          <label className="experiment-field">
            <span>Runs per configuration</span>
            <input
              type="number"
              min={1}
              max={100}
              value={numberOfRuns}
              onChange={(event) => {
                setNumberOfRuns(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>

          <label className="experiment-field">
            <span>Base seed</span>
            <input
              type="number"
              value={baseSeed}
              onChange={(event) => {
                setBaseSeed(Number(event.target.value))
                setResult(null)
              }}
            />
          </label>
        </div>

        <div className="experiment-seed-note">
          <CheckCircle2 size={15} />
          The engine uses equivalent generated seeds across configurations for
          paired comparisons.
        </div>
      </section>

      <section className="experiment-panel">
        <div className="experiment-section-heading">
          <div>
            <span className="experiment-eyebrow">02 / CONFIGURATIONS</span>
            <h2>Comparison configurations</h2>
            <p>
              Each configuration represents a different set of containment
              interventions.
            </p>
          </div>
          <button className="experiment-secondary-button" onClick={addConfiguration}>
            <Plus size={16} /> Add configuration
          </button>
        </div>

        <div className="experiment-configuration-list">
          {configurations.map((configuration, index) => (
            <button
              key={configuration.id}
              className={`experiment-configuration-tab ${
                selectedConfiguration?.id === configuration.id ? 'selected' : ''
              }`}
              onClick={() => setSelectedConfigurationId(configuration.id)}
            >
              <span className="experiment-configuration-number">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>
                <strong>{configuration.name}</strong>
                <small>
                  {configuration.interventions.length} intervention(s)
                </small>
              </span>
            </button>
          ))}
        </div>

        {selectedConfiguration && (
          <div className="experiment-configuration-editor">
            <div className="experiment-editor-heading">
              <div>
                <h3>Edit configuration</h3>
                <p>Give this configuration a clear, descriptive name.</p>
              </div>
              {configurations.length > 1 && (
                <button
                  className="experiment-icon-button danger"
                  title="Remove configuration"
                  onClick={() =>
                    removeConfiguration(selectedConfiguration.id)
                  }
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>

            <div className="experiment-form-grid">
              <label className="experiment-field">
                <span>Configuration name</span>
                <input
                  value={selectedConfiguration.name}
                  onChange={(event) =>
                    updateConfiguration(selectedConfiguration.id, {
                      name: event.target.value,
                    })
                  }
                />
              </label>
              <label className="experiment-field">
                <span>Description</span>
                <input
                  value={selectedConfiguration.description}
                  onChange={(event) =>
                    updateConfiguration(selectedConfiguration.id, {
                      description: event.target.value,
                    })
                  }
                />
              </label>
            </div>

            <div className="experiment-intervention-editor">
              <h3>Schedule an intervention</h3>
              <div className="experiment-form-grid">
                <label className="experiment-field">
                  <span>Intervention type</span>
                  <select
                    value={interventionDraft.type}
                    onChange={(event) =>
                      setInterventionDraft((current) => ({
                        ...current,
                        type: event.target.value as DefensiveInterventionType,
                        targetId: '',
                      }))
                    }
                  >
                    <option value="isolate-machine">Isolate machine</option>
                    <option value="disconnect-machine">
                      Disconnect machine
                    </option>
                    <option value="restrict-connection">
                      Restrict connection
                    </option>
                  </select>
                </label>

                <label className="experiment-field">
                  <span>
                    {interventionDraft.type === 'restrict-connection'
                      ? 'Connection'
                      : 'Machine'}
                  </span>
                  <select
                    value={interventionDraft.targetId}
                    onChange={(event) =>
                      setInterventionDraft((current) => ({
                        ...current,
                        targetId: event.target.value,
                      }))
                    }
                  >
                    <option value="">Choose target</option>
                    {targetOptions.map((target) => (
                      <option key={target.id} value={target.id}>
                        {target.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="experiment-field">
                  <span>Simulation step</span>
                  <input
                    type="number"
                    min={1}
                    max={selectedScenario?.simulationDuration ?? 1}
                    value={interventionDraft.step}
                    onChange={(event) =>
                      setInterventionDraft((current) => ({
                        ...current,
                        step: Number(event.target.value),
                      }))
                    }
                  />
                </label>

                <label className="experiment-field">
                  <span>Intervention label</span>
                  <input
                    value={interventionDraft.label}
                    onChange={(event) =>
                      setInterventionDraft((current) => ({
                        ...current,
                        label: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <button
                className="experiment-secondary-button"
                onClick={addIntervention}
                disabled={!selectedScenario || targetOptions.length === 0}
              >
                <Plus size={15} /> Add intervention
              </button>

              {interventionDraft.type === 'restrict-connection' &&
                connections.length === 0 && (
                  <p className="experiment-inline-hint">
                    This scenario has no connections available to restrict.
                  </p>
                )}
            </div>

            <div className="experiment-scheduled-list">
              <h3>Scheduled interventions</h3>
              {selectedConfiguration.interventions.length === 0 ? (
                <p className="experiment-empty-inline">
                  No interventions. This configuration will run without
                  additional containment actions.
                </p>
              ) : (
                selectedConfiguration.interventions.map((intervention) => (
                  <div
                    className="experiment-scheduled-item"
                    key={intervention.id}
                  >
                    <div>
                      <strong>{intervention.label}</strong>
                      <span>
                        Step {intervention.step} · {intervention.type} ·{' '}
                        {getInterventionTarget(intervention)}
                      </span>
                    </div>
                    <button
                      className="experiment-icon-button danger"
                      title="Remove intervention"
                      onClick={() =>
                        removeIntervention(
                          selectedConfiguration.id,
                          intervention.id,
                        )
                      }
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>

      {missingTargetInterventions.length > 0 && (
        <div className="experiment-notice">
          <AlertTriangle size={17} />
          <p>
            Some scheduled interventions do not match the selected scenario:{' '}
            {missingTargetInterventions.join(' ')}
          </p>
        </div>
      )}

      {error && (
        <div className="experiment-error">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      <div className="experiment-run-bar">
        <div>
          <strong>Ready to compare?</strong>
          <span>
            {configurations.length} configurations · {numberOfRuns} runs each
          </span>
        </div>
        <button
          className="experiment-run-button"
          onClick={runExperimentNow}
          disabled={isRunning || !selectedScenario}
        >
          <Play size={16} />
          {isRunning ? 'Running experiment...' : 'Run experiment'}
        </button>
      </div>

      {result && selectedScenario && (
        <ExperimentResults
          result={result}
          scenarioName={selectedScenario.name}
        />
      )}
      </>
      )}
    </div>
  )
}
