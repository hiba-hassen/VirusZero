import React from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { App } from './main'

beforeEach(() => {
  localStorage.clear()
  window.location.hash = ''
})
afterEach(cleanup)

describe('Standalone preview', () => {
  it('navigates to projects and creates a locally saved item', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Sample project' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create project' }))
    expect(screen.getByText('Sample project')).toBeTruthy()
    expect(window.location.hash).toBe('#projects')
    expect(localStorage.getItem('atlas-preview-projects')).toContain('Sample project')
  })

  it('closes the editor with Escape', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('selects a sample timeline event', () => {
    window.location.hash = '#timeline'
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /Design reviewed/ }))
    expect(screen.getByText('Event 3 of 5')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Event 1 of 5')).toBeTruthy()
  })

  it('changes canvas layout and zoom', () => {
    window.location.hash = '#planning-canvas'
    render(<App />)
    fireEvent.change(screen.getByLabelText('Layout'), { target: { value: 'Linear' } })
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(screen.getByText('125%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Design' }))
    expect(screen.getByText('Prepare concepts and review the visual direction.')).toBeTruthy()
  })

  it('moves a focused phase with the keyboard and saves its position', () => {
    window.location.hash = '#planning-canvas'
    render(<App />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Discovery' }), { key: 'ArrowRight' })
    const positions = JSON.parse(localStorage.getItem('atlas-canvas-positions') || '[]') as { id: number; x: number }[]
    expect(positions.find(p => p.id === 1)?.x).toBe(19)
  })

  it('reports duplicate project names', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'New project' }))
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Northstar Workspace' } })
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create project' }))
    expect(screen.getByRole('alert').textContent).toContain('already exists')
  })
})
