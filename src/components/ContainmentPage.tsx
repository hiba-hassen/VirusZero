
import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Network,
  ShieldAlert,
  Unplug,
  Wifi,
} from 'lucide-react'
import { useNetworkStore } from '../store/networkStore'
import { analyzeNetworkCriticality } from '../engine/analysis'
import { generateRecommendations } from '../engine/containment/recommendationEngine'
import type {
  ContainmentRecommendation,
  DisruptionRiskLevel,
} from '../engine/containment/recommendationTypes'
import type { Machine, NetworkState } from '../models'
import {
  loadLatestReport,
  overlaySimulationInfectionState,
} from '../utils/latestReport'
import './ContainmentPage.css'

interface ContainmentEvent {
  id: string
  timestamp: string
  machineId: string
  machineName: string
  eventType: 'ISOLATED' | 'CONNECTION_RESTORED'
  previousState: NetworkState
  newState: NetworkState
  infectionState: Machine['infectionState']
  decision: string
}

const JOURNAL_KEY = 'viruszero-containment-journal'

function readJournal(): ContainmentEvent[] {
  try {
    const saved = localStorage.getItem(JOURNAL_KEY)
    if (!saved) return []
    const parsed: unknown = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed as ContainmentEvent[] : []
  } catch {
    return []
  }
}

function riskLabel(risk: DisruptionRiskLevel): string {
  return risk.charAt(0).toUpperCase() + risk.slice(1)
}

function recommendationLabel(recommendation: ContainmentRecommendation): string {
  switch (recommendation.recommendedAction) {
    case 'CONSIDER_IMMEDIATE_ISOLATION':
      return 'Isolation can be considered'
    case 'ISOLATE_WITH_REDUNDANCY_OR_STAGED_PLAN':
      return 'Plan isolation with continuity measures'
    case 'VERIFY_DEPENDENCIES_BEFORE_ISOLATION':
      return 'Verify dependencies before isolation'
  }
}

function MachineStateBadge({ machine }: { machine: Machine }) {
  return (
    <div className="containment-state-badges">
      <span className={`containment-badge infection-${machine.infectionState}`}>
        {machine.infectionState}
      </span>
      <span className={`containment-badge network-${machine.networkState}`}>
        {machine.networkState}
      </span>
    </div>
  )
}

