// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Segmented } from '../src/client/ui/Segmented.tsx'

afterEach(cleanup)

describe('appearance segmented picker', () => {
  it('uses radio semantics and moves selection with arrow keys without inventing panels', () => {
    const onSelect = vi.fn()
    const options = [
      { id: 'system', label: '跟随系统' },
      { id: 'light', label: '浅色' },
      { id: 'dark', label: '深色' },
    ] as const
    const view = render(
      <Segmented label="主题模式" value="system" options={options} onSelect={onSelect} />,
    )

    expect(screen.getByRole('radiogroup', { name: '主题模式' })).toBeTruthy()
    const system = screen.getByRole('radio', { name: '跟随系统' })
    const light = screen.getByRole('radio', { name: '浅色' })
    expect(system.getAttribute('aria-checked')).toBe('true')
    expect(system.hasAttribute('aria-controls')).toBe(false)
    expect(system.tabIndex).toBe(0)
    expect(light.tabIndex).toBe(-1)

    system.focus()
    fireEvent.keyDown(system, { key: 'ArrowRight' })
    expect(onSelect).toHaveBeenCalledWith('light')

    view.rerender(
      <Segmented label="主题模式" value="light" options={options} onSelect={onSelect} />,
    )
    expect(light.getAttribute('aria-checked')).toBe('true')
    expect(light.tabIndex).toBe(0)
    expect(document.activeElement).toBe(light)
  })

  it('allows keyboard selection from a theme outside the mode options', () => {
    const options = [
      { id: 'system', label: '跟随系统' },
      { id: 'light', label: '浅色' },
      { id: 'dark', label: '深色' },
    ] as const
    const onSelect = vi.fn()
    const { container } = render(<Segmented label="主题模式" value="liquid-glass" options={options} onSelect={onSelect} />)

    expect(container.querySelector('[class*="indicator"]')).toBeNull()
    expect(screen.getByRole('radiogroup', { name: '主题模式' })).toBeTruthy()
    const system = screen.getByRole('radio', { name: '跟随系统' })
    expect(system.tabIndex).toBe(0)
    fireEvent.keyDown(system, { key: 'ArrowRight' })
    expect(onSelect).toHaveBeenCalledWith('light')
  })
})
