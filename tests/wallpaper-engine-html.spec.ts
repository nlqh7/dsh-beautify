import { describe, expect, it } from 'vitest'
import { withWallpaperAudioHook } from '../src/wallpaper-engine-html.js'

describe('wallpaper HTML compatibility injection', () => {
  it('preserves the doctype and installs audio support before application scripts', () => {
    const html = withWallpaperAudioHook('<!doctype html><html><head><script src="main.js"></script></head></html>')

    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html.indexOf('wallpaperRegisterAudioListener')).toBeLessThan(html.indexOf('main.js'))
  })

  it('also handles documents without a doctype', () => {
    const html = withWallpaperAudioHook('<html><body>wallpaper</body></html>')

    expect(html.startsWith('<script>window.wallpaperRegisterAudioListener')).toBe(true)
    expect(html.endsWith('<html><body>wallpaper</body></html>')).toBe(true)
  })
})
