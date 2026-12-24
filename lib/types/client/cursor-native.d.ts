import type { CursorState } from './cursor-images.ts';
/**
 * Largest bitmap a user agent accepts for `cursor: url()`.
 *
 * Chromium's own `ManualTests/cursor-max-size.html` states it plainly: *"tests
 * that images larger than 128x128 cannot be used as cursors and that hotspots
 * cannot be outside of the cursors bounds box"*. Going over is silent — the UA
 * falls through to the next value in the list — so overshooting would look like
 * "the cursor setting stopped working" rather than an error.
 */
export declare const MAX_CURSOR_BITMAP_PX = 128;
/**
 * How the cursor art is put on screen.
 *
 * - `follower`: a fixed `<img>` tracks the pointer every frame. Any size, but
 *   the sprite is one rAF behind and cannot cross into an iframe.
 * - `native`: hand the artwork to the browser with `cursor: url(...)`, keyed on
 *   the two attributes the state machine publishes. Zero latency and no extra
 *   layer, at the cost of the 128×128 bitmap cap above.
 */
export type CursorRenderer = 'follower' | 'native';
/**
 * Renderer a fresh install starts on.
 *
 * Native is the better default for the artwork actually shipped here — static
 * sprites at 24–64px, far under the 128px cap — because the platform composites
 * the pointer itself: no frame of lag, no full-screen layer, and nothing to
 * freeze over an iframe. The follower stays one switch away for anyone using
 * art the platform would reject.
 */
export declare const DEFAULT_CURSOR_RENDERER: CursorRenderer;
/** What the renderer needs to lay out the stylesheet. */
export interface NativeCursorSource {
    /** Active skin id; only the built-in skin ships extra-high-DPI sources. */
    skinId: string;
    /** State → artwork (48px data URI + hot spot in 48px units). */
    skin: Record<string, CursorState>;
    /** Rendered size in CSS px. */
    size: number;
    /** Per-state switch; a disabled state gets no rule at all (system cursor). */
    isStateEnabled: (state: string) => boolean;
}
/** A mounted native renderer. */
export interface NativeCursorRenderer {
    /** Attach the `<style>` element (idempotent). */
    mount: () => void;
    /** Rebuild the rules for a new skin / size / switch set. */
    refresh: (source: NativeCursorSource) => void;
    /** Drop the `<style>` element and forget the current source. */
    dispose: () => void;
    /**
     * The bitmaps behind each rule: `one` is the 1x source, `two` the 2x one
     * (`null` when neither an upload nor the built-in skin provides one).
     * Exposed so tests and probes can assert sizes without a visual check.
     */
    emitted: () => Record<string, {
        one: string;
        two: string | null;
    }>;
}
/**
 * Create a native cursor renderer.
 * @returns The renderer handle (nothing is mounted until `mount` is called).
 */
export declare function createNativeCursorRenderer(): NativeCursorRenderer;
//# sourceMappingURL=cursor-native.d.ts.map