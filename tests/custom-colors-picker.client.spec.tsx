// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomColorsPicker } from '../src/client/DreamSkinSettings.tsx'

const custom = {
  wallpaperUrl: '',
  background: '#111318',
  panel: '#191c22',
  panelAlt: '#20242b',
  accent: '#c8a55a',
  text: '#f0f0f0',
  muted: '#a3aaae',
  line: '#3a424b',
}

afterEach(cleanup)

describe('custom colors picker', () => {
  it('uses one color input for the selected role among seven color roles', () => {
    const onSelect = vi.fn()
    const onChange = vi.fn()
    const view = render(
      <CustomColorsPicker
        open
        custom={custom}
        selected="background"
        onSelect={onSelect}
        onChange={onChange}
        onClose={vi.fn()}
        t={key => key}
      />,
    )

    const roles = screen.getByRole('group', { name: 'customColors' })
    expect(roles.querySelectorAll('button')).toHaveLength(7)
    const input = document.querySelector<HTMLInputElement>("input[type='color']")
    expect(input).not.toBeNull()
    expect(document.querySelectorAll("input[type='color']")).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'border' }))
    expect(onSelect).toHaveBeenCalledWith('line')

    view.rerender(
      <CustomColorsPicker
        open
        custom={custom}
        selected="line"
        onSelect={onSelect}
        onChange={onChange}
        onClose={vi.fn()}
        t={key => key}
      />,
    )
    expect(input?.value).toBe('#3a424b')
    fireEvent.change(input as HTMLInputElement, { target: { value: '#abcdef' } })
    expect(onChange).toHaveBeenCalledWith('line', '#abcdef')
  })
})
