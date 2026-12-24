// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  WHALE_CURSOR_ATTRIBUTE,
  WHALE_CURSOR_STATE_ATTRIBUTE,
  initWhaleCursor,
  type WhaleCursorController,
} from '../src/client/whale-cursor.ts'

function pointer(target: EventTarget, clientX = 40, clientY = 50): void {
  target.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, composed: true, clientX, clientY }))
}

const leave = (): void => {
  document.dispatchEvent(new MouseEvent('pointerleave'))
}

/**
 * `current` is the only value the gate can publish as the live state, and the
 * native stylesheet keys every rule on that attribute. A pointerleave clears
 * the transient interaction flags; if it also left `current` empty, the next
 * pointermove reopened the gate with nothing to publish, the selector stopped
 * matching, and the platform cursor silently took over.
 */
describe('cursor state survives leaving and re-entering the window', () => {
  let controller: WhaleCursorController | undefined

  const stateAttr = (): string | null => document.documentElement.getAttribute(WHALE_CURSOR_STATE_ATTRIBUTE)
  const gateOpen = (): boolean => document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) await new Promise<void>(resolve => setTimeout(resolve, 0))
  }

  beforeEach(() => {
    document.head.innerHTML = ''
    document.body.innerHTML = '<main id="surface"><a id="link" href="#">link</a></main>'
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) { queueMicrotask(() => this.onload?.()) }
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      drawImage: () => {},
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
      function mockToDataUrl(this: HTMLCanvasElement) { return `data:image/png;base64,R${this.width}` },
    )
  })

  afterEach(() => {
    controller?.dispose()
    controller = undefined
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  // `staticState` defaults to `true`, so this is the path every caller that
  // omits the flag takes. Nothing re-detects in static mode, so the leave
  // handler is the only thing that can restore the state.
  it('static mode (the function default) republishes its state on re-entry', async () => {
    controller = initWhaleCursor(() => true, 'whale', 48, true, 'native')
    pointer(document.body)
    await settle()
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('default')

    leave()
    expect(gateOpen()).toBe(false)
    expect(stateAttr()).toBeNull()

    pointer(document.body)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('default')
  })

  // The app passes `staticState: false`, so hover detection re-derives the
  // state on the next move and the regression above never reached users. Kept
  // as the scope boundary: if this ever goes red, the app path did break too.
  it('detecting mode re-derives the state on re-entry', async () => {
    controller = initWhaleCursor(() => true, 'whale', 48, false, 'native')
    pointer(document.querySelector('#link')!)
    await settle()
    expect(stateAttr()).toBe('link')

    leave()
    expect(stateAttr()).toBeNull()

    pointer(document.querySelector('#link')!)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('link')
  })

  it('follower renderer still draws after leave/re-enter', async () => {
    controller = initWhaleCursor(() => true, 'whale', 48, true, 'follower')
    pointer(document.body)
    // jsdom never decodes the sprite: the gate opens on the load event.
    document.querySelector('[data-dsh-whale-mark] img')!.dispatchEvent(new Event('load'))
    await settle()
    expect(gateOpen()).toBe(true)

    leave()
    pointer(document.body)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('default')
  })
})
