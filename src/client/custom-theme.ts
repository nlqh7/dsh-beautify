import type { CustomThemeInput } from './DreamSkinSettings.tsx'
import type { DreamSkinPalette } from './themes.ts'
import type { Wallpaper } from './wallpapers.ts'

/**
 * Build a custom palette with an optional wallpaper instead of requiring an image.
 * @param custom - User-selected colors and optional wallpaper URL.
 * @returns The custom skin, or undefined when no custom input was saved.
 */
export function buildCustomThemeSkin(
  custom: CustomThemeInput | undefined,
): { palette: DreamSkinPalette; wallpaper?: Wallpaper } | undefined {
  if (custom === undefined) return undefined
  const palette: DreamSkinPalette = {
    background: custom.background,
    panel: custom.panel ?? custom.background,
    panelAlt: custom.panelAlt ?? custom.background,
    accent: custom.accent,
    accentAlt: custom.accent,
    secondary: custom.accent,
    highlight: custom.accent,
    text: custom.text,
    muted: custom.muted ?? custom.text,
    line: custom.line ?? custom.accent,
  }
  return {
    palette,
    ...(custom.wallpaperUrl === '' ? {} : { wallpaper: { url: custom.wallpaperUrl, focusX: 0.5, focusY: 0.5 } }),
  }
}
