/**
 * Dream Skin settings store: a mirror of the theme preference and the scrim
 * strength. The plugin's apply-world listeners are the only writers; the
 * settings component reads via props.useStore.
 */
import { type EngineStoreHandle } from '@deepseek-ai/dsh-client-store';
import { type CursorSkinId } from './cursor-images.ts';
import type { CursorRenderer } from './whale-cursor.ts';
/** Store state mirrored from the theme + settings snapshots. */
export interface DreamSkinState {
    /** Persisted preference (selection state reads this, never the resolved active theme). */
    preference: string;
    /** Wallpaper scrim strength, 0..1. */
    scrimStrength: number;
    /** Whale-cursor master switch; false = native OS cursor. */
    cursorEnabled: boolean;
    /** Selected cursor artwork. */
    cursorSkin: CursorSkinId;
    /** Whale-cursor render size (px, 24..64). */
    cursorSize: number;
    /**
     * Per-state enable map: a state whose flag is `false` keeps the native OS
     * cursor instead of the whale sprite. Absent keys default to enabled.
     */
    cursorStateOverrides: Record<string, boolean>;
    /** How the art is drawn: follow layer sprite or native CSS cursor. */
    cursorRenderer: CursorRenderer;
    /** Service revision; -1 until first sync so revision 0 lands as a change. */
    revision: number;
}
/** Declared action shape giving the exported factory a stable return type. */
type DreamSkinActions = {
    syncPreference: (draft: DreamSkinState, preference: string, revision: number) => void;
    syncSkinPreference: (draft: DreamSkinState, preference: string) => void;
    syncScrim: (draft: DreamSkinState, scrimStrength: number) => void;
    syncCursorEnabled: (draft: DreamSkinState, cursorEnabled: boolean) => void;
    syncCursorSkin: (draft: DreamSkinState, cursorSkin: CursorSkinId) => void;
    syncCursorSize: (draft: DreamSkinState, cursorSize: number) => void;
    syncCursorStateOverrides: (draft: DreamSkinState, cursorStateOverrides: Record<string, boolean>) => void;
    syncCursorRenderer: (draft: DreamSkinState, cursorRenderer: CursorRenderer) => void;
};
/**
 * Declares the Dream Skin settings state and write surface.
 * @returns the store handle.
 */
export declare function createDreamSkinStore(): EngineStoreHandle<DreamSkinState, DreamSkinActions>;
export {};
//# sourceMappingURL=settings-store.d.ts.map