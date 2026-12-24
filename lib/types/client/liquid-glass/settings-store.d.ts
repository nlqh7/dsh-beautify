import { type EngineStoreHandle } from '@deepseek-ai/dsh-client-store';
/** Tunable CSS frosted-glass and backdrop options for liquid glass. */
export interface LiquidGlassSettings {
    enabled: boolean;
    /** Sidebar and side-rail backdrop blur in pixels (0..40). */
    l1Blur: number;
    /** Surface frost opacity keeping foreground labels legible (0.25..0.92). */
    l1Opacity: number;
    /** Hairline specular border opacity (0..0.4). */
    l1Border: number;
    /** Floating composer and raised-card blur in pixels (0..32). */
    lensBlur: number;
    /** Backdrop tint/dimming strength over the wallpaper (0..0.8). */
    l3MaskOpacity: number;
    /** Whether the backdrop uses packaged presets or user uploads. */
    background: 'gradient' | 'wallpaper';
    /** Active wallpaper URL (image URL or `video:<url>|<poster>`). */
    wallpaper: string;
    /** Blur applied directly to the backdrop wallpaper in pixels (0..40). */
    bgBlur: number;
}
/** Legacy localStorage key retained for one-time migration. */
export declare const LIQUID_GLASS_LEVEL_KEY = "dsh-beautify:liquidGlass";
/** Current localStorage key for liquid-glass settings. */
export declare const LIQUID_GLASS_SETTINGS_KEY = "dsh.ui-liquid-glass.settings";
/** Local-storage key for the user's saved liquid-glass preset. */
export declare const USER_PRESET_KEY = "dsh.ui-liquid-glass.user-preset";
/** Default liquid-glass settings; disabled until explicitly opted in. */
export declare const LIQUID_GLASS_DEFAULTS: LiquidGlassSettings;
/**
 * Validates known fields from an untrusted persistence payload.
 * @param value Parsed JSON from localStorage.
 * @returns Validated partial settings; unknown and legacy fields are dropped.
 */
export declare function readLiquidGlassSettings(value: unknown): Partial<LiquidGlassSettings>;
/** Reactive settings state with its last accepted synchronization revision. */
export interface LiquidGlassRowState extends LiquidGlassSettings {
    revision: number;
}
/** Settings payload synchronized into the store. */
export interface LiquidGlassSettingsPayload extends LiquidGlassSettings {
}
type LiquidGlassRowActions = {
    sync: (draft: LiquidGlassRowState, next: LiquidGlassSettingsPayload, revision: number) => void;
};
/**
 * Creates the reactive store backing the liquid-glass settings card.
 * @param initial Initial settings snapshot, defaulting to factory values.
 * @returns Store handle with monotonic revision synchronization.
 */
export declare function createLiquidGlassRowStore(initial?: LiquidGlassSettings): EngineStoreHandle<LiquidGlassRowState, LiquidGlassRowActions>;
export {};
//# sourceMappingURL=settings-store.d.ts.map