import { describe, expect, it } from 'vitest'
import { mimeFor } from '../src/wallpaper-engine-mime.js'

describe('wallpaper engine asset MIME types', () => {
  it('serves styles and scripts as browser-renderable text', () => {
    expect(mimeFor('/project/style.css')).toBe('text/css; charset=utf-8')
    expect(mimeFor('/project/main.js')).toBe('text/javascript; charset=utf-8')
    expect(mimeFor('/project/index.html')).toBe('text/html; charset=utf-8')
  })

  it('covers fonts, vector images, audio, and unknown assets', () => {
    expect(mimeFor('/project/font.woff2')).toBe('font/woff2')
    expect(mimeFor('/project/icon.svg')).toBe('image/svg+xml')
    expect(mimeFor('/project/audio.mp3')).toBe('audio/mpeg')
    expect(mimeFor('/project/data.bin')).toBe('application/octet-stream')
  })
})
