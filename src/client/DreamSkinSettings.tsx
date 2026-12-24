/**
 * 外观（Appearance）settings section: 明暗模式切换 + 本地主题网格 + 壁纸遮罩
 * 强度滑块 + 自定义主题，悬停预览壁纸。选择写入持久化 settings。
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import type { createDreamSkinStore } from './settings-store.ts'
import { type DreamSkinPreset, type WallpaperKnobs } from './themes.ts'
import type { CursorSkinId } from './cursor-images.ts'
import { CursorSettings } from './CursorSettings.tsx'
import type { CursorRenderer } from './cursor-native.ts'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { Knob, Modal, Segmented } from './ui/index.ts'
import { ASCII_SHARK_THEME_ID, asciiSharkThumbUrl } from './ascii-shark-art.ts'
import { DEFAULT_SCRIM_STRENGTH } from '../dream-settings.ts'
import { readWallpaper, setWeEffect, useStore as useWallpaperStore, applySelection, loadInventory } from './wallpaper-layer.js'
import { NO_CONFLICTS, fetchStatus, type ConflictDiagnostics } from './conflict-status.ts'
import { ConflictReport } from './ConflictReport.tsx'
import { LiquidGlassAppearanceRow, type LiquidGlassSectionProps } from './liquid-glass/LiquidGlassAppearanceRow.tsx'
import type { LiquidGlassSettings } from './liquid-glass/settings-store.ts'
import css from './DreamSkinSettings.module.css'

/** Custom-theme form shape persisted to the settings document. */
export interface CustomThemeInput {
  /** Wallpaper image URL (data URI or http(s)). */
  wallpaperUrl: string
  /** Accent (brand) color. */
  accent: string
  /** Background color. */
  background: string
  /** Text color. */
  text: string
  /** Panel surface color; falls back to the background when unset. */
  panel?: string
  /** Elevated panel surface color; falls back to the background when unset. */
  panelAlt?: string
  /** Secondary text color; falls back to the text when unset. */
  muted?: string
  /** Hairline/border color; falls back to the accent when unset. */
  line?: string
}

/** Registration-side business face: the roster, theme write, scrim write, custom write. */
export interface DreamSkinInjected {
  /** Shipped presets in display order. */
  presets: readonly DreamSkinPreset[]
  /** Switch the theme preference to a preset id, a built-in mode, or `system`. */
  select: (id: string) => void
  /** Persist the wallpaper scrim strength (0..1). */
  setScrimStrength: (value: number) => void
  /** Persist the custom theme and apply it. */
  saveCustomTheme: (custom: CustomThemeInput) => void
  /** Merge global wallpaper knobs and re-apply the current skin. */
  tweak: (partial: Partial<WallpaperKnobs>) => void
  /** Reset the global wallpaper knobs to defaults. */
  resetTweak: () => void
  /** Restore every beautify effect to its factory state without deleting uploads. */
  resetAll: () => void
  /** Master switch for the whale cursor; off = native OS cursor. */
  setCursorEnabled: (on: boolean) => void
  /** Persist and apply the whale-cursor art skin (whale / custom). */
  setCursorSkin: (id: CursorSkinId) => void
  /** Persist and apply the whale-cursor render size (px, 24..64). */
  setCursorSize: (px: number) => void
  /** Switch how the cursor art is drawn (follow layer ⇄ native CSS cursor). */
  setCursorRenderer: (renderer: CursorRenderer) => void
  /** Save (or remove with null) a user-uploaded cursor image for one state. */
  saveCursorUpload: (state: string, dataUrl: string | null) => void
  /** Always-on per-target state detection (auto-switch); per-state art toggles below. */
  setCursorStateOverride: (state: string, on: boolean) => void
  /** Rewritten liquid-glass controls hosted inside Appearance settings. */
  liquidGlass: Omit<LiquidGlassSectionProps, 'settings'> & {
    get: () => LiquidGlassSettings
    subscribe: (listener: () => void) => () => void
  }
}

