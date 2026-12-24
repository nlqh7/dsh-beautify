/**
 * Subscribes a React picker to wallpaper selection changes.
 * @returns {WallpaperSelectionState} Current wallpaper selection state.
 */
export function useStore(): WallpaperSelectionState;
/**
 * Fetches Wallpaper Engine inventory without discarding the persisted selection.
 * @returns Promise resolving after the inventory and selection have been reconciled.
 */
export function loadInventory(): Promise<void>;
/**
 * Persists and displays an inventory wallpaper, or clears it when unavailable.
 * @param id Wallpaper identifier, or an empty value to clear the selection.
 * @param [options] Optional close behavior.
 * @param [options.restoreMaid] Whether the deferred close may restore the maid
 * theme suspended by this wallpaper; theme switches disable that restoration.
 */
export function applySelection(id: any, options?: any): void;
/**
 * Sets and persists one Wallpaper Engine effect knob.
 * @param kind One of 'scrim', 'border', 'blur', or 'wallpaperBlur'.
 * @param value New slider value.
 */
export function setWeEffect(kind: any, value: any): void;
/**
 * Reads global wallpaper knobs, falling back to defaults for invalid data.
 * @returns {WallpaperKnobSettings} Blur, focus, and scrim settings.
 */
export function readWallpaper(): WallpaperKnobSettings;
/**
 * Merges and persists wallpaper knob overrides.
 * @param partial Partial blur, focus, or scrim settings.
 */
export function setWallpaper(partial: any): void;
/** Toggles play/pause of the active wallpaper. */
export function toggleWePlay(): void;
/**
 * Reads global glass knobs, inheriting legacy settings on first use.
 * @returns {GlassSettings} Validated glass settings, or defaults for invalid data.
 */
export function readGlass(): GlassSettings;
/**
 * Sets, persists, and applies one glass knob.
 * @param kind One of 'blur', 'saturate', 'highlight', or 'border'.
 * @param value New knob value.
 */
export function setGlass(kind: any, value: any): void;
/** Applies persisted glass settings to body attributes and CSS variables. */
export function applyGlass(): void;
/**
 * Registers wallpaper rendering and effect subscriptions with the client lifecycle.
 * @param ctx Client plugin context providing effect registration.
 */
export function initWallpaperLayer(ctx: any): void;
export type WallpaperKnobSettings = {
    /**
     * Wallpaper blur in pixels.
     */
    blur: number;
    /**
     * Horizontal focus, or -1 for the preset default.
     */
    focusX: number;
    /**
     * Vertical focus, or -1 for the preset default.
     */
    focusY: number;
    /**
     * Scrim strength, or -1 for the preset default.
     */
    scrim: number;
};
export type GlassSettings = {
    /**
     * Glass blur in pixels.
     */
    blur: number;
    /**
     * Glass saturation multiplier.
     */
    saturate: number;
    /**
     * Glass highlight opacity.
     */
    highlight: number;
    /**
     * Glass border opacity.
     */
    border: number;
};
export type WallpaperInventoryItem = {
    /**
     * Wallpaper identifier.
     */
    id: string;
    /**
     * Display title.
     */
    title: string;
    /**
     * Whether the wallpaper can be rendered.
     */
    playable: boolean;
    /**
     * Preview image URL.
     */
    preview: string | null;
};
export type WallpaperSelectionState = {
    /**
     * Selected wallpaper identifier.
     */
    id: string;
    /**
     * Whether inventory loading has completed.
     */
    loaded: boolean;
    /**
     * Wallpaper blur in pixels.
     */
    wallpaperBlur: number;
    /**
     * Scrim strength from 0 to 1.
     */
    scrim: number;
    /**
     * Inventory state.
     */
    inventory: {
        wallpapers: WallpaperInventoryItem[];
        error: string | null;
    };
};
//# sourceMappingURL=wallpaper-layer.d.ts.map