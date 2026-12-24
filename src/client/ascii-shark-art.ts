/**
 * ASCII Sharks artwork: the upstream hammerhead sprite set in type.
 *
 * Built as an inline SVG data URL instead of a shipped raster. The drawing *is*
 * characters, so vector text stays crisp at any column width and costs a few
 * kilobytes rather than a committed image plus its thumbnails. Every row is
 * pinned with `textLength`, so the sprite keeps one character grid whatever
 * monospace font the host resolves.
 */
import type { Wallpaper } from './wallpapers.ts'

/** Theme id that carries this artwork. */
export const ASCII_SHARK_THEME_ID = 'ascii-shark'

/**
 * Hammerhead sprite from stackedlol/ascii-sharks (`README.md`, MIT). Kept as
 * one block so the drawing stays readable in source; the renderer derives the
 * grid from it and pads rows by their own length.
 */
const SHARK_SPRITE = `
                            ;'
                             %%'
                              .t;.               .oooo
                               S;:S%              %8S8.
                                ;:tt%t '..        XX%%S
t'                            ''XSSS8SSX%XX8#.    %XSX%
 :;'               ;.''X8%8XX%%S%%S%SStt%tSX8S#X8't%ttt.
  ::%'       ''8XXXSSt%Stttttt%8@%%@%8@8%Sttt%%%%SSSSS%tt.
  'SXXtt%t%%%S%:;StS%ttSS%tSXSt88@@%8%@8%tStS%%X%SS%%S%;;t
 .@##88#@...'@@@@#@8@88X88#XXXSX8SX88SX8%SS%S%%S88St%t%%%.
  %;%t             :.    '.'##@###@X#888XX##8@@@#.X%XS%.
 .%t                            ;%%%#@@##@@@.     SXS%%
 t.                            .%;%%%.            %%XXS
                              '%t:t              .SXSS'
                             '::.                ooooo
                            .S'
                            .
`

/** Ink of one rendering; the character grid itself is shared. */
interface Ink {
  /** Character colour. */
  color: string
  /** Character alpha. */
  opacity: number
}

/** Neutral paper and its ink, used for light/dark picker tiles. */
const PAPER_INK: Ink = { color: '#262626', opacity: 0.78 }
const PAPER_DARK_INK: Ink = { color: '#d7e6e2', opacity: 0.86 }
/** Host-appearance plates: characters only, no wash of their own. */
const LIGHT_INK: Ink = { color: '#1c2420', opacity: 0.9 }
const DARK_INK: Ink = { color: '#e9ece4', opacity: 0.72 }

/** Sprite rows without the literal's leading and trailing newline. */
function spriteRows(): readonly string[] {
  return SHARK_SPRITE.replace(/^\n/, '').replace(/\n$/, '').split('\n')
}

const ROWS = spriteRows()
const COLUMNS = Math.max(...ROWS.map(row => row.length))

/** One rendering: pixel box, character cell, and where the sprite sits. */
interface SheetFrame {
  /** Sheet width in CSS pixels. */
  width: number
  /** Sheet height in CSS pixels. */
  height: number
  /** Horizontal advance of one sprite character. */
  cellWidth: number
  /** Line pitch of the sprite. */
  cellHeight: number
  /** Left edge of the sprite block. */
  left: number
  /** Top edge of the sprite block. */
  top: number
  /** Paper dot grid; skipped on the transparent plate where it is not drawn. */
  dots: boolean
}

/**
 * Escape one sprite row for SVG text content.
 * @param row Sprite row.
 * @returns Row safe to place between `<text>` tags.
 */
