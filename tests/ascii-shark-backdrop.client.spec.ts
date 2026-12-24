// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import {
  ASCII_SHARK_BACKDROP_ATTRIBUTE,
  ASCII_SHARK_STAGE,
  mountAsciiSharkBackdrop,
  unmountAsciiSharkBackdrop,
} from '../src/client/ascii-shark-backdrop.ts'

const column = document.createElement('div')
column.className = 'hash_centerCol'
const frame = document.createElement('div')
frame.append(column)
document.body.append(frame)

afterEach(() => {
  unmountAsciiSharkBackdrop()
  document.getElementById('dshw-ascii-shark')?.remove()
  column.replaceChildren()
})

describe('ascii sharks backdrop', () => {
  it('covers the shell once and removes its markers on unmount', () => {
    mountAsciiSharkBackdrop()
    const stage = frame.querySelector(`[data-skin-chrome='${ASCII_SHARK_STAGE}']`)
    expect(frame.firstElementChild).toBe(stage)
    expect(frame.hasAttribute('data-dsh-ocean-frame')).toBe(true)
    expect(document.body.hasAttribute(ASCII_SHARK_BACKDROP_ATTRIBUTE)).toBe(true)
    mountAsciiSharkBackdrop()
    expect(frame.querySelectorAll(`[data-skin-chrome='${ASCII_SHARK_STAGE}']`)).toHaveLength(1)
    unmountAsciiSharkBackdrop()
    expect(frame.hasAttribute('data-dsh-ocean-frame')).toBe(false)
    expect(column.hasAttribute('data-dsh-ocean-surface')).toBe(false)
    expect(frame.querySelector('canvas')).toBeNull()
  })

  it('puts the ocean canvas behind the shell without inline palette overrides', () => {
    mountAsciiSharkBackdrop()
    expect(document.body.hasAttribute(ASCII_SHARK_BACKDROP_ATTRIBUTE)).toBe(true)
    // No inline token overrides: the theme is a background, not a skin.
    expect(document.body.getAttribute('style')).toBeNull()

    const stage = frame.querySelector(`[data-skin-chrome='${ASCII_SHARK_STAGE}']`)
    expect(stage?.tagName).toBe('CANVAS')
    // First child, so the column's own content still paints above the water.
    expect(frame.firstElementChild).toBe(stage)

    const css = document.getElementById('dshw-ascii-shark')?.textContent ?? ''
    // The app frame repaints `--dsw-alias-bg-base`, so the layer only shows
    // once the root and the conversation phases are transparent.
    expect(css).toContain("[id='root']")
    expect(css).toContain('background: transparent')
    expect(css).toContain("[class*='centerCol']")
    expect(css).toContain('width: 100%')
    expect(css).toContain("[data-surface='hero']")
    expect(css).toContain('mask-image: radial-gradient')
  })

  it('dims the ocean on routes that list content, and lifts it on the empty hero', () => {
    mountAsciiSharkBackdrop()
    const stage = frame.querySelector<HTMLElement>(`[data-skin-chrome='${ASCII_SHARK_STAGE}']`)
    expect(stage?.dataset.surface).toBe('content')

    const hero = document.createElement('div')
    hero.dataset.phase = 'hero'
    column.append(hero)
    // jsdom reports empty layout boxes, so the hero only counts once it has one.
    Object.defineProperty(hero, 'getClientRects', { value: () => [{ width: 100, height: 100 }] })
    mountAsciiSharkBackdrop()
    expect(stage?.dataset.surface).toBe('hero')
  })

  it('takes the canvas and the attribute off when another theme takes over', () => {
    mountAsciiSharkBackdrop()
    unmountAsciiSharkBackdrop()
    expect(document.body.hasAttribute(ASCII_SHARK_BACKDROP_ATTRIBUTE)).toBe(false)
    expect(frame.querySelector(`[data-skin-chrome='${ASCII_SHARK_STAGE}']`)).toBeNull()
  })

  it('re-attaches the canvas after the conversation column re-renders', async () => {
    mountAsciiSharkBackdrop()
    frame.querySelector('canvas')?.remove()
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(frame.querySelector(`[data-skin-chrome='${ASCII_SHARK_STAGE}']`)).not.toBeNull()
  })
})
