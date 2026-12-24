import { describe, expect, it } from 'vitest'
import { buildCustomThemeSkin } from '../src/client/custom-theme.ts'

describe('custom theme palette', () => {
  it('uses the selected colors without requiring a wallpaper URL', () => {
    const skin = buildCustomThemeSkin({
      wallpaperUrl: '', accent: '#c8a55a', background: '#111318', text: '#f0f0f0',
    })

    expect(skin?.palette.background).toBe('#111318')
    expect(skin?.palette.text).toBe('#f0f0f0')
    expect(skin && 'wallpaper' in skin).toBe(false)
  })

  it('keeps wallpaper focus defaults when an image is provided', () => {
    const skin = buildCustomThemeSkin({
      wallpaperUrl: 'data:image/png;base64,abc', accent: '#c8a55a', background: '#111318', text: '#f0f0f0',
    })

    expect(skin?.wallpaper).toEqual({ url: 'data:image/png;base64,abc', focusX: 0.5, focusY: 0.5 })
  })
})
