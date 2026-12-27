
import { useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  BookOpen,
  Check,
  ChevronLeft,
  Copy,
  Cpu,
  Network,
  Plus,
  Save,
  Server,
  Shield,
  Trash2,
  X,
} from 'lucide-react'

import type {
  Scenario,
  Service,
  ServicePriority,
} from '../models'
import { useNetworkStore } from '../store/networkStore'
import { useScenarioStore } from '../store/scenarioStore'
import './ScenarioPage.css'

const priorities: ServicePriority[] = [
  'low',
  'medium',
  'high',
  'critical',
]

function createServiceId(): string {
  return `service-${crypto.randomUUID()}`
}

function createDependencyId(): string {
  return `dependency-${crypto.randomUUID()}`
}

export default function ScenarioPage({
  onNavigate,
}: {
  onNavigate: (page: 'Network') => void
}) {
  const network = useNetworkStore((state) => state.network)

  const scenarios = useScenarioStore((state) => state.scenarios)
  const createScenario = useScenarioStore((state) => state.createScenario)
  const deleteScenario = useScenarioStore((state) => state.deleteScenario)
  const duplicateScenario = useScenarioStore((state) => state.duplicateScenario)

  const [selectedId, setSelectedId] = useState<string | null>(null)

  const selectedScenario = scenarios.find(
    (scenario) => scenario.id === selectedId,
  ) ?? null

  function handleCreateScenario() {
    if (!network) return

    const id = createScenario(network)
    setSelectedId(id)
  }

  function handleDeleteScenario(id: string) {
    if (!window.confirm('Delete this scenario permanently?')) return

    deleteScenario(id)

    if (selectedId === id) {
      setSelectedId(null)
    }
  }

  function handleDuplicateScenario(id: string) {
    const newId = duplicateScenario(id)
    if (newId) setSelectedId(newId)
  }

  return (
    <div className="scenario-page">
      <div className="scenario-heading">
        <div>
          <div className="scenario-eyebrow">
            <BookOpen size={13} />
            INCIDENT CONFIGURATION
          </div>
          <h1>Scenario Designer</h1>
          <p>Define incident conditions, services and operational priorities.</p>
        </div>

        <button
          className="scenario-primary-button"
          onClick={handleCreateScenario}
          disabled={!network}
        >
          <Plus size={17} />
          New scenario
        </button>
      </div>

      {!network && scenarios.length === 0 && (
        <div className="scenario-empty-network">
          <div className="scenario-empty-icon"><Network size={25} /></div>
          <h2>No network available</h2>
          <p>
            Create a network before building your first scenario. Each scenario
            will receive its own independent copy of that network.
          </p>
          <button
            className="scenario-primary-button"
            onClick={() => onNavigate('Network')}
          >
            <Network size={16} />
            Open Network Designer
          </button>
        </div>
      )}

      <div className="scenario-layout">
        <aside className="scenario-library">
          <div className="scenario-library-heading">
            <div>
              <h2>Scenario library</h2>
              <span>{scenarios.length} saved scenarios</span>
            </div>
            <BookOpen size={18} />
          </div>

          {scenarios.length === 0 ? (
            <div className="scenario-library-empty">
              <p>No scenarios created yet.</p>
              {network && (
                <button onClick={handleCreateScenario}>
                  <Plus size={15} /> Create your first scenario
                </button>
              )}
            </div>
          ) : (
            <div className="scenario-list">
              {scenarios.map((scenario) => (
                <ScenarioListItem
                  key={scenario.id}
                  scenario={scenario}
                  active={selectedId === scenario.id}
                  onSelect={() => setSelectedId(scenario.id)}
                  onDuplicate={() => handleDuplicateScenario(scenario.id)}
                  onDelete={() => handleDeleteScenario(scenario.id)}
                />
              ))}
            </div>
          )}
        </aside>

        <main className="scenario-editor">
          {selectedScenario ? (
            <ScenarioEditor
              key={selectedScenario.id}
              scenario={selectedScenario}
            />
          ) : (
            <div className="scenario-editor-empty">
              <div className="scenario-empty-icon"><Shield size={27} /></div>
              <h2>Select a scenario</h2>
              <p>
                Choose a scenario from your library or create a new one to
                configure its network, services and incident settings.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

function ScenarioListItem({
  scenario,
  active,
  onSelect,
  onDuplicate,
  onDelete,
}: {
  scenario: Scenario
  active: boolean
  onSelect: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    <div className={`scenario-list-item ${active ? 'active' : ''}`}>
      <button className="scenario-list-select" onClick={onSelect}>
        <div className="scenario-list-icon"><Activity size={17} /></div>
        <div className="scenario-list-copy">
          <strong>{scenario.name || 'Untitled scenario'}</strong>
          <span>
            {scenario.network.machines.length} machines ·{' '}
            {scenario.services.length} services
          </span>
        </div>
      </button>

      <div className="scenario-list-actions">
        <button title="Duplicate scenario" onClick={onDuplicate}>
          <Copy size={14} />
        </button>
        <button title="Delete scenario" onClick={onDelete}>
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  )
}

function ScenarioEditor({ scenario }: { scenario: Scenario }) {
  const updateScenario = useScenarioStore((state) => state.updateScenario)
  const addService = useScenarioStore((state) => state.addService)
  const updateService = useScenarioStore((state) => state.updateService)
  const removeService = useScenarioStore((state) => state.removeService)
  const addDependency = useScenarioStore((state) => state.addDependency)
  const removeDependency = useScenarioStore((state) => state.removeDependency)

  const [activeTab, setActiveTab] = useState<
    'overview' | 'services' | 'incident'
  >('overview')

  const [dependencySource, setDependencySource] = useState('')
  const [dependencyTarget, setDependencyTarget] = useState('')

  const machineOptions = useMemo(
    () => scenario.network.machines,
    [scenario.network.machines],
  )

  const serviceOptions = useMemo(
    () => scenario.services,
    [scenario.services],
  )

  function handleAddService() {
    const firstMachine = machineOptions[0]
    if (!firstMachine) return

    const service: Service = {
      id: createServiceId(),
      name: 'New service',
      hostMachineId: firstMachine.id,
      dependencyIds: [],
      priority: 'medium',
      isOperational: true,
    }

    addService(scenario.id, service)
  }

  function handleAddDependency() {
    if (!dependencySource || !dependencyTarget) return
    if (dependencySource === dependencyTarget) return

    addDependency(scenario.id, {
      id: createDependencyId(),
      sourceServiceId: dependencySource,
      requiredServiceId: dependencyTarget,
      isEnabled: true,
      isMandatory: true,
    })

    setDependencySource('')
    setDependencyTarget('')
  }

  function togglePriorityService(serviceId: string) {
    const exists = scenario.priorityServiceIds.includes(serviceId)

    updateScenario(scenario.id, {
      priorityServiceIds: exists
        ? scenario.priorityServiceIds.filter((id) => id !== serviceId)
        : [...scenario.priorityServiceIds, serviceId],
    })
  }

  return (
    <div className="scenario-editor-content">
      <div className="scenario-editor-header">
        <div>
          <div className="scenario-editor-eyebrow">
            <ChevronLeft size={13} /> SCENARIO WORKSPACE
          </div>
          <h2>{scenario.name}</h2>
          <p>Configure your scenario before running an incident simulation.</p>
        </div>

        <div className="scenario-saved-indicator">
          <Check size={14} /> Automatically saved
        </div>
      </div>

      <div className="scenario-tabs">
        <button
          className={activeTab === 'overview' ? 'active' : ''}
          onClick={() => setActiveTab('overview')}
        >
          <BookOpen size={15} /> Overview
        </button>
        <button
          className={activeTab === 'services' ? 'active' : ''}
          onClick={() => setActiveTab('services')}
        >
          <Server size={15} /> Services
          <span>{scenario.services.length}</span>
        </button>
        <button
          className={activeTab === 'incident' ? 'active' : ''}
          onClick={() => setActiveTab('incident')}
        >
          <Activity size={15} /> Incident settings
        </button>
      </div>

      {activeTab === 'overview' && (
        <div className="scenario-tab-content">
          <section className="scenario-section">
            <div className="scenario-section-heading">
              <div>
                <h3>General information</h3>
                <p>Identify and describe this incident scenario.</p>
              </div>
              <BookOpen size={18} />
            </div>

            <label className="scenario-field">
              <span>Scenario name</span>
              <input
                value={scenario.name}
                onChange={(event) =>
                  updateScenario(scenario.id, { name: event.target.value })
                }
                placeholder="e.g. Corporate LAN ransomware incident"
              />
            </label>

            <label className="scenario-field">
              <span>Description</span>
              <textarea
                value={scenario.description}
                onChange={(event) =>
                  updateScenario(scenario.id, {
                    description: event.target.value,
                  })
                }
                placeholder="Describe the simulated environment and incident..."
                rows={4}
              />
            </label>
          </section>

          <section className="scenario-section">
            <div className="scenario-section-heading">
              <div>
                <h3>Network snapshot</h3>
                <p>This scenario uses its own copy of your network.</p>
              </div>
              <Network size={18} />
            </div>

            <div className="scenario-network-summary">
              <div>
                <Network size={19} />
                <strong>{scenario.network.name}</strong>
                <span>{scenario.network.topology} topology</span>
              </div>
              <div className="scenario-summary-numbers">
                <span><strong>{scenario.network.machines.length}</strong> machines</span>
                <span><strong>{scenario.network.connections.length}</strong> connections</span>
                <span><strong>{scenario.network.segments.length}</strong> segments</span>
              </div>
            </div>

            {scenario.network.machines.length === 0 && (
              <div className="scenario-warning">
                <AlertCircle size={16} />
                This network has no machines. Add machines before configuring
                an incident.
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'services' && (
        <div className="scenario-tab-content">
          <section className="scenario-section">
            <div className="scenario-section-heading">
              <div>
                <h3>Hosted services</h3>
                <p>Define the services operating on network machines.</p>
              </div>
              <button
                className="scenario-small-button"
                onClick={handleAddService}
                disabled={machineOptions.length === 0}
              >
                <Plus size={15} /> Add service
              </button>
            </div>

            {scenario.services.length === 0 ? (
              <div className="scenario-inline-empty">
                <Server size={22} />
                <strong>No services configured</strong>
                <span>Add services to model their operational dependencies.</span>
              </div>
            ) : (
              <div className="scenario-service-list">
                {scenario.services.map((service) => (
                  <div className="scenario-service-card" key={service.id}>
                    <div className="scenario-service-title">
                      <div className="scenario-service-icon">
                        <Server size={17} />
                      </div>
                      <input
                        aria-label="Service name"
                        value={service.name}
                        onChange={(event) =>
                          updateService(scenario.id, service.id, {
                            name: event.target.value,
                          })
                        }
                      />
                      <button
                        title="Remove service"
                        onClick={() => removeService(scenario.id, service.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    <div className="scenario-service-fields">
                      <label className="scenario-field">
                        <span>Host machine</span>
                        <select
                          value={service.hostMachineId}
                          onChange={(event) =>
                            updateService(scenario.id, service.id, {
                              hostMachineId: event.target.value,
                            })
                          }
                        >
                          {machineOptions.map((machine) => (
                            <option key={machine.id} value={machine.id}>
                              {machine.name} ({machine.type})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="scenario-field">
                        <span>Priority</span>
                        <select
                          value={service.priority}
                          onChange={(event) =>
                            updateService(scenario.id, service.id, {
                              priority: event.target.value as ServicePriority,
                            })
                          }
                        >
                          {priorities.map((priority) => (
                            <option key={priority} value={priority}>
                              {priority.charAt(0).toUpperCase() +
                                priority.slice(1)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="scenario-operational-toggle">
                      <input
                        type="checkbox"
                        checked={service.isOperational}
                        onChange={(event) =>
                          updateService(scenario.id, service.id, {
                            isOperational: event.target.checked,
                          })
                        }
                      />
                      Service is currently operational
                    </label>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="scenario-section">
            <div className="scenario-section-heading">
              <div>
                <h3>Service dependencies</h3>
                <p>
                  Define which services require other services to function.
                </p>
              </div>
              <Activity size={18} />
            </div>

            {serviceOptions.length < 2 ? (
              <div className="scenario-inline-empty">
                <Activity size={22} />
                <strong>More services required</strong>
                <span>Create at least two services to define a dependency.</span>
              </div>
            ) : (
              <div className="scenario-dependency-creator">
                <label className="scenario-field">
                  <span>Dependent service</span>
                  <select
                    value={dependencySource}
                    onChange={(event) =>
                      setDependencySource(event.target.value)
                    }
                  >
                    <option value="">Select service</option>
                    {serviceOptions.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="scenario-field">
                  <span>Required service</span>
                  <select
                    value={dependencyTarget}
                    onChange={(event) =>
                      setDependencyTarget(event.target.value)
                    }
                  >
                    <option value="">Select service</option>
                    {serviceOptions
                      .filter((service) => service.id !== dependencySource)
                      .map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                  </select>
                </label>

                <button
                  className="scenario-small-button"
                  onClick={handleAddDependency}
                  disabled={!dependencySource || !dependencyTarget}
                >
                  <Plus size={15} /> Add dependency
                </button>
              </div>
            )}

            {scenario.dependencies.length > 0 && (
              <div className="scenario-dependency-list">
                {scenario.dependencies.map((dependency) => {
                  const source = scenario.services.find(
                    (service) => service.id === dependency.sourceServiceId,
                  )
                  const target = scenario.services.find(
                    (service) => service.id === dependency.requiredServiceId,
                  )

                  return (
                    <div
                      className="scenario-dependency-item"
                      key={dependency.id}
                    >
                      <div>
                        <strong>{source?.name ?? 'Unknown service'}</strong>
                        <span>depends on</span>
                        <strong>{target?.name ?? 'Unknown service'}</strong>
                        <small>
                          {dependency.isMandatory ? 'Mandatory' : 'Optional'}
                          {' · '}
                          {dependency.isEnabled ? 'Enabled' : 'Disabled'}
                        </small>
                      </div>
                      <button
                        title="Remove dependency"
                        onClick={() =>
                          removeDependency(scenario.id, dependency.id)
                        }
                      >
                        <X size={15} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'incident' && (
        <div className="scenario-tab-content">
          <section className="scenario-section">
            <div className="scenario-section-heading">
              <div>
                <h3>Initial incident conditions</h3>
                <p>Define the starting point of the simulated incident.</p>
              </div>
              <Activity size={18} />
            </div>

            <label className="scenario-field">
              <span>Initially infected machine</span>
              <select
                value={scenario.initialInfectedMachineId}
                onChange={(event) =>
                  updateScenario(scenario.id, {
                    initialInfectedMachineId: event.target.value,
                  })
                }
                disabled={machineOptions.length === 0}
              >
                <option value="">Select machine</option>
                {machineOptions.map((machine) => (
                  <option key={machine.id} value={machine.id}>
                    {machine.name} ({machine.type})
                  </option>
                ))}
              </select>
            </label>

            {machineOptions.length === 0 && (
              <div className="scenario-warning">
                <AlertCircle size={16} />
                No machines are available for the initial infection.
              </div>
            )}
          </section>

          <section className="scenario-section">
            <div className="scenario-section-heading">
              <div>
                <h3>Priority services</h3>
                <p>
                  Select the services whose availability should receive
                  particular attention during analysis.
                </p>
              </div>
              <Shield size={18} />
            </div>

            {scenario.services.length === 0 ? (
              <div className="scenario-inline-empty">
                <Server size={22} />
                <strong>No services available</strong>
                <span>Add services in the Services tab first.</span>
              </div>
            ) : (
              <div className="scenario-priority-list">
                {scenario.services.map((service) => (
                  <label
                    className="scenario-priority-item"
                    key={service.id}
                  >
                    <input
                      type="checkbox"
                      checked={scenario.priorityServiceIds.includes(
                        service.id,
                      )}
                      onChange={() => togglePriorityService(service.id)}
                    />
                    <span>
                      <strong>{service.name}</strong>
                      <small>{service.priority} priority</small>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className="scenario-section">
            <div className="scenario-section-heading">
              <div>
                <h3>Simulation parameters</h3>
                <p>Control the duration and reproducibility of the incident.</p>
              </div>
              <Cpu size={18} />
            </div>

            <div className="scenario-service-fields">
              <label className="scenario-field">
                <span>Random seed</span>
                <input
                  type="number"
                  value={scenario.randomSeed}
                  onChange={(event) =>
                    updateScenario(scenario.id, {
                      randomSeed: Number(event.target.value),
                    })
                  }
                />
              </label>

              <label className="scenario-field">
                <span>Duration (steps)</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={scenario.simulationDuration}
                  onChange={(event) =>
                    updateScenario(scenario.id, {
                      simulationDuration: Math.max(
                        1,
                        Math.min(1000, Number(event.target.value) || 1),
                      ),
                    })
                  }
                />
              </label>
            </div>
          </section>
        </div>
      )}

      <div className="scenario-editor-footer">
        <span><Save size={14} /> Changes are saved automatically</span>
        <span>Scenario ID: {scenario.id.slice(0, 18)}</span>
      </div>
    </div>
  )
}
