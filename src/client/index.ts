/**
 * dsh-beautify client: theme skins applied the "maid-whale way" — direct body
 * token overrides, no theme-service register/setTheme for skins (which avoids
 * the registration race and change-loop entirely), persisted via localStorage.
 * Built-in light/dark/system still go through the theme service (they are
 * built-in, so no registration race).
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the theme service Context merge (ctx.theme) and its events.
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
// Type-only: pulls the settings shell's SlotMap merge (the 'settings.section' entry).
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: pulls the renderer's Context merge (ctx.slots / ctx.uiRenderer).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { BoundActions } from '@deepseek-ai/dsh-client-ui-slots'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import { DEFAULT_THEME_ID, DREAM_SKIN_PRESETS, NIGHT_SCRIM, buildAmbient, buildScrim, wallpaperForMode } from './themes.ts'
import { ASCII_SHARK_BACKDROP_ATTRIBUTE, mountAsciiSharkBackdrop, unmountAsciiSharkBackdrop } from './ascii-shark-backdrop.ts'
import type { DreamSkinPalette, WallpaperKnobs, WallpaperTweak } from './themes.ts'
import type { Wallpaper } from './wallpapers.ts'
import { applyGlass, applySelection, initWallpaperLayer, readGlass, readWallpaper, setWallpaper } from './wallpaper-layer.js'
import { initMaidSkin } from './maid-skin.ts'
import type { MaidSkinController } from './maid-skin.ts'
import { initMaidAtelier } from './maid-atelier-skin.ts'
import { initWhaleCursor, type CursorRenderer } from './whale-cursor.ts'
import { DEFAULT_CURSOR_RENDERER } from './cursor-native.ts'
import { LiquidGlassLayer } from './liquid-glass/theme-layer.ts'
import {
  LIQUID_GLASS_DEFAULTS,
  LIQUID_GLASS_LEVEL_KEY,
  LIQUID_GLASS_SETTINGS_KEY,
  readLiquidGlassSettings,
  type LiquidGlassSettings,
} from './liquid-glass/settings-store.ts'
import { en as liquidGlassEn, NS as LIQUID_GLASS_NS, zh as liquidGlassZh } from './liquid-glass/locales.ts'
import {
  DEFAULT_CURSOR_SKIN,
  readCursorUploads,
  writeCursorUploads,
  type CursorSkinId,
} from './cursor-images.ts'
import { initSettingsPerf } from './settings-perf.ts'
import { fetchDiagnostics, readCachedDiagnostics, standDownFeatures, writeCachedDiagnostics } from './conflict-status.ts'
import { buildCustomThemeSkin } from './custom-theme.ts'
import { createDreamSkinStore } from './settings-store.ts'
import { DreamSkinSettings } from './DreamSkinSettings.tsx'
import type { CustomThemeInput, DreamSkinInjected } from './DreamSkinSettings.tsx'
import { DEFAULT_SCRIM_STRENGTH } from '../dream-settings.ts'
import { en, zh, type BeautifyLocaleKey } from './locales.ts'
import { initModelProviderWatcher } from './model-provider-watcher.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Appearance settings, cursor, wallpaper, and widget copy. */
    'settings.beautify': BeautifyLocaleKey
  }
}

/** Locale namespace owned by the appearance section. */
const NS = 'settings.beautify'

/** Required services for themes, localized settings, and subagent presence. */
export const inject = ['theme', 'slots', 'workspaces', 'sessions', 'locale']

/** Renders nothing: ui-theme's appearance row is superseded by the 外观 section. */
const HiddenAppearanceRow = (): null => null

/** localStorage key for the persisted appearance prefs. */
const STORAGE_KEY = 'dsh-beautify:prefs'

/** Built-in modes that ride the theme service (no skin overrides). */
const BUILTIN_MODES = new Set(['system', 'light', 'dark'])

/** DSW tokens a skin overrides directly on <body>. */
const SKIN_TOKENS = [
  '--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2',
  '--dsw-alias-bg-layer-3', '--dsw-alias-bg-module-platform',
  '--dsw-alias-bg-multi-select', '--dsw-alias-bg-overlay', '--dsw-alias-bg-skeleton',
  '--dsw-alias-state-business-tertiary',
  '--dsw-alias-border-l1', '--dsw-alias-border-l2',
  '--dsw-alias-border-l2-darkmode-thin', '--dsw-alias-border-l3',
  '--dsw-alias-border-l4', '--dsw-alias-border-subtle',
  '--dsw-alias-brand-primary', '--dsw-alias-brand-text', '--dsw-alias-brand-primary-invert',
  '--dsw-alias-label-primary', '--dsw-alias-label-primary-bluish',
  '--dsw-alias-label-primary-dimmed', '--dsw-alias-label-primary-foreground',
  '--dsw-alias-label-primary-inverted', '--dsw-alias-label-secondary',
  '--dsw-alias-label-tertiary', '--dsw-alias-label-quaternary',
  '--dsw-alias-label-caption', '--dsw-alias-label-dimmed',
  '--dsw-alias-text-primary', '--dsw-alias-text-tertiary',
  '--dsw-alias-fill-tsp-secondary',
  '--dsw-alias-markdown-citation', '--dsw-alias-markdown-code-block',
  '--dsw-alias-markdown-code-block-banner', '--dsw-alias-markdown-code-segment-selected',
  '--dsw-alias-markdown-code-segment-unselected', '--dsw-alias-markdown-inline-code',
  '--dsw-alias-markdown-placeholder', '--dsw-alias-markdown-tag',
  '--dsw-alias-button-elevated-fill', '--dsw-alias-button-floating-fill',
  '--dsw-alias-button-floating-hover', '--dsw-alias-button-primary-fill',
  '--dsw-alias-button-primary-hover', '--dsw-alias-button-primary-dimmed',
  '--dsw-alias-button-tool-bar-fill', '--dsw-alias-button-tool-bar-fill-invisible',
  '--dsw-alias-button-tool-bar-hover', '--dsw-alias-button-ghost-active-fill',
  '--dsw-alias-button-ghost-active-border', '--dsw-alias-button-ghost-active-hover',
  '--dsw-alias-interactive-bg-hover', '--dsw-alias-interactive-bg-active',
  '--dsw-alias-interactive-bg-hover-solid',
  '--dsw-specific-bubble', '--dsw-specific-bubble-highlight',
  '--dsw-specific-input-major', '--dsw-specific-login-input',
  '--dsw-specific-menu', '--dsw-specific-selector', '--dsw-specific-sidebar-fill',
  '--dsw-specific-sidebar-nav-item-active', '--dsw-specific-sidebar-nav-item-active-accent',
  '--dsw-specific-sidebar-nav-item-hover', '--dsw-specific-tip',
] as const

