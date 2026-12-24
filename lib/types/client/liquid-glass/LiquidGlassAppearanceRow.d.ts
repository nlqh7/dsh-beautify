import { USER_PRESET_KEY, type LiquidGlassSettings } from './settings-store.ts';
import type { LiquidGlassLocaleKey } from './locales.ts';
export { USER_PRESET_KEY };
export declare function normalizeVideoSource(url: string): string;
/** Reactive settings and mutators passed from Appearance settings. */
export interface LiquidGlassSectionProps {
    settings: LiquidGlassSettings;
    t: (key: LiquidGlassLocaleKey, params?: Record<string, string | number>) => string;
    setEnabled: (enabled: boolean) => void;
    applyPreset: (preset: Partial<LiquidGlassSettings>) => void;
    setL1Blur: (value: number) => void;
    setL1Opacity: (value: number) => void;
    setL1Border: (value: number) => void;
    setLensBlur: (value: number) => void;
    setL3MaskOpacity: (value: number) => void;
    setBackground: (value: 'gradient' | 'wallpaper') => void;
    setWallpaper: (value: string) => void;
    setBgBlur: (value: number) => void;
}
/**
 * Collapsible liquid-glass settings card living inside the Appearance section.
 * @param props Current liquid-glass state, translator, and update handlers.
 * @returns Token-styled card with toggle, six glass/backdrop controls, wallpaper strip, and presets.
 */
export declare function LiquidGlassAppearanceRow(props: LiquidGlassSectionProps): import("react").JSX.Element;
//# sourceMappingURL=LiquidGlassAppearanceRow.d.ts.map