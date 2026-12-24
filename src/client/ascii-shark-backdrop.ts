/** Animated ASCII Sharks ocean behind the translucent application shell. */
import { OceanEngine } from './ascii-sharks/engine.ts'
import type { SharkSpec } from './ascii-sharks/world.ts'
import { oceanGlassCss } from './ascii-ocean-glass.ts'

/** Attribute marking the backdrop as active on `<body>`. */
export const ASCII_SHARK_BACKDROP_ATTRIBUTE = 'data-dsh-ascii-shark'

/** `data-skin-chrome` value of the ocean canvas. */
export const ASCII_SHARK_STAGE = 'ascii-stage'

const STYLE_ID = 'dshw-ascii-shark'
const STYLE_TAG = 'dsh-beautify/ascii-shark'
const STAGE_SELECTOR = `[data-skin-chrome='${ASCII_SHARK_STAGE}']`
const CONVERSATION_COLUMN_SELECTOR = "[class*='centerCol']"
/* Conversation phases paint `--dsw-alias-bg-base` over the column; the hero,
   active, and settling phases all do, so every one of them goes transparent. */
const CONVERSATION_PHASE_SELECTOR = ":is([data-phase='hero'], [data-phase='active'], [data-phase='settling'])"

/** A mix of slate, sand, graphite, and sea glass on the same silhouette. */
const SHARKS: SharkSpec[] = [
  { kind: 'classic', size: 1, depth: 0.9, tint: [0.88, 0.97, 1.13] },
  { kind: 'classic', size: 0.7, depth: 0.46, tint: [1.13, 1.02, 0.87] },
  { kind: 'classic', size: 0.84, depth: 0.69, tint: [1.02, 1.01, 0.98] },
  { kind: 'classic', size: 0.77, depth: 0.27, tint: [0.91, 1.06, 1.01] },
]

let observer: MutationObserver | undefined
let themeObserver: MutationObserver | undefined
let canvas: HTMLCanvasElement | undefined
let engine: OceanEngine | undefined
let reattachFrame = 0
let activeColumn: HTMLElement | undefined
let activeFrame: HTMLElement | undefined

/**
 * Scoped ocean layout, translucent hero composer and optional glass sidebars.
 * @returns CSS text.
 */
