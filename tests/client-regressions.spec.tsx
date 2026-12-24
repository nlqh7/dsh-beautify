// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initSettingsPerf } from '../src/client/settings-perf.ts'
import { OceanEngine } from '../src/client/ascii-sharks/engine.ts'
import { asciiSharkThumbUrl } from '../src/client/ascii-shark-art.ts'
import { LIQUID_GLASS_DEFAULTS, USER_PRESET_KEY } from '../src/client/liquid-glass/settings-store.ts'
import { USER_PRESET_KEY as ROW_USER_PRESET_KEY } from '../src/client/liquid-glass/LiquidGlassAppearanceRow.tsx'
import { initModelProviderWatcher } from '../src/client/model-provider-watcher.ts'

describe('client regression guards', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-dsh-settings-perf')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.head.innerHTML = ''
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-dsh-settings-perf')
  })

  it('targets html[data-dsh-settings-perf] directly instead of an impossible descendant selector', () => {
    const dispose = initSettingsPerf()
    try {
      const style = document.head.querySelector("style[data-plugin-css='dsh-settings-perf']")
      const css = style?.textContent ?? ''
      expect(css).not.toContain('[data-dsh-settings-perf] html:')
      expect(css).toContain('html[data-dsh-settings-perf]:not([data-dsh-liquid-glass])')
      expect(document.documentElement.hasAttribute('data-dsh-settings-perf')).toBe(true)
    } finally {
      dispose()
    }
  })

  it('pauses OceanEngine when the document is hidden and caps rendering rate', () => {
    let hidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    const rafCallbacks: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    }))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)

    const mockCtx = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
      globalAlpha: 1,
    }
    const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx as CanvasRenderingContext2D)
    try {
      const canvas = document.createElement('canvas')
      canvas.getBoundingClientRect = () => ({
        x: 0, y: 0, width: 640, height: 400, top: 0, left: 0, right: 640, bottom: 400, toJSON: () => ({}),
      })
      document.body.appendChild(canvas)
      const engine = new OceanEngine(canvas, [{ kind: 'classic', size: 1 }], { theme: 'light', fish: 0 })
      const renderSpy = vi.spyOn(engine.renderer, 'render')

      // Initial rAF scheduled.
      expect(rafCallbacks).toHaveLength(1)
      // Frame arriving 16ms later is skipped under the 20 fps cap.
      const cb1 = rafCallbacks.shift()!
      cb1(1016)
      expect(renderSpy).toHaveBeenCalledTimes(0)
      // Frame arriving 55ms later renders once.
      const cb2 = rafCallbacks.shift()!
      cb2(1055)
      expect(renderSpy).toHaveBeenCalledTimes(1)

      // Hiding the tab stops scheduling new frames until visible again.
      hidden = true
      document.dispatchEvent(new Event('visibilitychange'))
      expect(cancelAnimationFrame).toHaveBeenCalled()
      const queuedWhileHidden = rafCallbacks.length
      now.mockReturnValue(2000)
      hidden = false
      document.dispatchEvent(new Event('visibilitychange'))
      expect(rafCallbacks.length).toBe(queuedWhileHidden + 1)

      engine.destroy()
      const queuedAfterDestroy = rafCallbacks.length
      document.dispatchEvent(new Event('visibilitychange'))
      expect(rafCallbacks.length).toBe(queuedAfterDestroy)
    } finally {
      getContextSpy.mockRestore()
    }
  })

  it('keeps liquid-glass preset key unified and defaults inside slider bounds', () => {
    expect(ROW_USER_PRESET_KEY).toBe(USER_PRESET_KEY)
    expect(LIQUID_GLASS_DEFAULTS.l1Blur).toBeGreaterThanOrEqual(0)
    expect(LIQUID_GLASS_DEFAULTS.l1Blur).toBeLessThanOrEqual(40)
    expect(LIQUID_GLASS_DEFAULTS.lensBlur).toBeGreaterThanOrEqual(0)
    expect(LIQUID_GLASS_DEFAULTS.lensBlur).toBeLessThanOrEqual(32)
    expect(LIQUID_GLASS_DEFAULTS.l1Opacity).toBeGreaterThanOrEqual(0.25)
    expect(LIQUID_GLASS_DEFAULTS.l1Opacity).toBeLessThanOrEqual(0.92)
    expect(LIQUID_GLASS_DEFAULTS.l1Border).toBeGreaterThanOrEqual(0)
    expect(LIQUID_GLASS_DEFAULTS.l1Border).toBeLessThanOrEqual(0.4)
    expect(LIQUID_GLASS_DEFAULTS.l3MaskOpacity).toBeGreaterThanOrEqual(0)
    expect(LIQUID_GLASS_DEFAULTS.l3MaskOpacity).toBeLessThanOrEqual(0.8)
    expect(LIQUID_GLASS_DEFAULTS.bgBlur).toBeGreaterThanOrEqual(0)
    expect(LIQUID_GLASS_DEFAULTS.bgBlur).toBeLessThanOrEqual(40)
  })

  it('renders distinct light and dark ocean preview tiles for ASCII Sharks', () => {
    const light = decodeURIComponent(asciiSharkThumbUrl(false))
    const dark = decodeURIComponent(asciiSharkThumbUrl(true))
    expect(light).toContain('#e2e2e2')
    expect(dark).toContain('#202e31')
    expect(light).not.toBe(dark)
  })

  it('does not re-subscribe or loop when ctx.get returns fresh proxy wrappers during store notifications', () => {
    const dirListeners = new Set<() => void>()
    let subscribeCalls = 0
    const dirStore = {
      getSnapshot: () => ({ current: { provider: 'deepseek' } }),
      subscribe: (fn: () => void) => {
        subscribeCalls += 1
        dirListeners.add(fn)
        return () => { dirListeners.delete(fn) }
      },
    }
    const listListeners = new Set<() => void>()
    const listStore = {
      getSnapshot: () => ({ byId: { s1: { id: 's1', retainedBy: { mainView: 1 } } } }),
      subscribe: (fn: () => void) => {
        listListeners.add(fn)
        return () => { listListeners.delete(fn) }
      },
    }
    const dispose = initModelProviderWatcher({
      get: (name: 'sessions' | 'modelDirectories') => {
        if (name === 'sessions') return { list: listStore }
        // Mimic Cordis returning a fresh proxy object on every read.
        return { directoryFor: () => ({ store: dirStore }) }
      },
      on: () => () => {},
    })
    try {
      expect(subscribeCalls).toBe(1)
      let ticks = 0
      for (const fn of dirListeners) {
        ticks += 1
        expect(ticks).toBeLessThanOrEqual(5)
        fn()
      }
      expect(subscribeCalls).toBe(1)
      expect(ticks).toBe(1)
    } finally {
      dispose()
    }
  })
})
