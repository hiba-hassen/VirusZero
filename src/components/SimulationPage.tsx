import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Cpu,
  Network,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Target,
} from 'lucide-react'

import { runIncidentSimulation } from '../engine/simulation'
import type { IncidentSimulationResult } from '../engine/simulation'
import { useScenarioStore } from '../store/scenarioStore'
import { saveLatestReport } from '../utils/latestReport'
import './SimulationPage.css'

export default function SimulationPage() {
  const scenarios = useScenarioStore((state) => state.scenarios)

  const [selectedScenarioId, setSelectedScenarioId] = useState('')
  const [baseProbability, setBaseProbability] = useState(0.5)
  const [result, setResult] = useState<IncidentSimulationResult | null>(null)
  const [currentStep, setCurrentStep] = useState(0)
  const [error, setError] = useState('')

  const selectedScenario = useMemo(
    () =>
      scenarios.find(
        (scenario) => scenario.id === selectedScenarioId,
      ) ?? null,
    [scenarios, selectedScenarioId],
  )

  useEffect(() => {
    if (scenarios.length === 0) {
      setSelectedScenarioId('')
      setResult(null)
      setCurrentStep(0)
      setError('')
      return
    }

    if (!scenarios.some((scenario) => scenario.id === selectedScenarioId)) {
      setSelectedScenarioId(scenarios[0].id)
      setResult(null)
      setCurrentStep(0)
      setError('')
    }
  }, [scenarios, selectedScenarioId])

  const snapshot = result?.snapshots[currentStep] ?? null


  const currentInfectedCount =
    snapshot?.totalInfectedCount ?? 0

  const totalMachines =
    selectedScenario?.network.machines.length ?? 0

  const infectionPercentage =
    totalMachines > 0
      ? (currentInfectedCount / totalMachines) * 100
      : 0

  const successfulAttempts =
    snapshot?.attempts.filter((attempt) => attempt.succeeded).length ?? 0

  const failedAttempts =
    snapshot?.attempts.filter((attempt) => !attempt.succeeded).length ?? 0

  function handleScenarioChange(scenarioId: string) {
    setSelectedScenarioId(scenarioId)
    setResult(null)
    setCurrentStep(0)
    setError('')
  }

  function handleRunSimulation() {
    if (!selectedScenario) {
      setError('Select a scenario before running a simulation.')
      return
    }

    if (selectedScenario.network.machines.length === 0) {
      setError('This scenario has no machines. Add machines before running.')
      return
    }

    const initialMachineExists = selectedScenario.network.machines.some(
      (machine) =>
        machine.id === selectedScenario.initialInfectedMachineId,
    )

    if (!initialMachineExists) {
      setError(
        'The initially infected machine is missing. Update the incident settings in Scenario Designer.',
      )
      return
    }

    if (
      !Number.isInteger(selectedScenario.simulationDuration) ||
      selectedScenario.simulationDuration < 0
    ) {
      setError('The simulation duration must be a non-negative integer.')
      return
    }

    if (!Number.isInteger(selectedScenario.randomSeed)) {
      setError('The random seed must be an integer.')
      return
    }

    try {
      setError('')

      const simulationResult = runIncidentSimulation(
        selectedScenario.network,
        {
          initialInfectedMachineId:
            selectedScenario.initialInfectedMachineId,
          simulationDuration: selectedScenario.simulationDuration,
          randomSeed: selectedScenario.randomSeed,
          propagation: {
            baseProbability,
          },
        },
      )

      setResult(simulationResult)
      setCurrentStep(0)

      const saved = saveLatestReport({
        scenario: selectedScenario,
        result: simulationResult,
        baseProbability,
        createdAt: new Date().toISOString(),
      })

      if (!saved) {
        setError(
          'Simulation completed, but the report could not be saved to browser storage.',
        )
      }
    } catch (simulationError) {
      setResult(null)

      setError(
        simulationError instanceof Error
          ? simulationError.message
          : 'An unexpected error occurred while running the simulation.',
      )
    }
  }

  function changeStep(step: number) {
    if (!result) return

    setCurrentStep(
      Math.max(0, Math.min(result.completedSteps, step)),
    )
  }

  function handleReset() {
    setResult(null)
    setCurrentStep(0)
    setError('')
  }

  return (
    <div className="simulation-page">
      <div className="simulation-heading">
        <div>
          <div className="simulation-eyebrow">
            <Activity size={14} />
            INCIDENT ANALYSIS
          </div>
          <h1>Incident Simulation</h1>
          <p>
            Execute reproducible infection scenarios and inspect
            propagation over discrete time steps.
          </p>
        </div>

        <div className="simulation-engine-status">
          <span />
          Simulation engine ready
        </div>
      </div>

      <section className="simulation-configuration">
        <div className="simulation-section-heading">
          <div>
            <h2>Simulation configuration</h2>
            <p>Choose a saved scenario and configure propagation.</p>
          </div>
          <Cpu size={20} />
        </div>

        {scenarios.length === 0 ? (
          <div className="simulation-empty">
            <div className="simulation-empty-icon">
              <Target size={25} />
            </div>
            <h3>No scenarios available</h3>
            <p>
              Create and configure a scenario in Scenario Designer
              before running an incident simulation.
            </p>
          </div>
        ) : (
          <>
            <div className="simulation-config-grid">
              <label className="simulation-field">
                <span>Scenario</span>
                <select
                  value={selectedScenarioId}
                  onChange={(event) =>
                    handleScenarioChange(event.target.value)
                  }
                >
                  {scenarios.map((scenario) => (
                    <option key={scenario.id} value={scenario.id}>
                      {scenario.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="simulation-field">
                <span>Base propagation probability</span>
                <div className="simulation-probability-control">
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={baseProbability}
                    onChange={(event) =>
                      setBaseProbability(Number(event.target.value))
                    }
                  />
                  <strong>
                    {(baseProbability * 100).toFixed(0)}%
                  </strong>
                </div>
              </label>
            </div>

            {selectedScenario && (
              <div className="simulation-scenario-details">
                <div>
                  <Network size={16} />
                  <span>Topology</span>
                  <strong>{selectedScenario.network.topology}</strong>
                </div>
                <div>
                  <Cpu size={16} />
                  <span>Machines</span>
                  <strong>{selectedScenario.network.machines.length}</strong>
                </div>
                <div>
                  <Activity size={16} />
                  <span>Duration</span>
                  <strong>
                    {selectedScenario.simulationDuration} steps
                  </strong>
                </div>
                <div>
                  <Target size={16} />
                  <span>Random seed</span>
                  <strong>{selectedScenario.randomSeed}</strong>
                </div>
              </div>
            )}

            <div className="simulation-config-footer">
              <p>
                The selected scenario remains unchanged. The simulation
                runs against an independent copy of its network.
              </p>

              <div className="simulation-config-actions">
                {result && (
                  <button
                    className="simulation-secondary-button"
                    onClick={handleReset}
                  >
                    <RotateCcw size={16} />
                    Reset
                  </button>
                )}

                <button
                  className="simulation-run-button"
                  onClick={handleRunSimulation}
                >
                  <Play size={16} fill="currentColor" />
                  Run simulation
                </button>
              </div>
            </div>
          </>
        )}

        {error && (
          <div className="simulation-error">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}
      </section>

      {result && snapshot && selectedScenario && (
        <>
          <section className="simulation-results-heading">
            <div>
              <div className="simulation-eyebrow">
                <CheckCircle2 size={14} />
                SIMULATION COMPLETED
              </div>
              <h2>{selectedScenario.name}</h2>
              <p>
                Seed {result.seed} · {result.completedSteps} completed steps ·{' '}
                {(result.config.propagation.baseProbability * 100).toFixed(0)}% base probability
              </p>
            </div>
            <span className="simulation-completed-label">
              <CheckCircle2 size={15} />
              Completed
            </span>
          </section>

          <section className="simulation-stats-grid">
            <SimulationStat
              icon={<ShieldAlert size={19} />}
              label="Infected machines"
              value={`${currentInfectedCount} / ${totalMachines}`}
              note={`${infectionPercentage.toFixed(1)}% of network`}
              tone="red"
            />

            <SimulationStat
              icon={<Target size={19} />}
              label="New infections"
              value={String(snapshot.newlyInfectedMachineIds.length)}
              note={`At step ${currentStep}`}
              tone="orange"
            />

            <SimulationStat
              icon={<CheckCircle2 size={19} />}
              label="Successful attempts"
              value={String(successfulAttempts)}
              note="Current step"
              tone="green"
            />

            <SimulationStat
              icon={<Circle size={19} />}
              label="Failed attempts"
              value={String(failedAttempts)}
              note="Current step"
              tone="blue"
            />
          </section>

          <section className="simulation-panel">
            <div className="simulation-section-heading">
              <div>
                <h2>Infection progression</h2>
                <p>
                  Total infected machines across simulation steps.
                </p>
              </div>
              <Activity size={20} />
            </div>

            <div className="simulation-chart">
              {result.infectedOverTime.map((point) => {
                const height =
                  totalMachines > 0
                    ? Math.max(
                        3,
                        (point.totalInfectedCount / totalMachines) * 100,
                      )
                    : 3

                return (
                  <button
                    key={point.step}
                    className={`simulation-chart-column ${
                      point.step === currentStep ? 'active' : ''
                    }`}
                    onClick={() => changeStep(point.step)}
                    title={`Step ${point.step}: ${point.totalInfectedCount} infected`}
                  >
                    <span className="simulation-chart-value">
                      {point.totalInfectedCount}
                    </span>
                    <span
                      className="simulation-chart-bar"
                      style={{ height: `${height}%` }}
                    />
                    <span className="simulation-chart-label">
                      {point.step}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="simulation-chart-legend">
              <span />
              Total infected machines
              <small>Click a column to inspect that step.</small>
            </div>
          </section>

          <section className="simulation-panel simulation-replay-panel">
            <div className="simulation-section-heading">
              <div>
                <h2>Step-by-step replay</h2>
                <p>
                  Inspect the network state at any point in the simulation.
                </p>
              </div>
              <span className="simulation-step-counter">
                Step {currentStep} / {result.completedSteps}
              </span>
            </div>

            <input
              className="simulation-step-slider"
              type="range"
              min="0"
              max={result.completedSteps}
              step="1"
              value={currentStep}
              onChange={(event) =>
                changeStep(Number(event.target.value))
              }
            />

            <div className="simulation-replay-controls">
              <button
                onClick={() => changeStep(0)}
                disabled={currentStep === 0}
                title="First step"
              >
                <SkipBack size={17} />
              </button>
              <button
                onClick={() => changeStep(currentStep - 1)}
                disabled={currentStep === 0}
                title="Previous step"
              >
                <ArrowLeft size={17} />
                Previous
              </button>

              <strong>Step {currentStep}</strong>

              <button
                onClick={() => changeStep(currentStep + 1)}
                disabled={currentStep === result.completedSteps}
                title="Next step"
              >
                Next
                <ArrowRight size={17} />
              </button>
              <button
                onClick={() => changeStep(result.completedSteps)}
                disabled={currentStep === result.completedSteps}
                title="Last step"
              >
                <SkipForward size={17} />
              </button>
            </div>
          </section>

          <section className="simulation-panel">
            <div className="simulation-section-heading">
              <div>
                <h2>Network machine states</h2>
                <p>
                  Machine infection and connectivity at step {currentStep}.
                </p>
              </div>
              <Network size={20} />
            </div>

            <div className="simulation-machine-grid">
              {snapshot.machines.map((machine) => (
                <div
                  key={machine.id}
                  className={`simulation-machine-card ${
                    machine.infectionState === 'infected'
                      ? 'infected'
                      : 'healthy'
                  }`}
                >
                  <div className="simulation-machine-top">
                    <div className="simulation-machine-icon">
                      <Cpu size={18} />
                    </div>
                    <span
                      className={`simulation-machine-status ${
                        machine.infectionState
                      }`}
                    >
                      {machine.infectionState}
                    </span>
                  </div>

                  <strong>{machine.name}</strong>
                  <span className="simulation-machine-type">
                    {machine.type}
                  </span>

                  <div className="simulation-machine-connectivity">
                    <span
                      className={
                        machine.networkState === 'connected'
                          ? 'connected'
                          : 'disconnected'
                      }
                    />
                    {machine.networkState}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="simulation-panel">
            <div className="simulation-section-heading">
              <div>
                <h2>Propagation attempts</h2>
                <p>
                  Individual transmission evaluations during step {currentStep}.
                </p>
              </div>
              <Activity size={20} />
            </div>

            {snapshot.attempts.length === 0 ? (
              <div className="simulation-inline-empty">
                <Circle size={22} />
                <strong>No propagation attempts</strong>
                <span>
                  No eligible infected source and healthy connected target
                  pair was available at this step.
                </span>
              </div>
            ) : (
              <div className="simulation-attempt-list">
                {snapshot.attempts.map((attempt, index) => {
                  const source = snapshot.machines.find(
                    (machine) =>
                      machine.id === attempt.sourceMachineId,
                  )
                  const target = snapshot.machines.find(
                    (machine) =>
                      machine.id === attempt.targetMachineId,
                  )

                  return (
                    <div
                      className="simulation-attempt-row"
                      key={`${attempt.sourceMachineId}-${attempt.targetMachineId}-${index}`}
                    >
                      <div className="simulation-attempt-route">
                        <strong>{source?.name ?? attempt.sourceMachineId}</strong>
                        <ArrowRight size={15} />
                        <strong>{target?.name ?? attempt.targetMachineId}</strong>
                      </div>

                      <span className="simulation-attempt-probability">
                        {(attempt.probability * 100).toFixed(1)}% probability
                      </span>

                      <span
                        className={`simulation-attempt-result ${
                          attempt.succeeded ? 'success' : 'failure'
                        }`}
                      >
                        {attempt.succeeded ? 'Successful' : 'Failed'}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <div className="simulation-method-note">
            <AlertCircle size={17} />
            <p>
              Infection state and network connectivity are separate.
              This simulation models stochastic propagation; it does not
              automatically disinfect machines, isolate them, or calculate
              service downtime.
            </p>
          </div>
        </>
      )}
    </div>
  )
}

function SimulationStat({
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
    <div className="simulation-stat-card">
      <div className="simulation-stat-top">
        <span>{label}</span>
        <div className={`simulation-stat-icon ${tone}`}>
          {icon}
        </div>
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  )
}