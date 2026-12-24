import { describe, expect, it } from 'vitest'
import { ASCII_SHARK_THEME_ID, asciiSharkBackdropUrl, asciiSharkWallpaper } from '../src/client/ascii-shark-art.ts'
import { DEFAULT_THEME_ID, DREAM_SKIN_PRESETS, wallpaperForMode } from '../src/client/themes.ts'

/** Decode the payload of an `image/svg+xml` data URL. */
function svgOf(url: string | undefined): string {
  return decodeURIComponent(url?.split(',')[1] ?? '')
}

describe('ascii sharks theme', () => {
  it('has one ocean preset in the picker', () => {
    expect(DREAM_SKIN_PRESETS.filter(preset => preset.backgroundOnly).map(preset => preset.id)).toEqual([ASCII_SHARK_THEME_ID])
  })

  it('is the default theme and leads the picker', () => {
    expect(DEFAULT_THEME_ID).toBe(ASCII_SHARK_THEME_ID)
    expect(DREAM_SKIN_PRESETS[0]?.id).toBe(ASCII_SHARK_THEME_ID)
  })

  it('ships as a background, not as a repaint of the host skin', () => {
    const preset = DREAM_SKIN_PRESETS[0]
    expect(preset?.backgroundOnly).toBe(true)
    expect(preset?.definition.colorScheme).toBe('light')
    expect(preset?.palette.background).toBe('#ffffff')

    const tile = svgOf(preset?.wallpaper?.url)
    expect(tile.startsWith('<svg')).toBe(true)
    // One <text> per non-blank sprite row, each pinned to its own advance.
    expect(tile.match(/<text /g)).toHaveLength(17)
    expect(tile).toContain('textLength=')
    expect(tile).toContain('spacingAndGlyphs')
  })

  it('renders the picker tile on paper and the backdrop as characters only', () => {
    const wallpaper = asciiSharkWallpaper()
    expect(svgOf(wallpaper.url)).toContain('width="720"')
    expect(svgOf(wallpaper.url)).toContain('url(#paper)')
    expect(wallpaper.focusX).toBe(0.5)

    // The backdrop is transparent: the host's own background stays visible,
    // which is the whole point of a background-only theme.
    const plate = svgOf(asciiSharkBackdropUrl(false))
    expect(plate).not.toContain('<rect')
    expect(plate.match(/<text /g)).toHaveLength(17)
    expect(svgOf(asciiSharkBackdropUrl(true))).not.toBe(plate)
  })

  it('keeps the paper sheet in the host dark appearance', () => {
    const light = wallpaperForMode(ASCII_SHARK_THEME_ID, false)
    const dark = wallpaperForMode(ASCII_SHARK_THEME_ID, true)
    expect(dark).toEqual(light)
  })
})
