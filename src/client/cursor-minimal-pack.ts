/** Full 10-state Obsidian Slate vector SVG cursor pack for the `minimal` skin. */

import type { CursorState } from './cursor-images.ts'

const DEFS = [
  '<defs>',
  '<linearGradient id="m-fill" x1="10" y1="5" x2="32" y2="38" gradientUnits="userSpaceOnUse">',
  '<stop offset="0" stop-color="#2c3a52"/>',
  '<stop offset="0.55" stop-color="#141c2b"/>',
  '<stop offset="1" stop-color="#0b101b"/>',
  '</linearGradient>',
  '<linearGradient id="m-rim" x1="11" y1="6" x2="24" y2="26" gradientUnits="userSpaceOnUse">',
  '<stop offset="0" stop-color="#93c5fd" stop-opacity="0.82"/>',
  '<stop offset="0.52" stop-color="#60a5fa" stop-opacity="0.24"/>',
  '<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>',
  '</linearGradient>',
  '<linearGradient id="m-red" x1="12" y1="12" x2="36" y2="36" gradientUnits="userSpaceOnUse">',
  '<stop offset="0" stop-color="#f87171"/>',
  '<stop offset="1" stop-color="#b91c1c"/>',
  '</linearGradient>',
  '<linearGradient id="m-glove" x1="14" y1="8" x2="34" y2="38" gradientUnits="userSpaceOnUse">',
  '<stop offset="0" stop-color="#ffffff"/>',
  '<stop offset="1" stop-color="#e2e8f0"/>',
  '</linearGradient>',
  '<filter id="m-sh" x="-25%" y="-25%" width="150%" height="150%">',
  '<feDropShadow dx="0" dy="1.8" stdDeviation="1.6" flood-color="#020617" flood-opacity="0.28"/>',
  '</filter>',
  '</defs>',
].join('')

