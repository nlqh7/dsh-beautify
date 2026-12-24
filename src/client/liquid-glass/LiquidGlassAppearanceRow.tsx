import { useEffect, useRef, useState } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import { Knob, Segmented } from '../ui/index.ts'
import { processWallpaperFile } from './LiquidGlassControls.tsx'
import {
  LIQUID_GLASS_DEFAULTS,
  readLiquidGlassSettings,
  USER_PRESET_KEY,
  type LiquidGlassSettings,
} from './settings-store.ts'
import { BUILTIN_WALLPAPERS } from './builtin-wallpapers.ts'
import { loadWallpaperStore, saveWallpaperStore, type WallpaperItem } from './wallpaper-storage.ts'
import type { LiquidGlassLocaleKey } from './locales.ts'
import css from './LiquidGlassAppearanceRow.module.css'

export { USER_PRESET_KEY }

// `video:` is the plugin's wallpaper marker, not a browser media scheme.
export function normalizeVideoSource(url: string): string {
  return url.replace(/^(video:)+/, '')
}

function wallpaperValueFor(item: WallpaperItem): string {
  if (item.type !== 'video') return item.url
  const clean = normalizeVideoSource(item.url)
  return item.poster ? `video:${clean}|${item.poster}` : `video:${clean}`
}

/** Reactive settings and mutators passed from Appearance settings. */
export interface LiquidGlassSectionProps {
  settings: LiquidGlassSettings
  t: (key: LiquidGlassLocaleKey, params?: Record<string, string | number>) => string
  setEnabled: (enabled: boolean) => void
  applyPreset: (preset: Partial<LiquidGlassSettings>) => void
  setL1Blur: (value: number) => void
  setL1Opacity: (value: number) => void
  setL1Border: (value: number) => void
  setLensBlur: (value: number) => void
  setL3MaskOpacity: (value: number) => void
  setBackground: (value: 'gradient' | 'wallpaper') => void
  setWallpaper: (value: string) => void
  setBgBlur: (value: number) => void
}

/**
 * Collapsible liquid-glass settings card living inside the Appearance section.
 * @param props Current liquid-glass state, translator, and update handlers.
 * @returns Token-styled card with toggle, six glass/backdrop controls, wallpaper strip, and presets.
 */
