/// <reference types="vite/client" />
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowRight, BarChart3, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, FolderOpen, Grid2X2, Layers3, Menu, Plus, Search, Settings2, SlidersHorizontal, Workflow, History, X } from 'lucide-react'
import { PlanningCanvas, ActivityTimeline, ProgressChart } from './PlanningViews'
import './style.css'

type Project = { id: number; name: string; category: string; status: 'Active' | 'Draft' | 'Complete'; progress: number }
type ActivityEntry = { id: number; message: string; time: string }
type Page = 'Overview' | 'Projects' | 'Planning canvas' | 'Timeline' | 'Reports' | 'Settings'
const initial: Project[] = [
  { id: 1, name: 'Northstar Workspace', category: 'Workspace', status: 'Active', progress: 72 },
  { id: 2, name: 'Atlas Collection', category: 'Collection', status: 'Active', progress: 48 },
  { id: 3, name: ' Meridian Archive', category: 'Archive', status: 'Complete', progress: 100 },
  { id: 4, name: 'Cobalt Draft', category: 'Workspace', status: 'Draft', progress: 12 },
]
const nav = [
  { label: 'Overview' as const, icon: Grid2X2 },
  { label: 'Projects' as const, icon: FolderOpen },
  { label: 'Planning canvas' as const, icon: Workflow },
  { label: 'Timeline' as const, icon: History },
  { label: 'Reports' as const, icon: BarChart3 },
  { label: 'Settings' as const, icon: Settings2 },
]
function pageFromHash(): Page {
  const slug = window.location.hash.slice(1)
  return nav.find(item => item.label.toLowerCase().replaceAll(' ', '-') === slug)?.label ?? 'Overview'
}
function readProjects(): Project[] {
  try { const saved = localStorage.getItem('atlas-preview-projects'); return saved ? JSON.parse(saved) as Project[] : initial } catch { return initial }
}
export function App() {
  const [page, setPage] = useState<Page>(pageFromHash)
  const [projects, setProjects] = useState<Project[]>(readProjects)
  const [dialog, setDialog] = useState<'new' | 'help' | null>(null)
  const [editing, setEditing] = useState<Project | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [menu, setMenu] = useState(false)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState('')
  const [status, setStatus] = useState<Project['status']>('Draft')
  const [progress, setProgress] = useState(0)
  const [activity, setActivity] = useState<ActivityEntry[]>(() => {
    try { return JSON.parse(localStorage.getItem('atlas-activity') || '[]') as ActivityEntry[] } catch { return [] }
  })
  const [notice, setNotice] = useState('')
  const [compact, setCompact] = useState(() => localStorage.getItem('atlas-compact') === 'true')
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function handleHash() {
      setPage(pageFromHash()); setMenu(false); setQuery(''); setFilter('All')
    }
    window.addEventListener('hashchange', handleHash)
    return () => window.removeEventListener('hashchange', handleHash)
  }, [])
  useEffect(() => {
    if (!dialog) return
    const previous = document.activeElement as HTMLElement | null
    const container = dialogRef.current
    const focusable = () => Array.from(container?.querySelectorAll<HTMLElement>('button, input, select, [tabindex="0"]') ?? [])
    const target = container?.querySelector<HTMLElement>('input') ?? focusable()[0]
    target?.focus()
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setDialog(null); return }
      if (e.key !== 'Tab') return
      const elements = focusable()
      if (!elements.length) return
      const first = elements[0], last = elements[elements.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', handleKey)
    return () => { document.removeEventListener('keydown', handleKey); previous?.focus() }
  }, [dialog])
  function save(next: Project[]) { setProjects(next); localStorage.setItem('atlas-preview-projects', JSON.stringify(next)) }
  function go(next: Page) {
    setPage(next); setMenu(false); setQuery(''); setFilter('All')
    window.location.hash = next.toLowerCase().replaceAll(' ', '-')
  }
  function openNew() { setEditing(null); setName(''); setNameError(''); setStatus('Draft'); setProgress(0); setDialog('new') }
  function record(message: string) {
    const next = [{ id: Date.now(), message, time: new Date().toISOString() }, ...activity].slice(0, 30)
    setActivity(next); localStorage.setItem('atlas-activity', JSON.stringify(next))
  }
  function editProject(p: Project) {
    setEditing(p); setName(p.name.trim()); setNameError(''); setStatus(p.status); setProgress(p.progress); setDialog('new')
  }
  function flash(message: string) { setNotice(message); window.setTimeout(() => setNotice(''), 2800) }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) { setNameError('Enter a project name.'); return }
    if (projects.some(p => p.id !== editing?.id && p.name.trim().toLowerCase() === clean.toLowerCase())) {
      setNameError('A project with this name already exists.'); return
    }
    if (editing) save(projects.map(p => p.id === editing.id ? { ...p, name: clean, status, progress } : p))
    else save([...projects, { id: Date.now(), name: clean, category: 'Workspace', status, progress }])
    record((editing ? 'Updated ' : 'Created ') + clean)
    setDialog(null); flash(editing ? 'Project updated' : 'Project created'); go('Projects')
  }
  const visible = projects.filter(p => p.name.toLowerCase().includes(query.toLowerCase()) && (filter === 'All' || p.status === filter))
  const active = projects.filter(p => p.status === 'Active').length
  return <div className={'app ' + (compact ? 'compact' : '')}>
    {menu && <button className="scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside className={menu ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><div className="brandmark"><Layers3 size={25} /></div><div><strong>Atlas Studio</strong><small>Workspace platform</small></div></div>
      <div className="navlabel">WORKSPACE</div>
      <nav aria-label="Workspace navigation">{nav.map(({ label, icon: Icon }) => <button key={label} aria-current={page === label ? 'page' : undefined} className={page === label ? 'navitem selected' : 'navitem'} onClick={() => go(label)}><Icon size={19} />{label}{page === label && <ChevronRight className="navarrow" size={15} />}</button>)}</nav>
      <div className="sidebottom"><button className="navitem" onClick={() => setDialog('help')}><CircleHelp size={19} /> Help & support</button><div className="profile"><div className="avatar">AS</div><div><strong>Atlas workspace</strong><small>Local workspace</small></div></div></div>
    </aside>
    <main>
      <header className="topbar"><button className="mobilemenu" aria-label="Open navigation" onClick={() => setMenu(true)}><Menu size={21} /></button><span>Workspace</span><ChevronRight size={14} /><b>{page}</b><div className="topright"><span className="local"><i /> Local workspace</span><div className="avatar mini">AS</div></div></header>
      <div className="content">
        <div className="heading"><div><div className="eyebrow"><span /> WORKSPACE / {page.toUpperCase()}</div><h1>{page === 'Overview' ? 'Workspace overview' : page}</h1><p>{page === 'Overview' ? 'Your projects and activity at a glance.' : page === 'Projects' ? 'Manage and organize your workspace projects.' : page === 'Planning canvas' ? 'Arrange and inspect sample project phases.' : page === 'Timeline' ? 'Explore a sample sequence of project events.' : page === 'Reports' ? 'A summary of your workspace progress.' : 'Manage your local display preferences.'}</p></div>
          {(page === 'Overview' || page === 'Projects') && <button className="primary" onClick={openNew}><Plus size={18} /> New project</button>}</div>
        {page === 'Overview' && <>
          <section className="hero"><div className="heroText"><div className="pill"><span /> WORKSPACE SUMMARY</div><h2>Everything in one place.</h2><p>Explore your projects, track progress, and keep your workspace organized.</p><button className="outline" onClick={() => go('Projects')}>Explore projects <ArrowRight size={16} /></button></div>
            <div className="art" aria-hidden="true"><svg viewBox="0 0 380 190" fill="none"><defs><pattern id="dots" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#4c899d" opacity=".5" /></pattern><linearGradient id="tile" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#286d87" /><stop offset="1" stopColor="#15374d" /></linearGradient></defs><rect width="380" height="190" fill="url(#dots)" /><g stroke="#48a7b7" strokeWidth="1.3" opacity=".65"><path d="M45 120 125 78 202 117 286 71 350 104" /><path d="M125 78 125 143 202 182 202 117M286 71 286 136 202 182M45 120 125 162 202 182" /></g><g stroke="#58c7d1" strokeWidth="1.4" fill="url(#tile)"><path d="m87 68 38-20 38 20-38 20z" /><path d="m87 68 38 20v21L87 89z" /><path d="m125 88 38-20v21l-38 20z" /><path d="m242 62 44-23 44 23-44 23z" /><path d="m242 62 44 23v24l-44-23z" /><path d="m286 85 44-23v24l-44 23z" /><path d="m166 110 36-19 36 19-36 19z" /><path d="m166 110 36 19v20l-36-19z" /><path d="m202 129 36-19v20l-36 19z" /></g><g fill="#83e3df"><circle cx="45" cy="120" r="4" /><circle cx="350" cy="104" r="4" /><circle cx="125" cy="68" r="4" /><circle cx="286" cy="62" r="4" /></g></svg></div></section>
          <div className="stats">{[{ label: 'Total projects', value: projects.length, icon: Layers3 }, { label: 'Active projects', value: active, icon: Activity }, { label: 'Completed', value: projects.filter(p => p.status === 'Complete').length, icon: Check }].map(({ label, value, icon: Icon }) => <div className="stat" key={label}><div className="statIcon"><Icon size={20} /></div><div><small>{label}</small><strong>{String(value).padStart(2, '0')}</strong></div></div>)}</div>
          <div className="sectionhead"><div><h2>Recent projects</h2><p>Projects in your local workspace.</p></div><button className="textbutton" onClick={() => go('Projects')}>View all <ArrowRight size={16} /></button></div>
        </>}
        {(page === 'Overview' || page === 'Projects') && <>
          {page === 'Projects' && <div className="filters"><label className="search"><Search size={17} /><input placeholder="Search projects" value={query} onChange={e => setQuery(e.target.value)} /></label><label className="filter"><SlidersHorizontal size={16} /><select value={filter} onChange={e => setFilter(e.target.value)}>{['All', 'Active', 'Draft', 'Complete'].map(s => <option key={s}>{s}</option>)}</select><ChevronDown size={14} /></label></div>}
          <div className="tablewrap"><table><thead><tr><th>PROJECT</th><th>STATUS</th><th>PROGRESS</th>{page === 'Projects' && <th>ACTIONS</th>}</tr></thead><tbody>{(page === 'Overview' ? projects.slice(0, 4) : visible).map(p => <tr key={p.id}><td><div className="projectname"><div className="folder"><FolderOpen size={19} /></div><div><strong>{p.name.trim()}</strong><small>{p.category}</small></div></div></td><td><span className={'status ' + p.status.toLowerCase()}><i />{p.status}</span></td><td><div className="progress"><div><span style={{ width: p.progress + '%' }} /></div><b>{p.progress}%</b></div></td>{page === 'Projects' && <td><button className="textbutton" onClick={() => editProject(p)}>Edit</button><button className="delete" onClick={() => { if (window.confirm('Delete this project?')) { save(projects.filter(x => x.id !== p.id)); record('Deleted ' + p.name.trim()); flash('Project deleted') } }}>Delete</button></td>}</tr>)}</tbody></table>{(page === 'Overview' ? projects.length : visible.length) === 0 && <div className="empty">No projects found. Create a project or adjust your filters.</div>}</div>
        </>}
        {page === 'Overview' && <div className="overviewextras">
          <section className="panel"><h2>Quick actions</h2><div className="quicklinks">
            <button onClick={openNew}><Plus size={17} /> Create project <ChevronRight size={15} /></button>
            <button onClick={() => go('Planning canvas')}><Workflow size={17} /> Open planning canvas <ChevronRight size={15} /></button>
            <button onClick={() => go('Reports')}><BarChart3 size={17} /> View reports <ChevronRight size={15} /></button>
          </div></section>
          <section className="panel"><h2>Recent activity</h2>{activity.length ? activity.slice(0, 4).map(a => <div className="activityentry" key={a.id}><Clock3 size={16} /><span><strong>{a.message}</strong><small>{new Date(a.time).toLocaleString()}</small></span></div>) : <p>Project changes will appear here as you work.</p>}</section>
        </div>}
        {page === 'Planning canvas' && <PlanningCanvas />}
        {page === 'Timeline' && <ActivityTimeline />}
        {page === 'Reports' && <><section className="panel reportpanel"><h2>Project status breakdown</h2>{(['Active', 'Draft', 'Complete'] as const).map(s => { const count = projects.filter(p => p.status === s).length; return <div className="reportrow" key={s}><span>{s}</span><div className="bar"><i style={{ width: (projects.length ? count / projects.length * 100 : 0) + '%' }} /></div><b>{count}</b></div> })}</section><ProgressChart projects={projects} /></>}
        {page === 'Settings' && <section className="panel"><h2>Display preferences</h2><label className="setting"><span><strong>Compact spacing</strong><small>Reduce spacing in the workspace view.</small></span><input type="checkbox" checked={compact} onChange={e => { setCompact(e.target.checked); localStorage.setItem('atlas-compact', String(e.target.checked)); flash('Preference saved') }} /></label></section>}
        <div className="foot"><Clock3 size={14} /> Stored locally in this browser <span>Atlas Studio · Design preview</span></div>
      </div>
    </main>
    {dialog && <div className="overlay" onMouseDown={() => setDialog(null)}><div ref={dialogRef} className="dialog" role="dialog" aria-modal="true" aria-label={dialog === 'help' ? 'Help' : 'Project editor'} onMouseDown={e => e.stopPropagation()}><button className="close" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={19} /></button>{dialog === 'help' ? <><h2>Workspace help</h2><p>Use Projects to manage local items. Reports summarize their current status. Settings controls display preferences.</p><button className="primary" onClick={() => setDialog(null)}>Done</button></> : <form onSubmit={submit}><h2>{editing ? 'Edit project' : 'New project'}</h2><p>Give your project a clear name.</p><label className="field">Project name<input required maxLength={80} value={name} aria-invalid={!!nameError} aria-describedby={nameError ? "name-error" : undefined} onChange={e => { setName(e.target.value); setNameError("") }} placeholder="Enter project name" />{nameError && <small id="name-error" className="fielderror" role="alert">{nameError}</small>}</label><label className="field">Status<select value={status} onChange={e => setStatus(e.target.value as Project['status'])}>{['Draft', 'Active', 'Complete'].map(s => <option key={s}>{s}</option>)}</select></label><label className="field">Progress · {progress}%<input type="range" min="0" max="100" value={progress} onChange={e => setProgress(Number(e.target.value))} /></label><div className="actions"><button type="button" className="outline" onClick={() => setDialog(null)}>Cancel</button><button className="primary" type="submit">{editing ? 'Save changes' : 'Create project'}</button></div></form>}</div></div>}
    {notice && <div className="toast" role="status">{notice}</div>}
  </div>
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)




