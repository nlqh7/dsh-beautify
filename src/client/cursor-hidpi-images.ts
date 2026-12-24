/**
 * High-DPI cursor artwork, served as files instead of inline base64.
 *
 * These used to be 10 base64 WebP data URIs (525KB of source) baked into the
 * client bundle. They are only ever consumed as *sources* for canvas
 * rasterisation in `cursor-native.ts` (and as a `srcset` candidate by the
 * follower), never as a CSS `url()` directly — so a same-origin HTTP path is
 * equivalent, and it keeps 525KB out of the bundle the page parses before the
 * first paint.
 *
 * `assets/cursor-hidpi/*.webp` holds the same artwork; regenerate both together
 * with `cursor-images.ts`. CSS dimensions and hot spots stay in 48px units.
 */

/** Path prefix the host serves the shaped whale files under (`src/beautify-assets.js`). */
const BASE = '/dsh-beautify/assets/cursor-hidpi'

/** Path prefix the host serves the archived arrow-badge whale files under. */
const CLASSIC_BASE = '/dsh-beautify/assets/cursor-hidpi-classic'

/** High-DPI sources keyed by cursor state for the shaped whale skin. */
export const CURSOR_HIDPI_IMAGES: Readonly<Record<string, string>> = {
  'default': `${BASE}/default.webp`,
  'busy': `${BASE}/busy.webp`,
  'not-allowed': `${BASE}/not-allowed.webp`,
  'text': `${BASE}/text.webp`,
  'precision': `${BASE}/precision.webp`,
  'background': `${BASE}/background.webp`,
  'pen': `${BASE}/pen.webp`,
  'help': `${BASE}/help.webp`,
  'link': `${BASE}/link.webp`,
  'drag': `${BASE}/drag.webp`,
}

/** High-DPI sources keyed by cursor state for the classic arrow-badge whale skin. */
export const CURSOR_CLASSIC_HIDPI_IMAGES: Readonly<Record<string, string>> = {
  'default': `${CLASSIC_BASE}/default.webp`,
  'busy': `${CLASSIC_BASE}/busy.webp`,
  'not-allowed': `${CLASSIC_BASE}/not-allowed.webp`,
  'text': `${CLASSIC_BASE}/text.webp`,
  'precision': `${CLASSIC_BASE}/precision.webp`,
  'background': `${CLASSIC_BASE}/background.webp`,
  'pen': `${CLASSIC_BASE}/pen.webp`,
  'help': `${CLASSIC_BASE}/help.webp`,
  'link': `${CLASSIC_BASE}/link.webp`,
  'drag': `${CLASSIC_BASE}/drag.webp`,
}
