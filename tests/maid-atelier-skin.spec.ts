// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAID_ATELIER_CSS } from '../src/client/maid-atelier-css.ts'
import { initMaidAtelier } from '../src/client/maid-atelier-skin.ts'
import type { MaidSkinController } from '../src/client/maid-skin.ts'

const CHROME_SELECTOR = "[data-skin-owner='maid-atelier']"

async function flushMutations(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 50))
}

describe('maid atelier conversation chrome', () => {
  let controller: MaidSkinController | undefined

  beforeEach(() => {
    vi.stubGlobal('WebGLRenderingContext', undefined)
    document.body.innerHTML = ''
  })

  afterEach(() => {
    controller?.dispose()
    controller = undefined
    document.head.querySelectorAll("style[data-plugin-css='dsh-beautify/maid-atelier']").forEach(element => element.remove())
    document.body.innerHTML = ''
    document.body.removeAttribute('style')
    vi.unstubAllGlobals()
  })

  it('seats the palace, characters, and trims inside the conversation column', () => {
    document.body.innerHTML = '<div class="fixture_centerCol"><div data-phase="hero"></div></div>'
    controller = initMaidAtelier()

    const chat = document.querySelector('.fixture_centerCol')
    expect(document.querySelector("[data-skin-chrome='character-stage']")?.parentElement).toBe(chat)
    expect(document.querySelector("[data-skin-chrome='top-trim']")?.parentElement).toBe(chat)
    expect(document.querySelector("[data-skin-chrome='bottom-trim']")?.parentElement).toBe(chat)
    expect(chat?.firstElementChild?.getAttribute('data-skin-chrome')).toBe('character-stage')
  })

  it('recovers all conversation chrome when the column mounts later', async () => {
    controller = initMaidAtelier()
    expect(document.querySelector("[data-skin-chrome='character-stage']")).toBeNull()

    document.body.insertAdjacentHTML('beforeend', '<div class="fixture_centerCol"></div>')
    await flushMutations()

    const chat = document.querySelector('.fixture_centerCol')
    expect(document.querySelector("[data-skin-chrome='character-stage']")?.parentElement).toBe(chat)
    expect(document.querySelector("[data-skin-chrome='top-trim']")?.parentElement).toBe(chat)
    expect(document.querySelector("[data-skin-chrome='bottom-trim']")?.parentElement).toBe(chat)
  })

  it('moves all conversation chrome when the column is replaced', async () => {
    document.body.innerHTML = '<div class="fixture_centerCol"></div>'
    controller = initMaidAtelier()

    document.body.innerHTML = '<div class="fixture_centerCol"></div>'
    await flushMutations()

    const chat = document.querySelector('.fixture_centerCol')
    expect(document.querySelectorAll("[data-skin-chrome='character-stage']")).toHaveLength(1)
    expect(document.querySelector("[data-skin-chrome='character-stage']")?.parentElement).toBe(chat)
    expect(document.querySelector("[data-skin-chrome='top-trim']")?.parentElement).toBe(chat)
    expect(document.querySelector("[data-skin-chrome='bottom-trim']")?.parentElement).toBe(chat)
  })

  it('restores prior body art and removes all owned chrome on dispose', () => {
    document.body.style.setProperty('--maid-palace-art', 'legacy')
    document.body.style.backgroundImage = 'linear-gradient(red, blue)'
    document.body.innerHTML = '<div class="fixture_centerCol"></div>'
    controller = initMaidAtelier()

    expect(document.body.style.getPropertyValue('--maid-palace-art')).toContain('url(')
    expect(document.body.style.backgroundImage).toBe('linear-gradient(red, blue)')

    controller.dispose()
    controller = undefined
    expect(document.body.style.getPropertyValue('--maid-palace-art')).toBe('legacy')
    expect(document.body.style.backgroundImage).toBe('linear-gradient(red, blue)')
    expect(document.querySelector(CHROME_SELECTOR)).toBeNull()
  })
})

