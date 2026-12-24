// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CURSOR_STATES } from '../src/client/cursor-images.ts'
import {
  WHALE_CURSOR_ATTRIBUTE,
  WHALE_CURSOR_STATE_ATTRIBUTE,
  initWhaleCursor,
  type WhaleCursorController,
} from '../src/client/whale-cursor.ts'

const FOLLOWER = '[data-dsh-whale-mark]'

function pointer(target: EventTarget, clientX = 40, clientY = 50): void {
  target.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, composed: true, clientX, clientY }))
}

function press(): void {
  document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
}

function leave(): void {
  document.dispatchEvent(new MouseEvent('pointerleave'))
}

describe('whale cursor state detection', () => {
  let controller: WhaleCursorController | undefined

  const sprite = (): HTMLImageElement => document.querySelector<HTMLImageElement>(`${FOLLOWER} img`)!
  const stateAttr = (): string | null => document.documentElement.getAttribute(WHALE_CURSOR_STATE_ATTRIBUTE)
  const gateOpen = (): boolean => document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)

  /** Boot the controller and open the gate (needs a decoded sprite + a move). */
  function boot(staticState = false): WhaleCursorController {
    controller = initWhaleCursor(() => true, 'whale', 48, staticState)
    controller.setStateOverrides({ drag: true })
    sprite().dispatchEvent(new Event('load'))
    pointer(document.body)
    return controller
  }

  beforeEach(() => {
    document.head.innerHTML = ''
    document.body.innerHTML = '<main id="surface"><span id="inner">inner</span></main>'
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 })
  })

  afterEach(() => {
    controller?.dispose()
    controller = undefined
  })

  it('treats the inner span of a disabled control as not-allowed', () => {
    document.body.innerHTML =
      '<button id="dead" disabled><span id="inner">inner</span></button>' +
      '<fieldset id="fs" disabled><span id="fsinner">inner</span></fieldset>'
    boot()

    pointer(document.querySelector('#inner')!)
    expect(stateAttr()).toBe('not-allowed')

    pointer(document.querySelector('#fsinner')!)
    expect(stateAttr()).toBe('not-allowed')
  })

  it('sees through a shadow boundary instead of stopping at the host', () => {
    const host = document.createElement('div')
    host.id = 'host'
    document.body.appendChild(host)
    const shadow = host.attachShadow({ mode: 'open' })
    const button = document.createElement('button')
    shadow.appendChild(button)
    boot()

    // `event.target` at the document is the host; only composedPath reveals the
    // button, which is what decides the state.
    pointer(button)
    expect(stateAttr()).toBe('link')
  })

  it('maps input types the way the native cursor does', () => {
    document.body.innerHTML =
      '<input id="text" type="text"><input id="pwd" type="password">' +
      '<input id="submit" type="submit"><input id="check" type="checkbox">' +
      '<input id="file" type="file"><textarea id="ta"></textarea>'
    boot()

    pointer(document.querySelector('#text')!)
    expect(stateAttr()).toBe('text')
    pointer(document.querySelector('#pwd')!)
    expect(stateAttr()).toBe('text')
    pointer(document.querySelector('#ta')!)
    expect(stateAttr()).toBe('text')
    pointer(document.querySelector('#submit')!)
    expect(stateAttr()).toBe('link')
    pointer(document.querySelector('#check')!)
    expect(stateAttr()).toBe('default')
    // A blacklist would have to enumerate every non-text type; the whitelist
    // keeps file/color/range and any future type on the neutral branch.
    pointer(document.querySelector('#file')!)
    expect(stateAttr()).toBe('default')
  })

  it('reports unknown states instead of silently ignoring them', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cursor = boot()
    const before = sprite().getAttribute('src')

    expect(cursor.setState('nope')).toBe(false)
    expect(sprite().getAttribute('src')).toBe(before)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toContain('nope')

    // Warned once per name, not once per call: a caller in a render loop must
    // not flood the console.
    expect(cursor.setState('nope')).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('applies an explicit state even while the gate is still closed', () => {
    controller = initWhaleCursor(() => true, 'whale', 48, false)
    sprite().dispatchEvent(new Event('load'))
    // No pointermove yet ⇒ no `placed` ⇒ gate closed.
    expect(gateOpen()).toBe(false)

    expect(controller.setState('busy')).toBe(true)
    // Art is prepared for the first paint instead of being dropped on the floor.
    expect(sprite().getAttribute('src')).toBe(CURSOR_STATES.busy!.image)

    pointer(document.body)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('busy')
  })

  it('drops the state attribute when the pointer leaves the window', () => {
    boot()
    pointer(document.querySelector('#inner')!)
    expect(stateAttr()).toBe('default')

    leave()
    expect(stateAttr()).toBeNull()
    // Gate closes too: with the sprite hidden but `cursor: none` still live the
    // page would show no cursor at all until the next move.
    expect(gateOpen()).toBe(false)
  })

  it('keeps the platform hand on the whale in static mode', () => {
    boot(true)
    expect(gateOpen()).toBe(true)

    document.documentElement.setAttribute('data-dsh-whale-hover', '')
    pointer(document.body)
    expect(gateOpen()).toBe(false)

    document.documentElement.removeAttribute('data-dsh-whale-hover')
    pointer(document.body)
    expect(gateOpen()).toBe(true)
    expect(stateAttr()).toBe('default')
  })

  it('steps aside over an iframe instead of freezing the sprite at its edge', () => {
    document.body.innerHTML = '<iframe id="frame"></iframe>'
    boot()
    expect(gateOpen()).toBe(true)

    pointer(document.querySelector('#frame')!)
    expect(gateOpen()).toBe(false)
    expect(document.querySelector(FOLLOWER)!.hasAttribute('data-dsh-whale-visible')).toBe(false)
  })

  it('restores the pre-press state after a drag', () => {
    boot()
    pointer(document.querySelector('#inner')!)
    expect(stateAttr()).toBe('default')

    press()
    expect(stateAttr()).toBe('drag')
    // drag is opt-in here (setStateOverrides({ drag: true })), so the art draws.
    expect(sprite().getAttribute('src')).toBe(CURSOR_STATES.drag!.image)

    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    pointer(document.body)
    expect(stateAttr()).toBe('default')
  })

  it('maps busy, background, help, pen, text markers, and interactive ARIA controls', () => {
    document.body.innerHTML =
      '<div id="busy" aria-busy="true"></div>' +
      '<div id="bg" data-cursor="progress"></div>' +
      '<abbr id="help" title="tip">?</abbr>' +
      '<div id="pen" data-cursor="pen"></div>' +
      '<div id="txt" data-cursor="text"></div>' +
      '<div id="sw" role="switch"></div>' +
      '<div id="radio" role="radio"></div>' +
      '<summary id="sum">more</summary>'
    boot()

    pointer(document.querySelector('#busy')!)
    expect(stateAttr()).toBe('busy')
    pointer(document.querySelector('#bg')!)
    expect(stateAttr()).toBe('background')
    pointer(document.querySelector('#help')!)
    expect(stateAttr()).toBe('help')
    pointer(document.querySelector('#pen')!)
    expect(stateAttr()).toBe('pen')
    pointer(document.querySelector('#txt')!)
    expect(stateAttr()).toBe('text')
    pointer(document.querySelector('#sw')!)
    expect(stateAttr()).toBe('link')
    pointer(document.querySelector('#radio')!)
    expect(stateAttr()).toBe('link')
    pointer(document.querySelector('#sum')!)
    expect(stateAttr()).toBe('link')
  })
})
