
import { useState } from 'react'
import SimulationPage from './components/SimulationPage'
import ContainmentPage from './components/ContainmentPage'
import ReportsPage from './components/ReportsPage'
import ExperimentsPage from './components/ExperimentsPage'
import SettingsPage from './components/SettingsPage'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Command,
  Cpu,
  FileBarChart,
  LayoutDashboard,
  LockKeyhole,
  Network,
  Play,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react'
import './App.css'
import NetworkPage from './components/NetworkPage'
import ScenarioPage from './components/ScenarioPage'

type Page =
  | 'Overview'
  | 'Network'
  | 'Scenarios'
  | 'Simulation'
  | 'Containment'
  | 'Experiments'
  | 'Reports'
  | 'Settings'

const validPages: Page[] = [
  'Overview',
  'Network',
  'Scenarios',
  'Simulation',
  'Containment',
  'Experiments',
  'Reports',
  'Settings',
]

const navigation = [
  {
    label: 'WORKSPACE',
    items: [
      { name: 'Overview', icon: LayoutDashboard },
      { name: 'Network', icon: Network },
      { name: 'Scenarios', icon: BookOpen },
    ],
  },
  {
    label: 'ANALYSIS',
    items: [
      { name: 'Simulation', icon: Activity },
      { name: 'Containment', icon: ShieldAlert },
      { name: 'Experiments', icon: SlidersHorizontal },
      { name: 'Reports', icon: FileBarChart },
    ],
  },
]

const activityItems = [
  {
    icon: ShieldCheck,
    color: 'green',
    title: 'Network analysis completed',
    description: 'Baseline network topology analyzed',
    time: 'Today, 10:42',
  },
  {
    icon: Network,
    color: 'blue',
    title: 'New scenario workspace',
    description: 'A scenario is ready for configuration',
    time: 'Today, 09:18',
  },
  {
    icon: CheckCircle2,
    color: 'green',
    title: 'Engine validation passed',
    description: '168 automated tests passed',
    time: 'Today, 08:56',
  },
]

function getInitialPage(): Page {
  const rememberLastPage =
    localStorage.getItem('viruszero-remember-last-page') !== 'false'

  const savedPage = rememberLastPage
    ? localStorage.getItem('viruszero-active-page')
    : null

  const startupPage = localStorage.getItem('viruszero-startup-page')

  if (savedPage && validPages.includes(savedPage as Page)) {
    return savedPage as Page
  }

  if (startupPage && validPages.includes(startupPage as Page)) {
    return startupPage as Page
  }

  return 'Overview'
}