function escapeXml(row: string): string {
  return row
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Text element for every sprite row, pinned to the character grid.
 * @param frame Rendering geometry.
 * @returns Concatenated `<text>` elements.
 */
function spriteText(frame: SheetFrame): string {
  return ROWS
    .map((row, index) => {
      if (row.trim() === '') return ''
      const baseline = (frame.top + index * frame.cellHeight + frame.cellHeight * 0.78).toFixed(1)
      const advance = (row.length * frame.cellWidth).toFixed(1)
      return `<text x="${frame.left.toFixed(1)}" y="${baseline}" textLength="${advance}" lengthAdjust="spacingAndGlyphs" xml:space="preserve">${escapeXml(row)}</text>`
    })
    .join('')
}

/**
 * Character group for one rendering.
 * @param frame Rendering geometry.
 * @param ink Character colour and alpha.
 * @returns `<g>` element holding the sprite.
 */
function spriteGroup(frame: SheetFrame, ink: Ink): string {
  return `<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${(frame.cellWidth * 1.47).toFixed(1)}" fill="${ink.color}" fill-opacity="${ink.opacity}">${spriteText(frame)}</g>`
}

/**
 * Picker tile: the sprite on neutral paper, centred so the card reads as a theme
 * rather than as a transparent swatch.
 * @returns Frame for the 720×480 tile.
 */
function thumbFrame(): SheetFrame {
  // Size the sprite to stay inside wide 2.35:1 hero previews under object-fit: cover.
  const cellWidth = 9.2
  const cellHeight = 14.5
  const artworkWidth = COLUMNS * cellWidth
  return {
    width: 720,
    height: 480,
    cellWidth,
    cellHeight,
    left: (720 - artworkWidth) / 2,
    top: (480 - ROWS.length * cellHeight) / 2,
    dots: true,
  }
}

/**
 * Backdrop plate: transparency plus the sprite, so the host's own background
 * colour stays visible around it.
 * @returns Frame whose box hugs the sprite with a small margin.
 */
function plateFrame(): SheetFrame {
  const cellWidth = 14
  const cellHeight = 22
  const margin = 24
  const artworkWidth = COLUMNS * cellWidth
  const artworkHeight = ROWS.length * cellHeight
  return {
    width: Math.round(artworkWidth + margin * 2),
    height: Math.round(artworkHeight + margin * 2),
    cellWidth,
    cellHeight,
    left: margin,
    top: margin,
    dots: false,
  }
}

/**
 * Render the picker tile: paper wash, dot grid, and the sprite.
 * @param frame Tile geometry.
 * @param ink Tile ink.
 * @returns the SVG document as a string.
 */
function renderSheet(frame: SheetFrame, ink: Ink, dark = false): string {
  const dots = [
    '<pattern id="dots" width="32" height="32" patternUnits="userSpaceOnUse">',
    `<circle cx="1.4" cy="1.4" r="1.4" fill="${ink.color}" opacity="${dark ? '0.09' : '0.08'}"/>`,
    '</pattern>',
  ].join('')
  const inner = dark ? '#202e31' : '#e2e2e2'
  const outer = dark ? '#11181b' : '#ffffff'
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}">`,
    `<defs>${dots}<radialGradient id="paper" cx="0.5" cy="0.48" r="0.78">`,
    `<stop offset="0" stop-color="${inner}"/>`,
    `<stop offset="1" stop-color="${outer}"/>`,
    '</radialGradient></defs>',
    `<rect width="${frame.width}" height="${frame.height}" fill="url(#paper)"/>`,
    `<rect width="${frame.width}" height="${frame.height}" fill="url(#dots)"/>`,
    spriteGroup(frame, ink),
    '</svg>',
  ].join('')
}

/**
 * Render the transparent backdrop plate.
 * @param frame Plate geometry.
 * @param ink Plate ink.
 * @returns the SVG document as a string.
 */
function renderPlate(frame: SheetFrame, ink: Ink): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}">`,
    spriteGroup(frame, ink),
    '</svg>',
  ].join('')
}

let cached: { light: string; dark: string } | undefined

/**
 * Encode one rendering as a CSS-safe data URL. `encodeURIComponent` leaves
 * apostrophes alone, and the sprite draws many of them; escaping them keeps the
 * URL valid inside either quoting style of `url()`.
 * @param sheet Rendered SVG document.
 * @returns Data URL for a CSS `url()`.
 */
function dataUrl(sheet: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet).replace(/'/g, '%27')}`
}

/**
 * Picker tile data URL matching the active light or dark host appearance.
 * @param dark Whether to render the dark ocean plate.
 * @returns Data URL for a CSS `url()` or `<img>`.
 */
export function asciiSharkThumbUrl(dark: boolean): string {
  cached ??= {
    light: dataUrl(renderSheet(thumbFrame(), PAPER_INK, false)),
    dark: dataUrl(renderSheet(thumbFrame(), PAPER_DARK_INK, true)),
  }
  return dark ? cached.dark : cached.light
}

/**
 * The picker artwork: neutral paper with the sprite, so the tile reads as a theme
 * card rather than as a transparent swatch.
 * @returns Wallpaper metadata with the same tile as its thumbnail.
 */
export function asciiSharkWallpaper(): Wallpaper {
  const url = asciiSharkThumbUrl(false)
  return { url, focusX: 0.5, focusY: 0.5, thumb: url }
}

/**
 * The backdrop plate for the host's own appearance: characters only, on a
 * transparent box, so the host page keeps its background colour.
 * @param dark Whether the host is in its dark appearance.
 * @returns Data URL for a CSS `url()`.
 */
export function asciiSharkBackdropUrl(dark: boolean): string {
  return dataUrl(renderPlate(plateFrame(), dark ? DARK_INK : LIGHT_INK))
}