/**
 * Tokens that wallpaper-layer.css redefines while a WE wallpaper is active
 * (transparent frame, border/label contrast, frosted glass). Inline skin
 * values would outrank those stylesheet rules and hide the wallpaper layer,
 * so applySkin skips them while `data-we-wallpaper` is set.
 */
const WE_OVERRIDDEN_TOKENS = new Set<string>([
  '--dsw-alias-bg-base',
  '--dsw-alias-bg-layer-1',
  '--dsw-alias-bg-layer-2',
  '--dsw-alias-bg-layer-3',
  '--dsw-alias-bg-module-platform',
  '--dsw-alias-bg-multi-select',
  '--dsw-alias-bg-overlay',
  '--dsw-alias-bg-skeleton',
  '--dsw-specific-sidebar-fill',
  '--dsw-specific-login-input',
  '--dsw-specific-tip',
  '--dsw-alias-border-l1',
  '--dsw-alias-border-l2',
  '--dsw-alias-border-l2-darkmode-thin',
  '--dsw-alias-border-l3',
  '--dsw-alias-border-l4',
  '--dsw-alias-border-subtle',
  '--dsw-alias-label-primary',
  '--dsw-alias-label-primary-bluish',
  '--dsw-alias-label-primary-dimmed',
  '--dsw-alias-label-primary-foreground',
  '--dsw-alias-label-primary-inverted',
  '--dsw-alias-label-secondary',
  '--dsw-alias-label-tertiary',
  '--dsw-alias-label-quaternary',
  '--dsw-alias-label-caption',
  '--dsw-alias-label-dimmed',
  '--dsw-alias-text-primary',
  '--dsw-alias-text-tertiary',
  '--dsw-alias-fill-tsp-secondary',
  '--dsw-alias-markdown-citation',
  '--dsw-alias-markdown-code-block',
  '--dsw-alias-markdown-code-block-banner',
  '--dsw-alias-markdown-code-segment-selected',
  '--dsw-alias-markdown-code-segment-unselected',
  '--dsw-alias-markdown-inline-code',
  '--dsw-alias-markdown-placeholder',
  '--dsw-alias-markdown-tag',
  '--dsw-alias-button-elevated-fill',
  '--dsw-alias-button-floating-fill',
  '--dsw-alias-button-floating-hover',
  '--dsw-alias-button-primary-fill',
  '--dsw-alias-button-primary-hover',
  '--dsw-alias-button-primary-dimmed',
  '--dsw-alias-button-tool-bar-fill',
  '--dsw-alias-button-tool-bar-fill-invisible',
  '--dsw-alias-button-tool-bar-hover',
  '--dsw-alias-button-ghost-active-fill',
  '--dsw-alias-button-ghost-active-border',
  '--dsw-alias-button-ghost-active-hover',
  '--dsw-alias-interactive-bg-hover',
  '--dsw-alias-interactive-bg-active',
  '--dsw-alias-interactive-bg-hover-solid',
  '--dsw-specific-bubble',
  '--dsw-specific-input-major',
  '--dsw-specific-sidebar-nav-item-hover',
  '--dsw-specific-sidebar-nav-item-active',
  '--dsw-specific-sidebar-nav-item-active-accent',
])

/** Persisted appearance state (browser-local, refresh-safe). */
interface StoredPrefs {
  themeId: string
  scrimStrength: number
  customTheme?: CustomThemeInput
  /** Whale cursor master switch; off falls back to the native OS cursor. */
  cursorEnabled: boolean
  /** Whale cursor art skin; `whale` built-in, `custom` user-authored. */
  cursorSkin: CursorSkinId
  /** Whale cursor render size in px (24..64). */
  cursorSize: number
  /** Per-state enable map; false keeps the native cursor for that state. */
  cursorStateOverrides: Record<string, boolean>
  /** How the art is drawn: follow-layer sprite or native CSS cursor. */
  cursorRenderer: CursorRenderer
}

/** Read persisted prefs, falling back to defaults on malformed or missing data. */
function readPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) {
      return {
        themeId: DEFAULT_THEME_ID,
        scrimStrength: DEFAULT_SCRIM_STRENGTH,
        cursorEnabled: true,
        cursorSkin: DEFAULT_CURSOR_SKIN,
        cursorSize: 48,
        cursorStateOverrides: {},
        cursorRenderer: DEFAULT_CURSOR_RENDERER,
      }
    }
    const parsed = JSON.parse(raw) as Partial<StoredPrefs>
    const cursorSkin: CursorSkinId = parsed.cursorSkin === 'custom'
      || parsed.cursorSkin === 'minimal'
      || parsed.cursorSkin === 'whale-classic'
      || parsed.cursorSkin === 'whale'
      ? parsed.cursorSkin : DEFAULT_CURSOR_SKIN
    return {
      themeId: parsed.themeId === 'mist-ocean' ? DEFAULT_THEME_ID
        : typeof parsed.themeId === 'string' ? parsed.themeId : DEFAULT_THEME_ID,
      scrimStrength: typeof parsed.scrimStrength === 'number'
        ? parsed.scrimStrength
        : DEFAULT_SCRIM_STRENGTH,
      cursorEnabled: parsed.cursorEnabled !== false,
      cursorSkin,
      cursorSize: typeof parsed.cursorSize === 'number'
        ? Math.min(64, Math.max(24, parsed.cursorSize))
        : 48,
      cursorStateOverrides: typeof parsed.cursorStateOverrides === 'object'
        ? parsed.cursorStateOverrides
        : {},
      cursorRenderer: parsed.cursorRenderer === 'follower' ? 'follower' : DEFAULT_CURSOR_RENDERER,
      ...(parsed.customTheme === undefined ? {} : { customTheme: parsed.customTheme }),
    }
  } catch {
    return {
      themeId: DEFAULT_THEME_ID,
      scrimStrength: DEFAULT_SCRIM_STRENGTH,
      cursorEnabled: true,
      cursorSkin: DEFAULT_CURSOR_SKIN,
      cursorSize: 48,
      cursorStateOverrides: {},
      cursorRenderer: DEFAULT_CURSOR_RENDERER,
    }
  }
}

/** Persist appearance prefs. Quota/private-mode failures must not break the
 * calling action chain (the in-memory state stays authoritative). */
function writePrefs(prefs: StoredPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch { /* storage full or blocked; keep the UI working unpersisted */ }
}

