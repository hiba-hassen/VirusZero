
import { useEffect, useMemo, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import type {
  Node,
  Edge,
  Connection as FlowConnection,
  NodeMouseHandler,
} from '@xyflow/react'

import {
  Activity,
  Cable,
  Cpu,
  Plus,
  RefreshCw,
  Server,
  Shield,
  Trash2,
  Wifi,
  X,
  Save,
  RotateCcw,
} from 'lucide-react'

import type {
  Machine,
  MachineRole,
  MachineType,
  Network,
  TopologyType,
} from '../models'

import { generateTopology, MIN_ENDPOINT_COUNTS } from '../engine/network'
import { useNetworkStore } from '../store/networkStore'
import './NetworkPage.css'

const topologyOptions: { value: TopologyType; label: string }[] = [
  { value: 'bus', label: 'Bus' },
  { value: 'star', label: 'Star' },
  { value: 'ring', label: 'Ring' },
  { value: 'mesh', label: 'Mesh' },
  { value: 'tree', label: 'Tree' },
  { value: 'hybrid', label: 'Hybrid' },
]

const machineTypes: MachineType[] = [
  'workstation',
  'server',
  'router',
  'switch',
  'firewall',
]

const machineRoles: MachineRole[] = [
  'employee',
  'administrator',
  'database',
  'authentication',
  'application',
  'network',
]

function createLayout(
  network: Network,
): Record<string, { x: number; y: number }> {
  const items = [...network.machines, ...network.segments]
  const positions: Record<string, { x: number; y: number }> = {}

  const centerX = 450
  const centerY = 300
  const radius = Math.max(180, items.length * 18)

  const centralMachine = network.machines.find(
    (machine) =>
      machine.type === 'switch' &&
      (machine.name.toLowerCase().includes('central') ||
        machine.name.toLowerCase().includes('root')),
  )

  if (network.topology === 'star' && centralMachine) {
    positions[centralMachine.id] = { x: centerX, y: centerY }

    const endpoints = items.filter(
      (item) => item.id !== centralMachine.id,
    )

    endpoints.forEach((item, index) => {
      const angle =
        (2 * Math.PI * index) / endpoints.length - Math.PI / 2

      positions[item.id] = {
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius,
      }
    })

    return positions
  }

  if (network.topology === 'bus' && network.segments.length > 0) {
    const segment = network.segments[0]
    positions[segment.id] = { x: centerX, y: centerY }

    network.machines.forEach((machine, index) => {
      const columns = Math.ceil(Math.sqrt(network.machines.length))

      positions[machine.id] = {
        x: 120 + (index % columns) * 250,
        y: 100 + Math.floor(index / columns) * 170,
      }
    })

    return positions
  }

  items.forEach((item, index) => {
    const angle =
      (2 * Math.PI * index) / items.length - Math.PI / 2

    positions[item.id] = {
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius,
    }
  })

  return positions
}

function getMachineIcon(type: MachineType) {
  switch (type) {
    case 'server':
      return <Server size={17} />
    case 'router':
    case 'switch':
      return <Cable size={17} />
    case 'firewall':
      return <Shield size={17} />
    default:
      return <Cpu size={17} />
  }
}

function createMachine(network: Network, number: number): Machine {
  const id = `${network.id}-manual-${Date.now()}`

  return {
    id,
    name: `Workstation ${number}`,
    type: 'workstation',
    role: 'employee',
    privilegeLevel: 'standard',
    infectionState: 'healthy',
    networkState: 'connected',
    vulnerabilityScore: 0.3,
    exposureLevel: 0.3,
    isAuthenticationProvider: false,
    accessScope: [],
    hostedServiceIds: [],
  }
}

export default function NetworkPage() {
  const network = useNetworkStore((state) => state.network)
  const positions = useNetworkStore((state) => state.positions)

  const setNetwork = useNetworkStore((state) => state.setNetwork)
  const updateMachine = useNetworkStore((state) => state.updateMachine)
  const addMachine = useNetworkStore((state) => state.addMachine)
  const removeMachine = useNetworkStore((state) => state.removeMachine)
  const addConnection = useNetworkStore((state) => state.addConnection)
  const updateConnection = useNetworkStore(
    (state) => state.updateConnection,
  )
  const removeConnection = useNetworkStore(
    (state) => state.removeConnection,
  )
  const setNodePosition = useNetworkStore(
    (state) => state.setNodePosition,
  )

  const [topology, setTopology] = useState<TopologyType>('star')
  const [endpointCount, setEndpointCount] = useState(6)
  const [networkName, setNetworkName] = useState('My LAN')
  const [seed, setSeed] = useState(42)

  const [selectedMachineId, setSelectedMachineId] =
    useState<string | null>(null)

  const selectedMachine =
    network?.machines.find(
      (machine) => machine.id === selectedMachineId,
    ) ?? null

  // Machine editing uses a local draft until Save Changes is clicked.
  const [draftMachine, setDraftMachine] = useState<Machine | null>(null)

  useEffect(() => {
    setDraftMachine(
      selectedMachine ? { ...selectedMachine } : null,
    )
  }, [selectedMachine])

  const hasUnsavedChanges =
    selectedMachine !== null &&
    draftMachine !== null &&
    JSON.stringify(selectedMachine) !== JSON.stringify(draftMachine)

  const nodes = useMemo<Node[]>(() => {
    if (!network) return []

    const layout = {
      ...createLayout(network),
      ...positions,
    }

    const machineNodes: Node[] = network.machines.map((machine) => ({
      id: machine.id,
      position: layout[machine.id] ?? { x: 100, y: 100 },
      draggable: true,
      data: {
        label: (
          <div className="network-node-content">
            <div className="network-node-icon">
              {getMachineIcon(machine.type)}
            </div>
            <strong>{machine.name}</strong>
            <span>{machine.type}</span>
          </div>
        ),
      },
      style: {
        width: 150,
        minHeight: 76,
        borderRadius: 10,
        border:
          machine.id === selectedMachineId
            ? '1px solid #38d6bd'
            : '1px solid #2d4051',
        background: '#172432',
        color: '#e7eef5',
        padding: 10,
        boxShadow:
          machine.id === selectedMachineId
            ? '0 0 0 3px rgba(56,214,189,0.12)'
            : '0 5px 18px rgba(0,0,0,0.18)',
      },
    }))

    const segmentNodes: Node[] = network.segments.map((segment) => ({
      id: segment.id,
      position: layout[segment.id] ?? { x: 100, y: 100 },
      draggable: false,
      data: {
        label: (
          <div className="network-segment-content">
            <Wifi size={17} />
            <strong>{segment.name}</strong>
            <span>{segment.type} segment</span>
          </div>
        ),
      },
      style: {
        width: 150,
        minHeight: 65,
        borderRadius: 10,
        border: '1px dashed #b58b52',
        background: '#30291f',
        color: '#f0d2a7',
        padding: 10,
      },
    }))

    return [...machineNodes, ...segmentNodes]
  }, [network, positions, selectedMachineId])

  const edges = useMemo<Edge[]>(() => {
    if (!network) return []

    return network.connections.map((connection) => ({
      id: connection.id,
      source: connection.sourceId,
      target: connection.targetId,
      animated: connection.allowsCommunication,
      label: connection.allowsCommunication ? '' : 'Restricted',
      style: {
        stroke: connection.allowsCommunication
          ? '#4d9f98'
          : '#d18b61',
        strokeWidth: 1.7,
        strokeDasharray: connection.allowsCommunication
          ? undefined
          : '5 4',
      },
      labelStyle: { fill: '#d18b61', fontSize: 10 },
    }))
  }, [network])

  const [flowNodes, setFlowNodes, onNodesChange] =
    useNodesState(nodes)

  const [flowEdges, setFlowEdges, onEdgesChange] =
    useEdgesState(edges)

  useEffect(() => {
    setFlowNodes(nodes)
  }, [nodes, setFlowNodes])

  useEffect(() => {
    setFlowEdges(edges)
  }, [edges, setFlowEdges])

  const onNodeClick: NodeMouseHandler = (_, node) => {
    const machineExists = network?.machines.some(
      (machine) => machine.id === node.id,
    )

    setSelectedMachineId(machineExists ? node.id : null)
  }

  function handleGenerate() {
    try {
      const generated = generateTopology({
        topology,
        endpointCount,
        networkName,
        seed,
      })

      setNetwork(generated)
      setSelectedMachineId(null)
      setDraftMachine(null)
    } catch (error) {
      window.alert(
        error instanceof Error
          ? error.message
          : 'Could not generate network.',
      )
    }
  }

  function handleAddMachine() {
    if (!network) return

    const machine = createMachine(
      network,
      network.machines.length + 1,
    )

    addMachine(machine)
    setSelectedMachineId(machine.id)
  }

  function handleConnect(connection: FlowConnection) {
    if (!network || !connection.source || !connection.target) return

    addConnection({
      id: `${network.id}-connection-${Date.now()}`,
      sourceId: connection.source,
      targetId: connection.target,
      type: 'ethernet',
      allowsCommunication: true,
    })
  }

  function handleNodeDragStop(_: unknown, node: Node) {
    setNodePosition(node.id, node.position)
  }

  function handleSaveSelected() {
    if (!selectedMachine || !draftMachine) return

    updateMachine(selectedMachine.id, draftMachine)
  }

  function handleCancelEditing() {
    if (!selectedMachine) return

    setDraftMachine({ ...selectedMachine })
  }

  function handleRemoveSelected() {
    if (!selectedMachine) return

    removeMachine(selectedMachine.id)
    setSelectedMachineId(null)
    setDraftMachine(null)
  }

  function updateDraft(changes: Partial<Machine>) {
    setDraftMachine((current) =>
      current ? { ...current, ...changes } : null,
    )
  }

  const minimum = MIN_ENDPOINT_COUNTS[topology]

  return (
    <div className="network-page">
      <div className="page-heading network-page-heading">
        <div>
          <div className="eyebrow">
            <Activity size={13} />
            NETWORK DESIGN WORKSPACE
          </div>
          <h1>Network designer</h1>
          <p className="page-subtitle">
            Build and inspect a fictional LAN topology.
          </p>
        </div>

        {network && (
          <div className="network-ready-label">
            <span />
            NETWORK CONFIGURED
          </div>
        )}
      </div>

      <section className="network-builder panel">
        <div className="network-builder-heading">
          <div>
            <h2>Topology generator</h2>
            <p>Start with a template, then customize your network.</p>
          </div>

          <button
            className="network-secondary-button"
            onClick={handleGenerate}
          >
            <RefreshCw size={15} />
            Generate network
          </button>
        </div>

        <div className="network-generator-controls">
          <label>
            Network name
            <input
              value={networkName}
              onChange={(event) => setNetworkName(event.target.value)}
              placeholder="My LAN"
            />
          </label>

          <label>
            Topology
            <select
              value={topology}
              onChange={(event) => {
                const nextTopology = event.target.value as TopologyType
                setTopology(nextTopology)
                setEndpointCount((current) =>
                  Math.max(current, MIN_ENDPOINT_COUNTS[nextTopology]),
                )
              }}
            >
              {topologyOptions.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Endpoint machines
            <input
              type="number"
              min={minimum}
              max={40}
              value={endpointCount}
              onChange={(event) =>
                setEndpointCount(
                  Math.max(
                    minimum,
                    Math.min(40, Number(event.target.value)),
                  ),
                )
              }
            />
          </label>

          <label>
            Random seed
            <input
              type="number"
              value={seed}
              onChange={(event) => setSeed(Number(event.target.value))}
            />
          </label>
        </div>

        <div className="network-generator-note">
          <Shield size={14} />
          Minimum {minimum} endpoints for {topology} topology. The same seed
          produces the same generated network.
        </div>
      </section>

      {network ? (
        <>
          <div className="network-summary">
            <div>
              <span>NETWORK</span>
              <strong>{network.name}</strong>
            </div>
            <div>
              <span>TOPOLOGY</span>
              <strong>{network.topology.toUpperCase()}</strong>
            </div>
            <div>
              <span>MACHINES</span>
              <strong>{network.machines.length}</strong>
            </div>
            <div>
              <span>SEGMENTS</span>
              <strong>{network.segments.length}</strong>
            </div>
            <div>
              <span>CONNECTIONS</span>
              <strong>{network.connections.length}</strong>
            </div>
          </div>

          <div className="network-workspace">
            <section className="network-canvas panel">
              <div className="network-canvas-toolbar">
                <div>
                  <h2>Topology canvas</h2>
                  <p>
                    Drag machines to arrange them. Connect nodes by dragging
                    between handles.
                  </p>
                </div>

                <button
                  className="network-add-button"
                  onClick={handleAddMachine}
                >
                  <Plus size={15} />
                  Add machine
                </button>
              </div>

              <div className="network-flow">
                <ReactFlow
                  nodes={flowNodes}
                  edges={flowEdges}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={handleConnect}
                  onNodeClick={onNodeClick}
                  onNodeDragStop={handleNodeDragStop}
                  nodesDraggable
                  nodesConnectable
                  elementsSelectable
                  fitView
                  fitViewOptions={{ padding: 0.2 }}
                  minZoom={0.2}
                  maxZoom={1.5}
                  deleteKeyCode={null}
                >
                  <Background color="#26394a" gap={22} size={1} />
                  <Controls />

                  <MiniMap
                    nodeColor={(node) =>
                      network.segments.some(
                        (segment) => segment.id === node.id,
                      )
                        ? '#b58b52'
                        : '#38a99a'
                    }
                    maskColor="rgba(7, 13, 20, 0.72)"
                  />
                </ReactFlow>
              </div>

              <div className="network-canvas-footer">
                <span><i className="legend-machine" /> Machine</span>
                <span><i className="legend-segment" /> Network segment</span>
                <span><i className="legend-connection" /> Communication allowed</span>
                <span><i className="legend-restricted" /> Restricted connection</span>
              </div>
            </section>

            <aside className="network-inspector panel">
              {selectedMachine && draftMachine ? (
                <>
                  <div className="inspector-heading">
                    <div>
                      <span className="inspector-eyebrow">
                        MACHINE DETAILS
                      </span>
                      <h2>{draftMachine.name}</h2>
                    </div>

                    <button
                      className="network-icon-button"
                      onClick={() => {
                        setSelectedMachineId(null)
                        setDraftMachine(null)
                      }}
                      aria-label="Close inspector"
                    >
                      <X size={17} />
                    </button>
                  </div>

                  <div className="inspector-fields">
                    <label>
                      Machine name
                      <input
                        value={draftMachine.name}
                        onChange={(event) =>
                          updateDraft({ name: event.target.value })
                        }
                      />
                    </label>

                    <label>
                      Machine type
                      <select
                        value={draftMachine.type}
                        onChange={(event) =>
                          updateDraft({
                            type: event.target.value as MachineType,
                          })
                        }
                      >
                        {machineTypes.map((type) => (
                          <option value={type} key={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Role
                      <select
                        value={draftMachine.role}
                        onChange={(event) =>
                          updateDraft({
                            role: event.target.value as MachineRole,
                          })
                        }
                      >
                        {machineRoles.map((role) => (
                          <option value={role} key={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Privilege level
                      <select
                        value={draftMachine.privilegeLevel}
                        onChange={(event) =>
                          updateDraft({
                            privilegeLevel: event.target.value as Machine['privilegeLevel'],
                          })
                        }
                      >
                        <option value="standard">Standard</option>
                        <option value="elevated">Elevated</option>
                        <option value="admin">Admin</option>
                      </select>
                    </label>

                    <label>
                      Vulnerability score
                      <div className="range-field">
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={draftMachine.vulnerabilityScore}
                          onChange={(event) =>
                            updateDraft({
                              vulnerabilityScore: Number(event.target.value),
                            })
                          }
                        />
                        <strong>
                          {draftMachine.vulnerabilityScore.toFixed(2)}
                        </strong>
                      </div>
                    </label>

                    <label>
                      Exposure level
                      <div className="range-field">
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={draftMachine.exposureLevel}
                          onChange={(event) =>
                            updateDraft({
                              exposureLevel: Number(event.target.value),
                            })
                          }
                        />
                        <strong>
                          {draftMachine.exposureLevel.toFixed(2)}
                        </strong>
                      </div>
                    </label>

                    <label className="network-toggle">
                      <span>Authentication provider</span>
                      <input
                        type="checkbox"
                        checked={draftMachine.isAuthenticationProvider}
                        onChange={(event) =>
                          updateDraft({
                            isAuthenticationProvider: event.target.checked,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="machine-state-row">
                    <span>Infection state</span>
                    <strong>{draftMachine.infectionState}</strong>
                  </div>

                  <div className="machine-state-row">
                    <span>Network state</span>
                    <strong>{draftMachine.networkState}</strong>
                  </div>

                  <div className="machine-action-buttons">
                    <button
                      className="network-secondary-button"
                      onClick={handleSaveSelected}
                      disabled={!hasUnsavedChanges}
                    >
                      <Save size={14} />
                      Save Changes
                    </button>

                    <button
                      className="network-cancel-button"
                      onClick={handleCancelEditing}
                      disabled={!hasUnsavedChanges}
                    >
                      <RotateCcw size={14} />
                      Cancel
                    </button>
                  </div>

                  <button
                    className="network-danger-button"
                    onClick={handleRemoveSelected}
                  >
                    <Trash2 size={15} />
                    Remove machine
                  </button>
                </>
              ) : (
                <>
                  <div className="inspector-empty-icon">
                    <Cpu size={25} />
                  </div>

                  <h2>Network inspector</h2>

                  <p>
                    Select a machine in the topology canvas to inspect and edit
                    its properties.
                  </p>

                  <div className="connection-list">
                    <div className="connection-list-heading">
                      <h3>Connections</h3>
                      <span>{network.connections.length}</span>
                    </div>

                    {network.connections.map((connection) => {
                      const source =
                        network.machines.find(
                          (machine) => machine.id === connection.sourceId,
                        )?.name ??
                        network.segments.find(
                          (segment) => segment.id === connection.sourceId,
                        )?.name ??
                        connection.sourceId

                      const target =
                        network.machines.find(
                          (machine) => machine.id === connection.targetId,
                        )?.name ??
                        network.segments.find(
                          (segment) => segment.id === connection.targetId,
                        )?.name ??
                        connection.targetId

                      return (
                        <div
                          className="connection-item"
                          key={connection.id}
                        >
                          <div className="connection-item-copy">
                            <strong>{source}</strong>
                            <span>to {target}</span>
                            <small>
                              {connection.allowsCommunication
                                ? 'Communication allowed'
                                : 'Restricted'}
                            </small>
                          </div>

                          <div className="connection-item-actions">
                            <button
                              className={`connection-toggle ${
                                connection.allowsCommunication ? 'enabled' : ''
                              }`}
                              title="Toggle communication"
                              onClick={() =>
                                updateConnection(connection.id, {
                                  allowsCommunication:
                                    !connection.allowsCommunication,
                                })
                              }
                            >
                              <Wifi size={14} />
                            </button>

                            <button
                              className="network-icon-button"
                              title="Remove connection"
                              onClick={() =>
                                removeConnection(connection.id)
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </aside>
          </div>
        </>
      ) : (
        <div className="network-empty panel">
          <div className="network-empty-icon">
            <Cable size={30} />
          </div>

          <h2>Your network workspace is empty</h2>

          <p>
            Choose a topology and generate your first LAN. You can then inspect
            machines, modify their properties, and create connections.
          </p>

          <button
            className="primary-button"
            onClick={handleGenerate}
          >
            <Plus size={16} />
            Generate my first network
          </button>
        </div>
      )}
    </div>
  )
}
