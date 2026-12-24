/**
 * Pure CSS frosted-glass rules scoped strictly to `html[data-dsh-liquid-glass]`.
 * Adapts automatically to both light and dark host themes without touching
 * modals' unblurred masks, host scrollbars, or unrelated plugins.
 */

const STYLE_ID = '@nlqh/dsh-beautify/liquid-glass'
const STYLE_SELECTOR = `style[data-plugin-css="${STYLE_ID}"]`

const CSS = `
html[data-dsh-liquid-glass] {
  --dsh-lg-surface: rgb(255 255 255 / var(--dsh-lg-opacity, 0.72));
  --dsh-lg-lens: rgb(255 255 255 / var(--dsh-lg-lens-opacity, 0.78));
  --dsh-lg-edge: rgb(15 23 42 / var(--dsh-lg-border, 0.16));
  --dsh-lg-specular: rgb(255 255 255 / var(--dsh-lg-rim, 0.65));
  --dsh-lg-shadow: 0 10px 30px rgb(15 23 42 / 10%);
  --dsh-lg-scrim-color: rgb(248 250 252 / calc(var(--dsh-lg-scrim, 0.46) * 1.25));
  --dsh-lg-text-scrim: radial-gradient(
    ellipse 88% 86% at 50% 50%,
    rgb(255 255 255 / 92%) 0%,
    rgb(248 250 252 / 80%) 66%,
    rgb(248 250 252 / 0%) 100%
  );
  --dsh-lg-text-scrim-halo: rgb(248 250 252 / 34%);
  --dsh-lg-hero-shadow: 0 1px 12px rgb(255 255 255 / 72%);
  --dsh-lg-dialog-fill: rgb(255 255 255 / 92%);
  --dsh-lg-gradient:
    radial-gradient(ellipse 68% 58% at 18% 18%, rgb(191 219 254 / 70%), transparent 65%),
    radial-gradient(ellipse 56% 52% at 82% 24%, rgb(221 214 254 / 58%), transparent 68%),
    radial-gradient(ellipse 70% 60% at 60% 88%, rgb(186 230 253 / 52%), transparent 70%),
    linear-gradient(135deg, #f8fafc 0%, #eef2f7 100%);
}

html[data-dsh-liquid-glass]:has(> body[data-ds-dark-theme]) {
  --dsh-lg-surface: rgb(18 24 38 / var(--dsh-lg-opacity, 0.72));
  --dsh-lg-lens: rgb(24 32 48 / var(--dsh-lg-lens-opacity, 0.78));
  --dsh-lg-edge: rgb(255 255 255 / var(--dsh-lg-border, 0.16));
  --dsh-lg-specular: rgb(255 255 255 / var(--dsh-lg-rim, 0.22));
  --dsh-lg-shadow: 0 14px 36px rgb(0 0 0 / 34%);
  --dsh-lg-scrim-color: rgb(9 13 22 / var(--dsh-lg-scrim, 0.46));
  --dsh-lg-text-scrim: radial-gradient(
    ellipse 88% 86% at 50% 50%,
    rgb(9 13 22 / 90%) 0%,
    rgb(15 23 42 / 78%) 66%,
    rgb(15 23 42 / 0%) 100%
  );
  --dsh-lg-text-scrim-halo: rgb(9 13 22 / 38%);
  --dsh-lg-hero-shadow: 0 2px 14px rgb(0 0 0 / 60%);
  --dsh-lg-dialog-fill: rgb(20 26 38 / 92%);
  --dsh-lg-gradient:
    radial-gradient(ellipse 68% 58% at 18% 18%, rgb(30 64 175 / 42%), transparent 65%),
    radial-gradient(ellipse 56% 52% at 82% 24%, rgb(91 33 182 / 30%), transparent 68%),
    radial-gradient(ellipse 70% 60% at 60% 88%, rgb(14 116 144 / 28%), transparent 70%),
    linear-gradient(135deg, #0b1020 0%, #111827 100%);
}

/* Backdrop layer sitting behind #root; zero observers and zero rAF loops. */
html[data-dsh-liquid-glass] [data-dsh-glass-backdrop] {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  background: var(--dsh-lg-gradient);
}

html[data-dsh-liquid-glass] [data-dsh-glass-media] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(var(--dsh-lg-bg-blur, 0px));
  transform: scale(var(--dsh-lg-bg-scale, 1));
  transform-origin: center;
}

html[data-dsh-liquid-glass] [data-dsh-glass-scrim] {
  position: absolute;
  inset: 0;
  background: var(--dsh-lg-scrim-color);
}

/* Soft legibility halo for hero typography sitting directly over wallpaper art. */
html[data-dsh-liquid-glass] [data-phase='hero'] :is(h1, h2, p, button, span) {
  text-shadow: var(--dsh-lg-hero-shadow);
}

html[data-dsh-liquid-glass] [data-composer-card] :is(button, span, textarea, input) {
  text-shadow: none;
}

/* Open only the shell background so the backdrop reads cleanly behind panes. */
html[data-dsh-liquid-glass] body {
  background: transparent;
}

html[data-dsh-liquid-glass] #root {
  position: relative;
  z-index: 1;
  background: transparent;
}

html[data-dsh-liquid-glass] :is(
  [data-primary-page],
  :has(> [class*='centerCol']),
  [class*='centerCol'],
  [data-phase='hero'],
  [data-phase='active'],
  [data-phase='settling'],
  [data-rightbar-col],
  [data-dockkit-pane]
) {
  background: transparent;
}

html[data-dsh-liquid-glass][data-windows-titlebar] :has(> [class*='centerCol'])::before {
  background: transparent;
}

/* Layer 1: frosted sidebar and right-hand panes. */
html[data-dsh-liquid-glass] :is(
  [class*='sidebarCol'],
  [data-dockkit-host='dock'] > [class*='tabHost'],
  [data-dockkit-empty]
) {
  --dsw-specific-sidebar-fill: transparent;
  background: var(--dsh-lg-surface);
  backdrop-filter: blur(var(--dsh-lg-blur, 18px)) saturate(1.35);
  -webkit-backdrop-filter: blur(var(--dsh-lg-blur, 18px)) saturate(1.35);
  box-shadow: inset -0.5px 0 0 var(--dsh-lg-edge);
}

html[data-dsh-liquid-glass] [data-dockkit-host='dock'] > [class*='tabHost'] {
  box-shadow: inset 0.5px 0 0 var(--dsh-lg-edge);
}

/* Layer 2: elevated composer card with subtle top-edge specular rim. */
html[data-dsh-liquid-glass] [data-composer-card] {
  background: var(--dsh-lg-lens);
  backdrop-filter: blur(var(--dsh-lg-lens-blur, 14px)) saturate(1.4);
  -webkit-backdrop-filter: blur(var(--dsh-lg-lens-blur, 14px)) saturate(1.4);
  border: 0.5px solid var(--dsh-lg-edge);
  box-shadow:
    inset 0 1px 0 var(--dsh-lg-specular),
    var(--dsh-lg-shadow);
}

/* Keep dialogs readable and modal masks unblurred per web-styling.md. */
html[data-dsh-liquid-glass] [role='dialog'][aria-modal='true'] {
  background: var(--dsh-lg-dialog-fill);
  backdrop-filter: blur(18px) saturate(1.25);
  -webkit-backdrop-filter: blur(18px) saturate(1.25);
  border: 0.5px solid var(--dsh-lg-edge);
  box-shadow:
    inset 0 1px 0 var(--dsh-lg-specular),
    var(--dsh-lg-shadow);
}

html[data-dsh-liquid-glass] [data-shell-overlay] {
  z-index: 1000;
}

/* Soft contrast gradient behind hovered transcript text blocks so ink stays legible
   over busy wallpapers without wrapping the whole conversation in opaque boxes. */
html[data-dsh-liquid-glass] :is(
  [data-chat-flow-kind='assistant-step'],
  [data-chat-flow-kind='turn-tail'],
  [data-chat-flow-kind='turn-process'],
  [data-chat-flow-kind='turn-trigger'],
  [data-chat-flow-kind='context']
):not(:empty):not(:has(> [data-slot='conversation.chat.node']:empty)) {
  position: relative;
  isolation: isolate;
}

html[data-dsh-liquid-glass] :is(
  [data-chat-flow-kind='assistant-step'],
  [data-chat-flow-kind='turn-tail'],
  [data-chat-flow-kind='turn-process'],
  [data-chat-flow-kind='turn-trigger'],
  [data-chat-flow-kind='context']
):not(:empty):not(:has(> [data-slot='conversation.chat.node']:empty))::before {
  content: '';
  position: absolute;
  inset: -14px -24px;
  z-index: -1;
  pointer-events: none;
  border-radius: 26px;
  opacity: 0;
  background: var(--dsh-lg-text-scrim);
  box-shadow: 0 0 28px 10px var(--dsh-lg-text-scrim-halo);
  backdrop-filter: blur(8px) saturate(1.1);
  -webkit-backdrop-filter: blur(8px) saturate(1.1);
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

html[data-dsh-liquid-glass] [data-chat-flow-kind='turn-tail']:not(:empty):not(:has(> [data-slot='conversation.chat.node']:empty))::before {
  inset: -6px -18px;
  border-radius: 16px;
}

html[data-dsh-liquid-glass] :is(
  [data-chat-flow-kind='assistant-step'],
  [data-chat-flow-kind='turn-tail'],
  [data-chat-flow-kind='turn-process'],
  [data-chat-flow-kind='turn-trigger'],
  [data-chat-flow-kind='context']
):not(:empty):not(:has(> [data-slot='conversation.chat.node']:empty)):is(:hover, :focus-within)::before,
html[data-dsh-liquid-glass] [data-chat-flow-kind='assistant-step']:is(:hover, :focus-within) + [data-chat-flow-kind='turn-tail']:not(:empty):not(:has(> [data-slot='conversation.chat.node']:empty))::before {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  html[data-dsh-liquid-glass] :is(
    [data-chat-flow-kind='assistant-step'],
    [data-chat-flow-kind='turn-tail'],
    [data-chat-flow-kind='turn-process'],
    [data-chat-flow-kind='turn-trigger'],
    [data-chat-flow-kind='context']
  )::before {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  html[data-dsh-liquid-glass] {
    --dsh-lg-surface: #f8fafc;
    --dsh-lg-lens: #ffffff;
    --dsh-lg-dialog-fill: #ffffff;
    --dsh-lg-text-scrim: rgb(255 255 255 / 96%);
  }

  html[data-dsh-liquid-glass]:has(> body[data-ds-dark-theme]) {
    --dsh-lg-surface: #111827;
    --dsh-lg-lens: #182030;
    --dsh-lg-dialog-fill: #141a26;
    --dsh-lg-text-scrim: rgb(17 24 39 / 96%);
  }

  html[data-dsh-liquid-glass] :is(
    [class*='sidebarCol'],
    [data-dockkit-host='dock'] > [class*='tabHost'],
    [data-dockkit-empty],
    [data-composer-card],
    [role='dialog'][aria-modal='true'],
    [data-chat-flow-kind='assistant-step']::before,
    [data-chat-flow-kind='turn-tail']::before,
    [data-chat-flow-kind='turn-process']::before,
    [data-chat-flow-kind='turn-trigger']::before,
    [data-chat-flow-kind='context']::before
  ) {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  html[data-dsh-liquid-glass] [data-dsh-glass-media] {
    filter: none;
    transform: none;
  }
}
`

/**
 * Install the liquid-glass stylesheet once.
 * @returns Disposer that removes the owned `<style>` element.
 */
export function installLiquidGlassStyles(): () => void {
  if (document.querySelector(STYLE_SELECTOR) !== null) return () => {}
  const tag = document.createElement('style')
  tag.dataset.plugin = '@nlqh/dsh-beautify'
  tag.dataset.pluginCss = STYLE_ID
  tag.textContent = CSS
  document.head.appendChild(tag)
  return () => { tag.remove() }
}