function ContainmentPage() {
  const network = useNetworkStore((state) => state.network)
  const updateMachine = useNetworkStore((state) => state.updateMachine)

  const [journal, setJournal] = useState<ContainmentEvent[]>(readJournal)
  const [filter, setFilter] = useState<'all' | 'infected' | 'isolated'>('all')
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null)
  const [latestReport] = useState(loadLatestReport)

  const { machines, matchedReport } = useMemo(() => {
    if (!network) return { machines: [], matchedReport: null }
    return overlaySimulationInfectionState(
      network.machines,
      latestReport,
      network.id,
    )
  }, [network, latestReport])

  const networkCriticality = useMemo(() => {
    if (!network) return undefined
    try {
      return analyzeNetworkCriticality(network)
    } catch {
      return undefined
    }
  }, [network])

  const recommendations = useMemo(() => {
    if (!network) return []
    return generateRecommendations({
      machines,
      networkCriticality,
    }).containmentRecommendations
  }, [network, machines, networkCriticality])

  const recommendationByMachine = useMemo(
    () => new Map(recommendations.map((item) => [item.machineId, item])),
    [recommendations],
  )

  const infectedCount = machines.filter(
    (machine) => machine.infectionState === 'infected',
  ).length

  const isolatedCount = machines.filter(
    (machine) => machine.networkState === 'isolated',
  ).length

  const connectedCount = machines.filter(
    (machine) => machine.networkState === 'connected',
  ).length

  const visibleMachines = machines.filter((machine) => {
    if (filter === 'infected') return machine.infectionState === 'infected'
    if (filter === 'isolated') return machine.networkState === 'isolated'
    return true
  })

  function recordEvent(event: ContainmentEvent) {
    const next = [event, ...journal].slice(0, 100)
    setJournal(next)
    try {
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(next))
    } catch {
      // Keep the in-memory journal updated even if storage is unavailable.
    }
  }

  function changeNetworkState(machine: Machine) {
    const isCurrentlyIsolated = machine.networkState === 'isolated'
    const nextState: NetworkState = isCurrentlyIsolated
      ? 'connected'
      : 'isolated'

    const event: ContainmentEvent = {
      id: `${Date.now()}-${machine.id}`,
      timestamp: new Date().toISOString(),
      machineId: machine.id,
      machineName: machine.name,
      eventType: isCurrentlyIsolated ? 'CONNECTION_RESTORED' : 'ISOLATED',
      previousState: machine.networkState,
      newState: nextState,
      infectionState: machine.infectionState,
      decision: isCurrentlyIsolated
        ? 'User manually restored network connectivity.'
        : 'User manually isolated the machine from network communication.',
    }

    updateMachine(machine.id, { networkState: nextState })
    recordEvent(event)
  }

  if (!network) {
    return (
      <div className="containment-page">
        <div className="containment-heading">
          <div>
            <span className="containment-eyebrow">INCIDENT RESPONSE</span>
            <h1>Containment</h1>
            <p>Control network connectivity during a simulated incident.</p>
          </div>
        </div>
        <div className="containment-empty">
          <Network size={34} />
          <h2>No network configured</h2>
          <p>Create a network in the Network workspace before managing containment.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="containment-page">
      <div className="containment-heading">
        <div>
          <span className="containment-eyebrow">INCIDENT RESPONSE</span>
          <h1>Containment</h1>
          <p>
            Manage machine isolation, review operational risks, and preserve
            an auditable record of containment decisions.
          </p>
        </div>
        <div className="containment-network-name">
          <Network size={16} />
          {network.name}
        </div>
      </div>

      <section className="containment-stats">
        <div className="containment-stat">
          <span className="containment-stat-icon infected"><ShieldAlert size={19} /></span>
          <div><strong>{infectedCount}</strong><span>Infected machines</span></div>
        </div>
        <div className="containment-stat">
          <span className="containment-stat-icon isolated"><Unplug size={19} /></span>
          <div><strong>{isolatedCount}</strong><span>Isolated machines</span></div>
        </div>
        <div className="containment-stat">
          <span className="containment-stat-icon connected"><Wifi size={19} /></span>
          <div><strong>{connectedCount}</strong><span>Connected machines</span></div>
        </div>
        <div className="containment-stat">
          <span className="containment-stat-icon journal"><Clock3 size={19} /></span>
          <div><strong>{journal.length}</strong><span>Recorded decisions</span></div>
        </div>
      </section>

      <div className="containment-notice">
        <AlertTriangle size={18} />
        <p>
          <strong>Important:</strong> Isolation blocks a machine from participating
          in network propagation. It does not remove an infection. Restoring
          connectivity also does not disinfect a machine.
        </p>
      </div>

      {matchedReport ? (
        <div className="containment-healthy-note">
          <CheckCircle2 size={17} />
          Infection states reflect the latest simulation run for{' '}
          <strong>{matchedReport.scenario.name}</strong> (seed{' '}
          {matchedReport.result.seed},{' '}
          {matchedReport.result.completedSteps} steps). Network connectivity
          controls update your active network directly.
        </div>
      ) : (
        <div className="containment-healthy-note">
          <AlertTriangle size={17} />
          No saved simulation report matches the active network. Run a
          simulation on a scenario created from this network to load simulated
          infection states and containment recommendations.
        </div>
      )}

      <section className="containment-panel">
        <div className="containment-panel-header">
          <div>
            <h2>Network machines</h2>
            <p>Choose a machine to isolate or restore its connection.</p>
          </div>
          <div className="containment-filters">
            {(['all', 'infected', 'isolated'] as const).map((item) => (
              <button
                key={item}
                className={filter === item ? 'selected' : ''}
                onClick={() => setFilter(item)}
              >
                {item.charAt(0).toUpperCase() + item.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {visibleMachines.length === 0 ? (
          <div className="containment-no-results">No machines match this filter.</div>
        ) : (
          <div className="containment-machine-list">
            {visibleMachines.map((machine) => {
              const recommendation = recommendationByMachine.get(machine.id)
              const selected = selectedMachineId === machine.id

              return (
                <article
                  className={`containment-machine ${selected ? 'expanded' : ''}`}
                  key={machine.id}
                >
                  <button
                    className="containment-machine-main"
                    onClick={() => setSelectedMachineId(selected ? null : machine.id)}
                  >
                    <div className="containment-machine-symbol">
                      {machine.infectionState === 'infected'
                        ? <ShieldAlert size={20} />
                        : <Network size={20} />}
                    </div>
                    <div className="containment-machine-identity">
                      <strong>{machine.name}</strong>
                      <span>{machine.type} · {machine.role} · ID: {machine.id}</span>
                    </div>
                    <MachineStateBadge machine={machine} />
                    <span className="containment-expand">
                      {selected ? 'Close' : 'Details'}
                    </span>
                  </button>

                  {selected && (
                    <div className="containment-machine-details">
                      {recommendation ? (
                        <div className="containment-recommendation">
                          <div className="containment-recommendation-top">
                            <div>
                              <span className="containment-eyebrow">ENGINE RECOMMENDATION</span>
                              <h3>{recommendationLabel(recommendation)}</h3>
                            </div>
                            <span className={`risk-pill risk-${recommendation.disruptionRisk}`}>
                              {riskLabel(recommendation.disruptionRisk)} disruption risk
                            </span>
                          </div>
                          <ul>
                            {recommendation.explanations.map((explanation, index) => (
                              <li key={`${machine.id}-explanation-${index}`}>{explanation}</li>
                            ))}
                          </ul>
                          {recommendation.evidence.missingEvidence.length > 0 && (
                            <p className="containment-evidence-warning">
                              Some evidence is unavailable: {recommendation.evidence.missingEvidence.join(', ')}.
                              Verify operational dependencies before making a decision.
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="containment-healthy-note">
                          <CheckCircle2 size={17} />
                          No containment recommendation: this machine is not currently marked infected.
                        </div>
                      )}

                      <div className="containment-machine-actions">
                        <div>
                          <strong>Manual network control</strong>
                          <span>
                            {machine.networkState === 'isolated'
                              ? 'This machine is isolated from network communication.'
                              : 'This machine is currently connected to the network.'}
                          </span>
                        </div>
                        <button
                          className={machine.networkState === 'isolated'
                            ? 'containment-restore-button'
                            : 'containment-isolate-button'}
                          disabled={
                            machine.networkState !== 'isolated' &&
                            machine.networkState !== 'connected'
                          }
                          onClick={() => changeNetworkState(machine)}
                        >
                          {machine.networkState === 'isolated'
                            ? <><Wifi size={16} /> Restore connection</>
                            : <><Unplug size={16} /> Isolate machine</>}
                        </button>
                      </div>
                      {machine.networkState !== 'isolated' &&
                        machine.networkState !== 'connected' && (
                          <p className="containment-evidence-warning">
                            This machine is {machine.networkState}; its network state
                            cannot be changed using this control.
                          </p>
                        )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className="containment-panel containment-journal">
        <div className="containment-panel-header">
          <div>
            <h2>Containment event journal</h2>
            <p>Manual network-state changes recorded in this workspace.</p>
          </div>
          <span className="containment-journal-count">{journal.length} events</span>
        </div>

        {journal.length === 0 ? (
          <div className="containment-no-results">
            No containment decisions have been recorded yet.
          </div>
        ) : (
          <div className="containment-event-list">
            {journal.map((event) => (
              <div className="containment-event" key={event.id}>
                <div className={`containment-event-icon ${event.eventType === 'ISOLATED' ? 'event-isolated' : 'event-restored'}`}>
                  {event.eventType === 'ISOLATED'
                    ? <Unplug size={17} />
                    : <Wifi size={17} />}
                </div>
                <div className="containment-event-content">
                  <strong>
                    {event.machineName} — {event.eventType === 'ISOLATED'
                      ? 'Machine isolated'
                      : 'Connection restored'}
                  </strong>
                  <span>
                    Network state: {event.previousState} → {event.newState}
                    {' · '}Infection state: {event.infectionState}
                  </span>
                  <small>{event.decision}</small>
                </div>
                <time>{new Date(event.timestamp).toLocaleString()}</time>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

export default ContainmentPage