describe('maid atelier current host compatibility', () => {
  it('uses the Lexical input and a backing plate behind attachments', () => {
    const backingRule = MAID_ATELIER_CSS.match(/\[data-composer-card\]::after\s*\{([^}]*)\}/s)?.[1] ?? ''
    expect(MAID_ATELIER_CSS).not.toContain('[data-input-mirror]')
    expect(MAID_ATELIER_CSS).toContain("[data-phase='hero'] [data-composer-input]")
    expect(backingRule).toContain('inset: 4px -8px -10px')
    expect(backingRule).toContain('z-index: -1')
    expect(backingRule).toContain('background: var(--maid-composer-surface)')
    expect(backingRule).toContain('backdrop-filter: var(--maid-composer-backdrop-filter)')
  })

  it('keeps the character stage and decorative trims scoped to the chat box', () => {
    const stageRule = MAID_ATELIER_CSS.match(/\[data-skin-chrome='character-stage'\]\s*\{([^}]*)\}/s)?.[1] ?? ''
    const topRule = MAID_ATELIER_CSS.match(/\[data-skin-chrome='top-trim'\]\s*\{([^}]*)\}/s)?.[1] ?? ''
    const bottomRule = MAID_ATELIER_CSS.match(/\[data-skin-chrome='bottom-trim'\]\s*\{([^}]*)\}/s)?.[1] ?? ''
    expect(stageRule).toContain('position: absolute')
    expect(stageRule).toContain('z-index: 0')
    expect(stageRule).toContain('background: var(--maid-palace-art) center bottom / cover no-repeat')
    expect(topRule).toContain('position: absolute')
    expect(topRule).toContain('z-index: 1')
    expect(bottomRule).toContain('position: absolute')
    expect(bottomRule).toContain('z-index: 1')
    expect(MAID_ATELIER_CSS).not.toContain('data-maid-better-sidebar-open')
    expect(MAID_ATELIER_CSS).not.toContain('z-index: 100 !important')
  })

  it('does not repaint the palace over the conversation-owned characters', () => {
    const phaseRule = MAID_ATELIER_CSS.match(/\[class\*='centerCol'\]\s*:is\(\[data-phase='hero'\], \[data-phase='active'\], \[data-phase='settling'\]\)\s*\{([^}]*)\}/s)?.[1] ?? ''
    expect(phaseRule).toContain('background: transparent')
  })

  it('does not paint the collapsed right panel over conversation characters', () => {
    const openFrameSelector = "[class*='frame']:not([data-rightbar-collapsed])"
    expect(MAID_ATELIER_CSS.match(/\[class\*='frame'\]:not\(\[data-rightbar-collapsed\]\)/g)).toHaveLength(2)
    expect(MAID_ATELIER_CSS).toContain(`${openFrameSelector}\n  [data-rightbar-col] [data-sidebar-right-panel]`)
  })

  it('supports disclosure rows nested inside the DSH 0.2.1 header', () => {
    expect(MAID_ATELIER_CSS).not.toContain("[data-disclosure-row='true']")
    expect(MAID_ATELIER_CSS).toContain('[data-disclosure-header]')
    expect(MAID_ATELIER_CSS).toContain('> :is([data-disclosure-row], [data-disclosure-header]) + *')
  })

  it('keeps the brand quiet and styles the account launcher without changing its semantics', () => {
    const logoRule = MAID_ATELIER_CSS.match(/\[class\*='logoRow'\]\s*\{([^}]*)\}/s)?.[1] ?? ''
    const accountRule = MAID_ATELIER_CSS.match(/\[data-maid-sidebar-footer\]\s+\[data-slot='sidebar\.settings'\] button\[aria-haspopup='menu'\]\s*\{([^}]*)\}/s)?.[1] ?? ''
    expect(logoRule).toContain('border: 0')
    expect(logoRule).toContain('border-bottom: 1px solid rgba(226, 207, 170, 0.28)')
    expect(logoRule).toContain('box-shadow: none')
    expect(logoRule).not.toContain('inset')
    expect(accountRule).toContain('height: 46px')
    expect(accountRule).toContain('justify-content: center')
    expect(MAID_ATELIER_CSS).toContain("content: '⚙︎'")
    expect(MAID_ATELIER_CSS).not.toContain("content: '设置'")
    expect(MAID_ATELIER_CSS).not.toContain("content: '更多'")
  })

  it('preserves the Windows Desktop caption and stock sidebar proportions', () => {
    const menuSelector = 'html[data-windows-titlebar] body[data-dsh-maid-atelier] [data-windows-menu]'
    const logoSelector = "html[data-windows-titlebar] body[data-dsh-maid-atelier]:not([data-maid-sidebar-size='rail']) [class*='logoRow']"
    const newSessionSelector = "html[data-windows-titlebar] body[data-dsh-maid-atelier]:not([data-maid-sidebar-size='rail']) button[class*='newSession']"
    const railNewSessionSelector = "html[data-windows-titlebar] body[data-dsh-maid-atelier][data-maid-sidebar-size='rail'] button[class*='newSession']"
    const declarations = (selector: string) => MAID_ATELIER_CSS.split(`${selector} {`)[1]?.split('}')[0] ?? ''
    expect(declarations(menuSelector)).toContain('display: none')
    expect(declarations(logoSelector)).toContain('height: 40px')
    expect(declarations(logoSelector)).toContain('margin: 0 0 8px')
    expect(declarations(newSessionSelector)).toContain('height: 38px')
    expect(declarations(newSessionSelector)).toContain('border-image: none')
    expect(declarations(newSessionSelector)).toContain('border-radius: 12px')
    expect(declarations(railNewSessionSelector)).toContain('width: 28px')
    expect(declarations(railNewSessionSelector)).toContain('height: 28px')
    expect(declarations(railNewSessionSelector)).toContain('margin: 0')
  })

  it('uses the current hero title group for the atelier wordmark', () => {
    const titleSelector = "[data-phase='hero'] [class*='titleGroup'] > span:first-child"
    const badgeRule = MAID_ATELIER_CSS.match(/\[class\*='previewBadge'\]\s*\{([^}]*)\}/s)?.[1] ?? ''
    expect(MAID_ATELIER_CSS).not.toContain("[class*='headlineText']")
    expect(MAID_ATELIER_CSS).toContain(`${titleSelector}::before`)
    expect(MAID_ATELIER_CSS).toContain("content: 'DeepSeek Harness'")
    expect(badgeRule).toContain('display: none')
  })
})

describe('whale widget script composition', () => {
  it('separates the local compatibility IIFE from the vendored widget', () => {
    const compat = readFileSync('packages/client/dsh-beautify/assets/whale-widget-local.js', 'utf8')
    expect(compat.startsWith(';(function () {')).toBe(true)
  })
})
