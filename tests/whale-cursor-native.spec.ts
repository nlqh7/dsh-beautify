// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CURSOR_STATES } from '../src/client/cursor-images.ts'
import { MAX_CURSOR_BITMAP_PX, createNativeCursorRenderer } from '../src/client/cursor-native.ts'
import {
  WHALE_CURSOR_ATTRIBUTE,
  WHALE_CURSOR_STATE_ATTRIBUTE,
  initWhaleCursor,
  type WhaleCursorController,
} from '../src/client/whale-cursor.ts'

const FOLLOWER = '[data-dsh-whale-mark]'
const NATIVE_STYLE = 'style[data-dsh-whale-cursor-native]'

function pointer(target: EventTarget, clientX = 40, clientY = 50): void {
  target.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, composed: true, clientX, clientY }))
}

describe('native cursor renderer', () => {
  let controller: WhaleCursorController | undefined
  /** Edges requested from `drawImage`, in call order. */
  let rasters: number[] = []

  const stateAttr = (): string | null => document.documentElement.getAttribute(WHALE_CURSOR_STATE_ATTRIBUTE)
  const gateOpen = (): boolean => document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)
  const css = (): string => document.querySelector<HTMLStyleElement>(NATIVE_STYLE)?.textContent ?? ''

  /** Let the fire-and-forget stylesheet rebuild settle. */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) await new Promise<void>(resolve => setTimeout(resolve, 0))
  }

  function boot(renderer: 'native' | 'follower' = 'native', staticState = false): WhaleCursorController {
    controller = initWhaleCursor(() => true, 'whale', 48, staticState, renderer)
    pointer(document.body)
    return controller
  }

  beforeEach(() => {
    rasters = []
    document.head.innerHTML = ''
    document.body.innerHTML = '<main id="surface"><a id="link" href="#">link</a><button id="btn">b</button></main>'
    // jsdom neither decodes images nor implements canvas: fake the two steps so
    // the sizing logic itself is what gets exercised.
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) { queueMicrotask(() => this.onload?.()) }
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      drawImage: (_image: unknown, _x: number, _y: number, width: number) => { rasters.push(width) },
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
      function mockToDataUrl(this: HTMLCanvasElement) { return `data:image/png;base64,RASTER${this.width}` },
    )
  })

  afterEach(() => {
    controller?.dispose()
    controller = undefined
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.documentElement.removeAttribute('data-dsh-whale-hover')
  })

  it('hands the pointer to the platform instead of drawing a follower', async () => {
    boot()
    await settle()

    // No follow layer, and — the important part — no `cursor: none` rule
    // anywhere: the platform must keep painting the pointer.
    expect(document.querySelector(FOLLOWER)).toBeNull()
    const inline = [...document.querySelectorAll('style')].map(el => el.textContent ?? '').join('\n')
    expect(inline).not.toContain('cursor: none')

    pointer(document.querySelector('#link')!)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('link')
  })

  it('emits full gesture rules for the outline skin and keeps drag opt-in', async () => {
    controller = initWhaleCursor(() => true, 'minimal', 48, false, 'native')
    const input = document.createElement('input')
    document.body.append(input)
    pointer(document.body)
    await settle()
    expect(stateAttr()).toBe('default')
    expect(css()).toContain(`[${WHALE_CURSOR_STATE_ATTRIBUTE}="default"] *`)
    expect(css()).toContain(`[${WHALE_CURSOR_STATE_ATTRIBUTE}="link"] *`)
    expect(css()).toContain(`[${WHALE_CURSOR_STATE_ATTRIBUTE}="text"] *`)
    expect(css()).toContain('!important')
    expect(css()).not.toContain('"drag"')
    expect(document.querySelector(FOLLOWER)).toBeNull()

    pointer(input)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('text')
    pointer(document.querySelector('#link')!)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('link')
    pointer(document.body)
    expect(stateAttr()).toBe('default')
  })

  it('serves the archived arrow-badge whale pack separately from the shaped whale skin', async () => {
    controller = initWhaleCursor(() => true, 'whale-classic', 48, false, 'native')
    pointer(document.body)
    await settle()
    expect(css()).toContain(`[${WHALE_CURSOR_STATE_ATTRIBUTE}="default"] *`)
    expect(css()).toContain(`[${WHALE_CURSOR_STATE_ATTRIBUTE}="link"] *`)
    expect(css()).toContain(' 2 1, auto !important;')
  })

  it('emits one rule per enabled state at the requested size', async () => {
    boot()
    await settle()

    // `drag` defaults to the OS cursor, so it must not appear at all.
    expect(css()).not.toContain('"drag"')
    expect(css()).toContain(`[${WHALE_CURSOR_ATTRIBUTE}][${WHALE_CURSOR_STATE_ATTRIBUTE}="link"] *`)
    // Hot spot 2/1 for the 48px `default` art, then the semantic fallback.
    expect(css()).toContain(`cursor: url("${CURSOR_STATES.default!.image}") 2 1, auto !important;`)
    expect(css()).toContain('image-set(url(')
    // 1x reuses the authored 48px art (no resampling at all); 2x is drawn at 96px.
    expect(rasters).toContain(96)
    expect(rasters).not.toContain(48)
  })

  it('keeps every bitmap inside the platform cap and scales the hot spot', async () => {
    const cursor = boot()
    await settle()
    rasters = []

    cursor.setSize(64)
    await settle()

    expect(rasters.length).toBeGreaterThan(0)
    // 1x is drawn at 64 (the authored art is 48, so it has to be resampled),
    // 2x at 128 — allowed, but never larger.
    expect(rasters).toContain(64)
    expect(Math.max(...rasters)).toBe(MAX_CURSOR_BITMAP_PX)
    // Hot spot scales with the art: 2 * 64/48 → 3, 1 * 64/48 → 1.
    expect(css()).toContain(' 3 1, auto !important;')
  })

  it('drops the rule for a state the user switched off', async () => {
    const cursor = boot()
    await settle()
    pointer(document.querySelector('#link')!)
    expect(stateAttr()).toBe('link')

    cursor.setStateOverrides({ link: false })
    await settle()
    pointer(document.querySelector('#link')!)
    // No rule for `link` ⇒ the gate closes ⇒ nothing is published and the
    // platform cursor for that element takes over.
    expect(css()).not.toContain('"link"')
    expect(stateAttr()).toBeNull()
    expect(gateOpen()).toBe(false)
  })

  it('falls back to the follow layer on request', async () => {
    const cursor = boot()
    await settle()

    cursor.setRenderer('follower')
    // jsdom never decodes images, so the sprite announces itself manually; a
    // real browser fires this on its own when the src is assigned.
    document.querySelector<HTMLImageElement>(`${FOLLOWER} img`)!.dispatchEvent(new Event('load'))
    pointer(document.querySelector('#link')!)

    expect(document.querySelector(FOLLOWER)).not.toBeNull()
    expect(document.querySelector(NATIVE_STYLE)).toBeNull()
    const inline = [...document.querySelectorAll('style')].map(el => el.textContent ?? '').join('\n')
    expect(inline).toContain('cursor: none')
    expect(stateAttr()).toBe('link')

    cursor.setRenderer('native')
    expect(document.querySelector(FOLLOWER)).toBeNull()
    expect(document.querySelector(NATIVE_STYLE)).not.toBeNull()
  })

  it('never asks for a bitmap past the platform cap, even outside the UI range', async () => {
    // The machine clamps the size to 24..64, so the slider can never reach the
    // cap. Drive the renderer directly: the cap is the renderer's own invariant,
    // and a future bigger art size must not silently blow past it.
    const renderer = createNativeCursorRenderer()
    renderer.mount()
    renderer.refresh({ skinId: 'whale', skin: CURSOR_STATES, size: 96, isStateEnabled: () => true })
    await settle()

    expect(Math.max(...rasters)).toBe(MAX_CURSOR_BITMAP_PX)
    expect(rasters).toContain(96)
    expect(renderer.emitted().default?.one).toBe('data:image/png;base64,RASTER96')
    renderer.dispose()
  })

  it('skips the 2x descriptor for user artwork that has no hi-dpi source', async () => {
    const cursor = boot()
    await settle()

    cursor.setSkin('custom')
    await settle()

    // Uploaded/likely-odd-shaped art has no 192px companion, so the rule keeps
    // the plain 1x declaration and drops the image-set one.
    expect(css()).not.toContain('image-set(')
    expect(css()).toContain('cursor: url("')
  })

  it('still reports the pet hand-off in native mode', async () => {
    boot('native', true)
    pointer(document.body)
    expect(gateOpen()).toBe(true)

    document.documentElement.setAttribute('data-dsh-whale-hover', '')
    pointer(document.body)
    // Gate closed ⇒ the art rules stop matching ⇒ the widget's native hand shows.
    expect(gateOpen()).toBe(false)
  })
})
