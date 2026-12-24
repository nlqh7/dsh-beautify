// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initWhaleCursor, WHALE_CURSOR_ATTRIBUTE } from '../src/client/whale-cursor.ts'

interface WhaleGirlModule {
  apply: (ctx: Record<string, never>) => void | (() => void)
}

declare global {
  interface Window {
    __dshBeautifyWhaleCompat?: boolean
    __dshBeautifyWhaleGirl?: WhaleGirlModule
  }
}

function pointer(target: Element, type: string): void {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: 40, clientY: 50 }))
}

describe('whale girl compatibility adapter', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    document.head.innerHTML = ''
    document.body.innerHTML = '<div class="dshwv-root"><img class="dshwv-img" src="/classic.png"><div class="dshwv-menu"><div class="dshwv-menuview"></div></div></div>'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({}) }))
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete window.__dshBeautifyWhaleCompat
    delete window.__dshBeautifyWhaleGirl
    document.documentElement.removeAttribute('data-dsh-whale-hover')
    document.body.innerHTML = ''
  })

  it('loads the vendored client as an on-demand global module', () => {
    const client = readFileSync('packages/client/dsh-beautify/assets/whale-girl-client.js', 'utf8')
    window.eval(client)

    expect(typeof window.__dshBeautifyWhaleGirl?.apply).toBe('function')
    expect(client).toContain('var ROUTE_PREFIX = "/dsh-beautify/whale-girl"')
    expect(client).not.toContain('window.__ModuleLoader__.load')
  })

  it('maps the legacy dafeiyu setting to one whale-girl instance and switches both ways', () => {
    localStorage.setItem('dsh-beautify:whaleSkin', 'dafeiyu')
    const apply = vi.fn(() => {
      const host = document.createElement('div')
      host.setAttribute('data-whale-girl', '')
      host.innerHTML = '<div class="pet-hitarea"></div>'
      document.body.appendChild(host)
    })
    window.__dshBeautifyWhaleGirl = { apply }
    const compat = readFileSync('packages/client/dsh-beautify/assets/whale-widget-local.js', 'utf8')
    window.eval(compat)

    const classic = document.querySelector<HTMLElement>('.dshwv-root')!
    const host = document.querySelector<HTMLElement>('[data-whale-girl]')!
    expect(apply).toHaveBeenCalledTimes(1)
    expect(classic.style.visibility).toBe('hidden')
    expect(host.style.visibility).toBe('visible')

    localStorage.setItem('dsh-beautify:whaleSkin', 'dsniang')
    window.dispatchEvent(new CustomEvent('dshw-skin-change'))
    expect(classic.style.visibility).toBe('')
    expect(host.style.visibility).toBe('hidden')
    expect(host.style.pointerEvents).toBe('none')

    localStorage.setItem('dsh-beautify:whaleSkin', 'dafeiyu')
    window.dispatchEvent(new CustomEvent('dshw-skin-change'))
    window.dispatchEvent(new CustomEvent('dshw-skin-change'))
    expect(apply).toHaveBeenCalledTimes(1)
    expect(document.querySelectorAll('[data-whale-girl]')).toHaveLength(1)
    expect(host.style.visibility).toBe('visible')

    pointer(host.querySelector('.pet-hitarea')!, 'pointermove')
    expect(document.documentElement.hasAttribute('data-dsh-whale-hover')).toBe(true)
    window.dispatchEvent(new Event('blur'))
    expect(document.documentElement.hasAttribute('data-dsh-whale-hover')).toBe(false)
  })

  it('leaves subagent activity alone instead of spawning legacy babies', () => {
    // 子代理小鲸鱼（每只子代理一只、报到气泡、碰撞推开）已在 0.2.1 整套移除，
    // 报到/离开音效随之取消。这里锁住"移除"本身：事件仍在广播，但兼容层不得
    // 再产 DOM、不得再开音频——否则这条线会被悄悄加回去。
    localStorage.setItem('dsh-beautify:whaleSkin', 'dafeiyu')
    const audio = vi.fn().mockImplementation(() => ({ play: vi.fn().mockResolvedValue(undefined) }))
    vi.stubGlobal('Audio', audio)
    window.__dshBeautifyWhaleGirl = {
      apply: () => {
        const host = document.createElement('div')
        host.setAttribute('data-whale-girl', '')
        document.body.appendChild(host)
      },
    }
    const compat = readFileSync('packages/client/dsh-beautify/assets/whale-widget-local.js', 'utf8')
    window.eval(compat)

    expect(compat).not.toContain('dshw:subagents')

    window.dispatchEvent(new CustomEvent('dshw:subagents', { detail: { ids: ['baby-1'] } }))
    vi.advanceTimersByTime(500)
    window.dispatchEvent(new CustomEvent('dshw-skin-change'))

    expect(document.querySelector('[class*="dshwv-baby"]')).toBeNull()
    expect(audio).not.toHaveBeenCalled()
  })
})

