/**
 * Lightweight Liquid Glass Layer: pure CSS frosted surfaces + single media
 * backdrop, with zero WebGL shaders, zero rAF loops, and zero document-wide
 * MutationObservers.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { ThemeTokenOverrides } from '@deepseek-ai/dsh-client-ui-theme/client';
import { type LiquidGlassSettings } from './settings-store.ts';
/** Root attribute marking liquid glass as active. */
export declare const LIQUID_GLASS_ATTRIBUTE = "data-dsh-liquid-glass";
/** Minimal theme tokens adjusted while liquid glass is active. */
export declare const LIQUID_GLASS_TOKEN_OVERRIDES: ThemeTokenOverrides;
/** Coordinates liquid-glass CSS custom properties, token overrides, and backdrop media. */
export declare class LiquidGlassLayer {
    private enabled;
    private settings;
    private tokenDisposer;
    private styleDisposer;
    private backdropEl;
    private mediaEl;
    private renderedKey;
    private disposed;
    private readonly ctx;
    constructor(ctx: Context);
    private hydrateWallpaperOnBoot;
    private onVisibilityChange;
    private applyCssVariables;
    private ensureBackdrop;
    private clearMedia;
    private resolveActiveMedia;
    private syncBackdrop;
    private mount;
    private unmount;
    /**
     * Reports whether liquid glass is currently active.
     * @returns Enabled flag.
     */
    getEnabled(): boolean;
    /**
     * Reads a shallow copy of the active settings.
     * @returns Current liquid-glass settings.
     */
    getSettings(): LiquidGlassSettings;
    /**
     * Enables or disables liquid glass explicitly.
     * @param value Target enabled state.
     */
    setEnabled(value: boolean): void;
    /**
     * Applies a settings patch immediately when enabled.
     * @param partial Fields to merge into the active settings.
     */
    updateSettings(partial: Partial<LiquidGlassSettings>): void;
    /** Tears down all styles, token overrides, backdrop media, and listeners. */
    dispose(): void;
}
//# sourceMappingURL=theme-layer.d.ts.map