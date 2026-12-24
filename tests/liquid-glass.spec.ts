// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/client/liquid-glass/wallpaper-storage.ts', () => ({
  loadWallpaperStore: vi.fn(async () => ({
    customWallpapers: [],
    activeCustomId: '',
    activeBuiltinId: 'builtin-1',
  })),
}))

describe('liquid glass rewritten layer and styles', () => {
  beforeEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-dsh-liquid-glass')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-dsh-liquid-glass')
  })

  it('starts disabled, mounts backdrop & CSS variables on enable, and cleans up completely on disable', async () => {
    const { LiquidGlassLayer } = await import('../src/client/liquid-glass/theme-layer.ts')
    const disposeTokens = vi.fn()
    const ctx = {
      theme: { overrideTokens: vi.fn(() => disposeTokens) },
    } as unknown as ConstructorParameters<typeof LiquidGlassLayer>[0]
    const layer = new LiquidGlassLayer(ctx)

    expect(layer.getEnabled()).toBe(false)
    expect(document.querySelector('[data-dsh-glass-backdrop]')).toBeNull()

    layer.updateSettings({ l1Blur: 22, lensBlur: 16, l1Opacity: 0.68, l1Border: 0.2, bgBlur: 8, l3MaskOpacity: 0.3 })
    layer.setEnabled(true)

    expect(document.documentElement.getAttribute('data-dsh-liquid-glass')).toBe('true')
    expect(document.documentElement.style.getPropertyValue('--dsh-lg-blur')).toBe('22px')
    expect(document.documentElement.style.getPropertyValue('--dsh-lg-lens-blur')).toBe('16px')
    expect(document.documentElement.style.getPropertyValue('--dsh-lg-bg-blur')).toBe('8px')
    expect(document.querySelector('[data-dsh-glass-backdrop]')).not.toBeNull()

    layer.setEnabled(false)
    expect(document.documentElement.hasAttribute('data-dsh-liquid-glass')).toBe(false)
    expect(document.documentElement.style.getPropertyValue('--dsh-lg-blur')).toBe('')
    expect(document.querySelector('[data-dsh-glass-backdrop]')).toBeNull()
    expect(disposeTokens).toHaveBeenCalledTimes(1)
    layer.dispose()
  })

  it('installs scoped light/dark CSS with unblurred modal masks and reduced-transparency fallback', async () => {
    const { installLiquidGlassStyles } = await import('../src/client/liquid-glass/styles.ts')
    const dispose = installLiquidGlassStyles()
    const selector = "style[data-plugin-css='@nlqh/dsh-beautify/liquid-glass']"
    const css = document.head.querySelector(selector)?.textContent ?? ''

    expect(css).toContain('backdrop-filter: blur(var(--dsh-lg-blur')
    expect(css).toContain('-webkit-backdrop-filter: blur(var(--dsh-lg-blur')
    expect(css).toContain('data-ds-dark-theme')
    expect(css).toContain('[data-composer-card]')
    expect(css).toContain('prefers-reduced-transparency: reduce')
    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).toContain('--dsh-lg-text-scrim')
    expect(css).toContain("[data-chat-flow-kind='assistant-step']")
    expect(css).toContain("[data-chat-flow-kind='turn-tail']")
    expect(css).toContain(':is(:hover, :focus-within)::before')
    expect(css).toContain(":not(:has(> [data-slot='conversation.chat.node']:empty))")
    expect(css).not.toContain(':global(')
    expect(css).not.toContain('[class*=\'mask\']')
    expect(css).not.toContain('::-webkit-scrollbar')

    dispose()
    expect(document.head.querySelector(selector)).toBeNull()
  })

  it('pauses backdrop video playback when the document becomes hidden', async () => {
    let hidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const loadSpy = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})

    const { LiquidGlassLayer } = await import('../src/client/liquid-glass/theme-layer.ts')
    const ctx = {
      theme: { overrideTokens: vi.fn(() => vi.fn()) },
    } as unknown as ConstructorParameters<typeof LiquidGlassLayer>[0]
    const layer = new LiquidGlassLayer(ctx)
    layer.updateSettings({ background: 'wallpaper', wallpaper: 'video:https://example.com/loop.mp4|https://example.com/poster.jpg' })
    layer.setEnabled(true)

    const video = document.querySelector<HTMLVideoElement>('[data-dsh-glass-media]')
    expect(video).not.toBeNull()
    expect(video?.poster).toBe('https://example.com/poster.jpg')
    expect(playSpy).toHaveBeenCalled()

    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    expect(pauseSpy).toHaveBeenCalled()

    layer.dispose()
    expect(loadSpy).toHaveBeenCalled()
    playSpy.mockRestore()
    pauseSpy.mockRestore()
    loadSpy.mockRestore()
  })
})
