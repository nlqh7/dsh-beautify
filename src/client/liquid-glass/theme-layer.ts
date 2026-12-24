/**
 * Lightweight Liquid Glass Layer: pure CSS frosted surfaces + single media
 * backdrop, with zero WebGL shaders, zero rAF loops, and zero document-wide
 * MutationObservers.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ThemeTokenOverrides } from '@deepseek-ai/dsh-client-ui-theme/client'
import { installLiquidGlassStyles } from './styles.ts'
import { LIQUID_GLASS_DEFAULTS, type LiquidGlassSettings } from './settings-store.ts'
import { loadWallpaperStore } from './wallpaper-storage.ts'
import { BUILTIN_WALLPAPERS } from './builtin-wallpapers.ts'

/** Root attribute marking liquid glass as active. */
export const LIQUID_GLASS_ATTRIBUTE = 'data-dsh-liquid-glass'
const OVERRIDE_SOURCE = '@nlqh/dsh-beautify/liquid-glass'
const BACKDROP_ATTR = 'data-dsh-glass-backdrop'

/** Minimal theme tokens adjusted while liquid glass is active. */
export const LIQUID_GLASS_TOKEN_OVERRIDES: ThemeTokenOverrides = {
  '--dsw-alias-bg-base': { light: 'transparent', dark: 'transparent' },
  '--dsw-mask-blur': { light: 'none', dark: 'none' },
}

const CSS_VARS = [
  '--dsh-lg-blur',
  '--dsh-lg-lens-blur',
  '--dsh-lg-opacity',
  '--dsh-lg-lens-opacity',
  '--dsh-lg-border',
  '--dsh-lg-rim',
  '--dsh-lg-bg-blur',
  '--dsh-lg-bg-scale',
  '--dsh-lg-scrim',
] as const

interface ParsedMedia {
  kind: 'none' | 'image' | 'video'
  src: string
  poster: string
}

function parseWallpaper(raw: string): ParsedMedia {
  const trimmed = raw.trim()
  if (trimmed === '') return { kind: 'none', src: '', poster: '' }
  if (trimmed.startsWith('video:')) {
    const rest = trimmed.replace(/^(video:)+/, '')
    const pipe = rest.indexOf('|')
    const src = pipe >= 0 ? rest.slice(0, pipe) : rest
    const poster = pipe >= 0 ? rest.slice(pipe + 1) : ''
    return src ? { kind: 'video', src, poster } : { kind: 'none', src: '', poster: '' }
  }
  return { kind: 'image', src: trimmed, poster: '' }
}

function releaseVideo(video: HTMLVideoElement): void {
  try {
    video.pause()
    video.removeAttribute('src')
    video.load()
  } catch { /* Media element may already be torn down in non-browser hosts. */ }
}

/** Coordinates liquid-glass CSS custom properties, token overrides, and backdrop media. */
export class LiquidGlassLayer {
  private enabled = false
  private settings: LiquidGlassSettings = { ...LIQUID_GLASS_DEFAULTS }
  private tokenDisposer: (() => void) | undefined
  private styleDisposer: (() => void) | undefined
  private backdropEl: HTMLDivElement | null = null
  private mediaEl: HTMLImageElement | HTMLVideoElement | null = null
  private renderedKey = ''
  private disposed = false
  private readonly ctx: Context

  constructor(ctx: Context) {
    this.ctx = ctx
    void this.hydrateWallpaperOnBoot()
  }

  private async hydrateWallpaperOnBoot(): Promise<void> {
    try {
      const store = await loadWallpaperStore()
      if (this.disposed) return
      if (this.settings.wallpaper !== '') return
      if (this.settings.background === 'wallpaper') {
        const cur = store.customWallpapers.find(it => it.id === store.activeCustomId) || store.customWallpapers[0]
        if (cur && (cur.url || cur.poster)) {
          this.settings.wallpaper = cur.type === 'video'
            ? (cur.poster ? `video:${cur.url}|${cur.poster}` : `video:${cur.url}`)
            : (cur.url || cur.poster || '')
        }
      } else {
        const cur = BUILTIN_WALLPAPERS.find(it => it.id === store.activeBuiltinId) || BUILTIN_WALLPAPERS[0]
        if (cur) {
          this.settings.wallpaper = cur.type === 'video' ? `video:${cur.url}` : cur.url
        }
      }
      if (this.enabled) this.syncBackdrop()
    } catch { /* Wallpaper hydration failure falls back to the CSS gradient backdrop. */ }
  }

  private onVisibilityChange = (): void => {
    if (!(this.mediaEl instanceof HTMLVideoElement)) return
    if (document.hidden) {
      try { this.mediaEl.pause() } catch { /* noop */ }
    } else if (this.enabled) {
      void this.mediaEl.play().catch(() => {})
    }
  }

