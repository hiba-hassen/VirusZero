import React, { useRef, useState, useEffect } from 'react'
import { Box, Check, ChevronRight, Circle, Flag, Layers3, Minus, Pause, Play, Plus, RotateCcw, Workflow } from 'lucide-react'

type Phase = { id: number; name: string; detail: string; x: number; y: number }
const phases: Phase[] = [
  { id: 1, name: 'Discovery', detail: 'Collect requirements and define the project scope.', x: 18, y: 48 },
  { id: 2, name: 'Design', detail: 'Prepare concepts and review the visual direction.', x: 43, y: 25 },
  { id: 3, name: 'Production', detail: 'Develop the agreed project deliverables.', x: 67, y: 48 },
  { id: 4, name: 'Review', detail: 'Review the deliverables and record feedback.', x: 43, y: 76 },
]
export function PlanningCanvas() {
  const [items, setItems] = useState<Phase[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('atlas-canvas-positions') || 'null') as { id: number; x: number; y: number }[] | null
      return phases.map(p => {
        const position = Array.isArray(saved) ? saved.find(s => s.id === p.id) : null
        return position && Number.isFinite(position.x) && Number.isFinite(position.y)
          ? { ...p, x: Math.max(10, Math.min(90, position.x)), y: Math.max(12, Math.min(88, position.y)) } : p
      })
    } catch { return phases }
  })
  const [selected, setSelected] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [layout, setLayout] = useState('Branch')
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<number | null>(null)
  const panStart = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null)
  useEffect(() => {
    localStorage.setItem('atlas-canvas-positions', JSON.stringify(items.map(({ id, x, y }) => ({ id, x, y }))))
  }, [items])
  const current = items.find(p => p.id === selected)!
  function changeLayout(value: string) {
    setLayout(value)
    setItems(phases.map((p, i) => ({ ...p, ...(value === 'Linear' ? { x: 14 + i * 24, y: 50 } : {}) })))
  }
  const edges = layout === 'Linear' ? [[1, 2], [2, 3], [3, 4]] : [[1, 2], [2, 3], [3, 4], [4, 1]]
  return <section className="planning">
    <div className="canvaspanel">
      <div className="canvasbar"><div><Workflow size={18} /><strong>Project plan</strong></div>
        <label>Layout <select value={layout} onChange={e => changeLayout(e.target.value)}><option>Branch</option><option>Linear</option></select></label></div>
      <div className="canvasviewport" onPointerDown={e => {
        if ((e.target as HTMLElement).closest('button')) return
        panStart.current = { x: e.clientX, y: e.clientY, originX: pan.x, originY: pan.y }
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerMove={e => {
        if (panStart.current) setPan({ x: panStart.current.originX + e.clientX - panStart.current.x, y: panStart.current.originY + e.clientY - panStart.current.y })
        if (drag.current === null || !surface.current) return
        const rect = surface.current.getBoundingClientRect()
        const x = Math.max(10, Math.min(90, (e.clientX - rect.left) / rect.width * 100))
        const y = Math.max(12, Math.min(88, (e.clientY - rect.top) / rect.height * 100))
        setItems(old => old.map(p => p.id === drag.current ? { ...p, x, y } : p))
      }} onPointerUp={() => { drag.current = null; panStart.current = null }} onPointerCancel={() => { drag.current = null; panStart.current = null }}>
        <div className="canvasinner" ref={surface} style={{ transform: 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')' }}>
          <svg className="edges" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{edges.map(([a, b]) => { const first = items.find(p => p.id === a)!; const second = items.find(p => p.id === b)!; return <line key={a + '-' + b} x1={first.x} y1={first.y} x2={second.x} y2={second.y} vectorEffect="non-scaling-stroke" /> })}</svg>
          {items.map(p => <button key={p.id} aria-pressed={selected === p.id} className={'canvasnode ' + (selected === p.id ? 'nodeactive' : '')} style={{ left: p.x + '%', top: p.y + '%' }}
            onKeyDown={e => {
              const delta: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
              const direction = delta[e.key]
              if (!direction) return
              e.preventDefault(); setSelected(p.id)
              const step = e.shiftKey ? 5 : 1
              setItems(old => old.map(item => item.id === p.id ? { ...item, x: Math.max(10, Math.min(90, item.x + direction[0] * step)), y: Math.max(12, Math.min(88, item.y + direction[1] * step)) } : item))
            }}
            onPointerDown={e => { setSelected(p.id); drag.current = p.id; e.currentTarget.setPointerCapture(e.pointerId) }} onClick={() => setSelected(p.id)}>
            <Box size={17} /> {p.name}</button>)}
        </div>
      </div>
      <div className="canvascontrols"><span>Drag to move · Arrow keys to adjust</span><div><button aria-label="Zoom out" onClick={() => setZoom(z => Math.max(.75, +(z - .25).toFixed(2)))}><Minus size={16} /></button><b>{Math.round(zoom * 100)}%</b><button aria-label="Zoom in" onClick={() => setZoom(z => Math.min(1.5, z + .25))}><Plus size={16} /></button><button aria-label="Reset canvas" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); changeLayout('Branch') }}><RotateCcw size={16} /></button></div></div>
    </div>
    <aside className="inspector"><div className="eyebrow">PHASE DETAILS</div><div className="inspectoricon"><Layers3 size={23} /></div><h2>{current.name}</h2><p>{current.detail}</p><hr /><small>Phase number</small><strong>0{current.id}</strong><small>Presentation status</small><span className="status"><i /> Sample phase</span></aside>
  </section>
}
const events = [
  { title: 'Project created', detail: 'Workspace and initial scope prepared.' },
  { title: 'Discovery completed', detail: 'Requirements reviewed by the team.' },
  { title: 'Design reviewed', detail: 'Visual direction approved for production.' },
  { title: 'Production started', detail: 'Deliverables moved into production.' },
  { title: 'Review completed', detail: 'Final feedback recorded.' },
]
export function ActivityTimeline() {
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setStep(s => Math.min(events.length - 1, s + 1)), 1100)
    return () => window.clearInterval(timer)
  }, [playing])
  useEffect(() => { if (step === events.length - 1) setPlaying(false) }, [step])
  return <section className="panel timelinepanel">
    <div className="sectionhead"><div><h2>Activity timeline</h2><p>Static sample events for the presentation.</p></div><span className="status"><i /> Demo data</span></div>
    <div className="playbar"><button className="primary" onClick={() => { if (step === events.length - 1) setStep(0); setPlaying(p => !p) }}>{playing ? <Pause size={16} /> : <Play size={16} />}{playing ? 'Pause' : 'Play'}</button>
      <button className="outline" onClick={() => { setPlaying(false); setStep(0) }}><RotateCcw size={16} /> Reset</button>
      <span>Event {step + 1} of {events.length}</span></div>
    <input aria-label="Timeline position" className="scrubber" type="range" min="0" max={events.length - 1} value={step} onChange={e => { setPlaying(false); setStep(Number(e.target.value)) }} />
    <div className="eventlist">{events.map((event, i) => <button key={event.title} className={'event ' + (i === step ? 'eventcurrent' : '')} onClick={() => { setPlaying(false); setStep(i) }}>
      <span className="eventicon">{i < step ? <Check size={16} /> : i === step ? <Flag size={16} /> : <Circle size={12} />}</span>
      <span><strong>{event.title}</strong><small>{event.detail}</small></span><ChevronRight size={16} /></button>)}</div>
  </section>
}
export function ProgressChart({ projects }: { projects: { id: number; name: string; progress: number }[] }) {
  const [order, setOrder] = useState('Highest first')
  const sorted = [...projects].sort((a, b) => order === 'Name' ? a.name.localeCompare(b.name) : order === 'Lowest first' ? a.progress - b.progress : b.progress - a.progress)
  return <section className="panel chartpanel"><div className="sectionhead"><div><h2>Project progress</h2><p>Current completion by project.</p></div>
    <label className="chartselect">Sort <select value={order} onChange={e => setOrder(e.target.value)}><option>Highest first</option><option>Lowest first</option><option>Name</option></select></label></div>
    {sorted.length ? sorted.map(p => <div className="chartrow" key={p.id}><span title={p.name}>{p.name}</span><div className="bar" role="progressbar" aria-label={p.name} aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: p.progress + '%' }} /></div><b>{p.progress}%</b></div>) : <p>No projects to display.</p>}
  </section>
}
