import type { CustomThemeInput } from './DreamSkinSettings.tsx';
import type { DreamSkinPalette } from './themes.ts';
import type { Wallpaper } from './wallpapers.ts';
/**
 * Build a custom palette with an optional wallpaper instead of requiring an image.
 * @param custom - User-selected colors and optional wallpaper URL.
 * @returns The custom skin, or undefined when no custom input was saved.
 */
export declare function buildCustomThemeSkin(custom: CustomThemeInput | undefined): {
    palette: DreamSkinPalette;
    wallpaper?: Wallpaper;
} | undefined;
//# sourceMappingURL=custom-theme.d.ts.map