export function LiquidGlassAppearanceRow(props: LiquidGlassSectionProps) {
  const {
    settings,
    t,
    setEnabled,
    applyPreset,
    setL1Blur,
    setL1Opacity,
    setL1Border,
    setLensBlur,
    setL3MaskOpacity,
    setBackground,
    setWallpaper,
    setBgBlur,
  } = props

  const [expanded, setExpanded] = useState(false)
  const [notice, setNotice] = useState('')
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const initialRef = useRef({ wallpaper: settings.wallpaper, background: settings.background })
  initialRef.current = { wallpaper: settings.wallpaper, background: settings.background }

  const [customWallpapers, setCustomWallpapers] = useState<WallpaperItem[]>([])
  const [activeBuiltinId, setActiveBuiltinId] = useState<string>(BUILTIN_WALLPAPERS[0]?.id || 'builtin-1')
  const [activeCustomId, setActiveCustomId] = useState<string>('')

  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragInfo = useRef({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
    isDragging: false,
    hasMoved: false,
    pointerId: -1,
    velocity: 0,
    lastX: 0,
    lastTime: 0,
    rafId: 0,
  })

  useEffect(() => {
    let cancelled = false
    void loadWallpaperStore().then(({ customWallpapers: custom, activeBuiltinId: builtinId, activeCustomId: custId }) => {
      if (cancelled) return
      setCustomWallpapers(custom)
      setActiveBuiltinId(builtinId)
      setActiveCustomId(custId)
      if (!initialRef.current.wallpaper) {
        if (initialRef.current.background === 'gradient') {
          const cur = BUILTIN_WALLPAPERS.find(it => it.id === builtinId) || BUILTIN_WALLPAPERS[0]
          if (cur) setWallpaper(wallpaperValueFor(cur))
        } else {
          const cur = custom.find(it => it.id === custId) || custom[0]
          if (cur) setWallpaper(wallpaperValueFor(cur))
        }
      }
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(dragInfo.current.rafId)
      if (noticeTimerRef.current !== null) clearTimeout(noticeTimerRef.current)
      if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current)
    }
  }, [])

  const showNotice = (msg: string) => {
    setNotice(msg)
    if (noticeTimerRef.current !== null) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null
      setNotice('')
    }, 2500)
  }

  const handleSaveUserPreset = () => {
    try {
      const current = {
        l1Blur: settings.l1Blur,
        l1Opacity: settings.l1Opacity,
        l1Border: settings.l1Border,
        lensBlur: settings.lensBlur,
        l3MaskOpacity: settings.l3MaskOpacity,
        bgBlur: settings.bgBlur,
      }
      localStorage.setItem(USER_PRESET_KEY, JSON.stringify(current))
      showNotice(t('liquidGlass.savedNotice'))
    } catch {
      showNotice(t('liquidGlass.saveFailedNotice'))
    }
  }

  const handleLoadUserPreset = () => {
    try {
      const raw = localStorage.getItem(USER_PRESET_KEY)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      const preset = readLiquidGlassSettings(parsed)
      delete preset.enabled
      delete preset.background
      delete preset.wallpaper
      if (Object.keys(preset).length > 0) {
        applyPreset(preset)
        showNotice(t('liquidGlass.loadedNotice'))
      } else {
        showNotice(t('liquidGlass.noUserPreset'))
      }
    } catch {
      showNotice(t('liquidGlass.noUserPreset'))
    }
  }

  const handleRestoreDefault = () => {
    const cur = BUILTIN_WALLPAPERS[0]
    applyPreset({
      ...LIQUID_GLASS_DEFAULTS,
      ...(cur === undefined ? {} : { wallpaper: wallpaperValueFor(cur) }),
    })
    const activeId = cur?.id ?? ''
    setActiveBuiltinId(activeId)
    setActiveCustomId('')
    void saveWallpaperStore({ customWallpapers, activeBuiltinId: activeId, activeCustomId: '' })
    showNotice(t('liquidGlass.restoredNotice'))
  }

  const handleAddCustomWallpaper = async (file: File) => {
    try {
      const localPath = 'path' in file && typeof file.path === 'string' ? file.path : ''
      const { type, blob, url, poster } = await processWallpaperFile(file)
      const newItem: WallpaperItem = {
        id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        type,
        localPath,
        blob,
        url,
        ...(poster === undefined ? {} : { poster }),
        isBuiltin: false,
      }
      const next = [...customWallpapers, newItem]
      setCustomWallpapers(next)
      setActiveCustomId(newItem.id)
      setWallpaper(wallpaperValueFor(newItem))
      setBackground('wallpaper')
      await saveWallpaperStore({ customWallpapers: next, activeBuiltinId, activeCustomId: newItem.id })
      showNotice(t(type === 'video' ? 'liquidGlass.addedVideoNotice' : 'liquidGlass.addedImageNotice'))
    } catch {
      showNotice(t('liquidGlass.addFailedNotice'))
    }
  }

  const handleDeleteCustomWallpaper = async (id: string) => {
    const target = customWallpapers.find(w => w.id === id)
    const next = customWallpapers.filter(w => w.id !== id)
    setCustomWallpapers(next)
    if (activeCustomId === id) {
      const first = next[0]
      if (first !== undefined) {
        setActiveCustomId(first.id)
        setWallpaper(wallpaperValueFor(first))
        await saveWallpaperStore({ customWallpapers: next, activeBuiltinId, activeCustomId: first.id })
      } else {
        setActiveCustomId('')
        const cur = BUILTIN_WALLPAPERS.find(it => it.id === activeBuiltinId) || BUILTIN_WALLPAPERS[0]
        if (cur) setWallpaper(wallpaperValueFor(cur))
        setBackground('gradient')
        await saveWallpaperStore({ customWallpapers: [], activeBuiltinId, activeCustomId: '' })
      }
    } else {
      await saveWallpaperStore({ customWallpapers: next, activeBuiltinId, activeCustomId })
    }
    if (target?.url.startsWith('blob:')) {
      try { URL.revokeObjectURL(target.url) } catch {}
    }
    showNotice(t('liquidGlass.deletedNotice'))
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY !== 0 && trackRef.current) {
      trackRef.current.scrollLeft += e.deltaY * 0.9
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement | null
    if (target?.closest('[data-no-drag], input')) return
    const track = trackRef.current
    if (!track) return
    cancelAnimationFrame(dragInfo.current.rafId)
    dragInfo.current.isDown = true
    dragInfo.current.startX = e.clientX
    dragInfo.current.scrollLeft = track.scrollLeft
    dragInfo.current.isDragging = false
    dragInfo.current.hasMoved = false
    dragInfo.current.pointerId = e.pointerId
    dragInfo.current.lastX = e.clientX
    dragInfo.current.lastTime = performance.now()
    dragInfo.current.velocity = 0
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragInfo.current.isDown) return
    const track = trackRef.current
    if (!track) return
    const deltaX = e.clientX - dragInfo.current.startX
    if (!dragInfo.current.isDragging && Math.abs(deltaX) > 8) {
      dragInfo.current.isDragging = true
      dragInfo.current.hasMoved = true
      try { track.setPointerCapture(dragInfo.current.pointerId) } catch {}
    }
    if (dragInfo.current.isDragging) {
      const now = performance.now()
      const dt = now - dragInfo.current.lastTime
      if (dt > 0) {
        dragInfo.current.velocity = (e.clientX - dragInfo.current.lastX) / dt
        dragInfo.current.lastX = e.clientX
        dragInfo.current.lastTime = now
      }
      track.scrollLeft = dragInfo.current.scrollLeft - deltaX
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragInfo.current.isDown) return
    const wasDragging = dragInfo.current.isDragging
    dragInfo.current.isDown = false
    dragInfo.current.isDragging = false
    const track = trackRef.current
    if (track && wasDragging) {
      try { track.releasePointerCapture(e.pointerId) } catch {}
      let v = dragInfo.current.velocity * 14
      if (Math.abs(v) > 1.2) {
        const stepInertia = () => {
          if (!trackRef.current || Math.abs(v) < 0.2) return
          trackRef.current.scrollLeft -= v
          v *= 0.92
          dragInfo.current.rafId = requestAnimationFrame(stepInertia)
        }
        dragInfo.current.rafId = requestAnimationFrame(stepInertia)
      }
      if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current)
      clickTimerRef.current = setTimeout(() => {
        clickTimerRef.current = null
        dragInfo.current.hasMoved = false
      }, 100)
    } else {
      dragInfo.current.hasMoved = false
    }
  }

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    dragInfo.current.isDown = false
    dragInfo.current.isDragging = false
    dragInfo.current.hasMoved = false
    const track = trackRef.current
    if (track) {
      try { track.releasePointerCapture(e.pointerId) } catch {}
    }
  }

  return (
    <section className={css.card} data-dsh-liquid-glass-card="true" aria-label={t('liquidGlass.title')}>
      <div className={css.header}>
        <button
          type="button"
          className={css.headerTrigger}
          aria-expanded={expanded}
          onClick={() => { setExpanded(v => !v) }}
        >
          <span className={css.headerText}>
            <span className={css.title}>{t('liquidGlass.title')}</span>
            <span className={css.description}>{t('liquidGlass.description')}</span>
          </span>
          <span className={`${css.chevron} ${expanded ? css.chevronOpen : ''}`} aria-hidden="true">▾</span>
        </button>
        <div className={css.headerActions}>
          <Switch
            label={t(settings.enabled ? 'liquidGlass.toggleDisableLabel' : 'liquidGlass.toggleEnableLabel')}
            checked={settings.enabled}
            onChange={(next) => {
              setEnabled(next)
              if (next) setExpanded(true)
            }}
          />
        </div>
      </div>

      <div className={css.collapse} data-open={expanded}>
        <div className={css.collapseInner}>
          <div className={css.body}>
            <div className={css.section}>
              <div className={css.sectionTitle}>{t('liquidGlass.materialSection')}</div>
              <Knob label={t('liquidGlass.l1Blur')} value={settings.l1Blur} min={0} max={40} step={1} unit="px" onChange={setL1Blur} />
              <Knob label={t('liquidGlass.lensBlur')} value={settings.lensBlur} min={0} max={32} step={1} unit="px" onChange={setLensBlur} />
              <Knob
                label={t('liquidGlass.l1Opacity')}
                value={settings.l1Opacity}
                min={0.25}
                max={0.92}
                step={0.02}
                unit=""
                onChange={setL1Opacity}
              />
              <Knob
                label={t('liquidGlass.l1Border')}
                value={settings.l1Border}
                min={0}
                max={0.4}
                step={0.02}
                unit=""
                onChange={setL1Border}
              />
            </div>

            <div className={css.section}>
              <div className={css.sectionTitle}>{t('liquidGlass.bgSection')}</div>
              <div className={css.row}>
                <span className={css.rowLabel}>{t('liquidGlass.background')}</span>
                <div className={css.rowControl}>
                  <Segmented
                    label={t('liquidGlass.background')}
                    value={settings.background}
                    options={[
                      { id: 'gradient', label: t('liquidGlass.backgroundGradient') },
                      { id: 'wallpaper', label: t('liquidGlass.backgroundWallpaper') },
                    ]}
                    onSelect={(val) => {
                      setBackground(val)
                      if (val === 'gradient') {
                        const cur = BUILTIN_WALLPAPERS.find(it => it.id === activeBuiltinId) || BUILTIN_WALLPAPERS[0]
                        if (cur) setWallpaper(wallpaperValueFor(cur))
                      } else {
                        const cur = customWallpapers.find(it => it.id === activeCustomId) || customWallpapers[0]
                        if (cur) setWallpaper(wallpaperValueFor(cur))
                      }
                    }}
                  />
                </div>
              </div>

              {settings.background === 'gradient' && (
                <>
                  <div className={css.galleryHeader}>
                    <span className={css.galleryTitle}>{t('liquidGlass.builtinGallery')}</span>
                    <span className={css.galleryBadge}>{t('liquidGlass.builtinCount', { count: BUILTIN_WALLPAPERS.length })}</span>
                  </div>
                  <div
                    ref={trackRef}
                    className={css.galleryTrack}
                    onWheel={handleWheel}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                  >
                    {BUILTIN_WALLPAPERS.map((wp, idx) => {
                      const isActive = wp.id === activeBuiltinId
                      const name = wp.name || t('liquidGlass.builtinFallbackName', { index: idx + 1 })
                      return (
                        <div key={wp.id} className={css.slotWrap}>
                          <button
                            type="button"
                            className={`${css.slotCard} ${isActive ? css.slotCardActive : ''}`}
                            aria-pressed={isActive}
                            title={name}
                            onClick={() => {
                              if (!dragInfo.current.hasMoved) {
                                setActiveBuiltinId(wp.id)
                                setWallpaper(wallpaperValueFor(wp))
                                void saveWallpaperStore({ customWallpapers, activeBuiltinId: wp.id, activeCustomId })
                              }
                            }}
                          >
                            {wp.type === 'video' ? (
                              <video src={normalizeVideoSource(wp.url)} className={css.slotThumb} muted loop autoPlay playsInline />
                            ) : (
                              <img src={normalizeVideoSource(wp.url)} alt={name} className={css.slotThumb} />
                            )}
                            <span className={css.slotTypeBadge}>
                              {t(wp.type === 'video' ? 'liquidGlass.videoBadge' : 'liquidGlass.builtinBadge')}
                            </span>
                            {isActive && <span className={css.slotActiveBadge} aria-hidden="true">✓</span>}
                            <span className={css.slotFooter}>
                              <span className={css.slotName}>{name}</span>
                            </span>
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}

              {settings.background === 'wallpaper' && (
                <>
                  <div className={css.galleryHeader}>
                    <span className={css.galleryTitle}>{t('liquidGlass.wallpaperGallery')}</span>
                    <span className={css.galleryBadge}>{t('liquidGlass.customCount', { count: customWallpapers.length })}</span>
                  </div>
                  <div
                    ref={trackRef}
                    className={css.galleryTrack}
                    onWheel={handleWheel}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                  >
                    {customWallpapers.map((wp, idx) => {
                      const isActive = wp.id === activeCustomId
                      const name = wp.name || t('liquidGlass.customFallbackName', { index: idx + 1 })
                      return (
                        <div key={wp.id} className={css.slotWrap}>
                          <button
                            type="button"
                            className={`${css.slotCard} ${isActive ? css.slotCardActive : ''}`}
                            aria-pressed={isActive}
                            title={name}
                            onClick={() => {
                              if (!dragInfo.current.hasMoved) {
                                setActiveCustomId(wp.id)
                                setWallpaper(wallpaperValueFor(wp))
                                void saveWallpaperStore({ customWallpapers, activeBuiltinId, activeCustomId: wp.id })
                              }
                            }}
                          >
                            {wp.poster ? (
                              <img src={wp.poster} alt={name} className={css.slotThumb} />
                            ) : wp.type === 'video' ? (
                              <video src={wp.url} autoPlay loop muted playsInline className={css.slotThumb} />
                            ) : (
                              <img src={wp.url} alt={name} className={css.slotThumb} />
                            )}
                            <span className={css.slotTypeBadge}>
                              {t(wp.type === 'video' ? 'liquidGlass.videoBadge' : 'liquidGlass.imageBadge')}
                            </span>
                            {isActive && <span className={css.slotActiveBadge} aria-hidden="true">✓</span>}
                            <span className={css.slotFooter}>
                              <span className={css.slotName}>{name}</span>
                            </span>
                          </button>
                          <button
                            type="button"
                            className={css.slotDeleteBtn}
                            data-no-drag="true"
                            aria-label={`${t('liquidGlass.deleteWallpaper')}: ${name}`}
                            title={t('liquidGlass.deleteWallpaper')}
                            onPointerDown={(e) => { e.stopPropagation() }}
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDeleteCustomWallpaper(wp.id)
                            }}
                          >
                            ×
                          </button>
                        </div>
                      )
                    })}
                    <button
                      type="button"
                      className={css.slotAddCard}
                      data-no-drag="true"
                      onPointerDown={(e) => { e.stopPropagation() }}
                      onClick={(e) => {
                        e.stopPropagation()
                        fileRef.current?.click()
                      }}
                    >
                      <span className={css.addIcon} aria-hidden="true">+</span>
                      <span className={css.addLabel}>{t('liquidGlass.addWallpaper')}</span>
                      <span className={css.addHint}>{t('liquidGlass.addWallpaperHint')}</span>
                    </button>
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,video/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const input = e.currentTarget
                      const file = input.files?.[0]
                      if (file) {
                        void handleAddCustomWallpaper(file).finally(() => {
                          input.value = ''
                        })
                      }
                    }}
                  />
                </>
              )}

              <Knob label={t('liquidGlass.bgBlur')} value={settings.bgBlur} min={0} max={40} step={1} unit="px" onChange={setBgBlur} />
              <Knob
                label={t('liquidGlass.l3MaskOpacity')}
                value={settings.l3MaskOpacity}
                min={0}
                max={0.8}
                step={0.02}
                unit=""
                onChange={setL3MaskOpacity}
              />
            </div>

            <div className={css.section}>
              <div className={css.sectionTitle}>{t('liquidGlass.presetSection')}</div>
              <div className={css.presetActions}>
                <Button variant="outline" size="sm" onClick={handleSaveUserPreset}>{t('liquidGlass.saveUserPreset')}</Button>
                <Button variant="outline" size="sm" onClick={handleLoadUserPreset}>{t('liquidGlass.loadUserPreset')}</Button>
                <Button variant="outline" size="sm" onClick={handleRestoreDefault}>{t('liquidGlass.restoreDefault')}</Button>
              </div>
              {notice !== '' && <div className={css.notice} role="status">{notice}</div>}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
