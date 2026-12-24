// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUILTIN_WALLPAPERS } from '../src/client/liquid-glass/builtin-wallpapers.ts'
import { LiquidGlassAppearanceRow, type LiquidGlassSectionProps } from '../src/client/liquid-glass/LiquidGlassAppearanceRow.tsx'
import { LIQUID_GLASS_DEFAULTS, type LiquidGlassSettings } from '../src/client/liquid-glass/settings-store.ts'
import { saveWallpaperStore } from '../src/client/liquid-glass/wallpaper-storage.ts'

vi.mock('../src/client/liquid-glass/wallpaper-storage.ts', () => ({
  loadWallpaperStore: vi.fn(async () => ({ customWallpapers: [], activeBuiltinId: 'builtin-1', activeCustomId: '' })),
  saveWallpaperStore: vi.fn(async () => {}),
}))

afterEach(cleanup)

describe('liquid glass restore defaults', () => {
  it('restores the factory parameters and wallpaper while keeping uploaded assets', () => {
    const applyPreset = vi.fn()
    const settings: LiquidGlassSettings = {
      ...LIQUID_GLASS_DEFAULTS,
      enabled: true,
      l1Blur: 22,
      wallpaper: 'custom-wallpaper',
    }
    const props: LiquidGlassSectionProps = {
      settings,
      t: key => key,
      setEnabled: vi.fn(),
      applyPreset,
      setL1Blur: vi.fn(),
      setL1Opacity: vi.fn(),
      setL1Border: vi.fn(),
      setLensBlur: vi.fn(),
      setL3MaskOpacity: vi.fn(),
      setBackground: vi.fn(),
      setWallpaper: vi.fn(),
      setBgBlur: vi.fn(),
    }
    render(<LiquidGlassAppearanceRow {...props} />)

    fireEvent.click(screen.getByRole('button', { name: /liquidGlass\.title/ }))
    fireEvent.click(screen.getByRole('button', { name: 'liquidGlass.restoreDefault' }))

    expect(applyPreset).toHaveBeenCalledWith({
      ...LIQUID_GLASS_DEFAULTS,
      wallpaper: BUILTIN_WALLPAPERS[0].type === 'video' ? `video:${BUILTIN_WALLPAPERS[0].url}` : BUILTIN_WALLPAPERS[0].url,
    })
    expect(saveWallpaperStore).toHaveBeenCalledWith({
      customWallpapers: [], activeBuiltinId: BUILTIN_WALLPAPERS[0].id, activeCustomId: '',
    })
  })
})
