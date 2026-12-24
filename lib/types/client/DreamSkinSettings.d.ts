import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots';
import type { createDreamSkinStore } from './settings-store.ts';
import { type DreamSkinPreset, type WallpaperKnobs } from './themes.ts';
import type { CursorSkinId } from './cursor-images.ts';
import type { CursorRenderer } from './cursor-native.ts';
import { type LiquidGlassSectionProps } from './liquid-glass/LiquidGlassAppearanceRow.tsx';
import type { LiquidGlassSettings } from './liquid-glass/settings-store.ts';
/** Custom-theme form shape persisted to the settings document. */
export interface CustomThemeInput {
    /** Wallpaper image URL (data URI or http(s)). */
    wallpaperUrl: string;
    /** Accent (brand) color. */
    accent: string;
    /** Background color. */
    background: string;
    /** Text color. */
    text: string;
    /** Panel surface color; falls back to the background when unset. */
    panel?: string;
    /** Elevated panel surface color; falls back to the background when unset. */
    panelAlt?: string;
    /** Secondary text color; falls back to the text when unset. */
    muted?: string;
    /** Hairline/border color; falls back to the accent when unset. */
    line?: string;
}
/** Registration-side business face: the roster, theme write, scrim write, custom write. */
export interface DreamSkinInjected {
    /** Shipped presets in display order. */
    presets: readonly DreamSkinPreset[];
    /** Switch the theme preference to a preset id, a built-in mode, or `system`. */
    select: (id: string) => void;
    /** Persist the wallpaper scrim strength (0..1). */
    setScrimStrength: (value: number) => void;
    /** Persist the custom theme and apply it. */
    saveCustomTheme: (custom: CustomThemeInput) => void;
    /** Merge global wallpaper knobs and re-apply the current skin. */
    tweak: (partial: Partial<WallpaperKnobs>) => void;
    /** Reset the global wallpaper knobs to defaults. */
    resetTweak: () => void;
    /** Restore every beautify effect to its factory state without deleting uploads. */
    resetAll: () => void;
    /** Master switch for the whale cursor; off = native OS cursor. */
    setCursorEnabled: (on: boolean) => void;
    /** Persist and apply the whale-cursor art skin (whale / custom). */
    setCursorSkin: (id: CursorSkinId) => void;
    /** Persist and apply the whale-cursor render size (px, 24..64). */
    setCursorSize: (px: number) => void;
    /** Switch how the cursor art is drawn (follow layer ⇄ native CSS cursor). */
    setCursorRenderer: (renderer: CursorRenderer) => void;
    /** Save (or remove with null) a user-uploaded cursor image for one state. */
    saveCursorUpload: (state: string, dataUrl: string | null) => void;
    /** Always-on per-target state detection (auto-switch); per-state art toggles below. */
    setCursorStateOverride: (state: string, on: boolean) => void;
    /** Rewritten liquid-glass controls hosted inside Appearance settings. */
    liquidGlass: Omit<LiquidGlassSectionProps, 'settings'> & {
        get: () => LiquidGlassSettings;
        subscribe: (listener: () => void) => () => void;
    };
}
/** Full component props. */
export type DreamSkinSettingsProps = PropsRuntime<'settings.section'> & PropsLocale<'settings.beautify'> & PropsStore<ReturnType<typeof createDreamSkinStore>> & InjectFace<DreamSkinInjected>;
/** Translator supplied by the section's locale seat. */
type Translate = DreamSkinSettingsProps['t'];
declare const CUSTOM_COLOR_PARTS: readonly [{
    readonly id: "background";
    readonly label: "background";
}, {
    readonly id: "panel";
    readonly label: "panel";
}, {
    readonly id: "panelAlt";
    readonly label: "panelAlt";
}, {
    readonly id: "accent";
    readonly label: "accent";
}, {
    readonly id: "text";
    readonly label: "text";
}, {
    readonly id: "muted";
    readonly label: "muted";
}, {
    readonly id: "line";
    readonly label: "border";
}];
type CustomColorKey = (typeof CUSTOM_COLOR_PARTS)[number]['id'];
interface CustomColorsPickerProps {
    open: boolean;
    custom: Required<CustomThemeInput>;
    selected: CustomColorKey;
    onSelect: (key: CustomColorKey) => void;
    onChange: (key: CustomColorKey, value: string) => void;
    onClose: () => void;
    t: Translate;
}
/**
 * Edit seven custom-theme colors through one native color input.
 * @param props - Current colors, selected color role, and change callbacks.
 * @returns The custom-color modal.
 */
export declare function CustomColorsPicker({ open, custom, selected, onSelect, onChange, onClose, t }: CustomColorsPickerProps): import("react").JSX.Element;
export declare function DreamSkinSettings({ useStore, presets, select, saveCustomTheme, tweak, resetTweak: resetTweakFn, resetAll: resetAllFn, setCursorEnabled, setCursorSkin, setCursorSize, setCursorRenderer, saveCursorUpload, setCursorStateOverride, liquidGlass, t, }: DreamSkinSettingsProps): import("react").JSX.Element;
export {};
//# sourceMappingURL=DreamSkinSettings.d.ts.map