/** Full component props. */
export type DreamSkinSettingsProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'settings.beautify'>
  & PropsStore<ReturnType<typeof createDreamSkinStore>>
  & InjectFace<DreamSkinInjected>

/** Translator supplied by the section's locale seat. */
type Translate = DreamSkinSettingsProps['t']

/** Wallpaper Engine control block: pick a wallpaper in a modal; tuning lives in 美化参数. */
function WallpaperEngineBlock({ t }: { t: Translate }) {
  const sel = useWallpaperStore()
  const [open, setOpen] = useState(false)
  const wallpapers = Array.isArray(sel.inventory.wallpapers) ? sel.inventory.wallpapers.filter(w => w.playable) : []
  // Nothing to pick (Wallpaper Engine not installed): hide the row instead of
  // showing an empty "0 wallpapers" entry.
  if (sel.loaded && !sel.inventory.error && wallpapers.length === 0) return null
  const openPicker = (): void => {
    if (!sel.loaded) void loadInventory()
    setOpen(true)
  }
  return (
    <div className={css.section}>
      <button
        type="button"
        className={css.groupHeader}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openPicker}
      >
        <span className={css.groupHeaderText}>{t('wallpaperEngine')}</span>
        <span className={css.groupHeaderActions}>
          <span className={css.groupCount}>{t('wallpaperCount', { count: wallpapers.length })}</span>
          <span className={css.groupGo}>{t('choose')}</span>
        </span>
      </button>
      <Modal open={open} title={t('wallpaperEngine')} closeLabel={t('close')} onClose={() => { setOpen(false) }} className={css.pickerModal}>
        {sel.inventory.error
          ? <div className={css.hint}>{sel.inventory.error}</div>
          : !sel.loaded
            ? <div className={css.hint}>{t('scanning')}</div>
            : (
              <>
                <div className={css.weGrid}>
                  {wallpapers.map(w => (
                    <button
                      key={w.id}
                      type="button"
                      className={sel.id === w.id ? `${css.weTile} ${css.selected}` : css.weTile}
                      aria-pressed={sel.id === w.id}
                      onClick={() => { applySelection(w.id) }}
                      title={w.title}
                    >
                      {w.preview
                        ? <img className={css.weTileImage} src={w.preview} alt={w.title} loading="lazy" />
                        : <span className={css.weTileNoPreview}>{w.title}</span>}
                      <span className={css.weTileLabel}>{w.title}</span>
                    </button>
                  ))}
                </div>
                <Button variant="outline" size="sm" onClick={() => { void loadInventory() }}>{t('refresh')}</Button>
              </>
            )}
      </Modal>
    </div>
  )
}

/**
 * Theme-tile grid for one group of presets.
 * @param presets - the presets to render.
 * @param preference - the currently selected theme id.
 * @param select - switch-theme callback.
 * @returns the tile grid JSX.
 */
function useIsDarkTheme(): boolean {
  const [dark, setDark] = useState(() => (
    typeof document !== 'undefined' && document.body.hasAttribute('data-ds-dark-theme')
  ))
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
    const sync = () => { setDark(document.body.hasAttribute('data-ds-dark-theme')) }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    return () => { observer.disconnect() }
  }, [])
  return dark
}

function readSavedCustomTheme(): Required<CustomThemeInput> {
  try {
    const raw = localStorage.getItem('dsh-beautify:prefs')
    if (raw === null) return { ...DEFAULT_CUSTOM_THEME }
    const parsed = JSON.parse(raw) as { customTheme?: Partial<CustomThemeInput> }
    const saved = parsed.customTheme
    if (saved === undefined || typeof saved !== 'object') return { ...DEFAULT_CUSTOM_THEME }
    return {
      wallpaperUrl: typeof saved.wallpaperUrl === 'string' ? saved.wallpaperUrl : DEFAULT_CUSTOM_THEME.wallpaperUrl,
      background: typeof saved.background === 'string' ? saved.background : DEFAULT_CUSTOM_THEME.background,
      panel: typeof saved.panel === 'string' ? saved.panel : DEFAULT_CUSTOM_THEME.panel,
      panelAlt: typeof saved.panelAlt === 'string' ? saved.panelAlt : DEFAULT_CUSTOM_THEME.panelAlt,
      accent: typeof saved.accent === 'string' ? saved.accent : DEFAULT_CUSTOM_THEME.accent,
      text: typeof saved.text === 'string' ? saved.text : DEFAULT_CUSTOM_THEME.text,
      muted: typeof saved.muted === 'string' ? saved.muted : DEFAULT_CUSTOM_THEME.muted,
      line: typeof saved.line === 'string' ? saved.line : DEFAULT_CUSTOM_THEME.line,
    }
  } catch {
    return { ...DEFAULT_CUSTOM_THEME }
  }
}

