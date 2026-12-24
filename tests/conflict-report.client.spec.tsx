// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConflictReport } from '../src/client/ConflictReport.tsx'
import { NO_CONFLICTS, readCachedDiagnostics, standDownFeatures, writeCachedDiagnostics } from '../src/client/conflict-status.ts'
import { en } from '../src/client/locales.ts'

/** Translator with the same lookup the section uses, so keys are exercised. */
const t = ((key: keyof typeof en) => en[key]) as never

const ROW = {
  feature: 'wallet',
  label: '余额小鲸鱼挂件',
  package: 'dsh-whale-widget',
  version: '0.9.0',
  state: 'installed' as const,
  scope: 'profile' as const,
  standDown: 'host' as const,
}

const NEIGHBOUR = {
  id: 'pet',
  label: 'dsh-pet 宠物',
  package: 'dsh-pet',
  version: '0.4.0',
  state: 'running' as const,
  scope: 'profile' as const,
  note: '独立宠物插件，与本插件的余额挂件互不替代，同时启用',
}

const DIAGNOSTICS = {
  conflicts: [ROW],
  coexisting: [NEIGHBOUR],
  delegated: { wallet: 'dsh-whale-widget' },
  hostVersion: '0.2.1-rc.3',
  report: '# dsh-beautify 冲突报告\n\n| 余额小鲸鱼挂件 | `dsh-whale-widget` |',
}

/** A plugin that neighbours ours and replaces nothing whatsoever. */
const NEIGHBOUR_ONLY = {
  conflicts: [],
  coexisting: [NEIGHBOUR],
  delegated: {},
  hostVersion: null,
  report: '# dsh-beautify 冲突报告\n\n## 同时启用（非冲突）\n\n| dsh-pet 宠物 |',
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('collision report card', () => {
  it('renders nothing when no plugin collides, so the page stays uncluttered', () => {
    const { container } = render(<ConflictReport diagnostics={NO_CONFLICTS} t={t} />)
    expect(container.innerHTML).toBe('')
  })

  it('names the feature, the package, and how it was found', () => {
    render(<ConflictReport diagnostics={DIAGNOSTICS} t={t} />)
    expect(screen.getByText(/Plugin conflicts/i)).toBeTruthy()
    expect(screen.getByText('余额小鲸鱼挂件')).toBeTruthy()
    // Package and version live in one monospace span.
    expect(screen.getByText(/dsh-whale-widget @ 0\.9\.0/)).toBeTruthy()
    expect(screen.getByText(/Installed, not enabled/)).toBeTruthy()
  })

  it('lists a coexisting plugin under its own heading, not as a stand-down', () => {
    render(<ConflictReport diagnostics={NEIGHBOUR_ONLY} t={t} />)
    expect(screen.getByText(/Running alongside/i)).toBeTruthy()
    expect(screen.getByText('dsh-pet 宠物')).toBeTruthy()
    // The stand-down copy must not appear: nothing was disabled in this case.
    expect(screen.queryByText(/stood aside/i)).toBeNull()
  })

  it('copies the Markdown report and confirms it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<ConflictReport diagnostics={DIAGNOSTICS} t={t} />)

    fireEvent.click(screen.getByRole('button', { name: /Copy report/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Copied/i })).toBeTruthy())
    expect(writeText).toHaveBeenCalledWith(DIAGNOSTICS.report)
  })

  it('falls back to a selection copy when the clipboard API is unavailable', async () => {
    vi.stubGlobal('navigator', {})
    const execCommand = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })
    render(<ConflictReport diagnostics={DIAGNOSTICS} t={t} />)

    fireEvent.click(screen.getByRole('button', { name: /Copy report/i }))
    await waitFor(() => expect(execCommand).toHaveBeenCalledWith('copy'))
    expect(screen.getByRole('button', { name: /Copied/i })).toBeTruthy()
  })

  it('says so when both copy paths fail instead of pretending it worked', async () => {
    vi.stubGlobal('navigator', {})
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false })
    render(<ConflictReport diagnostics={DIAGNOSTICS} t={t} />)

    fireEvent.click(screen.getByRole('button', { name: /Copy report/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Copy failed/i })).toBeTruthy())
  })
})

describe('cached verdict', () => {
  beforeEach(() => { localStorage.clear() })

  it('knows nothing before the first successful fetch', () => {
    expect(readCachedDiagnostics()).toEqual(NO_CONFLICTS)
    expect(standDownFeatures(readCachedDiagnostics()).size).toBe(0)
  })

  it('round-trips the verdict so the next start can act without the network', () => {
    writeCachedDiagnostics(DIAGNOSTICS)
    const restored = readCachedDiagnostics()
    expect(restored.delegated).toEqual({ wallet: 'dsh-whale-widget' })
    expect([...standDownFeatures(restored)]).toEqual(['wallet'])
    expect(restored.coexisting.map(row => row.id)).toEqual(['pet'])
  })

  it('never turns a coexisting plugin into a stand-down after a cache round-trip', () => {
    // The failure this guards against: reading `coexisting` as features to
    // skip would blank out our pet just because the user has another one.
    writeCachedDiagnostics(NEIGHBOUR_ONLY)
    expect(standDownFeatures(readCachedDiagnostics()).size).toBe(0)
  })

  it('survives corrupt or half-written cache entries', () => {
    localStorage.setItem('dshw:conflict-diagnostics', '{not json')
    expect(readCachedDiagnostics()).toEqual(NO_CONFLICTS)
    localStorage.setItem('dshw:conflict-diagnostics', JSON.stringify({ delegated: { pet: 42 }, conflicts: 'nope' }))
    // Non-string package values are dropped rather than trusted.
    expect(readCachedDiagnostics().delegated).toEqual({})
    expect(readCachedDiagnostics().conflicts).toEqual([])
  })
})
