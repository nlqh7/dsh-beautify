/**
 * Root attributes the cursor state machine publishes.
 *
 * They live in their own module because two renderers consume them: the
 * follower (`whale-cursor.ts`, which draws a fixed `<img>`) and the native
 * renderer (`cursor-native.ts`, whose whole stylesheet is keyed on them).
 * Keeping them here avoids an import cycle between the two.
 */
/**
 * Master gate on `<html>`: present only while the custom cursor is live.
 *
 * The follower uses it to hide the platform pointer; the native renderer uses
 * it as the first half of every rule's selector, so dropping the attribute is
 * all it takes to hand the pointer back to the operating system.
 */
export declare const WHALE_CURSOR_ATTRIBUTE = "data-dsh-whale-cursor";
/**
 * The state currently being drawn (`default` / `link` / `busy` / …).
 *
 * Published by the gate, never by `applyState`: it means "this is what the user
 * sees right now", so it is absent whenever nothing is being drawn.
 */
export declare const WHALE_CURSOR_STATE_ATTRIBUTE = "data-dsh-whale-cursor-state";
//# sourceMappingURL=cursor-attributes.d.ts.map