/** The maid-whale theme id whose chrome (frames + ornaments) mounts. */
const MAID_THEME_ID = 'maid-whale'
const MAID_ATELIER_THEME_ID = 'maid-atelier'
const LIQUID_THEME_ID = 'liquid-glass'

/**
 * Skins whose palette is a fixed brand colour but whose *surfaces* repaint for
 * the host's dark appearance (night artwork, deeper panels).
 *
 * Their `definition.colorScheme` necessarily stays `light` — it describes the
 * palette, not the appearance — so anything that has to choose between a light
 * and a dark surface (the settings modal) cannot read `colorScheme` for them.
 * Projected onto <body> as `data-dsh-skin-adaptive` so stylesheets can follow
 * the host appearance instead of the preset's static scheme.
 */
const ADAPTIVE_SKINS = new Set([MAID_THEME_ID, MAID_ATELIER_THEME_ID])

/** DOM event the whale widget listens to for the baby-whale parade. */
const SUBAGENT_EVENT = 'dshw:subagents'

/**
 * Watch the current session's subagent catalog and relay the direct-child
 * identities to the balance whale through a DOM event. The whale widget turns
 * it into the baby-whale parade: one small whale per subagent, lifecycled
 * 1:1 with the subagent session (appear together, leave together), a cry per
 * arrival (staggered when several arrive at once), and a numeric bubble.
 * A ready request replays the current identities so a late-loaded widget does
 * not miss existing subagents. The watcher is absent on minimal hosts.
 */
function initSubagentWatcher(ctx: ClientContext): () => void {
  let disposed = false
  const list = ctx.sessions.list
  const readIds = (): string[] => {
    const snapshot = list.getSnapshot()
    const current = Object.values(snapshot.byId).find(session => (session.retainedBy.mainView ?? 0) > 0)
    if (current === undefined) return []
    return (current.projectionValues?.subagentCatalog ?? []).map(entry => entry.id)
  }
  let lastIds = readIds()
  const emit = (): void => {
    window.dispatchEvent(new CustomEvent(SUBAGENT_EVENT, { detail: { ids: lastIds } }))
  }
  const sync = (): void => {
    if (disposed) return
    try {
      const ids = readIds()
      const changed = ids.length !== lastIds.length || ids.some((id, i) => id !== lastIds[i])
      if (changed) {
        lastIds = ids
        emit()
      }
    } catch { /* never let a watcher tick break the host */ }
  }
  const replay = (): void => { if (!disposed) emit() }
  window.addEventListener('dshw:subagents-ready', replay)
  const unsubscribe = list.subscribe(() => { sync() })
  return () => {
    disposed = true
    window.removeEventListener('dshw:subagents-ready', replay)
    try { unsubscribe() } catch { /* noop */ }
  }
}

/**
 * Dedicated fixed layer under the app frame (z-index -3) that carries a
 * blurred theme wallpaper; `filter: blur()` cannot apply to a CSS background,
 * so blurred wallpapers render here instead of the body background. Null when
 * no theme wallpaper needs it.
 */
/**
 * Palette the readability scrim is built from, given the host appearance.
 *
 * palette.background doubles as the scrim colour, so a light-only branded
 * palette keeps washing the backdrop with paper white even while the host is
 * dark — and the shell paints that scrim over the night artwork, because this
 * value is what ends up in --dsw-alias-bg-base. In dark appearance the maid
 * skins therefore turned a midnight palette into a mid grey-blue surface; see
 * themes.ts NIGHT_SCRIM for the measurements.
 *
 * Only the scrim colour is swapped: every other token (panels, accents, ink)
 * still comes from the preset's own palette, which is the point of a fixed
 * brand palette. Custom themes and dark-native presets have no entry and keep
 * their palette's colour.
 */
function scrimPalette(themeId: string, palette: DreamSkinPalette): DreamSkinPalette {
  if (!document.body.hasAttribute('data-ds-dark-theme')) return palette
  const night = NIGHT_SCRIM[themeId]
  return night === undefined ? palette : { ...palette, background: night }
}

let themeWallpaperEl: HTMLDivElement | null = null

function setThemeWallpaperLayer(
  palette: DreamSkinPalette,
  wallpaper: Wallpaper,
  strength: number,
  tweak?: Partial<WallpaperTweak>,
): void {
  if (themeWallpaperEl === null) {
    themeWallpaperEl = document.createElement('div')
    themeWallpaperEl.style.cssText = 'position:fixed;inset:0;z-index:-3;background-size:cover;background-repeat:no-repeat;pointer-events:none;'
    document.body.appendChild(themeWallpaperEl)
  }
  themeWallpaperEl.style.background = buildScrim(palette, wallpaper, strength, tweak)
  const blur = Math.max(0, typeof tweak?.blur === 'number' ? tweak.blur : 0)
  themeWallpaperEl.style.filter = blur > 0 ? `blur(${blur}px)` : ''
}

function removeThemeWallpaperLayer(): void {
  if (themeWallpaperEl !== null) {
    themeWallpaperEl.remove()
    themeWallpaperEl = null
  }
}

/**
 * Shift a hex palette color toward white (positive ratio) or black (negative
 * ratio). Hover/active surfaces need a step above the flat panel they sit on;
 * a bare palette color would equal the panel and vanish (the settings nav on
 * `panelAlt`).
 * @param hex - `#rgb` or `#rrggbb` palette color.
 * @param ratio - blend amount in (-1, 1); sign picks the blend target.
 * @returns an `rgb(...)` color string.
 */
function shiftHex(hex: string, ratio: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h
  const num = Number.parseInt(full, 16)
  if (full.length !== 6 || Number.isNaN(num)) return hex
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  const a = Math.min(1, Math.abs(ratio))
  const target = ratio > 0 ? 255 : 0
  const mix = (c: number): number => Math.round(c + (target - c) * a)
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`
}

/** Relative luminance of a hex color (0 = black, 1 = white), for choosing the hover step direction. */
function shiftLuma(hex: string): number {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h
  const num = Number.parseInt(full, 16)
  if (full.length !== 6 || Number.isNaN(num)) return 0.5
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** Convert a hex color to an `rgba(...)` string with the given alpha. */
function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h
  const num = Number.parseInt(full, 16)
  if (full.length !== 6 || Number.isNaN(num)) return hex
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha))})`
}

/** Features this session must not mount because an upstream plugin owns them. */
let standDown: ReadonlySet<string> = new Set()

/** Apply a skin by writing DSW tokens directly on <body> — the maid-whale way,
 * no theme-service registration. Empty/unknown ids clear the overrides.
 */
