// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SETTINGS_KEY = 'dsh-beautify:we-selection'
const STYLE_SELECTOR = "style[data-plugin-css='dsh-beautify/styles']"

describe('wallpaper selection and contrast', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    localStorage.clear()
    document.body.innerHTML = ''
    document.head.querySelectorAll(STYLE_SELECTOR).forEach(element => element.remove())
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
    document.body.innerHTML = ''
    document.head.querySelectorAll(STYLE_SELECTOR).forEach(element => element.remove())
  })

  it('keeps a two-wallpaper rotation group usable and advances to its next entry', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      id: 'video-1',
      scrim: 0.25,
      border: 0.35,
      blur: 0,
      wallpaperBlur: 0,
      rotationEnabled: true,
      rotationGroupId: 'group-1',
      rotationGroups: [{
        id: 'group-1',
        name: 'Two videos',
        interval: 30,
        order: 'sequence',
        wallpaperIds: ['video-1', 'video-2'],
      }],
      rotationSeeded: true,
    }))
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        installDir: null,
        total: 2,
        portableCount: 2,
        wallpapers: [
          { id: 'video-1', title: 'One', type: 'video', playable: true, media: '/one.mp4', preview: null },
          { id: 'video-2', title: 'Two', type: 'video', playable: true, media: '/two.mp4', preview: null },
        ],
        playlists: [],
      }),
    })))
    const { loadInventory } = await import('../src/client/wallpaper-layer.js')

    await loadInventory()

    const stored = (): { id: string; rotationEnabled: boolean } => JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')
    expect(stored().rotationEnabled).toBe(true)
    expect(stored().id).toBe('video-1')

    await vi.advanceTimersByTimeAsync(30 * 60 * 1000)
    expect(stored().id).toBe('video-2')
  })

  it('uses dark text only after a bright-wallpaper measurement, not while tone is unknown', async () => {
    await import('../src/client/wallpaper-layer.js')
    const css = document.head.querySelector(STYLE_SELECTOR)?.textContent ?? ''

    expect(css).toContain('body[data-we-wallpaper][data-we-light-media]')
    expect(css).toContain("body[data-we-wallpaper][data-we-light-media] [role='dialog'][aria-modal='true']")
    expect(css).toContain("body[data-we-wallpaper]:not([data-we-light-media]) [role='dialog'][aria-modal='true']")
    expect(css).not.toContain('body[data-we-wallpaper]:not([data-ds-dark-theme]):not([data-we-dark-media])')
  })

  it('suspends both maid skins while a wallpaper is active and restores them after close', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        installDir: null,
        total: 1,
        portableCount: 1,
        wallpapers: [{ id: 'video-1', title: 'One', type: 'video', playable: true, media: '/one.mp4', preview: null }],
        playlists: [],
      }),
    })))
    document.body.setAttribute('data-dsh-maid-skin', '')
    document.body.setAttribute('data-dsh-maid-atelier', 'palace')
    const { applySelection, initWallpaperLayer, loadInventory } = await import('../src/client/wallpaper-layer.js')
    await loadInventory()
    initWallpaperLayer({ effect: (setup: () => void) => setup() })

    applySelection('video-1')
    expect(document.body.hasAttribute('data-dsh-maid-skin')).toBe(false)
    expect(document.body.hasAttribute('data-dsh-maid-atelier')).toBe(false)

    applySelection('')
    await vi.advanceTimersByTimeAsync(1000)
    expect(document.body.getAttribute('data-dsh-maid-skin')).toBe('')
    expect(document.body.getAttribute('data-dsh-maid-atelier')).toBe('palace')
  })

  it('does not resurrect a replaced maid theme after the wallpaper close delay', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        installDir: null,
        total: 1,
        portableCount: 1,
        wallpapers: [{ id: 'video-1', title: 'One', type: 'video', playable: true, media: '/one.mp4', preview: null }],
        playlists: [],
      }),
    })))
    document.body.setAttribute('data-dsh-maid-atelier', '')
    const { applySelection, initWallpaperLayer, loadInventory } = await import('../src/client/wallpaper-layer.js')
    await loadInventory()
    initWallpaperLayer({ effect: (setup: () => void) => setup() })

    applySelection('video-1')
    expect(document.body.hasAttribute('data-dsh-we-maid-suspended')).toBe(true)
    applySelection('', { restoreMaid: false })
    await vi.advanceTimersByTimeAsync(1000)

    expect(document.body.hasAttribute('data-dsh-maid-atelier')).toBe(false)
    expect(document.body.hasAttribute('data-dsh-we-maid-suspended')).toBe(false)
  })
})
