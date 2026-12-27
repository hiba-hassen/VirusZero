
import { useEffect, useState } from 'react'
import {
  Check,
  RotateCcw,
  Settings,
  Monitor,
  House,
  Info,
} from 'lucide-react'
import './SettingsPage.css'

type StartupPage =
  | 'Overview'
  | 'Network'
  | 'Scenarios'
  | 'Simulation'
  | 'Containment'
  | 'Experiments'
  | 'Reports'

const startupPages: {
  value: StartupPage
  label: string
  description: string
}[] = [
  {
    value: 'Overview',
    label: 'Overview',
    description: 'Open the workspace dashboard.',
  },
  {
    value: 'Network',
    label: 'Network',
    description: 'Open the network editor.',
  },
  {
    value: 'Scenarios',
    label: 'Scenarios',
    description: 'Open the scenario workspace.',
  },
  {
    value: 'Simulation',
    label: 'Simulation',
    description: 'Open the incident simulation page.',
  },
  {
    value: 'Containment',
    label: 'Containment',
    description: 'Open containment controls.',
  },
  {
    value: 'Experiments',
    label: 'Experiments',
    description: 'Open comparative experiments.',
  },
  {
    value: 'Reports',
    label: 'Reports',
    description: 'Open analysis reports.',
  },
]

const defaultStartupPage: StartupPage = 'Overview'

function readStartupPage(): StartupPage {
  const saved = localStorage.getItem('viruszero-startup-page')

  return startupPages.some((page) => page.value === saved)
    ? (saved as StartupPage)
    : defaultStartupPage
}

function readRememberPreference(): boolean {
  return localStorage.getItem('viruszero-remember-last-page') !== 'false'
}

function SettingsPage() {
  const [startupPage, setStartupPage] =
    useState<StartupPage>(readStartupPage)

  const [rememberLastPage, setRememberLastPage] =
    useState<boolean>(readRememberPreference)

  const [saved, setSaved] = useState(false)

  useEffect(() => {
    localStorage.setItem('viruszero-startup-page', startupPage)
    localStorage.setItem(
      'viruszero-remember-last-page',
      String(rememberLastPage),
    )

    setSaved(true)

    const timeout = window.setTimeout(() => {
      setSaved(false)
    }, 1800)

    return () => window.clearTimeout(timeout)
  }, [startupPage, rememberLastPage])

  function restoreDefaults() {
    setStartupPage(defaultStartupPage)
    setRememberLastPage(true)
    localStorage.removeItem('viruszero-active-page')
  }

  const selectedPage = startupPages.find(
    (page) => page.value === startupPage,
  )

  return (
    <div className="settings-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <Settings size={13} />
            WORKSPACE CONFIGURATION
          </div>
          <h1>Settings</h1>
          <p className="page-subtitle">
            Manage your Virus Zéro workspace preferences.
          </p>
        </div>

        <div className="settings-save-status">
          <span className="settings-save-indicator" />
          {saved ? 'Changes saved' : 'Preferences saved locally'}
        </div>
      </div>

      <div className="settings-layout">
        <aside className="settings-sidebar">
          <div className="settings-sidebar-heading">
            SETTINGS
          </div>

          <a className="settings-nav-link active" href="#general">
            <Monitor size={16} />
            General
          </a>

          <a className="settings-nav-link" href="#startup">
            <House size={16} />
            Startup
          </a>

          <a className="settings-nav-link" href="#storage">
            <Info size={16} />
            Storage & information
          </a>
        </aside>

        <div className="settings-content">
          <section className="settings-section" id="general">
            <div className="settings-section-heading">
              <div className="settings-section-icon">
                <Monitor size={18} />
              </div>
              <div>
                <h2>General preferences</h2>
                <p>Basic application behavior and preferences.</p>
              </div>
            </div>

            <div className="settings-option">
              <div className="settings-option-copy">
                <strong>Remember last visited page</strong>
                <p>
                  Return to the page you were using when you reopen
                  Virus Zéro.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={rememberLastPage}
                className={`settings-switch ${
                  rememberLastPage ? 'enabled' : ''
                }`}
                onClick={() =>
                  setRememberLastPage((current) => !current)
                }
              >
                <span />
              </button>
            </div>

            <div className="settings-option">
              <div className="settings-option-copy">
                <strong>Interface theme</strong>
                <p>
                  Virus Zéro currently uses its dark navy and teal
                  interface.
                </p>
              </div>

              <span className="settings-static-value">
                <Monitor size={14} />
                Dark
              </span>
            </div>
          </section>

          <section className="settings-section" id="startup">
            <div className="settings-section-heading">
              <div className="settings-section-icon">
                <House size={18} />
              </div>
              <div>
                <h2>Startup page</h2>
                <p>
                  Choose which workspace page opens when the application
                  starts.
                </p>
              </div>
            </div>

            <div className="settings-startup-list">
              {startupPages.map((page) => {
                const selected = startupPage === page.value

                return (
                  <button
                    type="button"
                    key={page.value}
                    className={`settings-startup-option ${
                      selected ? 'selected' : ''
                    }`}
                    onClick={() => setStartupPage(page.value)}
                  >
                    <span className="settings-radio">
                      {selected && <span />}
                    </span>

                    <span className="settings-startup-copy">
                      <strong>{page.label}</strong>
                      <small>{page.description}</small>
                    </span>

                    {selected && (
                      <Check
                        size={16}
                        className="settings-selected-icon"
                      />
                    )}
                  </button>
                )
              })}
            </div>

            <div className="settings-current-selection">
              Your startup page is currently{' '}
              <strong>{selectedPage?.label ?? 'Overview'}</strong>.
              {rememberLastPage
                ? ' Your last visited page takes priority when you reopen the app.'
                : ' This page will open every time you start the app.'}
            </div>
          </section>

          <section className="settings-section" id="storage">
            <div className="settings-section-heading">
              <div className="settings-section-icon">
                <Info size={18} />
              </div>
              <div>
                <h2>Storage & information</h2>
                <p>How application preferences are stored.</p>
              </div>
            </div>

            <div className="settings-information">
              <div className="settings-information-icon">
                <Info size={17} />
              </div>
              <div>
                <strong>Local browser storage</strong>
                <p>
                  These preferences are stored in this browser using
                  localStorage. They are not uploaded to a server or
                  shared with another user.
                </p>
              </div>
            </div>

            <div className="settings-option settings-about">
              <div className="settings-option-copy">
                <strong>Virus Zéro</strong>
                <p>Network Resilience Lab · Version 0.1.0</p>
              </div>

              <span className="settings-version">v0.1.0</span>
            </div>

            <div className="settings-reset-row">
              <div>
                <strong>Restore default preferences</strong>
                <p>
                  Reset the startup page and page memory preference.
                </p>
              </div>

              <button
                type="button"
                className="settings-reset-button"
                onClick={restoreDefaults}
              >
                <RotateCcw size={14} />
                Restore defaults
              </button>
            </div>
          </section>

          <div className="settings-footer">
            <div className="settings-footer-icon">
              <Check size={15} />
            </div>
            <span>
              Your preferences are saved automatically.
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default SettingsPage