function backdropCss(): string {
  return [
    // The app frame and its columns are opaque; the ocean only shows once the
    // root and the conversation phases let the canvas through.
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] [id='root'] {`,
    '  position: relative;',
    '  background: transparent;',
    '}',
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] ${CONVERSATION_COLUMN_SELECTOR} {`,
    '  position: relative;',
    '}',
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] ${CONVERSATION_COLUMN_SELECTOR} ${CONVERSATION_PHASE_SELECTOR} {`,
    '  position: relative;',
    '  background: transparent;',
    '}',
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] [data-dsh-ocean-surface='hero'] [data-composer-card] {`,
    '  --beautify-ocean-composer: rgb(243 243 243 / 73%);',
    '  background: transparent;',
    '  isolation: isolate;',
    '}',
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] [data-dsh-ocean-surface='hero'] [data-composer-card]::before {`,
    '  content: "";',
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: -1;',
    '  pointer-events: none;',
    '  border-radius: inherit;',
    '  background: var(--beautify-ocean-composer);',
    '  backdrop-filter: blur(4px);',
    '}',
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}][data-ds-dark-theme] [data-dsh-ocean-surface='hero'] [data-composer-card] {`,
    '  --beautify-ocean-composer: rgb(34 45 49 / 79%);',
    '}',
    // Floating panels and menus stay above the ocean.
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] [data-shell-overlay] {`,
    '  z-index: 1000;',
    '}',
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] ${STAGE_SELECTOR} {`,
    '  position: absolute;',
    '  inset: 0;',
    '  z-index: 0;',
    '  display: block;',
    '  width: 100%;',
    '  height: 100%;',
    '  pointer-events: none;',
    '  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;',
    // Routes that list real content keep the ocean as texture, well under the
    // text; the empty hero is where it carries the page, at the demo's own strength.
    '  opacity: 0.16;',
    '}',
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] ${STAGE_SELECTOR}[data-surface='hero'] {`,
    '  opacity: 1;',
    // The reference fades the centre visually; it does not push sharks away.
    '  mask-image: radial-gradient(ellipse 49% 34% at 50% 49%, rgb(0 0 0 / 24%), rgb(0 0 0 / 62%) 56%, #000);',
    '}',
    // On the black stage the drawing carries its own light, so behind content
    // it can sit closer to full strength than graphite on paper.
    `body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}][data-ds-dark-theme] ${STAGE_SELECTOR}[data-surface='content'] {`,
    '  opacity: 0.3;',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    `  body[${ASCII_SHARK_BACKDROP_ATTRIBUTE}] ${STAGE_SELECTOR}[data-surface='hero'] { opacity: 0.5; }`,
    '}',
    oceanGlassCss(),
  ].join('\n')
}

/** Create the canvas the engine draws on. */
function createStage(): HTMLCanvasElement {
  const element = document.createElement('canvas')
  element.dataset.skinChrome = ASCII_SHARK_STAGE
  element.setAttribute('aria-hidden', 'true')
  return element
}

/**
 * Host appearance → the palette the demo ships for that stage.
 * @returns `light` on the paper stage, `dark` otherwise.
 */
function stageTheme(): 'light' | 'dark' {
  return document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light'
}

/**
 * Hairlines under the moving fish and wakes.
 * @param theme Current host appearance.
 * @returns CSS color for the lattice.
 */
function gridColour(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? 'rgb(205 236 231 / 3.4%)' : 'rgb(62 62 62 / 2.5%)'
}

/**
 * (Re)build the ocean for the current host appearance. Rebuilding is
 * cheap next to the sim and keeps one constructor's worth of options in charge
 * instead of mutating a running engine.
 */
function rebuildAsciiSharkOcean(): void {
  engine?.destroy()
  engine = undefined
  if (canvas === undefined || !canvas.isConnected) return
  try {
    engine = new OceanEngine(canvas, SHARKS, {
      theme: stageTheme(),
      pointer: true,
      // The reference page lets sharks pass behind its form. A central exclusion
      // zone fights the edge steering and can make them circle on the spot.
      contain: false,
      clearCentre: false,
      widePatrol: true,
    })
  } catch (error) {
    // A host without a 2D context (jsdom, canvas-less embeds) keeps the theme
    // attribute and the host background instead of failing the whole skin.
    if (!(error instanceof Error)) throw error
    return
  }
  engine.renderer.opaqueBackdrop = false
  engine.renderer.minDepthDim = 0.46
  engine.renderer.gridColour = gridColour(stageTheme())
  engine.renderer.sharkOpacity = 0.9
  engine.renderer.paintBackground()
}

/**
 * Keep one canvas behind the application shell.
 *
 * The layer also records which surface it sits on. Every route keeps a hero
 * element in the document, so visibility — not presence — decides whether the
 * ocean is the page's subject or a backdrop behind a list.
 * @returns whether the conversation column currently exists.
 */
function ensureStage(): boolean {
  const column = document.querySelector<HTMLElement>(CONVERSATION_COLUMN_SELECTOR)
  if (column === null) return false
  if (activeColumn !== column) activeColumn?.removeAttribute('data-dsh-ocean-surface')
  activeColumn = column
  const frame = column.parentElement
  if (activeFrame !== frame) activeFrame?.removeAttribute('data-dsh-ocean-frame')
  activeFrame = frame ?? undefined
  frame?.setAttribute('data-dsh-ocean-frame', '')
  const parent = frame ?? column
  canvas ??= createStage()
  if (canvas.parentElement !== parent) parent.prepend(canvas)
  const hero = column.querySelector<HTMLElement>("[data-phase='hero']")
  const heroVisible = hero !== null && hero.getClientRects().length > 0
  canvas.dataset.surface = heroVisible ? 'hero' : 'content'
  column.dataset.dshOceanSurface = canvas.dataset.surface
  if (engine === undefined) rebuildAsciiSharkOcean()
  return true
}

/** Re-attach the layer after a client re-render replaces the column. */
function watchConversationColumn(): void {
  observer ??= new MutationObserver(() => {
    // Re-renders arrive in bursts; one re-attach per frame is enough and keeps
    // the observer off the hot path of every streamed token.
    if (reattachFrame !== 0) return
    reattachFrame = requestAnimationFrame(() => {
      reattachFrame = 0
      ensureStage()
    })
  })
  observer.observe(document.body, { childList: true, subtree: true })
}

/** Re-theme the ocean when the host flips appearance. */
function observeThemeSwitch(): void {
  themeObserver ??= new MutationObserver(() => {
    if (engine === undefined) return
    const theme = stageTheme()
    engine.renderer.gridColour = gridColour(theme)
    engine.renderer.setTheme(theme)
  })
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
}

/**
 * Paint the ocean for the current host appearance.
 */
export function mountAsciiSharkBackdrop(): void {
  // A second copy of this module (a reloaded client bundle) would otherwise
  // stack a second canvas and a second school on top of the first.
  for (const stale of document.querySelectorAll(`canvas[data-skin-chrome='${ASCII_SHARK_STAGE}']`)) {
    if (stale !== canvas) stale.remove()
  }
  let style = document.getElementById(STYLE_ID)
  if (!(style instanceof HTMLStyleElement)) {
    style = document.createElement('style')
    style.id = STYLE_ID
    style.dataset.plugin = 'dsh-beautify'
    style.dataset.pluginCss = STYLE_TAG
    document.head.appendChild(style)
  }
  style.textContent = backdropCss()
  document.body.setAttribute(ASCII_SHARK_BACKDROP_ATTRIBUTE, '')
  observeThemeSwitch()
  ensureStage()
  watchConversationColumn()
}

/**
 * Take the backdrop off, leaving the host's background exactly as it was.
 * The stylesheet stays behind: it only matches while the attribute is present.
 */
export function unmountAsciiSharkBackdrop(): void {
  document.body.removeAttribute(ASCII_SHARK_BACKDROP_ATTRIBUTE)
  engine?.destroy()
  engine = undefined
  observer?.disconnect()
  observer = undefined
  themeObserver?.disconnect()
  themeObserver = undefined
  if (reattachFrame !== 0) cancelAnimationFrame(reattachFrame)
  reattachFrame = 0
  canvas?.remove()
  canvas = undefined
  activeColumn?.removeAttribute('data-dsh-ocean-surface')
  activeColumn = undefined
  activeFrame?.removeAttribute('data-dsh-ocean-frame')
  activeFrame = undefined
}