function svgUri(body: string): string {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${DEFS}<g filter="url(#m-sh)">${body}</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(xml)}`
}

const ARROW_PATH = 'M10.5 5.5c0-1.1 1.26-1.72 2.1-1.02l20.6 17.2c.86.72.35 2.12-.77 2.12h-9.4a2 2 0 0 0-1.48.66l-5.7 6.32c-.83.92-2.35.5-2.58-.72L10.53 6.08a2 2 0 0 1-.03-.58Z'

/** Obsidian Slate vector cursor states covering every interactive hover gesture. */
export const MINIMAL_CURSOR_STATES: Record<string, CursorState> = {
  default: {
    image: svgUri(
      `<path d="${ARROW_PATH}" fill="url(#m-fill)" stroke="#ffffff" stroke-width="2.15" stroke-linejoin="round" paint-order="stroke fill"/>`
      + '<path d="M12.2 8.2 29.4 22.3h-7.8a2.2 2.2 0 0 0-1.65.74l-4.55 5.05Z" fill="none" stroke="url(#m-rim)" stroke-width="1" stroke-linejoin="round"/>',
    ),
    hotX: 11,
    hotY: 5,
  },
  link: {
    image: svgUri(
      '<path d="M19.5 21V9.5a2.6 2.6 0 0 1 5.2 0v8.8c1-1.3 3.2-1.4 4.3 0 1-1.1 3.2-.9 4.2.7 1-.9 3.1-.6 3.7 1.4.6 2.2.4 6-.7 9-1.2 3.3-3.7 6-7.4 6.6h-7.4c-3.8-.3-6.6-3.3-8.2-7.2l-2.2-5c-.8-1.8.3-3.8 2.2-4.2 1.8-.4 3.4.7 4.4 2.9l1.9 3.1V21Z" fill="url(#m-glove)" stroke="#141c2b" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>'
      + '<path d="M24.7 18.8v4.2M29 19.6v4M33.2 21v3.6" stroke="#1e293b" stroke-width="1.35" stroke-linecap="round"/>'
      + '<rect x="19" y="34.5" width="12.5" height="4.8" rx="2.4" fill="url(#m-fill)" stroke="#ffffff" stroke-width="1.4"/>'
      + '<circle cx="22.4" cy="36.9" r="0.9" fill="#93c5fd"/>',
    ),
    hotX: 22,
    hotY: 8,
  },
  text: {
    image: svgUri(
      '<path d="M17.5 10.5h4.2a2.3 2.3 0 0 1 2.3 1.4 2.3 2.3 0 0 1 2.3-1.4h4.2M24 12v24M17.5 37.5h4.2a2.3 2.3 0 0 0 2.3-1.4 2.3 2.3 0 0 0 2.3 1.4h4.2" fill="none" stroke="#ffffff" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M17.5 10.5h4.2a2.3 2.3 0 0 1 2.3 1.4 2.3 2.3 0 0 1 2.3-1.4h4.2M24 12v24M17.5 37.5h4.2a2.3 2.3 0 0 0 2.3-1.4 2.3 2.3 0 0 0 2.3 1.4h4.2" fill="none" stroke="url(#m-fill)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M23.1 14.5v19" stroke="#93c5fd" stroke-opacity="0.7" stroke-width="0.9" stroke-linecap="round"/>',
    ),
    hotX: 24,
    hotY: 24,
  },
  busy: {
    image: svgUri(
      '<circle cx="24" cy="24" r="12.5" fill="url(#m-fill)" stroke="#ffffff" stroke-width="2.2"/>'
      + '<circle cx="24" cy="24" r="7.5" fill="none" stroke="#334155" stroke-width="2.8"/>'
      + '<path d="M24 16.5a7.5 7.5 0 0 1 7.5 7.5" fill="none" stroke="#93c5fd" stroke-width="2.8" stroke-linecap="round"/>',
    ),
    hotX: 24,
    hotY: 24,
  },
  'not-allowed': {
    image: svgUri(
      '<circle cx="24" cy="24" r="12.2" fill="#ffffff"/>'
      + '<circle cx="24" cy="24" r="10.1" fill="none" stroke="url(#m-red)" stroke-width="3.8"/>'
      + '<path d="M16.9 16.9l14.2 14.2" stroke="url(#m-red)" stroke-width="3.8" stroke-linecap="round"/>',
    ),
    hotX: 24,
    hotY: 24,
  },
  precision: {
    image: svgUri(
      '<circle cx="24" cy="24" r="8.5" fill="none" stroke="#ffffff" stroke-width="4.6"/>'
      + '<path d="M24 9v9.5M24 29.5V39M9 24h9.5M29.5 24H39" stroke="#ffffff" stroke-width="5.2" stroke-linecap="round"/>'
      + '<circle cx="24" cy="24" r="8.5" fill="none" stroke="url(#m-fill)" stroke-width="2.1"/>'
      + '<path d="M24 9v9.5M24 29.5V39M9 24h9.5M29.5 24H39" stroke="url(#m-fill)" stroke-width="2.4" stroke-linecap="round"/>'
      + '<circle cx="24" cy="24" r="2.6" fill="#ffffff"/>'
      + '<circle cx="24" cy="24" r="1.6" fill="#60a5fa"/>',
    ),
    hotX: 24,
    hotY: 24,
  },
  background: {
    image: svgUri(
      '<g transform="translate(0 2) scale(0.84)">'
      + `<path d="${ARROW_PATH}" fill="url(#m-fill)" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke fill"/>`
      + '</g>'
      + '<circle cx="33" cy="29" r="7.4" fill="url(#m-fill)" stroke="#ffffff" stroke-width="1.8"/>'
      + '<circle cx="33" cy="29" r="4.1" fill="none" stroke="#334155" stroke-width="1.8"/>'
      + '<path d="M33 24.9a4.1 4.1 0 0 1 4.1 4.1" fill="none" stroke="#93c5fd" stroke-width="1.8" stroke-linecap="round"/>',
    ),
    hotX: 9,
    hotY: 6,
  },
  pen: {
    image: svgUri(
      '<g transform="rotate(42 9 9)">'
      + '<path d="M9 9l8-4.5h20.5a4.5 4.5 0 0 1 0 9H17Z" fill="url(#m-fill)" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke fill"/>'
      + '<path d="M9 9l8-4.1v8.2Z" fill="#e2e8f0"/>'
      + '<path d="M9 9l3.5-1.6v3.2Z" fill="#0f172a"/>'
      + '<rect x="17" y="4.8" width="3.2" height="8.4" rx="0.8" fill="#93c5fd"/>'
      + '<path d="M22 7.2h13" stroke="#ffffff" stroke-opacity="0.38" stroke-width="1.2" stroke-linecap="round"/>'
      + '</g>',
    ),
    hotX: 9,
    hotY: 9,
  },
  help: {
    image: svgUri(
      '<g transform="translate(0 2) scale(0.84)">'
      + `<path d="${ARROW_PATH}" fill="url(#m-fill)" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke fill"/>`
      + '</g>'
      + '<circle cx="33.5" cy="28" r="8.2" fill="url(#m-fill)" stroke="#ffffff" stroke-width="1.9"/>'
      + '<text x="33.5" y="31.8" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="700" font-size="11.5" fill="#93c5fd">?</text>',
    ),
    hotX: 9,
    hotY: 6,
  },
  drag: {
    image: svgUri(
      '<path d="M14.5 22c0-2.7 3-3.6 4.2-1.2V19c0-2.7 3.6-3 4.6-.6v-1c0-2.4 3.6-2.4 4.3.3v1c.6-2.1 4-1.5 4 1.2v6.6c0 3.7-3 6.5-7.4 6.5h-2.4c-4.3 0-7.3-2.8-7.3-6.5V22Z" fill="url(#m-glove)" stroke="#141c2b" stroke-width="2.1" stroke-linejoin="round"/>'
      + '<path d="M18.7 21v4.8M23.3 20v5.5M27.6 21v4.5" stroke="#1e293b" stroke-width="1.35" stroke-linecap="round"/>'
      + '<rect x="16.2" y="31" width="13.6" height="4.8" rx="2.4" fill="url(#m-fill)" stroke="#ffffff" stroke-width="1.4"/>'
      + '<circle cx="19.6" cy="33.4" r="0.9" fill="#93c5fd"/>',
    ),
    hotX: 23,
    hotY: 24,
  },
}