function themeTiles(
  presets: readonly DreamSkinPreset[],
  preference: string | null,
  select: (id: string) => void,
  dark: boolean,
) {
  return (
    <div className={css.grid}>
      {presets.map((p) => {
        const selected = preference === p.id
        const thumbUrl = p.id === ASCII_SHARK_THEME_ID
          ? asciiSharkThumbUrl(dark)
          : p.wallpaper?.thumb ?? p.wallpaper?.url
        const style = p.wallpaper !== undefined && thumbUrl !== undefined
          ? {
            backgroundImage: `url("${thumbUrl}")`,
            backgroundSize: 'cover',
            backgroundPosition: `${Math.round(p.wallpaper.focusX * 100)}% ${Math.round(p.wallpaper.focusY * 100)}%`,
          }
          : undefined
        return (
          <button
            key={p.id}
            type="button"
            className={selected ? `${css.tile} ${css.selected}` : css.tile}
            aria-pressed={selected}
            title={p.label}
            data-modal-autofocus={selected ? '' : undefined}
            onClick={() => { select(p.id) }}
          >
            {p.wallpaper !== undefined
              ? <span className={css.tilePreview} style={style} />
              : (
                <span className={css.solidPreview} style={{ background: p.palette.background }}>
                  <span className={css.solidPreviewPanel} style={{ background: p.palette.panel, borderColor: p.palette.line }}>
                    <span className={css.solidPreviewLine} style={{ background: p.palette.text }} />
                    <span className={css.solidPreviewLine} style={{ background: p.palette.muted, width: '62%' }} />
                  </span>
                  <span className={css.solidPreviewBubble} style={{ background: p.palette.accent }} />
                </span>
              )}
            <span className={css.tileLabel}>{p.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Theme picker in a centered modal: the preset grid opens on demand (not on
 * settings open), so the settings section stays light and the full-size
 * wallpaper images are only decoded while the modal is open. Tiles render the
 * downscaled `thumb`; the full image is applied on select. Every shipped preset
 * is listed, wallpapered or flat, so no theme is unreachable.
 * @param props.presets - every shipped preset.
 * @param props.preference - the currently selected theme id.
 * @param props.select - switch-theme callback.
 * @returns the section with the modal-trigger row.
 */
function ThemesPicker({ presets, preference, select, t, dark }: {
  presets: readonly DreamSkinPreset[]
  preference: string | null
  select: (id: string) => void
  t: Translate
  dark: boolean
}) {
  const [open, setOpen] = useState(false)
  const active = presets.find(p => p.id === preference)
  const isLiquid = preference === 'liquid-glass'
  const mode = preference === 'dark' || preference === 'light'
    ? preference
    : isLiquid ? (dark ? 'dark' : 'light') : 'system'
  const label = active?.label ?? (isLiquid ? t('liquidGlass') : t(mode))
  const previewSrc = active?.id === ASCII_SHARK_THEME_ID
    ? asciiSharkThumbUrl(dark)
    : active?.wallpaper?.thumb ?? active?.wallpaper?.url
  return (
    <div className={`${css.section} ${css.themeFeature}`} data-beautify-theme>
      <div className={css.themeFeaturePreview} data-mode={mode} aria-hidden="true">
        {active?.wallpaper !== undefined && previewSrc !== undefined
          ? <img
            src={previewSrc}
            style={{ objectPosition: `${active.wallpaper.focusX * 100}% ${active.wallpaper.focusY * 100}%` }}
            alt=""
          />
          : (
            <div className={css.themeMiniature} style={active === undefined ? undefined : {
              backgroundColor: active.palette.panel, color: active.palette.accent, borderColor: active.palette.line,
            }}>
              <span /><span /><span />
            </div>
          )}
      </div>
      <div className={css.themeFeatureContent}>
        <div>
          <div className={css.featureLabel}>{t('currentTheme')}</div>
          <div className={css.featureTitle}>{label}</div>
        </div>
        <Button variant="outline" size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setOpen(true) }}>
          {t('browseThemes')}
        </Button>
      </div>
      <Modal open={open} title={t('wallpaperThemes')} closeLabel={t('close')} onClose={() => { setOpen(false) }} className={css.pickerModal}>
        {themeTiles(presets, preference, (id) => { select(id); setOpen(false) }, dark)}
      </Modal>
    </div>
  )
}

const CUSTOM_COLOR_PARTS = [
  { id: 'background', label: 'background' },
  { id: 'panel', label: 'panel' },
  { id: 'panelAlt', label: 'panelAlt' },
  { id: 'accent', label: 'accent' },
  { id: 'text', label: 'text' },
  { id: 'muted', label: 'muted' },
  { id: 'line', label: 'border' },
] as const

type CustomColorKey = (typeof CUSTOM_COLOR_PARTS)[number]['id']

const DEFAULT_CUSTOM_THEME: Required<CustomThemeInput> = {
  wallpaperUrl: '',
  background: '#111318',
  panel: '#191c22',
  panelAlt: '#20242b',
  accent: '#c8a55a',
  text: '#f0f0f0',
  muted: '#a3aaae',
  line: '#3a424b',
}

interface CustomColorsPickerProps {
  open: boolean
  custom: Required<CustomThemeInput>
  selected: CustomColorKey
  onSelect: (key: CustomColorKey) => void
  onChange: (key: CustomColorKey, value: string) => void
  onClose: () => void
  t: Translate
}

/**
 * Edit seven custom-theme colors through one native color input.
 * @param props - Current colors, selected color role, and change callbacks.
 * @returns The custom-color modal.
 */
export function CustomColorsPicker({ open, custom, selected, onSelect, onChange, onClose, t }: CustomColorsPickerProps) {
  return (
    <Modal open={open} title={t('customColors')} closeLabel={t('close')} onClose={onClose} className={css.pickerModal}>
      <div className={css.colorPickerLayout}>
        <div className={css.colorPartList} role="group" aria-label={t('customColors')}>
          {CUSTOM_COLOR_PARTS.map(part => (
            <button
              key={part.id}
              type="button"
              className={selected === part.id ? `${css.colorPart} ${css.colorPartActive}` : css.colorPart}
              aria-pressed={selected === part.id}
              onClick={() => { onSelect(part.id) }}
            >
              <span className={css.colorPartSwatch} style={{ background: custom[part.id] }} aria-hidden="true" />
              <span>{t(part.label)}</span>
            </button>
          ))}
        </div>
        <div className={css.colorPickerPanel}>
          <div className={css.colorPickerCurrent}>
            <span>{t(selected === 'line' ? 'border' : selected)}</span>
            <span className={css.colorPickerValue}>{custom[selected].toUpperCase()}</span>
          </div>
          <input
            className={css.colorPalette}
            type="color"
            aria-label={t(selected === 'line' ? 'border' : selected)}
            value={custom[selected]}
            onChange={(event) => { onChange(selected, event.target.value) }}
          />
          <p className={css.colorPickerHint}>{t('customColorsHint')}</p>
        </div>
      </div>
    </Modal>
  )
}

export function DreamSkinSettings({
  useStore, presets, select, saveCustomTheme, tweak, resetTweak: resetTweakFn, resetAll: resetAllFn,
  setCursorEnabled, setCursorSkin, setCursorSize, setCursorRenderer, saveCursorUpload, setCursorStateOverride,
  liquidGlass, t,
}: DreamSkinSettingsProps) {
  const liquidSettings = useSyncExternalStore(liquidGlass.subscribe, liquidGlass.get)
  const preference = useStore(s => s.preference)
  const cursorEnabled = useStore(s => s.cursorEnabled)
  const cursorSkin = useStore(s => s.cursorSkin)
  const cursorSize = useStore(s => s.cursorSize)
  const cursorStateOverrides = useStore(s => s.cursorStateOverrides)
  const cursorRenderer = useStore(s => s.cursorRenderer)
  const sel = useWallpaperStore()
  // Host-side feature health (wallpaper engine / balance whale) and the
  // cross-plugin collision verdict, both from /dsh-beautify/status.json.
  const [featureStatus, setFeatureStatus] = useState<Record<string, { ok: boolean; reason?: string }> | null>(null)
  const [diagnostics, setDiagnostics] = useState<ConflictDiagnostics>(NO_CONFLICTS)
  useEffect(() => {
    let cancelled = false
    void fetchStatus().then((status) => {
      if (cancelled || status === undefined) return
      setFeatureStatus(status.features)
      setDiagnostics(status.diagnostics)
    })
    return () => { cancelled = true }
  }, [])
  const failedFeatures = featureStatus === null
    ? []
    : Object.entries(featureStatus).filter(([, s]) => ! s.ok)
  const [showParams, setShowParams] = useState(false)
  const [showWhaleSkin, setShowWhaleSkin] = useState(false)
  const [showCoexist, setShowCoexist] = useState(false)
  const [showCustomColors, setShowCustomColors] = useState(false)
  const dark = useIsDarkTheme()
  const [whaleSkin, setWhaleSkin] = useState<'dsniang' | 'dafeiyu'>(() => {
    try { return localStorage.getItem('dsh-beautify:whaleSkin') === 'dafeiyu' ? 'dafeiyu' : 'dsniang' } catch { return 'dsniang' }
  })
  const [custom, setCustom] = useState<Required<CustomThemeInput>>(readSavedCustomTheme)
  const [customColorKey, setCustomColorKey] = useState<CustomColorKey>('background')
  const weActive = sel.id !== ''
  const wallpaper = readWallpaper()
  const onWallpaper = (partial: Partial<WallpaperKnobs>): void => {
    if (weActive) {
      if (partial.blur !== undefined) setWeEffect('wallpaperBlur', partial.blur)
      if (partial.scrim !== undefined) setWeEffect('scrim', Math.round(partial.scrim * 100))
    }
    tweak(partial)
  }
  const resetAll = (): void => {
    setWhaleSkin('dsniang')
    setCustom({ ...DEFAULT_CUSTOM_THEME })
    resetAllFn()
  }
  const updateCustomColor = (key: CustomColorKey, value: string): void => {
    const next = { ...custom, [key]: value }
    setCustom(next)
    saveCustomTheme(next)
  }
  return (
    <div className={css.root}>
      <div className={css.headingRow}>
        <h2 className={css.heading}>{t('title')}</h2>
        <Button variant="outline" size="sm" onClick={resetAll}>{t('resetAll')}</Button>
      </div>
      {failedFeatures.length > 0 && (
        <div className={css.statusNotice} role="alert">
          <div className={css.statusNoticeTitle}>{t('featuresUnavailable')}</div>
          {failedFeatures.map(([key, s]) => (
            <div key={key} className={css.statusNoticeRow}>
              <span className={css.statusNoticeName}>
                {key === 'whale' ? t('balanceWhale') : key === 'wallpaper' ? t('wallpaperEngine') : key}
              </span>
              <span className={css.statusNoticeReason}>{s.reason ?? t('unknownReason')}</span>
            </div>
          ))}
          <div className={css.statusNoticeHint}>{t('featureLogsHint')}</div>
        </div>
      )}
      {diagnostics.conflicts.length > 0 && <ConflictReport diagnostics={diagnostics} t={t} />}
      <div className={css.group}>
        <ThemesPicker presets={presets} preference={preference} select={select} t={t} dark={dark} />
        <div className={`${css.section} ${css.themeControls}`}>
          <div className={css.themeControlRow}>
            <div className={css.sectionTitle}>{t('mode')}</div>
            <Segmented
              label={t('mode')}
              value={preference === 'liquid-glass' ? (dark ? 'dark' : 'light') : preference}
              options={[
                { id: 'system', label: t('system') },
                { id: 'light', label: t('light') },
                { id: 'dark', label: t('dark') },
              ]}
              onSelect={select}
            />
          </div>
        </div>
        <LiquidGlassAppearanceRow
          settings={liquidSettings}
          t={liquidGlass.t}
          setEnabled={liquidGlass.setEnabled}
          applyPreset={liquidGlass.applyPreset}
          setL1Blur={liquidGlass.setL1Blur}
          setL1Opacity={liquidGlass.setL1Opacity}
          setL1Border={liquidGlass.setL1Border}
          setLensBlur={liquidGlass.setLensBlur}
          setL3MaskOpacity={liquidGlass.setL3MaskOpacity}
          setBackground={liquidGlass.setBackground}
          setWallpaper={liquidGlass.setWallpaper}
          setBgBlur={liquidGlass.setBgBlur}
        />
      </div>
      <div className={css.group}>
        <h3 className={css.groupTitle}>{t('cursorAndWidget')}</h3>
        <CursorSettings
          enabled={cursorEnabled}
          skin={cursorSkin}
          size={cursorSize}
          renderer={cursorRenderer}
          stateOverrides={cursorStateOverrides}
          setCursorEnabled={setCursorEnabled}
          setCursorSkin={setCursorSkin}
          setCursorSize={setCursorSize}
          setCursorRenderer={setCursorRenderer}
          setCursorStateOverride={setCursorStateOverride}
          saveCursorUpload={saveCursorUpload}
          t={t}
        />
        <div className={css.section}>
          <button
            type="button"
            className={css.groupHeader}
            aria-expanded={showWhaleSkin}
            onClick={() => { setShowWhaleSkin(v => !v) }}
          >
            <span className={css.groupHeaderText}>{t('whaleWidget')}</span>
            <span className={css.groupHeaderActions}>
              <span className={css.groupCount}>{t(whaleSkin === 'dafeiyu' ? 'bigWhale' : 'classicWhale')}</span>
              <span className={showWhaleSkin ? `${css.chevron} ${css.chevronOpen}` : css.chevron} aria-hidden="true">▾</span>
            </span>
          </button>
          <div className={css.collapse} data-open={showWhaleSkin}>
            <div className={css.collapseInner}>
              <Segmented
                label={t('widgetStyle')}
                value={whaleSkin}
                options={[
                  { id: 'dsniang', label: t('classicWhale') },
                  { id: 'dafeiyu', label: t('bigWhale') },
                ]}
                onSelect={(id) => {
                  setWhaleSkin(id)
                  try {
                    localStorage.setItem('dsh-beautify:whaleSkin', id)
                    window.dispatchEvent(new CustomEvent('dshw-skin-change', { detail: id }))
                  } catch { /* storage unavailable — in-memory only */ }
                }}
              />
              <p className={css.hint}>{t('whaleWidgetHint')}</p>
            </div>
          </div>
        </div>
      </div>
      <div className={css.group}>
        <h3 className={css.groupTitle}>{t('advancedSettings')}</h3>
        {diagnostics.conflicts.length === 0 && diagnostics.coexisting.length > 0 && (
          <div className={css.section}>
            <button
              type="button"
              className={css.groupHeader}
              aria-expanded={showCoexist}
              onClick={() => { setShowCoexist(v => !v) }}
            >
              <span className={css.groupHeaderText}>{t('conflictCoexist')}</span>
              <span className={css.groupHeaderActions}>
                <span className={css.groupCount}>{diagnostics.coexisting.length}</span>
                <span className={showCoexist ? `${css.chevron} ${css.chevronOpen}` : css.chevron} aria-hidden="true">▾</span>
              </span>
            </button>
            <div className={css.collapse} data-open={showCoexist}>
              <div className={css.collapseInner}>
                <ConflictReport diagnostics={diagnostics} t={t} />
              </div>
            </div>
          </div>
        )}
        <div className={css.section}>
          <button
            type="button"
            className={css.groupHeader}
            aria-haspopup="dialog"
            aria-expanded={showCustomColors}
            onClick={() => { setShowCustomColors(true) }}
          >
            <span className={css.groupHeaderText}>{t('customColors')}</span>
            <span className={css.groupHeaderActions}>
              <span className={css.solidSwatches} aria-hidden="true">
                <span className={css.solidSwatch} style={{ background: custom.background }} />
                <span className={css.solidSwatch} style={{ background: custom.accent }} />
                <span className={css.solidSwatch} style={{ background: custom.text }} />
              </span>
              <span className={css.groupGo}>{t('choose')}</span>
            </span>
          </button>
          <CustomColorsPicker
            open={showCustomColors}
            custom={custom}
            selected={customColorKey}
            onSelect={setCustomColorKey}
            onChange={updateCustomColor}
            onClose={() => { setShowCustomColors(false) }}
            t={t}
          />
        </div>
        <WallpaperEngineBlock t={t} />
        <div className={css.section}>
          <button
            type="button"
            className={css.groupHeader}
            aria-expanded={showParams}
            onClick={() => { setShowParams(v => !v) }}
          >
            <span className={css.groupHeaderText}>{t('parameters')}</span>
            <span className={css.groupHeaderActions}>
              <span className={css.groupCount}>{t('parameterSummary')}</span>
              <span className={showParams ? `${css.chevron} ${css.chevronOpen}` : css.chevron} aria-hidden="true">▾</span>
            </span>
          </button>
          <div className={css.collapse} data-open={showParams}>
            <div className={css.collapseInner}>
              <div className={css.paramGroup}>
                <div className={css.paramGroupTitle}>{t('wallpaperSource', { source: t(weActive ? 'wallpaperEngine' : 'theme') })}</div>
                <Knob
                  label={t('wallpaperBlur')}
                  value={weActive ? sel.wallpaperBlur : wallpaper.blur}
                  min={0} max={60} step={1} unit="px"
                  onChange={(v) => { onWallpaper({ blur: v }) }}
                />
                <Knob
                  label={t('scrim')}
                  value={weActive ? sel.scrim : (wallpaper.scrim >= 0 ? wallpaper.scrim : DEFAULT_SCRIM_STRENGTH)}
                  min={0} max={1} step={0.01}
                  onChange={(v) => { onWallpaper({ scrim: v }) }}
                />
              </div>
              <div className={css.paramGroup}>
                <div className={css.paramGroupTitle}>{t('customTheme')}</div>
                <input
                  className={css.textInput}
                  type="text"
                  placeholder={t('wallpaperUrl')}
                  value={custom.wallpaperUrl}
                  onChange={(e) => { setCustom(c => ({ ...c, wallpaperUrl: e.target.value })) }}
                />
                <div className={css.colorRow}>
                  <label className={css.colorField}>
                    {t('accent')}
                    <input type="color" value={custom.accent} onChange={(e) => { setCustom(c => ({ ...c, accent: e.target.value })) }} />
                  </label>
                  <label className={css.colorField}>
                    {t('background')}
                    <input type="color" value={custom.background} onChange={(e) => { setCustom(c => ({ ...c, background: e.target.value })) }} />
                  </label>
                  <label className={css.colorField}>
                    {t('text')}
                    <input type="color" value={custom.text} onChange={(e) => { setCustom(c => ({ ...c, text: e.target.value })) }} />
                  </label>
                </div>
                <Button variant="primary" onClick={() => { saveCustomTheme(custom) }}>{t('applyCustomTheme')}</Button>
              </div>
              <div className={css.resetActions}>
                <Button variant="outline" size="sm" onClick={resetTweakFn}>{t('resetWallpaper')}</Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
