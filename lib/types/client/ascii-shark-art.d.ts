/**
 * ASCII Sharks artwork: the upstream hammerhead sprite set in type.
 *
 * Built as an inline SVG data URL instead of a shipped raster. The drawing *is*
 * characters, so vector text stays crisp at any column width and costs a few
 * kilobytes rather than a committed image plus its thumbnails. Every row is
 * pinned with `textLength`, so the sprite keeps one character grid whatever
 * monospace font the host resolves.
 */
import type { Wallpaper } from './wallpapers.ts';
/** Theme id that carries this artwork. */
export declare const ASCII_SHARK_THEME_ID = "ascii-shark";
/**
 * Picker tile data URL matching the active light or dark host appearance.
 * @param dark Whether to render the dark ocean plate.
 * @returns Data URL for a CSS `url()` or `<img>`.
 */
export declare function asciiSharkThumbUrl(dark: boolean): string;
/**
 * The picker artwork: neutral paper with the sprite, so the tile reads as a theme
 * card rather than as a transparent swatch.
 * @returns Wallpaper metadata with the same tile as its thumbnail.
 */
export declare function asciiSharkWallpaper(): Wallpaper;
/**
 * The backdrop plate for the host's own appearance: characters only, on a
 * transparent box, so the host page keeps its background colour.
 * @param dark Whether the host is in its dark appearance.
 * @returns Data URL for a CSS `url()`.
 */
export declare function asciiSharkBackdropUrl(dark: boolean): string;
//# sourceMappingURL=ascii-shark-art.d.ts.map