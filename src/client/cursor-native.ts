/**
 * Native `cursor: url()` renderer for the whale cursor.
 *
 * The follower renderer (`whale-cursor.ts`) draws a fixed `<img>` under the
 * pointer every animation frame. This renderer instead turns the two attributes
 * the same state machine already publishes into a throwaway stylesheet:
 *
 *   html[data-dsh-whale-cursor][data-dsh-whale-cursor-state="link"] * {
 *     cursor: url(<48px>) 2 1, pointer !important;
 *     cursor: image-set(url(<48px>) 1x, url(<96px>) 2x) 2 1, pointer !important;
 *   }
 *
 * The operating system then composites the pointer itself: zero added latency,
 * no extra stacking layer, and no sprite to freeze at an iframe boundary. The
 * price is the platform limit below — a cursor bitmap may not exceed 128×128,
 * and images over that are dropped *silently*, so every bitmap is rasterised to
 * the exact size the user asked for and never larger.
 *
 * Nothing here runs per pointer event: the stylesheet is rebuilt only when the
 * skin, the size, or the per-state switches change.
 */
import { CURSOR_CLASSIC_HIDPI_IMAGES, CURSOR_HIDPI_IMAGES } from './cursor-hidpi-images.ts'
import type { CursorState } from './cursor-images.ts'
import { WHALE_CURSOR_ATTRIBUTE, WHALE_CURSOR_STATE_ATTRIBUTE } from './cursor-attributes.ts'

/**
 * Largest bitmap a user agent accepts for `cursor: url()`.
 *
 * Chromium's own `ManualTests/cursor-max-size.html` states it plainly: *"tests
 * that images larger than 128x128 cannot be used as cursors and that hotspots
 * cannot be outside of the cursors bounds box"*. Going over is silent — the UA
 * falls through to the next value in the list — so overshooting would look like
 * "the cursor setting stopped working" rather than an error.
 */
export const MAX_CURSOR_BITMAP_PX = 128

/** Size the built-in artwork is authored at (`cursor-images.ts`). */
const SOURCE_ART_PX = 48

/**
 * Semantic keyword per state, always appended as the last fallback value.
 *
 * If a bitmap is rejected (oversized, corrupt, blocked by policy) the user
 * still gets the *right kind* of pointer instead of a missing one.
 */
const FALLBACK_KEYWORDS: Record<string, string> = {
  default: 'auto',
  busy: 'progress',
  background: 'progress',
  'not-allowed': 'not-allowed',
  text: 'text',
  precision: 'crosshair',
  pen: 'crosshair',
  help: 'help',
  link: 'pointer',
  drag: 'grabbing',
}

/**
 * How the cursor art is put on screen.
 *
 * - `follower`: a fixed `<img>` tracks the pointer every frame. Any size, but
 *   the sprite is one rAF behind and cannot cross into an iframe.
 * - `native`: hand the artwork to the browser with `cursor: url(...)`, keyed on
 *   the two attributes the state machine publishes. Zero latency and no extra
 *   layer, at the cost of the 128×128 bitmap cap above.
 */
export type CursorRenderer = 'follower' | 'native'

/**
 * Renderer a fresh install starts on.
 *
 * Native is the better default for the artwork actually shipped here — static
 * sprites at 24–64px, far under the 128px cap — because the platform composites
 * the pointer itself: no frame of lag, no full-screen layer, and nothing to
 * freeze over an iframe. The follower stays one switch away for anyone using
 * art the platform would reject.
 */
export const DEFAULT_CURSOR_RENDERER: CursorRenderer = 'native'

/** What the renderer needs to lay out the stylesheet. */
export interface NativeCursorSource {
  /** Active skin id; only the built-in skin ships extra-high-DPI sources. */
  skinId: string
  /** State → artwork (48px data URI + hot spot in 48px units). */
  skin: Record<string, CursorState>
  /** Rendered size in CSS px. */
  size: number
  /** Per-state switch; a disabled state gets no rule at all (system cursor). */
  isStateEnabled: (state: string) => boolean
}

/** A mounted native renderer. */
export interface NativeCursorRenderer {
  /** Attach the `<style>` element (idempotent). */
  mount: () => void
  /** Rebuild the rules for a new skin / size / switch set. */
  refresh: (source: NativeCursorSource) => void
  /** Drop the `<style>` element and forget the current source. */
  dispose: () => void
  /**
   * The bitmaps behind each rule: `one` is the 1x source, `two` the 2x one
   * (`null` when neither an upload nor the built-in skin provides one).
   * Exposed so tests and probes can assert sizes without a visual check.
   */
  emitted: () => Record<string, { one: string; two: string | null }>
}

/** Downscaled bitmaps, keyed by source identity plus target size. */
type BitmapCache = Map<string, string | null>

/**
 * Redraw a source bitmap at exactly `px`×`px`.
 * @param src Source data URI.
 * @param px Target edge length in device px.
 * @param cache Per-renderer memo. The source is identified by its length and
 *   tail rather than the whole data URI: two megabytes of base64 per key would
 *   be pointless, and a fresh upload always changes both.
 * @returns A PNG data URI, or `null` when the canvas path is unavailable
 *   (jsdom, a blocked canvas, a tainted image).
 */