function applySkin(themeId: string, scrimStrength: number, custom?: CustomThemeInput): void {
  const style = document.body.style
  // While a WE wallpaper is active, its stylesheet rules own the frame/glass
  // tokens; inline skin values must not outrank them or the wallpaper hides.
  const weActive = document.body.hasAttribute('data-we-wallpaper')
  // Any skin repaints the frame, so a leftovers backdrop/motion from the
  // previous theme is dropped here and re-armed below only when it applies.
  // Re-applying the ocean theme itself (a knob tweak, a preference sync) keeps
  // the running sim: re-seeding it would make the sharks jump.
  const oceanPreset = DREAM_SKIN_PRESETS.find(p => p.id === themeId)
  const keepOcean = oceanPreset?.backgroundOnly === true
    && !standDown.has('theme')
    && document.body.hasAttribute(ASCII_SHARK_BACKDROP_ATTRIBUTE)
  if (!keepOcean) {
    unmountAsciiSharkBackdrop()
  }
  const clear = (): void => {
    for (const token of SKIN_TOKENS) {
      if (weActive && WE_OVERRIDDEN_TOKENS.has(token)) continue
      style.removeProperty(token)
    }
  }
  // A user-installed Dream Skin owns the palette. Painting ours on top would
  // fight it token by token, so stand down entirely: clear whatever this
  // session painted and let the host (or theirs) stay in charge.
  if (standDown.has('theme')) {
    clear()
    document.body.removeAttribute('data-dsh-skin-mode')
    document.body.removeAttribute('data-dsh-skin-adaptive')
    return
  }
  // 纯背景主题（ASCII Sharks）：只铺背景，不接管任何设计令牌，宿主布局与配色原样保留。
  if (oceanPreset?.backgroundOnly === true) {
    clear()
    document.body.removeAttribute('data-dsh-skin-mode')
    document.body.removeAttribute('data-dsh-skin-adaptive')
    removeThemeWallpaperLayer()
    if (!keepOcean) mountAsciiSharkBackdrop()
    return
  }
  const skin = themeId === 'custom'
    ? (() => {
      // custom 主题无明暗信息：清掉标记，回退宿主偏好判断
      document.body.removeAttribute('data-dsh-skin-mode')
      document.body.removeAttribute('data-dsh-skin-adaptive')
      return buildCustomThemeSkin(custom)
    })()
    : (() => {
      const preset = DREAM_SKIN_PRESETS.find(p => p.id === themeId)
      if (preset === undefined) return undefined
      // 发布主题明暗：设置页背景（settings-perf）据此适配暗/亮，
      // 不依赖宿主偏好 data-ds-dark-theme（宿主亮色 + 暗色主题时会误判）。
      document.body.setAttribute('data-dsh-skin-mode', preset.definition.colorScheme)
      // 固定品牌色但会随宿主明暗换皮的皮肤（女仆系）：声明自己是自适应的，
      // 让只认明暗、不认色系的表面（设置弹窗）跟随宿主而不是色系。
      document.body.toggleAttribute('data-dsh-skin-adaptive', ADAPTIVE_SKINS.has(themeId))
      // The wallpaper must be resolved at paint time, not from the frozen
      // preset: presets that ship a night artwork keep their palette but swap
      // the backdrop, and this token is the only thing the shell paints.
      const wallpaper = wallpaperForMode(themeId, document.body.hasAttribute('data-ds-dark-theme'))
        ?? preset.wallpaper
      return { palette: preset.palette, wallpaper }
    })()
  if (skin === undefined) {
    // custom 主题无明暗信息：清掉标记，回退宿主偏好判断
    if (themeId !== 'custom') document.body.removeAttribute('data-dsh-skin-mode')
    document.body.removeAttribute('data-dsh-skin-adaptive')
    clear()
    removeThemeWallpaperLayer()

    applyGlass()
    return
  }
  // Global wallpaper knobs: blur/focus/scrim apply to any wallpaper source.
  const wp = readWallpaper()
  const blur = Math.max(0, wp.blur)
  // A blurred wallpaper needs its own layer (filter can't target a background);
  // the frame then sits on a plain palette wash. Sharp wallpapers stay on the
  // body background, which keeps blur=0 on the preset defaults free of layers.
  const useLayer = skin.wallpaper !== undefined && blur > 0
  const focus: Partial<WallpaperTweak> = {}
  if (wp.focusX >= 0) focus.focusX = wp.focusX
  if (wp.focusY >= 0) focus.focusY = wp.focusY
  const scrim = wp.scrim >= 0 ? wp.scrim : scrimStrength
  // The scrim colour has to follow the artwork it covers: a light preset in a
  // dark host otherwise paints its paper wash over the night palace.
  const bgPalette = scrimPalette(themeId, skin.palette)
  if (useLayer && skin.wallpaper !== undefined) {
    setThemeWallpaperLayer(bgPalette, skin.wallpaper, scrim, { blur, ...focus })
  } else {
    removeThemeWallpaperLayer()
  }
  const bg = !useLayer && skin.wallpaper !== undefined
    ? buildScrim(bgPalette, skin.wallpaper, scrim, focus)
    : buildAmbient(bgPalette)
  const set = (token: string, value: string): void => {
    if (weActive && WE_OVERRIDDEN_TOKENS.has(token)) return
    style.setProperty(token, value)
  }
  set('--dsw-alias-bg-base', bg)
  set('--dsw-alias-bg-layer-1', skin.palette.panel)
  set('--dsw-alias-bg-layer-2', skin.palette.panelAlt)
  set('--dsw-alias-bg-layer-3', skin.palette.panelAlt)
  set('--dsw-alias-bg-module-platform', skin.palette.panel)
  set('--dsw-alias-bg-multi-select', skin.palette.panelAlt)
  set('--dsw-alias-bg-overlay', skin.palette.panelAlt)
  set('--dsw-alias-bg-skeleton', skin.palette.panelAlt)
  set('--dsw-alias-state-business-tertiary', skin.palette.panelAlt)
  set('--dsw-alias-border-l1', skin.palette.line)
  set('--dsw-alias-border-l2', skin.palette.line)
  set('--dsw-alias-border-l2-darkmode-thin', skin.palette.line)
  set('--dsw-alias-border-l3', skin.palette.line)
  set('--dsw-alias-border-l4', skin.palette.line)
  set('--dsw-alias-border-subtle', skin.palette.line)
  set('--dsw-alias-brand-primary', skin.palette.accent)
  set('--dsw-alias-brand-text', skin.palette.text)
  // The brand wordmark's HARNESS plate draws the badge plate in currentColor
  // (label-primary) and knocks its letters out in the inverted alias; without a
  // contrast-matched override the plate and letters collide (white on white).
  const textLight = shiftLuma(skin.palette.text) >= 0.5
  const inverted = textLight ? '#0d0f14' : '#ffffff'
  set('--dsw-alias-brand-primary-invert', inverted)
  set('--dsw-alias-label-primary-foreground', inverted)
  set('--dsw-alias-label-primary-inverted', inverted)
  set('--dsw-alias-label-primary', skin.palette.text)
  set('--dsw-alias-label-primary-bluish', skin.palette.muted)
  set('--dsw-alias-label-primary-dimmed', skin.palette.muted)
  set('--dsw-alias-label-secondary', skin.palette.muted)
  // Tertiary/caption/dimmed/quaternary stay on the palette's muted family so
  // reasoning rows, helper text, and seat labels never fall back to the base
  // theme's near-white gray.
  set('--dsw-alias-label-tertiary', skin.palette.muted)
  set('--dsw-alias-label-quaternary', skin.palette.muted)
  set('--dsw-alias-label-caption', skin.palette.muted)
  set('--dsw-alias-label-dimmed', skin.palette.muted)
  // Settings/model sections reference the text-* and border-subtle aliases that
  // the platform CSS does not define; overriding them inline keeps those lists
  // on the palette instead of the light-mode literals they fall back to.
  set('--dsw-alias-text-primary', skin.palette.text)
  set('--dsw-alias-text-tertiary', skin.palette.muted)
  set('--dsw-alias-fill-tsp-secondary', skin.palette.panelAlt)
  // Markdown chips (inline code, tags, citations, code blocks) must follow the
  // palette family or they stay on the platform's near-white while the text
  // inside turns light — the white-on-white nouns in model output.
  set('--dsw-alias-markdown-citation', skin.palette.panelAlt)
  set('--dsw-alias-markdown-code-block', skin.palette.panelAlt)
  set('--dsw-alias-markdown-code-block-banner', skin.palette.panel)
  set('--dsw-alias-markdown-code-segment-selected', skin.palette.panel)
  set('--dsw-alias-markdown-code-segment-unselected', skin.palette.panelAlt)
  set('--dsw-alias-markdown-inline-code', skin.palette.panelAlt)
  set('--dsw-alias-markdown-placeholder', skin.palette.muted)
  set('--dsw-alias-markdown-tag', skin.palette.panelAlt)
  // Specific surfaces must follow the palette's light/dark family or bubbles
  // and inputs stay on the base theme's near-white while text turns light.
  set('--dsw-specific-bubble', skin.palette.panel)
  set('--dsw-specific-bubble-highlight', skin.palette.panelAlt)
  set('--dsw-specific-input-major', skin.palette.panel)
  set('--dsw-specific-login-input', skin.palette.panel)
  set('--dsw-specific-menu', skin.palette.panelAlt)
  set('--dsw-specific-selector', skin.palette.panelAlt)
  set('--dsw-specific-sidebar-fill', skin.palette.panel)
  // Nav hover/active must step off the flat panel (the settings nav sits on
  // panelAlt): lighter panels darken, darker panels lighten. A bare palette
  // color would equal the background and the hover/active state would vanish.
  const panelLight = shiftLuma(skin.palette.panelAlt) >= 0.5
  set('--dsw-specific-sidebar-nav-item-hover', shiftHex(skin.palette.panelAlt, panelLight ? -0.09 : 0.09))
  set('--dsw-specific-sidebar-nav-item-active', shiftHex(skin.palette.panelAlt, panelLight ? -0.16 : 0.16))
  set('--dsw-specific-sidebar-nav-item-active-accent', shiftHex(skin.palette.panelAlt, panelLight ? -0.16 : 0.16))
  set('--dsw-specific-tip', skin.palette.panelAlt)
  // New-session bar and floating pills follow the palette, or they stay on the
  // stock near-white while every surface around them turns dark.
  set('--dsw-alias-button-elevated-fill', skin.palette.panel)
  set('--dsw-alias-button-floating-fill', skin.palette.panel)
  set('--dsw-alias-button-floating-hover', skin.palette.panelAlt)
  // Buttons and interactive hover states (settings rows, menus, pills, the
  // scroll-to-bottom pill) follow the palette too; primary keeps the accent.
  set('--dsw-alias-button-primary-fill', skin.palette.accent)
  set('--dsw-alias-button-primary-hover', skin.palette.accentAlt)
  set('--dsw-alias-button-primary-dimmed', skin.palette.panelAlt)
  set('--dsw-alias-button-tool-bar-fill', skin.palette.panel)
  set('--dsw-alias-button-tool-bar-fill-invisible', skin.palette.panel)
  set('--dsw-alias-button-tool-bar-hover', skin.palette.panelAlt)
  set('--dsw-alias-button-ghost-active-fill', skin.palette.panelAlt)
  set('--dsw-alias-button-ghost-active-border', skin.palette.line)
  set('--dsw-alias-button-ghost-active-hover', skin.palette.panelAlt)
  set('--dsw-alias-interactive-bg-hover', skin.palette.panelAlt)
  set('--dsw-alias-interactive-bg-active', skin.palette.panelAlt)
  set('--dsw-alias-interactive-bg-hover-solid', skin.palette.panelAlt)
  // Global glass: any theme blurs the panels through the shared glass store.
  // Outside WE the flat surfaces go translucent so the wallpaper shows through
  // the frosted glass; WE owns its own translucent surfaces.
  applyGlass()
  const glass = readGlass()
  if (glass.blur > 0 && !weActive) {
    const alpha = 0.5 + (Math.min(glass.blur, 40) / 40) * 0.35
    style.setProperty('--dsw-specific-input-major', hexToRgba(skin.palette.panel, alpha))
    style.setProperty('--dsw-specific-bubble', hexToRgba(skin.palette.panel, alpha))
    style.setProperty('--dsw-specific-menu', hexToRgba(skin.palette.panelAlt, alpha))
  }

}

