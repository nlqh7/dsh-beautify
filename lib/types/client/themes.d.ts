/**
 * Local Dream Skin presets: three Codex-Dream-Skin built-ins plus three curated
 * community picks, all mapped onto the DSW alias tokens with locally embedded
 * wallpapers (no network). State colors (error/success/warn) intentionally stay
 * on the base palette so system semantics remain legible in every skin.
 */
import type { ThemeDefinition } from '@deepseek-ai/dsh-client-ui-theme/client';
import { type Wallpaper } from './wallpapers.ts';
/** Dream Skin palette: the ten colors the source themes declare. */
export interface DreamSkinPalette {
    background: string;
    panel: string;
    panelAlt: string;
    accent: string;
    accentAlt: string;
    secondary: string;
    highlight: string;
    text: string;
    muted: string;
    line: string;
}
/** Per-wallpaper user tweaks overriding a preset's shipped defaults. */
export interface WallpaperTweak {
    /** Blur radius in px; 0 keeps the wallpaper sharp. */
    blur: number;
    /** Horizontal focus point, 0..1 (preset value when unset). */
    focusX: number;
    /** Vertical focus point, 0..1 (preset value when unset). */
    focusY: number;
}
/** Global wallpaper knobs shared by every wallpaper source. */
export interface WallpaperKnobs {
    /** Blur radius in px; 0 keeps the wallpaper sharp. */
    blur: number;
    /** Horizontal focus point, 0..1 (-1 means the preset default). */
    focusX: number;
    /** Vertical focus point, 0..1 (-1 means the preset default). */
    focusY: number;
    /** Scrim strength, 0..1 (-1 means the built-in default). */
    scrim: number;
}
/**
 * Build wallpaper CSS with a left-to-right readability scrim and focus point.
 * @param p Palette supplying the scrim color.
 * @param wallpaper Wallpaper image and default focus.
 * @param strength Scrim strength from 0 to 1.
 * @param tweak Optional focus overrides; blur is applied by the caller.
 * @returns CSS background value.
 */
export declare function buildScrim(p: DreamSkinPalette, wallpaper: Wallpaper, strength: number, tweak?: Partial<WallpaperTweak>): string;
/**
 * Build a layered ambient background from palette colors without image assets.
 * @param p Palette supplying the gradient colors.
 * @returns CSS background value containing accent glows and a base wash.
 */
export declare function buildAmbient(p: DreamSkinPalette): string;
/**
 * Build an immutable theme definition from a palette and optional wallpaper.
 * @param id Theme identifier.
 * @param colorScheme Host color scheme supported by the theme.
 * @param p Palette supplying theme tokens.
 * @param wallpaper Optional wallpaper used by the base background token.
 * @returns Immutable theme definition.
 */
export declare function buildThemeDefinition(id: string, colorScheme: 'light' | 'dark', p: DreamSkinPalette, wallpaper?: Wallpaper): ThemeDefinition;
/**
 * Resolve a preset's wallpaper for the current host appearance.
 *
 * Some presets keep one palette but ship two artworks (a day and a night
 * version). Their `definition.colorScheme` stays `light` on purpose — the
 * palette is a designed brand colour, not an appearance — so the *artwork* has
 * to be picked at paint time from the host's dark attribute instead.
 *
 * Only the url/focus of the night variant replace the base entry; the preview
 * thumbnail is borrowed from the day variant (the picker keeps showing the
 * theme's signature art, and night artwork carries no thumbnail of its own).
 * @param id Preset identifier.
 * @param dark Whether the host uses its dark appearance.
 * @returns Matching wallpaper, or undefined when the preset has no artwork.
 */
export declare function wallpaperForMode(id: string, dark: boolean): Wallpaper | undefined;
/**
 * Night backdrop colour for the readability scrim, when a **light** preset is
 * rendered in the host's dark appearance.
 *
 * `buildScrim` colours its scrim with `palette.background`, which for the
 * light-only branded palettes is paper white even while the host is dark.
 * `applySkin` then writes that scrim into `--dsw-alias-bg-base` — the token the
 * shell paints the frame and `[data-phase]` with — **over** the night artwork.
 * Result: a paper wash across a midnight palette.
 *
 * Evidence (probe-maid-dark-backdrop + probe-turntail-ink, 2026-10-02/03):
 *   · the skin's own `--dsw-alias-bg-base: transparent` in its dark block never
 *     applied — `applySkin` writes that token *inline* on `<body>`, and an
 *     inline declaration outranks every author rule that lacks `!important`
 *     (the sibling maid-whale skin only wins its dark backdrop because it does
 *     spell `!important`);
 *   · the turn-tail label "用时 3分53秒" therefore sat on a mid grey-blue
 *     `[122,133,152]` instead of a night surface → 1.44:1 (dark) where the same
 *     label reads 5.28:1 in light;
 *   · no ink fixes that backdrop: a mid-tone needs dark ink, and the darker
 *     panel-open reading `[68,89,123]` needs *light* ink (max 2.96:1 with pure
 *     black). The backdrop itself has to change.
 *   · re-measured after the fix, the same label reads 5.01:1 predicted /
 *     `dark-chat/msgText#1` in the sweep.
 *
 * Only ids listed here are affected, so dark-native presets and custom themes
 * keep the scrim their palette declares. Values mirror the dark page base each
 * skin already declares in CSS (`background-color`).
 */
export declare const NIGHT_SCRIM: Readonly<Record<string, string>>;
/** One selectable Dream Skin preset. */
export interface DreamSkinPreset {
    /** theme id (the setTheme argument). */
    id: string;
    /** User-facing label. */
    label: string;
    /** Registered theme definition. */
    definition: ThemeDefinition;
    /** Preview swatches: background, accent, text. */
    swatches: readonly string[];
    /** Wallpaper metadata when this preset ships a background image. */
    wallpaper?: Wallpaper;
    /** Original palette, for dynamic scrim rebuilds. */
    palette: DreamSkinPalette;
    /**
     * Backdrop presets retain the host palette instead of applying preset tokens.
     */
    backgroundOnly?: boolean;
}
/**
 * Theme the plugin paints for a browser that has never chosen one, and the
 * target of "restore defaults".
 */
export declare const DEFAULT_THEME_ID = "ascii-shark";
/** Shipped local presets, in display order. */
export declare const DREAM_SKIN_PRESETS: readonly DreamSkinPreset[];
//# sourceMappingURL=themes.d.ts.map