describe('whale girl direct interaction', () => {
  let dispose: void | (() => void)

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    document.head.innerHTML = ''
    document.body.innerHTML = ''
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ config: {} }) }))
    window.eval(readFileSync('packages/client/dsh-beautify/assets/whale-girl-client.js', 'utf8'))
    dispose = window.__dshBeautifyWhaleGirl?.apply({})
  })

  afterEach(() => {
    if (typeof dispose === 'function') dispose()
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete window.__dshBeautifyWhaleGirl
    document.body.innerHTML = ''
  })

  it('pats on click, keeps dragging separate, and reserves right click for the menu', () => {
    const host = document.querySelector<HTMLElement>('[data-whale-girl]')!
    const hitarea = host.querySelector<HTMLElement>('.pet-hitarea')!
    Object.assign(hitarea, { hasPointerCapture: () => false, releasePointerCapture: () => {} })
    const menu = host.querySelector<HTMLElement>('.pet-menu')!

    pointer(hitarea, 'pointerdown')
    pointer(hitarea, 'pointerup')
    expect(menu.classList.contains('open')).toBe(false)
    expect(host.querySelectorAll('.pet-heart')).toHaveLength(4)

    hitarea.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
    expect(menu.classList.contains('open')).toBe(true)
  })

  it('moves the visual sprite and its hit area together during state motion', () => {
    const client = readFileSync('packages/client/dsh-beautify/assets/whale-girl-client.js', 'utf8')
    expect(client).toContain('[data-whale-girl].pet-motion-bob')
    expect(client).toContain('for (const cls of [...host.classList])')
    expect(client).not.toContain('[data-whale-girl] .pet-stage.pet-motion-bob')
  })
})

describe('native cursor while petting whale girl', () => {
  let controller: ReturnType<typeof initWhaleCursor> | undefined

  beforeEach(() => {
    document.head.innerHTML = ''
    document.body.innerHTML = '<main id="surface"></main><div data-whale-girl><div class="pet-hitarea"></div></div>'
  })

  afterEach(() => {
    controller?.dispose()
    controller = undefined
    document.documentElement.removeAttribute('data-dsh-whale-hover')
    document.body.innerHTML = ''
  })

  it('keeps the native hand through press/release and restores the custom cursor after leave and blur', async () => {
    controller = initWhaleCursor(() => true, 'whale', 48, false)
    const surface = document.querySelector<HTMLElement>('#surface')!
    const pet = document.querySelector<HTMLElement>('.pet-hitarea')!
    const follower = document.querySelector<HTMLElement>('[data-dsh-whale-mark]')!
    const sprite = follower.querySelector('img')!
    sprite.dispatchEvent(new Event('load'))

    pointer(surface, 'pointermove')
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    expect(document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)).toBe(true)
    expect(follower.hasAttribute('data-dsh-whale-visible')).toBe(true)

    document.documentElement.setAttribute('data-dsh-whale-hover', '')
    pointer(pet, 'pointermove')
    expect(document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)).toBe(false)
    expect(follower.hasAttribute('data-dsh-whale-visible')).toBe(false)

    pointer(pet, 'pointerdown')
    pointer(pet, 'pointerup')
    expect(document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)).toBe(false)

    document.documentElement.removeAttribute('data-dsh-whale-hover')
    pointer(surface, 'pointermove')
    expect(document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)).toBe(true)

    document.documentElement.setAttribute('data-dsh-whale-hover', '')
    pointer(pet, 'pointermove')
    pointer(pet, 'pointerdown')
    window.dispatchEvent(new Event('blur'))
    expect(follower.hasAttribute('data-dsh-whale-visible')).toBe(false)

    document.documentElement.removeAttribute('data-dsh-whale-hover')
    pointer(surface, 'pointermove')
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    expect(document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)).toBe(true)
    expect(follower.hasAttribute('data-dsh-whale-visible')).toBe(true)

    controller.dispose()
    controller = undefined
    expect(document.documentElement.hasAttribute(WHALE_CURSOR_ATTRIBUTE)).toBe(false)
    expect(document.querySelector('[data-dsh-whale-mark]')).toBeNull()
  })
})