  private applyCssVariables(): void {
    const root = document.documentElement.style
    const bgBlur = Math.max(0, Math.min(40, this.settings.bgBlur))
    const opacity = Math.max(0.25, Math.min(0.92, this.settings.l1Opacity))
    const lensOpacity = Math.min(0.95, opacity + 0.06)
    const border = Math.max(0, Math.min(0.4, this.settings.l1Border))
    const rim = Math.min(0.85, border * 2.2)

    root.setProperty('--dsh-lg-blur', `${Math.max(0, Math.min(40, this.settings.l1Blur))}px`)
    root.setProperty('--dsh-lg-lens-blur', `${Math.max(0, Math.min(32, this.settings.lensBlur))}px`)
    root.setProperty('--dsh-lg-opacity', opacity.toFixed(3))
    root.setProperty('--dsh-lg-lens-opacity', lensOpacity.toFixed(3))
    root.setProperty('--dsh-lg-border', border.toFixed(3))
    root.setProperty('--dsh-lg-rim', rim.toFixed(3))
    root.setProperty('--dsh-lg-bg-blur', `${bgBlur}px`)
    root.setProperty('--dsh-lg-bg-scale', bgBlur > 0 ? (1 + bgBlur * 0.004).toFixed(3) : '1')
    root.setProperty('--dsh-lg-scrim', Math.max(0, Math.min(0.8, this.settings.l3MaskOpacity)).toFixed(3))
  }

  private ensureBackdrop(): HTMLDivElement {
    if (this.backdropEl !== null && this.backdropEl.isConnected) return this.backdropEl
    const existing = document.querySelector<HTMLDivElement>(`[${BACKDROP_ATTR}]`)
    if (existing !== null) {
      this.backdropEl = existing
      return existing
    }
    const wrapper = document.createElement('div')
    wrapper.setAttribute(BACKDROP_ATTR, '')
    wrapper.setAttribute('aria-hidden', 'true')
    const scrim = document.createElement('div')
    scrim.setAttribute('data-dsh-glass-scrim', '')
    wrapper.appendChild(scrim)
    document.body.prepend(wrapper)
    this.backdropEl = wrapper
    return wrapper
  }

  private clearMedia(): void {
    if (this.mediaEl instanceof HTMLVideoElement) releaseVideo(this.mediaEl)
    this.mediaEl?.remove()
    this.mediaEl = null
    this.renderedKey = ''
  }

  private resolveActiveMedia(): ParsedMedia {
    const explicit = parseWallpaper(this.settings.wallpaper)
    if (explicit.kind !== 'none') return explicit
    if (this.settings.background === 'gradient') {
      const fallback = BUILTIN_WALLPAPERS[0]
      if (fallback) return parseWallpaper(fallback.type === 'video' ? `video:${fallback.url}` : fallback.url)
    }
    return { kind: 'none', src: '', poster: '' }
  }

  private syncBackdrop(): void {
    const host = this.ensureBackdrop()
    const media = this.resolveActiveMedia()
    const key = `${media.kind}:${media.src}:${media.poster}`
    if (key === this.renderedKey) return
    this.clearMedia()
    this.renderedKey = key
    if (media.kind === 'none') return
    if (media.kind === 'video') {
      const video = document.createElement('video')
      video.setAttribute('data-dsh-glass-media', '')
      video.src = media.src
      if (media.poster) video.poster = media.poster
      video.muted = true
      video.loop = true
      video.autoplay = !document.hidden
      video.playsInline = true
      host.prepend(video)
      this.mediaEl = video
      if (!document.hidden) void video.play().catch(() => {})
      return
    }
    const img = document.createElement('img')
    img.setAttribute('data-dsh-glass-media', '')
    img.src = media.src
    img.alt = ''
    img.decoding = 'async'
    host.prepend(img)
    this.mediaEl = img
  }

  private mount(): void {
    document.documentElement.setAttribute(LIQUID_GLASS_ATTRIBUTE, 'true')
    this.styleDisposer ??= installLiquidGlassStyles()
    this.applyCssVariables()
    this.syncBackdrop()
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    this.tokenDisposer?.()
    this.tokenDisposer = this.ctx.theme.overrideTokens(OVERRIDE_SOURCE, LIQUID_GLASS_TOKEN_OVERRIDES)
  }

  private unmount(): void {
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    document.documentElement.removeAttribute(LIQUID_GLASS_ATTRIBUTE)
    for (const name of CSS_VARS) {
      document.documentElement.style.removeProperty(name)
    }
    this.clearMedia()
    this.backdropEl?.remove()
    this.backdropEl = null
    this.tokenDisposer?.()
    this.tokenDisposer = undefined
    this.styleDisposer?.()
    this.styleDisposer = undefined
  }

  /**
   * Reports whether liquid glass is currently active.
   * @returns Enabled flag.
   */
  public getEnabled(): boolean {
    return this.enabled
  }

  /**
   * Reads a shallow copy of the active settings.
   * @returns Current liquid-glass settings.
   */
  public getSettings(): LiquidGlassSettings {
    return { ...this.settings }
  }

  /**
   * Enables or disables liquid glass explicitly.
   * @param value Target enabled state.
   */
  public setEnabled(value: boolean): void {
    if (this.disposed || this.enabled === value) return
    this.enabled = value
    if (value) this.mount()
    else this.unmount()
  }

  /**
   * Applies a settings patch immediately when enabled.
   * @param partial Fields to merge into the active settings.
   */
  public updateSettings(partial: Partial<LiquidGlassSettings>): void {
    this.settings = { ...this.settings, ...partial }
    if (!this.enabled || this.disposed) return
    this.applyCssVariables()
    if (partial.wallpaper !== undefined || partial.background !== undefined) {
      this.syncBackdrop()
    }
  }

  /** Tears down all styles, token overrides, backdrop media, and listeners. */
  public dispose(): void {
    this.disposed = true
    this.enabled = false
    this.unmount()
  }
}