/** Migrate the previous local settings without allowing them to override future edits. */
function readInitialLiquidGlassSettings(): LiquidGlassSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(LIQUID_GLASS_SETTINGS_KEY) || '{}') as unknown
    const patch = readLiquidGlassSettings(stored)
    const previousLevel = localStorage.getItem(LIQUID_GLASS_LEVEL_KEY)
    return {
      ...LIQUID_GLASS_DEFAULTS,
      ...patch,
      enabled: previousLevel === null ? patch.enabled ?? false : previousLevel !== 'off',
    }
  } catch {
    return { ...LIQUID_GLASS_DEFAULTS }
  }
}

/** Apply the complete optical settings document exposed by the upstream controls. */
function initLiquidGlass(ctx: ClientContext, initial: LiquidGlassSettings) {
  let layer: LiquidGlassLayer | null = null
  let current = initial

  const applySettings = (): void => {
    try {
      localStorage.setItem(LIQUID_GLASS_SETTINGS_KEY, JSON.stringify(current))
      localStorage.removeItem(LIQUID_GLASS_LEVEL_KEY)
    } catch { /* Storage is optional; the in-memory store remains authoritative. */ }
    try {
      // A user-installed liquid-glass theme already paints this surface; a
      // second shader layer would double the blur cost and fight its tokens.
      if (current.enabled && !standDown.has('glass')) {
        if (layer === null) layer = new LiquidGlassLayer(ctx)
        layer.updateSettings(current)
        layer.setEnabled(true)
      } else {
        layer?.setEnabled(false)
      }
      applyGlass()
    } catch { /* A visual feature must not break the host. */ }
  }

  const update = (patch: Partial<LiquidGlassSettings>): void => {
    current = { ...current, ...patch }
    applySettings()
  }

  applySettings()
  return {
    update,
    dispose: (): void => {
      try { layer?.dispose() } catch { /* noop */ }
      layer = null
      applyGlass()
    },
  }
}

