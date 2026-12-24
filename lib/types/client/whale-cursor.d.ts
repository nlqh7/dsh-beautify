/**
 * DeepSeek ocean cursor: a blue pointer arrow with a Q-chibi maid pendant
 * replaces the native pointer inside the app and disappears the moment the
 * pointer leaves the window. Reduced motion keeps the native cursor instead.
 *
 * Two renderers share one state machine:
 *
 * - `follower` (default): a single fixed `<img>` (pointer-events: none, top
 *   z-index) tracks the pointer via rAF-merged transform writes, and a gated
 *   `* { cursor: none }` rule hides the native pointer only while the effect is
 *   live.
 * - `native`: the same two attributes drive a `cursor: url(...)` stylesheet and
 *   the browser composites the pointer itself — no per-frame work, no extra
 *   layer, at the cost of the 128×128 bitmap cap.
 *
 * The image swaps per state, detected from the hovered element (text / link /
 * disabled) or set explicitly by the application (busy / background / precision /
 * pen). Each state carries its own hot spot so the arrow tip stays on the
 * pointer even though the pendant extends the sprite.
 */
import { type CursorSkinId } from './cursor-images.ts';
import { type CursorRenderer } from './cursor-native.ts';
import { WHALE_CURSOR_ATTRIBUTE, WHALE_CURSOR_STATE_ATTRIBUTE } from './cursor-attributes.ts';
export { WHALE_CURSOR_ATTRIBUTE, WHALE_CURSOR_STATE_ATTRIBUTE };
export type { CursorRenderer };
/** The mounted whale cursor controller. */
export interface WhaleCursorController {
    /** Re-evaluate the gate (e.g. after an operation style toggles). */
    refresh: () => void;
    /**
     * Set the cursor state explicitly (busy / background / precision / pen), or
     * `null` to hand control back to hover detection.
     * @returns `true` when a state with that key exists and was drawn — a typo
     * or an art-less state reports `false` instead of silently doing nothing.
     */
    setState: (state: string | null) => boolean;
    /** Switch the cursor art skin at runtime (whale / custom). */
    setSkin: (id: CursorSkinId) => void;
    /** Resize the rendered sprite (px, 32..64; hot spot scales proportionally). */
    setSize: (px: number) => void;
    /**
     * Replace the per-state enable map. A state whose flag is `false` keeps the
     * native OS cursor instead of the whale sprite (the follower hides and the
     * `cursor: none` gate drops for that state).
     */
    setStateOverrides: (overrides: Record<string, boolean>) => void;
    /** Switch renderer at runtime (follower sprite ⇄ native CSS cursor). */
    setRenderer: (renderer: CursorRenderer) => void;
    /** Drop listeners, the follower, and the native-cursor rule. */
    dispose: () => void;
}
/**
 * Attach the whale cursor with per-state swapping.
 * @param gated Returns whether the effect should be live right now.
 * @param skinId Initial cursor artwork.
 * @param size Initial sprite size in pixels.
 * @param staticState Whether to keep one sprite instead of detecting hover
 *   states. Pet-hover hand-off and explicit `setState` still work either way —
 *   static only disables per-element detection.
 * @param renderer How to draw the art (`follower` sprite or native CSS cursor).
 * @returns Controller for cursor behavior and cleanup.
 */
export declare function initWhaleCursor(gated: () => boolean, skinId?: CursorSkinId, size?: number, staticState?: boolean, renderer?: CursorRenderer): WhaleCursorController;
//# sourceMappingURL=whale-cursor.d.ts.map