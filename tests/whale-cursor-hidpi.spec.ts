// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CURSOR_STATES } from '../src/client/cursor-images.ts'
import { initWhaleCursor } from '../src/client/whale-cursor.ts'

const STATES = [
  'default',
  'busy',
  'not-allowed',
  'text',
  'precision',
  'background',
  'pen',
  'help',
  'link',
  'drag',
]

function pointer(target: Element, clientX: number, clientY: number): void {
  target.dispatchEvent(new MouseEvent('pointermove', {
    bubbles: true,
    clientX,
    clientY,
  }))
}

describe('high-DPI whale cursor', () => {
  let controller: ReturnType<typeof initWhaleCursor> | undefined

  beforeEach(() => {
    document.head.innerHTML = ''
    document.body.innerHTML = '<main id="surface"></main>'
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 })
  })

  afterEach(() => {
    controller?.dispose()
    controller = undefined
    document.body.innerHTML = ''
  })

  it('keeps the follower above widget overlays without intercepting pointer input', () => {
    controller = initWhaleCursor(() => true)
    const follower = document.querySelector<HTMLElement>('[data-dsh-whale-mark]')!

    expect(follower.style.zIndex).toBe('2147483647')
    expect(follower.style.pointerEvents).toBe('none')
  })

  it('uses a 192px source for every built-in state without changing hot spots', () => {
    controller = initWhaleCursor(() => true)
    const sprite = document.querySelector<HTMLImageElement>('[data-dsh-whale-mark] img')!
    sprite.dispatchEvent(new Event('load'))
    pointer(document.querySelector('#surface')!, 40, 50)
    controller.setStateOverrides(Object.fromEntries(STATES.map(state => [state, true])))

    for (const state of STATES) {
      controller.setState(state)
      const srcset = sprite.getAttribute('srcset') ?? ''
      expect(srcset).toMatch(/ 192w$/)
      // The 192px art ships as a file now (was a base64 data URI). What the
      // test guards is that a state still resolves to *its own* hi-DPI source,
      // not that the transport is inline.
      expect(srcset).toContain(`/dsh-beautify/assets/cursor-hidpi/${state}.webp 192w`)
      expect(sprite.sizes).toBe('48px')
      expect(Number(sprite.dataset.hotX)).toBe(CURSOR_STATES[state]!.hotX)
      expect(Number(sprite.dataset.hotY)).toBe(CURSOR_STATES[state]!.hotY)
      expect(sprite.getAttribute('src')).toBe(CURSOR_STATES[state]!.image)
    }

    controller.setSize(60)
    expect(sprite.sizes).toBe('60px')
    expect(Number(sprite.dataset.hotX)).toBe(CURSOR_STATES.drag!.hotX * 1.25)
    expect(Number(sprite.dataset.hotY)).toBe(CURSOR_STATES.drag!.hotY * 1.25)
  })

  it('leaves uploaded artwork on its own source instead of forcing whale sources', () => {
    controller = initWhaleCursor(() => true, 'custom')
    const sprite = document.querySelector<HTMLImageElement>('[data-dsh-whale-mark] img')!
    expect(sprite.hasAttribute('srcset')).toBe(false)
    expect(sprite.hasAttribute('sizes')).toBe(false)

    controller.setSkin('whale')
    expect(sprite.getAttribute('srcset')).toMatch(/ 192w$/)
    controller.setSkin('custom')
    expect(sprite.hasAttribute('srcset')).toBe(false)
    expect(sprite.hasAttribute('sizes')).toBe(false)
  })

  it('snaps follower coordinates to the physical pixel grid', async () => {
    controller = initWhaleCursor(() => true)
    const surface = document.querySelector<HTMLElement>('#surface')!
    const follower = document.querySelector<HTMLElement>('[data-dsh-whale-mark]')!
    follower.querySelector('img')!.dispatchEvent(new Event('load'))

    pointer(surface, 40.25, 50.75)
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))

    expect(follower.style.transform).toBe('translate3d(38.5px, 50px, 0)')
  })
})