export function apply(ctx: ClientContext): void {
  // Decide what to stand down on *before* anything paints. The cached verdict
  // comes from the previous run; the host refreshes it below, and a change
  // takes effect on the next start (the set of installed plugins cannot change
  // mid-session, so acting immediately would only buy a flash of one palette).
  let disposed = false
  const cachedDiagnostics = readCachedDiagnostics()
  standDown = standDownFeatures(cachedDiagnostics)
  void fetchDiagnostics().then((live) => {
    if (disposed || live === undefined) return
    const changed = JSON.stringify(live.delegated) !== JSON.stringify(cachedDiagnostics.delegated)
    writeCachedDiagnostics(live)
    if (!changed) return
    // Applied on the next start, by design: unmounting a skin mid-session makes
    // the page flash from one palette to another for no benefit.
    console.info('[dsh-beautify] 插件冲突状态已变化，将在下次启动时生效。')
  })
  ctx.effect(() => [
    ctx.locale.register(NS, { zh, en }),
    ctx.locale.register(LIQUID_GLASS_NS, { zh: liquidGlassZh, en: liquidGlassEn }),
  ], 'dsh-beautify: appearance dictionaries')
  initWallpaperLayer(ctx)
  const liquidSettings = readInitialLiquidGlassSettings()
  const store = createDreamSkinStore()
  const liquidController = initLiquidGlass(ctx, liquidSettings)
  // Skin-independent performance overrides for the settings surface (mask
  // backdrop-filter drop + off-screen row skipping); disposed with the plugin.
  const disposeSettingsPerf = initSettingsPerf()
  // Baby-whale parade relay: current session's subagent count → DOM event.
  ctx.effect(() => initSubagentWatcher(ctx), 'dsh-beautify: subagent watcher')
  ctx.effect(() => initModelProviderWatcher(ctx), 'dsh-beautify: model provider watcher')

  let bound: BoundActions<typeof store> | undefined
  let liquidReturnThemeId: string | null = null
  let liquidViewSettings: LiquidGlassSettings = liquidSettings
  const liquidListeners = new Set<() => void>()
  const emitLiquid = (): void => {
    for (const listener of liquidListeners) listener()
  }
  const applyLiquidPatch = (patch: Partial<LiquidGlassSettings>): void => {
    liquidViewSettings = { ...liquidViewSettings, ...patch }
    liquidController.update(patch)
    emitLiquid()
  }
  const liquidSet = <K extends keyof LiquidGlassSettings>(key: K, value: LiquidGlassSettings[K]): void => {
    applyLiquidPatch({ [key]: value })
  }
  const setLiquidEnabled = (enabled: boolean): void => {
    if (enabled === liquidViewSettings.enabled) return
    if (enabled) {
      const current = readPrefs()
      liquidReturnThemeId = current.themeId === LIQUID_THEME_ID ? DEFAULT_THEME_ID : current.themeId
      const next = readPrefs()
      next.themeId = LIQUID_THEME_ID
      writePrefs(next)
      applySelection('', { restoreMaid: false })
      applySkin('', next.scrimStrength, next.customTheme)
      syncMaidSkin(LIQUID_THEME_ID)
      bound?.syncSkinPreference(LIQUID_THEME_ID)
      applyLiquidPatch({ enabled: true })
      return
    }
    applyLiquidPatch({ enabled: false })
    const restore = liquidReturnThemeId ?? DEFAULT_THEME_ID
    const next = readPrefs()
    next.themeId = restore
    writePrefs(next)
    if (BUILTIN_MODES.has(restore)) {
      ctx.theme.setTheme(restore)
      applySkin('', next.scrimStrength, next.customTheme)
      bound?.syncSkinPreference(restore)
    } else {
      applySkin(restore, next.scrimStrength, next.customTheme)
      bound?.syncSkinPreference(restore)
    }
    syncMaidSkin(restore)
    liquidReturnThemeId = null
  }
  const applyLiquidPreset = (patch: Partial<LiquidGlassSettings>): void => {
    const { enabled, ...rest } = patch
    if (Object.keys(rest).length > 0) applyLiquidPatch(rest)
    if (enabled !== undefined) setLiquidEnabled(enabled)
  }
  const liquidGlassFace: DreamSkinInjected['liquidGlass'] = {
    get: () => liquidViewSettings,
    subscribe: (listener) => {
      liquidListeners.add(listener)
      return () => { liquidListeners.delete(listener) }
    },
    t: ctx.locale.bind(LIQUID_GLASS_NS),
    setEnabled: setLiquidEnabled,
    applyPreset: applyLiquidPreset,
    setL1Blur: (value: number) => { liquidSet('l1Blur', value) },
    setL1Opacity: (value: number) => { liquidSet('l1Opacity', value) },
    setL1Border: (value: number) => { liquidSet('l1Border', value) },
    setLensBlur: (value: number) => { liquidSet('lensBlur', value) },
    setL3MaskOpacity: (value: number) => { liquidSet('l3MaskOpacity', value) },
    setBackground: (value: 'gradient' | 'wallpaper') => { liquidSet('background', value) },
    setWallpaper: (value: string) => { liquidSet('wallpaper', value) },
    setBgBlur: (value: number) => { liquidSet('bgBlur', value) },
  }

  // Maid chrome (frames + ornaments / atelier layers): mounted only while one
  // of the maid themes is selected, disposed on every switch, mode follows the
  // host dark theme.
  let maid: MaidSkinController | undefined
  let atelier: MaidSkinController | undefined
  const syncMaidSkin = (themeId: string): void => {
    // A user-installed maid-atelier owns both maid themes; ours would stack a
    // second set of frames on the same page.
    const maidFree = !standDown.has('maid')
    const wantsMaid = maidFree && themeId === MAID_THEME_ID
    const wantsAtelier = maidFree && themeId === MAID_ATELIER_THEME_ID
    if (wantsMaid && maid === undefined) {
      maid = initMaidSkin()
      const dark = document.body.hasAttribute('data-ds-dark-theme')
      maid.setMode(dark ? 'dark' : 'light')
    } else if (!wantsMaid && maid !== undefined) {
      maid.dispose()
      maid = undefined
    }
    if (wantsAtelier && atelier === undefined) {
      atelier = initMaidAtelier()
    } else if (!wantsAtelier && atelier !== undefined) {
      atelier.dispose()
      atelier = undefined
    }
  }
  const darkObserver = new MutationObserver(() => {
    const dark = document.body.hasAttribute('data-ds-dark-theme')
    if (maid !== undefined) maid.setMode(dark ? 'dark' : 'light')
    if (atelier !== undefined) atelier.setMode(dark ? 'dark' : 'light')
    // Repaint the skin's backdrop. `--dsw-alias-bg-base` is the only wallpaper
    // the shell paints, and it is written by applySkin — syncBackdrop() also
    // swaps body.background-image, but that sits underneath the shell and is
    // never seen. Without this call a preset with a night artwork kept its
    // light-palace scrim through every appearance switch.
    const current = readPrefs()
    if (!BUILTIN_MODES.has(current.themeId)) {
      applySkin(current.themeId, current.scrimStrength, current.customTheme)
    }
  })
  darkObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })

  // Restore persisted state: built-in modes via the theme service, skins via
  // direct body overrides.
  const prefs = readPrefs()
  // DeepSeek whale cursor over the app; gated by the master switch only.
  // `cursorEnabled` is a live binding so toggling it from settings re-evaluates
  // the gate without remounting the cursor.
  let cursorEnabled = prefs.cursorEnabled
  const cursor = initWhaleCursor(
    () => cursorEnabled,
    prefs.cursorSkin,
    prefs.cursorSize,
    false,
    prefs.cursorRenderer,
  )
  cursor.setStateOverrides(prefs.cursorStateOverrides)
  if (liquidSettings.enabled && !standDown.has('glass')) {
    liquidReturnThemeId = prefs.themeId === LIQUID_THEME_ID ? DEFAULT_THEME_ID : prefs.themeId
    const next = readPrefs()
    next.themeId = LIQUID_THEME_ID
    writePrefs(next)
    applySkin('', next.scrimStrength, next.customTheme)
    syncMaidSkin(LIQUID_THEME_ID)
  } else {
    const initialTheme = prefs.themeId === LIQUID_THEME_ID ? DEFAULT_THEME_ID : prefs.themeId
    if (initialTheme !== prefs.themeId) {
      const next = readPrefs()
      next.themeId = initialTheme
      writePrefs(next)
    }
    if (BUILTIN_MODES.has(initialTheme)) {
      ctx.theme.setTheme(initialTheme)
      applySkin('', prefs.scrimStrength, prefs.customTheme)
    } else {
      applySkin(initialTheme, prefs.scrimStrength, prefs.customTheme)
    }
    syncMaidSkin(initialTheme)
  }

  // Mirror built-in-mode changes; re-apply the skin after a mode switch so the
  // theme-service presenter does not leave our token overrides behind.
  ctx.on('theme/change', (snapshot: ThemeSnapshot) => {
    const current = readPrefs()
    if (BUILTIN_MODES.has(current.themeId)) {
      bound?.syncPreference(snapshot.preference, snapshot.revision)
    } else {
      bound?.syncSkinPreference(current.themeId)
      applySkin(current.themeId, current.scrimStrength, current.customTheme)
    }
    syncMaidSkin(current.themeId)
  })

  const injected = (actions: BoundActions<typeof store>): DreamSkinInjected => {
    bound = actions
    // Re-sync from the getter so no event is lost between registration and
    // first render (the store's revision guard drops stale duplicates).
    const snapshot = ctx.theme.getTheme()
    const current = readPrefs()
    if (BUILTIN_MODES.has(current.themeId)) bound.syncPreference(snapshot.preference, snapshot.revision)
    else bound.syncSkinPreference(current.themeId)
    bound.syncScrim(readPrefs().scrimStrength)
    bound.syncCursorEnabled(readPrefs().cursorEnabled)
    bound.syncCursorSkin(readPrefs().cursorSkin)
    bound.syncCursorSize(readPrefs().cursorSize)
    bound.syncCursorStateOverrides(readPrefs().cursorStateOverrides)
    bound.syncCursorRenderer(readPrefs().cursorRenderer)
    return {
      presets: DREAM_SKIN_PRESETS,
      liquidGlass: liquidGlassFace,
      setCursorStateOverride: (state: string, on: boolean) => {
        const next = readPrefs()
        const overrides = { ...next.cursorStateOverrides }
        // Explicit true/false both stored: `drag` defaults to the native
        // cursor, so its enabled flag must be persisted, not omitted.
        overrides[state] = on
        next.cursorStateOverrides = overrides
        writePrefs(next)
        bound?.syncCursorStateOverrides(overrides)
        cursor.setStateOverrides(overrides)
      },
      setCursorEnabled: (on: boolean) => {
        const next = readPrefs()
        next.cursorEnabled = on
        // 「默认箭头」是光标的基础形态：若它在状态开关里被关闭，总开关
        // 打开后皮肤永远无法显示（gate 始终关闭），看起来就像"开关失效"。
        // 打开总开关时自动恢复它，保证启用即有皮肤。
        if (on && next.cursorStateOverrides.default === false) {
          delete next.cursorStateOverrides.default
        }
        writePrefs(next)
        cursorEnabled = on
        bound?.syncCursorEnabled(on)
        if (on) {
          bound?.syncCursorStateOverrides(next.cursorStateOverrides)
          cursor.setStateOverrides(next.cursorStateOverrides)
          // 打开开关的瞬间就回到默认形态并强制重绘，皮肤立即可见
          // （不依赖下一次 pointermove 的检测时序）。
          cursor.refresh()
          cursor.setState(null)
        } else {
          cursor.refresh()
        }
      },
      setCursorSkin: (id: CursorSkinId) => {
        const next = readPrefs()
        next.cursorSkin = id
        writePrefs(next)
        bound?.syncCursorSkin(id)
        cursor.setSkin(id)
      },
      setCursorRenderer: (renderer: CursorRenderer) => {
        const next = readPrefs()
        next.cursorRenderer = renderer
        writePrefs(next)
        bound?.syncCursorRenderer(renderer)
        cursor.setRenderer(renderer)
      },
      setCursorSize: (px: number) => {
        const next = readPrefs()
        next.cursorSize = px
        writePrefs(next)
        bound?.syncCursorSize(px)
        cursor.setSize(px)
      },
      saveCursorUpload: (state: string, dataUrl: string | null) => {
        const uploads = readCursorUploads()
        if (dataUrl === null) {
          Reflect.deleteProperty(uploads, state)
        } else {
          uploads[state] = dataUrl
        }
        writeCursorUploads(uploads)
        // Reload the custom skin so the new art applies to the live cursor.
        cursor.setSkin('custom')
        bound?.syncCursorSkin('custom')
      },
      select: (id: string) => {
        if (liquidViewSettings.enabled && BUILTIN_MODES.has(id)) {
          // Keep liquid glass active when switching between light, dark, and system modes.
          liquidReturnThemeId = id
          ctx.theme.setTheme(id)
          return
        }
        if (liquidViewSettings.enabled) applyLiquidPatch({ enabled: false })
        liquidReturnThemeId = null
        const next = readPrefs()
        const previousThemeId = next.themeId
        next.themeId = id
        writePrefs(next)
        // A theme switch is a wallpaper-source switch: the theme's own
        // wallpaper (or pure color) wins, so any WE wallpaper closes. Last
        // selection wins; nothing is left behind. The deferred close must not
        // resurrect the previous maid theme after its controller is disposed.
        const restoreMaid = previousThemeId === id && (id === MAID_THEME_ID || id === MAID_ATELIER_THEME_ID)
        applySelection('', { restoreMaid })
        if (BUILTIN_MODES.has(id)) {
          ctx.theme.setTheme(id)
          applySkin('', next.scrimStrength, next.customTheme)
        } else {
          applySkin(id, next.scrimStrength, next.customTheme)
          bound?.syncSkinPreference(id)
        }
        syncMaidSkin(id)
      },
      setScrimStrength: (value: number) => {
        const next = readPrefs()
        next.scrimStrength = value
        writePrefs(next)
        applySkin(next.themeId, value, next.customTheme)
      },
      saveCustomTheme: (custom: CustomThemeInput) => {
        if (liquidViewSettings.enabled) applyLiquidPatch({ enabled: false })
        liquidReturnThemeId = null
        const next = readPrefs()
        next.customTheme = custom
        next.themeId = 'custom'
        writePrefs(next)
        // Same last-wins rule: applying a custom theme (own wallpaper or pure
        // color) closes any WE wallpaper without restoring the previous skin.
        applySelection('', { restoreMaid: false })
        applySkin('custom', next.scrimStrength, custom)
        bound?.syncSkinPreference('custom')
        syncMaidSkin('custom')
      },
      tweak: (partial: Partial<WallpaperKnobs>) => {
        setWallpaper(partial)
        const next = readPrefs()
        applySkin(next.themeId, next.scrimStrength, next.customTheme)
      },
      resetTweak: () => {
        setWallpaper({ blur: 0, focusX: -1, focusY: -1, scrim: -1 })
        const next = readPrefs()
        applySkin(next.themeId, next.scrimStrength, next.customTheme)
      },
      resetAll: () => {
        liquidReturnThemeId = null
        const next = {
          themeId: DEFAULT_THEME_ID,
          scrimStrength: DEFAULT_SCRIM_STRENGTH,
          cursorEnabled: true,
          cursorSkin: DEFAULT_CURSOR_SKIN,
          cursorSize: 48,
          cursorStateOverrides: {},
          cursorRenderer: DEFAULT_CURSOR_RENDERER,
        }
        writePrefs(next)
        applySelection('', { restoreMaid: false })
        setWallpaper({ blur: 0, focusX: -1, focusY: -1, scrim: -1 })
        applySkin(DEFAULT_THEME_ID, DEFAULT_SCRIM_STRENGTH)
        syncMaidSkin(DEFAULT_THEME_ID)
        bound?.syncSkinPreference(DEFAULT_THEME_ID)
        bound?.syncScrim(DEFAULT_SCRIM_STRENGTH)
        cursorEnabled = true
        cursor.setSkin(DEFAULT_CURSOR_SKIN)
        cursor.setSize(48)
        cursor.setStateOverrides({})
        cursor.refresh()
        cursor.setState(null)
        bound?.syncCursorEnabled(true)
        bound?.syncCursorSkin(DEFAULT_CURSOR_SKIN)
        bound?.syncCursorSize(48)
        bound?.syncCursorStateOverrides({})
        cursor.setRenderer(DEFAULT_CURSOR_RENDERER)
        bound?.syncCursorRenderer(DEFAULT_CURSOR_RENDERER)
        try {
          localStorage.setItem('dsh-beautify:whaleSkin', 'dsniang')
          window.dispatchEvent(new CustomEvent('dshw-skin-change', { detail: 'dsniang' }))
        } catch { /* storage unavailable — the event still restores the widget */ }
        applyLiquidPatch({ ...LIQUID_GLASS_DEFAULTS })
      },
    }
  }

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'dream-skin',
    order: 25,
    label: () => ctx.locale.bind(NS)('nav'),
    locale: NS,
    store,
    inject: injected,
  }, DreamSkinSettings))

  // Shadow ui-theme's appearance row: light/dark/system + themes now live in
  // the 外观 section, so the General row would be a duplicate.
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item',
    id: 'appearance',
    order: 10,
    priority: -1,
  }, HiddenAppearanceRow))

  // Retract the whale cursor, backdrop, and watchers with the plugin.
  ctx.effect(() => () => {
    disposed = true
    standDown = new Set()
    disposeSettingsPerf()
    liquidController.dispose()
    darkObserver.disconnect()
    cursor.dispose()
    unmountAsciiSharkBackdrop()
    if (maid !== undefined) {
      maid.dispose()
      maid = undefined
    }
    if (atelier !== undefined) {
      atelier.dispose()
      atelier = undefined
    }
    // The theme wallpaper layer is a module-level singleton div holding a full
    // background image; HMR re-executes the module and orphans the old one, so
    // the dispose path (not just applySkin switches) must remove it.
    removeThemeWallpaperLayer()
  })
}