function App() {
  const [activePage, setActivePage] = useState<Page>(getInitialPage)

  const [searchOpen, setSearchOpen] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)

  function navigate(page: Page) {
    setActivePage(page)

    const rememberLastPage =
      localStorage.getItem('viruszero-remember-last-page') !== 'false'

    if (rememberLastPage) {
      localStorage.setItem('viruszero-active-page', page)
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Shield size={22} strokeWidth={2.2} />
          </div>

          <div className="brand-text">
            <span className="brand-name">
              VIRUS<span>ZERO</span>
            </span>
            <span className="brand-caption">
              NETWORK RESILIENCE LAB
            </span>
          </div>
        </div>

        <div className="workspace-select">
          <div className="workspace-icon">
            <Command size={17} />
          </div>

          <div className="workspace-info">
            <span>Workspace</span>
            <strong>Default workspace</strong>
          </div>

          <ChevronDown size={15} />
        </div>

        <nav className="sidebar-navigation">
          {navigation.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-label">{group.label}</span>

              {group.items.map((item) => {
                const Icon = item.icon
                const active = activePage === item.name

                return (
                  <button
                    key={item.name}
                    className={`nav-item ${active ? 'active' : ''}`}
                    onClick={() => navigate(item.name as Page)}
                  >
                    <Icon size={18} />
                    <span>{item.name}</span>

                    {item.name === 'Simulation' && (
                      <span className="nav-dot" />
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <div className="status-indicator" />

            <div>
              <strong>Engine ready</strong>
              <span>Local simulation environment</span>
            </div>
          </div>

          <button
            className={`nav-item ${
              activePage === 'Settings' ? 'active' : ''
            }`}
            onClick={() => navigate('Settings')}
          >
            <Settings size={18} />
            <span>Settings</span>
          </button>

          <div className="sidebar-footer">
            <div className="avatar">VZ</div>

            <div className="profile-info">
              <strong>Research workspace</strong>
              <span>Local environment</span>
            </div>

            <button className="icon-button" aria-label="Help">
              <CircleHelp size={17} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{activePage}</strong>
          </div>

          <div className="topbar-actions">
            <button
              className="search-trigger"
              onClick={() => setSearchOpen(!searchOpen)}
            >
              <Search size={16} />
              <span>Search anything...</span>
              <kbd>⌘ K</kbd>
            </button>

            <button
              className="icon-button notification-button"
              aria-label="Notifications"
              onClick={() => setShowNotifications(!showNotifications)}
            >
              <Bell size={18} />
              <span className="notification-dot" />
            </button>

            <div className="topbar-divider" />
            <div className="user-avatar">HZ</div>
          </div>
        </header>

        {searchOpen && (
          <div className="search-panel">
            <div className="search-panel-input">
              <Search size={17} />

              <input autoFocus placeholder="Search pages..." />

              <button
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
              >
                <X size={17} />
              </button>
            </div>

            {navigation.flatMap((group) => group.items).map((item) => (
              <button
                className="search-result"
                key={item.name}
                onClick={() => {
                  navigate(item.name as Page)
                  setSearchOpen(false)
                }}
              >
                <item.icon size={17} />
                {item.name}
                <ChevronRight size={15} />
              </button>
            ))}

            <button
              className="search-result"
              onClick={() => {
                navigate('Settings')
                setSearchOpen(false)
              }}
            >
              <Settings size={17} />
              Settings
              <ChevronRight size={15} />
            </button>
          </div>
        )}

        {showNotifications && (
          <div className="notification-panel">
            <div className="panel-heading">
              <strong>Notifications</strong>

              <button
                onClick={() => setShowNotifications(false)}
                aria-label="Close"
              >
                <X size={17} />
              </button>
            </div>

            <p>You're all caught up.</p>
          </div>
        )}

        <div className="page-content">
          {activePage === 'Overview' ? (
            <OverviewPage onNavigate={navigate} />
          ) : activePage === 'Network' ? (
            <NetworkPage />
          ) : activePage === 'Scenarios' ? (
            <ScenarioPage onNavigate={navigate} />
          ) : activePage === 'Simulation' ? (
            <SimulationPage />
          ) : activePage === 'Containment' ? (
            <ContainmentPage />
          ) : activePage === 'Experiments' ? (
            <ExperimentsPage />
          ) : activePage === 'Reports' ? (
            <ReportsPage onNavigate={navigate} />
          ) : activePage === 'Settings' ? (
            <SettingsPage />
          ) : (
            <PlaceholderPage
              page={activePage}
              onNavigate={navigate}
            />
          )}
        </div>
      </main>
    </div>
  )
}

function OverviewPage({
  onNavigate,
}: {
  onNavigate: (page: Page) => void
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <Sparkles size={13} />
            YOUR CONTROL CENTER
          </div>

          <h1>Overview</h1>

          <p className="page-subtitle">
            Understand your network. Explore vulnerabilities. Test resilience.
          </p>
        </div>

        <button
          className="primary-button"
          onClick={() => onNavigate('Scenarios')}
        >
          <Plus size={17} />
          New scenario
        </button>
      </div>

      <section className="welcome-banner">
        <div className="welcome-content">
          <div className="welcome-tag">
            <span className="welcome-tag-dot" />
            SIMULATION ENVIRONMENT
          </div>

          <h2>Build. Analyze. Protect.</h2>

          <p>
            Explore network structures, model security risks, and evaluate
            defensive strategies in a controlled simulation environment.
          </p>

          <button
            className="welcome-button"
            onClick={() => onNavigate('Network')}
          >
            Explore your network
            <ArrowUpRight size={16} />
          </button>
        </div>

        <div className="welcome-visual">
          <div className="visual-ring ring-one" />
          <div className="visual-ring ring-two" />
          <div className="visual-ring ring-three" />

          <div className="visual-core">
            <Shield size={38} />
          </div>

          <div className="visual-node node-one">
            <Cpu size={17} />
          </div>

          <div className="visual-node node-two">
            <Wifi size={17} />
          </div>

          <div className="visual-node node-three">
            <LockKeyhole size={16} />
          </div>

          <div className="visual-node node-four">
            <Network size={17} />
          </div>

          <div className="visual-line line-one" />
          <div className="visual-line line-two" />
          <div className="visual-line line-three" />
          <div className="visual-line line-four" />
        </div>
      </section>

      <div className="section-heading">
        <div>
          <h2>Workspace summary</h2>
          <p>Your current environment at a glance</p>
        </div>

        <span className="period-label">
          <Clock3 size={14} />
          Current workspace
        </span>
      </div>

      <section className="stats-grid">
        <StatCard
          icon={<Network size={19} />}
          label="Network assets"
          value="—"
          note="No network configured"
          tone="blue"
        />

        <StatCard
          icon={<Activity size={19} />}
          label="Simulations"
          value="0"
          note="No runs completed"
          tone="purple"
        />

        <StatCard
          icon={<ShieldAlert size={19} />}
          label="Security findings"
          value="—"
          note="Awaiting analysis"
          tone="orange"
        />

        <StatCard
          icon={<CheckCircle2 size={19} />}
          label="Engine status"
          value="Ready"
          note="All 168 tests passed"
          tone="green"
        />
      </section>

      <div className="dashboard-grid">
        <section className="panel quick-start-panel">
          <div className="panel-title-row">
            <div>
              <h2>Quick start</h2>
              <p>Choose where you want to begin</p>
            </div>

            <Sparkles size={18} className="muted-icon" />
          </div>

          <div className="quick-start-list">
            <QuickStartItem
              number="01"
              icon={<Network size={19} />}
              title="Design a network"
              description="Create a LAN using topology templates."
              onClick={() => onNavigate('Network')}
            />

            <QuickStartItem
              number="02"
              icon={<BookOpen size={19} />}
              title="Configure a scenario"
              description="Define machines, services and security properties."
              onClick={() => onNavigate('Scenarios')}
            />

            <QuickStartItem
              number="03"
              icon={<Play size={19} />}
              title="Run a simulation"
              description="Observe propagation and network impact."
              onClick={() => onNavigate('Simulation')}
            />

            <QuickStartItem
              number="04"
              icon={<SlidersHorizontal size={19} />}
              title="Compare strategies"
              description="Evaluate defensive interventions through experiments."
              onClick={() => onNavigate('Experiments')}
            />
          </div>
        </section>

        <section className="panel activity-panel">
          <div className="panel-title-row">
            <div>
              <h2>Recent activity</h2>
              <p>Latest workspace events</p>
            </div>

            <button className="text-button">
              View all <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="activity-list">
            {activityItems.map((item, index) => {
              const Icon = item.icon

              return (
                <div className="activity-item" key={item.title}>
                  <div className={`activity-icon ${item.color}`}>
                    <Icon size={17} />
                  </div>

                  <div className="activity-copy">
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                    <small>{item.time}</small>
                  </div>

                  {index === 0 && (
                    <span className="activity-new">NEW</span>
                  )}
                </div>
              )
            })}
          </div>

          <div className="activity-footer">
            <div className="activity-footer-icon">
              <ShieldCheck size={16} />
            </div>

            <span>Simulation engine validated</span>

            <CheckCircle2 size={15} className="success-icon" />
          </div>
        </section>
      </div>

      <section className="bottom-info">
        <div className="bottom-info-icon">
          <AlertTriangle size={17} />
        </div>

        <div>
          <strong>Simulation data is not connected yet</strong>

          <p>
            This dashboard currently displays workspace status. Live metrics
            will appear once you create a network and run your first simulation.
          </p>
        </div>

        <button onClick={() => onNavigate('Network')}>
          Get started <ChevronRight size={15} />
        </button>
      </section>

      <footer className="page-footer">
        <span>
          VIRUSZERO{' '}
          <span className="footer-separator">/</span>{' '}
          NETWORK RESILIENCE LAB
        </span>

        <span>Local environment · Version 0.1.0</span>
      </footer>
    </>
  )
}

function StatCard({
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
    <div className="stat-card">
      <div className="stat-card-top">
        <span>{label}</span>
        <div className={`stat-icon ${tone}`}>{icon}</div>
      </div>

      <div className="stat-value">{value}</div>
      <div className="stat-note">{note}</div>
    </div>
  )
}

function QuickStartItem({
  number,
  icon,
  title,
  description,
  onClick,
}: {
  number: string
  icon: React.ReactNode
  title: string
  description: string
  onClick: () => void
}) {
  return (
    <button className="quick-start-item" onClick={onClick}>
      <span className="quick-number">{number}</span>
      <span className="quick-icon">{icon}</span>

      <span className="quick-copy">
        <strong>{title}</strong>
        <span>{description}</span>
      </span>

      <ChevronRight size={17} className="quick-arrow" />
    </button>
  )
}

function PlaceholderPage({
  page,
  onNavigate,
}: {
  page: Page
  onNavigate: (page: Page) => void
}) {
  const pageInfo: Record<
    Page,
    { icon: typeof Network; title: string; description: string }
  > = {
    Overview: {
      icon: LayoutDashboard,
      title: 'Overview',
      description: 'Your workspace dashboard.',
    },
    Network: {
      icon: Network,
      title: 'Network workspace',
      description: 'Design and inspect your local area network topology.',
    },
    Scenarios: {
      icon: BookOpen,
      title: 'Scenario library',
      description: 'Configure the environment and conditions for your simulations.',
    },
    Simulation: {
      icon: Activity,
      title: 'Incident simulation',
      description: 'Run and observe deterministic incident simulations.',
    },
    Containment: {
      icon: ShieldAlert,
      title: 'Containment',
      description: 'Manage isolation decisions and operational disruption during incidents.',
    },
    Experiments: {
      icon: SlidersHorizontal,
      title: 'Comparative experiments',
      description: 'Compare defensive strategies under equivalent conditions.',
    },
    Reports: {
      icon: FileBarChart,
      title: 'Analysis reports',
      description: 'Review infection, connectivity, security and service impact.',
    },
    Settings: {
      icon: Settings,
      title: 'Settings',
      description: 'Configure your application preferences.',
    },
  }

  const info = pageInfo[page]
  const Icon = info.icon

  return (
    <div className="placeholder-page">
      <div className="eyebrow">
        <Command size={13} /> WORKSPACE MODULE
      </div>

      <div className="placeholder-icon">
        <Icon size={30} />
      </div>

      <h1>{info.title}</h1>
      <p>{info.description}</p>

      <div className="coming-soon">
        <div className="coming-soon-indicator" />
        MODULE UNDER DEVELOPMENT
      </div>

      <p className="placeholder-detail">
        This module will be implemented and connected to the Virus Zéro
        simulation engine in the next development milestones.
      </p>

      <button
        className="primary-button"
        onClick={() => onNavigate('Overview')}
      >
        Return to overview <ArrowDownRight size={16} />
      </button>
    </div>
  )
}

export default App
