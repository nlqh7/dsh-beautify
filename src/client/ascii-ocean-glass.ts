/** Translucent shell surfaces for the ASCII Sharks theme. */

/**
 * Tint sidebars over the shared ocean without filtering their interactive children.
 * @returns Styles scoped to the ocean backdrop.
 */
export function oceanGlassCss(): string {
  const scope = 'body[data-dsh-ascii-shark]'
  const surfaces = ":is([class*='sidebarCol'], [data-dockkit-host='dock'] > [class*='tabHost'], [data-dockkit-empty])"
  return `
${scope} {
  --beautify-ocean-glass-fill: rgb(255 255 255 / 78%);
  --beautify-ocean-glass-edge: rgb(55 55 55 / 10%);
  --beautify-ocean-glass-shadow: rgb(25 25 25 / 4%);
}
${scope}[data-ds-dark-theme] {
  --beautify-ocean-glass-fill: rgb(26 36 39 / 82%);
  --beautify-ocean-glass-edge: rgb(192 220 211 / 10%);
  --beautify-ocean-glass-shadow: rgb(0 0 0 / 16%);
}
${scope} [data-dsh-ocean-frame] {
  isolation: isolate;
  background: radial-gradient(ellipse 42% 39% at 57% 50%, #e2e2e2, #f3f3f3 44%, #fcfcfc 76%, #fff);
}
${scope}[data-ds-dark-theme] [data-dsh-ocean-frame] {
  background: radial-gradient(ellipse 62% 64% at 57% 48%, #202e31, #151e22 67%, #11181b);
}
${scope} [data-dsh-ocean-frame] > [class*='centerCol'],
${scope} [data-rightbar-col] {
  background: transparent;
}
${scope} ${surfaces} {
  position: relative;
  isolation: isolate;
  background: transparent;
  border-color: var(--beautify-ocean-glass-edge);
  box-shadow: 8px 0 28px var(--beautify-ocean-glass-shadow);
}
${scope} ${surfaces}::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: var(--beautify-ocean-glass-fill);
  backdrop-filter: blur(4px);
}
${scope} [class*='sidebarCol'] {
  --dsw-specific-sidebar-fill: transparent;
}
${scope} [data-dockkit-pane] {
  background: transparent;
}
${scope} [data-dockkit-host='dock'] > [class*='tabHost'] {
  box-shadow: -8px 0 28px var(--beautify-ocean-glass-shadow);
}
html[data-windows-titlebar] ${scope} [data-dsh-ocean-frame]::before {
  background: transparent;
}
/* One continuous surface covers the caption corner and sidebar. */
html[data-windows-titlebar] ${scope} [data-dsh-ocean-frame]::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: var(--dsh-windows-sidebar-width);
  z-index: 1;
  pointer-events: none;
  background: var(--beautify-ocean-glass-fill);
  backdrop-filter: blur(4px);
}
html[data-windows-titlebar] ${scope} [class*='sidebarCol'] {
  z-index: 2;
}
html[data-windows-titlebar] ${scope} [class*='sidebarCol']::before {
  content: none;
}
@media (prefers-reduced-transparency: reduce) {
  ${scope} { --beautify-ocean-glass-fill: #fff; }
  ${scope}[data-ds-dark-theme] { --beautify-ocean-glass-fill: #1a2427; }
  ${scope} ${surfaces}::before { backdrop-filter: none; }
  html[data-windows-titlebar] ${scope} [data-dsh-ocean-frame]::after { backdrop-filter: none; }
}
`
}
