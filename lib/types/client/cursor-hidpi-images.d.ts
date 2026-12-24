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
/** High-DPI sources keyed by cursor state for the shaped whale skin. */
export declare const CURSOR_HIDPI_IMAGES: Readonly<Record<string, string>>;
/** High-DPI sources keyed by cursor state for the classic arrow-badge whale skin. */
export declare const CURSOR_CLASSIC_HIDPI_IMAGES: Readonly<Record<string, string>>;
//# sourceMappingURL=cursor-hidpi-images.d.ts.map