function rasterize(src: string, px: number, cache: BitmapCache): Promise<string | null> {
  const edge = Math.max(1, Math.round(px))
  const key = `${src.length}:${src.slice(-24)}|${edge}`
  const cached = cache.get(key)
  if (cached !== undefined) return Promise.resolve(cached)
  return new Promise<string | null>((resolve) => {
    const image = new Image()
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = edge
        canvas.height = edge
        const context = canvas.getContext('2d')
        if (context === null) {
          resolve(null)
          return
        }
        // The sources are photographic-ish artwork downscaled 2–4x; smooth
        // resampling keeps the arrow edge from stair-stepping.
        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'
        context.drawImage(image, 0, 0, edge, edge)
        resolve(canvas.toDataURL('image/png'))
      } catch {
        resolve(null)
      }
    }
    image.onerror = () => { resolve(null) }
    image.src = src
  }).then((value) => {
    cache.set(key, value)
    return value
  })
}

/**
 * Create a native cursor renderer.
 * @returns The renderer handle (nothing is mounted until `mount` is called).
 */
export function createNativeCursorRenderer(): NativeCursorRenderer {
  // Owned by this instance: a stale bitmap from another skin or a disposed
  // mount must never be reused, and tests would otherwise share state.
  const cache: BitmapCache = new Map()
  let styleEl: HTMLStyleElement | null = null
  // Bumped on every refresh; a slower rebuild that finishes late must not
  // overwrite the rules a newer one already installed.
  let generation = 0
  let emittedMap: Record<string, { one: string; two: string | null }> = {}

  const detach = (): void => {
    if (styleEl !== null) {
      styleEl.remove()
      styleEl = null
    }
  }

  const build = async (source: NativeCursorSource, gen: number): Promise<void> => {
    const states = Object.keys(source.skin).filter(state => source.isStateEnabled(state))
    const rules: string[] = []
    const emitted: Record<string, { one: string; two: string | null }> = {}
    for (const state of states) {
      const art = source.skin[state]
      if (art === undefined) continue
      // The built-in skin at its native 48px needs no resampling at all — the
      // authored bitmap already *is* the 1x source.
      const reuseAuthored = (source.skinId === 'whale' || source.skinId === 'whale-classic') && source.size === SOURCE_ART_PX
      const one = reuseAuthored ? art.image : (await rasterize(art.image, source.size, cache)) ?? art.image
      const hidpiSource = source.skinId === 'whale'
        ? CURSOR_HIDPI_IMAGES[state]
        : source.skinId === 'whale-classic'
          ? CURSOR_CLASSIC_HIDPI_IMAGES[state]
          : source.skinId === 'minimal' ? art.image : undefined
      const two = hidpiSource === undefined
        ? null
        : await rasterize(hidpiSource, Math.min(source.size * 2, MAX_CURSOR_BITMAP_PX), cache)
      if (gen !== generation) return
      emitted[state] = { one, two }
      // Hot spot scales with the rendered size and must stay inside the bitmap
      // (a hotspot outside the bounds makes the UA reject the whole value).
      const scale = source.size / SOURCE_ART_PX
      const hotX = Math.min(Math.max(0, Math.round(art.hotX * scale)), source.size - 1)
      const hotY = Math.min(Math.max(0, Math.round(art.hotY * scale)), source.size - 1)
      const fallback = FALLBACK_KEYWORDS[state] ?? 'auto'
      const root = `html[${WHALE_CURSOR_ATTRIBUTE}][${WHALE_CURSOR_STATE_ATTRIBUTE}="${state}"]`
      const selector = `${root} *`
      const priority = ' !important'
      const declarations = [`cursor: url("${one}") ${hotX} ${hotY}, ${fallback}${priority};`]
      if (two !== null) {
        // Declared second on purpose: browsers without `image-set` keep the
        // plain declaration above instead of dropping the rule entirely.
        declarations.push(
          `cursor: image-set(url("${one}") 1x, url("${two}") 2x) ${hotX} ${hotY}, ${fallback}${priority};`,
        )
      }
      rules.push(`${selector} {\n  ${declarations.join('\n  ')}\n}`)
    }
    if (gen !== generation) return
    emittedMap = emitted
    if (styleEl === null) return
    styleEl.textContent = rules.join('\n')
  }

  return {
    mount: (): void => {
      if (styleEl !== null) return
      styleEl = document.createElement('style')
      styleEl.setAttribute('data-dsh-whale-cursor-native', '')
      document.head.appendChild(styleEl)
    },
    refresh: (source: NativeCursorSource): void => {
      generation += 1
      void build(source, generation)
    },
    dispose: (): void => {
      generation += 1
      emittedMap = {}
      detach()
    },
    emitted: (): Record<string, { one: string; two: string | null }> => emittedMap,
  }
}
