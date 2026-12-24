/**
 * DeepSeek ocean cursor: a blue pointer arrow with a Q-chibi maid pendant
 * replaces the native pointer inside the app and disappears the moment the
 * pointer leaves the window. Reduced motion keeps the native cursor instead.
 *
 * Two renderers share one state machine:
 *
 * - `follower` (default): a single fixed `<img>` (pointer-events: none, top
 *   z-index) tracks the pointer via rAF-merged transform writes, and a gated
 *   `* { cursor: none }` rule hides the native pointer only while the effect is
 *   live.
 * - `native`: the same two attributes drive a `cursor: url(...)` stylesheet and
 *   the browser composites the pointer itself — no per-frame work, no extra
 *   layer, at the cost of the 128×128 bitmap cap.
 *
 * The image swaps per state, detected from the hovered element (text / link /
 * disabled) or set explicitly by the application (busy / background / precision /
 * pen). Each state carries its own hot spot so the arrow tip stays on the
 * pointer even though the pendant extends the sprite.
 */
import { CURSOR_STATES, cursorSkinFor, type CursorSkinId } from './cursor-images.ts'
import { CURSOR_HIDPI_IMAGES } from './cursor-hidpi-images.ts'
import { createNativeCursorRenderer, type CursorRenderer } from './cursor-native.ts'
import { WHALE_CURSOR_ATTRIBUTE, WHALE_CURSOR_STATE_ATTRIBUTE } from './cursor-attributes.ts'

export { WHALE_CURSOR_ATTRIBUTE, WHALE_CURSOR_STATE_ATTRIBUTE }
export type { CursorRenderer }

/** Attribute marking the follower div itself (distinct from the html gate). */
const WHALE_MARK = 'data-dsh-whale-mark'

/** Default state used when the pointer is over neutral surface. */
const DEFAULT_STATE = 'default'

/** The mounted whale cursor controller. */
export interface WhaleCursorController {
  /** Re-evaluate the gate (e.g. after an operation style toggles). */
  refresh: () => void
  /**
   * Set the cursor state explicitly (busy / background / precision / pen), or
   * `null` to hand control back to hover detection.
   * @returns `true` when a state with that key exists and was drawn — a typo
   * or an art-less state reports `false` instead of silently doing nothing.
   */
  setState: (state: string | null) => boolean
  /** Switch the cursor art skin at runtime (whale / custom). */
  setSkin: (id: CursorSkinId) => void
  /** Resize the rendered sprite (px, 32..64; hot spot scales proportionally). */
  setSize: (px: number) => void
  /**
   * Replace the per-state enable map. A state whose flag is `false` keeps the
   * native OS cursor instead of the whale sprite (the follower hides and the
   * `cursor: none` gate drops for that state).
   */
  setStateOverrides: (overrides: Record<string, boolean>) => void
  /** Switch renderer at runtime (follower sprite ⇄ native CSS cursor). */
  setRenderer: (renderer: CursorRenderer) => void
  /** Drop listeners, the follower, and the native-cursor rule. */
  dispose: () => void
}

/** The follower + native-cursor-hide CSS, gated on the html attribute. */
function whaleCursorCss(): string {
  return `
html[${WHALE_CURSOR_ATTRIBUTE}] * {
  cursor: none !important;
}
[${WHALE_MARK}] {
  display: none;
}
[${WHALE_MARK}][data-dsh-whale-visible] {
  display: block !important;
}
[${WHALE_MARK}] img {
  display: block;
  pointer-events: none;
  /* High-DPI sources are downsampled smoothly; crisp-edges would discard
     their additional samples and make the small artwork look pixelated. */
  image-rendering: auto;
}
`
}

/**
 * Whether a value is a DOM element, without `instanceof`.
 *
 * `instanceof HTMLElement` is realm-bound: an element handed to us from another
 * document (iframe, or a detached document created by a plugin) fails the check
 * and every rule below then degrades to "neutral". `nodeType` is realm-agnostic,
 * so the state machine keeps working for cross-realm targets.
 */
function isElement(value: unknown): value is Element {
  return typeof value === 'object' && value !== null && (value as Node).nodeType === 1
}

/**
 * The innermost element the pointer is actually over.
 *
 * `event.target` is retargeted at the shadow boundary: hovering a `<button>`
 * inside a web component reports the *host*, so a `closest('button')` lookup
 * starts outside the shadow tree and silently finds nothing. `composedPath()`
 * exposes the original inner node, which is the one whose own `disabled` /
 * tag / `contenteditable` state we want.
 */
function innerTarget(event: Event): EventTarget | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : []
  const first: unknown = path.length > 0 ? path[0] : event.target
  if (isElement(first)) return first
  // Slotted text nodes can appear at index 0; their parent is the element the
  // browser would have reported.
  if (first instanceof Node) return first.parentElement ?? event.target
  return event.target
}

/**
 * Input types that own a text caret. Everything else (`submit`, `button`,
 * `checkbox`, `range`, `file`, `color`, …) must fall through to the pointer /
 * neutral branches — a whitelist, because `input.type` normalizes unknown
 * values to `text` and a blacklist silently mislabels every new type.
 */
const TEXT_INPUT_TYPES = new Set([
  'text', 'search', 'url', 'tel', 'email', 'password', 'number',
  'date', 'datetime-local', 'month', 'week', 'time',
])

/** Whether an element should present the text cursor. */
function isTextTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  const tag = target.localName
  if (tag === 'input') {
    const input = target as HTMLInputElement
    if (input.disabled) return false
    return TEXT_INPUT_TYPES.has(input.type)
  }
  if (tag === 'textarea') return ! (target as HTMLTextAreaElement).disabled
  if ((target as HTMLElement).isContentEditable) return true
  return target.closest('[data-cursor="text"]') !== null
}

/**
 * Whether the element (or any ancestor — `fieldset[disabled]`, a disabled
 * button wrapping a `<span>`, a disabled list row) is non-interactive.
 *
 * Ancestor-walking is required: a click on the inner `<span>` of a disabled
 * button is dead too, but the span itself carries no attribute. Chromium's
 * native cursor for those areas is the plain arrow; the skin deliberately
 * draws the struck-through one so the dead zone is legible.
 */
function isDisabledTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  return target.closest('[disabled], [aria-disabled="true"]') !== null
}

/** Whether an element should present the pointer cursor. */
function isLinkTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  return target.closest(
    'a[href], button, summary, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"], [role="radio"], [role="switch"], input[type="submit"], input[type="button"], [data-cursor="pointer"]',
  ) !== null
}

/** Whether an element should present the crosshair cursor. */
function isPrecisionTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  return target.closest('canvas, [data-cursor="crosshair"]') !== null
}

/** Whether an element should present the busy hourglass cursor. */
function isBusyTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  return target.closest('[aria-busy="true"], [data-cursor="wait"]') !== null
}

/** Whether an element should present the arrow-with-hourglass background cursor. */
function isBackgroundTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  return target.closest('[data-cursor="progress"]') !== null
}

/** Whether an element should present the help question-mark cursor. */
function isHelpTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  return target.closest('abbr[title], dfn[title], [data-cursor="help"]') !== null
}

/** Whether an element should present the fountain-pen cursor. */
function isPenTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false
  return target.closest('[data-cursor="pen"], [data-cursor="draw"]') !== null
}

/**
 * Resolve the cursor state for a hovered element.
 * Order matters: a disabled control is dead before it is a link, busy/help/pen
 * annotations win over generic controls, and an input is text before it is a
 * pointer target.
 */
function stateForTarget(target: EventTarget | null): string {
  if (isDisabledTarget(target)) return 'not-allowed'
  if (isBusyTarget(target)) return 'busy'
  if (isBackgroundTarget(target)) return 'background'
  if (isTextTarget(target)) return 'text'
  if (isPenTarget(target)) return 'pen'
  if (isPrecisionTarget(target)) return 'precision'
  if (isHelpTarget(target)) return 'help'
  if (isLinkTarget(target)) return 'link'
  return DEFAULT_STATE
}

/**
 * Attach the whale cursor with per-state swapping.
 * @param gated Returns whether the effect should be live right now.
 * @param skinId Initial cursor artwork.
 * @param size Initial sprite size in pixels.
 * @param staticState Whether to keep one sprite instead of detecting hover
 *   states. Pet-hover hand-off and explicit `setState` still work either way —
 *   static only disables per-element detection.
 * @param renderer How to draw the art (`follower` sprite or native CSS cursor).
 * @returns Controller for cursor behavior and cleanup.
 */
export function initWhaleCursor(
  gated: () => boolean,
  skinId: CursorSkinId = 'whale',
  size = 48,
  staticState = true,
  renderer: CursorRenderer = 'follower',
): WhaleCursorController {
  const root = document.documentElement
  let raf = 0
  let enabled = false
  let explicit: string | null = null
  // Active renderer; switchable at runtime from settings.
  let rendererId: CursorRenderer = renderer
  const isNative = (): boolean => rendererId === 'native'
  // Per-target state detection off by default: one regular sprite at all
  // times (dragging stays on the same art, the whale pet remains pettable).
  const staticMode = staticState
  // Per-state enable map: a state whose flag is `false` falls back to the
  // native OS cursor. Absent keys default to enabled — except `drag`, which
  // defaults to disabled: dragging (pressing to grab / move) feels most
  // natural with the system cursor, and the user can opt back into the art.
  const DISABLED_BY_DEFAULT = new Set(['drag'])
  let stateOverrides: Record<string, boolean> = {}
  // Active art skin; swap via setSkin, then re-apply the current state.
  let activeSkinId: CursorSkinId = skinId
  let skin = cursorSkinFor(activeSkinId)
  const isStateEnabled = (state: string): boolean =>
    skin[state] !== undefined && (
      stateOverrides[state] === true || (stateOverrides[state] !== false && !DISABLED_BY_DEFAULT.has(state))
    )
  // Render size; hot spot scales proportionally from the 48px source art.
  let spriteSize = Math.min(64, Math.max(24, size))
  // Native renderer: built lazily on the first native refresh, so a
  // follower-only session never pays for the stylesheet or the bitmaps.
  const nativeRenderer = createNativeCursorRenderer()
  /**
   * Push the current skin / size / switch set into the native stylesheet.
   * Called on the same events that change the artwork — never per pointer move.
   */
  const syncNative = (): void => {
    if (!isNative()) return
    nativeRenderer.mount()
    nativeRenderer.refresh({ skinId: activeSkinId, skin, size: spriteSize, isStateEnabled })
  }
  // Sentinel (not a real state) so the first applyState(DEFAULT_STATE) at boot
  // does not early-return and actually assigns img.src — otherwise the default
  // sprite is never loaded and the whole effect stays disabled.
  let current = ''
  // Native mode has no sprite to decode: the gate may open as soon as the
  // pointer is placed. The stylesheet arrives asynchronously and, until it
  // does, the platform cursor simply shows — never a gap with no pointer.
  let imageReady = renderer === 'native'
  let placed = false
  let lastX = 0
  let lastY = 0
  // Hot spot in rendered px, kept as numbers: parsing `img.dataset` back out on
  // every animation frame costs two string→number coercions per frame for a
  // value that only changes on skin / size changes.
  let hotX = 0
  let hotY = 0
  // Last element the cursor state was detected from; re-detection is skipped
  // while pointermove keeps firing on the same element.
  let stateTarget: EventTarget | null = null
  // Mirror of the whale-widget's pet-hover flag (html[data-dsh-whale-hover]):
  // while the pointer pets the whale, the whale gate closes so the widget's
  // native hand cursor (body cursor: grab) shows instead of the art.
  let lastWhaleHover = false
  let hoverNative = false
  // True while the pointer sits over an <iframe>: pointer events do not cross
  // the document boundary, so the sprite would freeze at the frame edge while
  // the frame paints its own cursor. Closing the gate hands the area over to
  // the frame's native cursor instead of leaving a stuck sticker behind.
  let overFrame = false
  // True while a primary button is held: the sprite switches to the drag
  // state (or falls back to the native cursor when drag is disabled).
  let dragging = false
  // Unknown state names are warned once each; a plugin asking for art that
  // does not exist must not fail silently every frame, but must not spam either.
  const warnedStates = new Set<string>()

  // Query once and cache the boolean. Reading `matchMedia(...).matches` on
  // every pointermove forces a style recalc per event, which competes with
  // the follower's rAF and makes the sprite visibly lag behind the pointer.
  // Registered after setGate below; change is rare, so the listener cost is nil.
  const reducedMotionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : undefined
  let reducedMotion = reducedMotionQuery?.matches ?? false
  const onReducedMotionChange = (): void => {
    reducedMotion = reducedMotionQuery?.matches ?? false
    setGate()
  }

  const whale = document.createElement('div')
  whale.setAttribute(WHALE_MARK, '')
  whale.style.cssText =
    'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483647;' +
    'will-change:transform'
  const img = document.createElement('img')
  img.alt = ''
  img.draggable = false
  whale.appendChild(img)

  // The `cursor: none` gate belongs to the follower only: in native mode the
  // platform must keep drawing the pointer (that is the whole point), so the
  // stylesheet and the follow layer are simply not mounted.
  const styleEl = document.createElement('style')
  styleEl.textContent = whaleCursorCss()

  const mountFollower = (): void => {
    if (!whale.isConnected) document.body.appendChild(whale)
    if (!styleEl.isConnected) document.head.appendChild(styleEl)
  }
  const unmountFollower = (): void => {
    whale.remove()
    styleEl.remove()
  }
  if (!isNative()) mountFollower()

  const placeFollower = (): void => {
    // Snap to device pixels so the sprite edge stays crisp while the pointer
    // moves in CSS px on a scaled display.
    const dpr = window.devicePixelRatio || 1
    const x = Math.round((lastX - hotX) * dpr) / dpr
    const y = Math.round((lastY - hotY) * dpr) / dpr
    whale.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }

  const hide = (): void => {
    if (raf !== 0) { cancelAnimationFrame(raf); raf = 0 }
    whale.removeAttribute('data-dsh-whale-visible')
  }

  /**
   * Publish (or clear) the active state attribute.
   *
   * Called from the gate on every move, so it keeps its own cache and only
   * touches the DOM when the value actually changes. The attribute is defined
   * to name *what is currently drawn* — never a state the user cannot see —
   * which is why the gate, not `applyState`, owns it.
   */
  let publishedState: string | null = null
  const publishState = (state: string): void => {
    if (publishedState === state) return
    publishedState = state
    if (state === '') root.removeAttribute(WHALE_CURSOR_STATE_ATTRIBUTE)
    else root.setAttribute(WHALE_CURSOR_STATE_ATTRIBUTE, state)
  }

  const setGate = (): void => {
    // A state disabled by the user falls back to the native OS cursor, so the
    // whale gate must close while that state is active. Petting the whale
    // (hoverNative) also closes the gate so the widget's hand cursor shows, and
    // an <iframe> under the pointer is a document we cannot track at all.
    const stateOk = isStateEnabled(current)
    const nextEnabled =
      imageReady && placed && gated() && !reducedMotion && stateOk && !hoverNative && !overFrame
    // State unchanged: nothing to write. This runs on every pointermove, so
    // early-returning keeps the hot path to a couple of boolean reads instead
    // of repeated attribute writes and transform churn.
    if (nextEnabled !== enabled) {
      enabled = nextEnabled
      if (enabled) {
        root.setAttribute(WHALE_CURSOR_ATTRIBUTE, '')
        // Gate may have opened after the sprite decoded and a move already
        // happened; draw the follower at the last known position immediately.
        // In native mode the browser resolves the cursor from the attributes
        // above — there is no sprite to place.
        if (placed && !isNative()) {
          placeFollower()
          whale.setAttribute('data-dsh-whale-visible', '')
        }
      } else {
        root.removeAttribute(WHALE_CURSOR_ATTRIBUTE)
        hide()
      }
    }
    // The published state always describes what is *actually drawn*: nothing
    // while the gate is closed, the live art while it is open.
    publishState(enabled ? current : '')
  }

  const applyState = (state: string): boolean => {
    if (state === current) return true
    const next = skin[state]
    if (next === undefined) {
      if (activeSkinId === 'minimal' && Object.hasOwn(CURSOR_STATES, state)) {
        current = state
        setGate()
        return true
      }
      // Fail loudly (once per name): keep drawing the previous art, but a
      // plugin asking for art this skin does not ship must not be a silent
      // no-op — a typo would otherwise look like "the cursor setting is dead".
      if (!warnedStates.has(state)) {
        warnedStates.add(state)
        console.warn(
          `[dsh-beautify] unknown cursor state "${state}" (skin "${activeSkinId}") — ignored`,
        )
      }
      return false
    }
    current = state
    // `setGate` at the end of this function publishes the `-state` attribute —
    // it is the only place that knows whether art is actually being drawn.
    // A state disabled by the user keeps the native OS cursor: hide the
    // follower and drop the `cursor: none` gate for as long as it is active.
    if (!isStateEnabled(state)) {
      hide()
      setGate()
      return true
    }
    // Hot spot in rendered px — the native stylesheet bakes its own copy, so
    // this is only consumed by the follower.
    const scale = spriteSize / 48
    hotX = next.hotX * scale
    hotY = next.hotY * scale
    if (!isNative()) {
      const hidpi = activeSkinId === 'whale' ? CURSOR_HIDPI_IMAGES[state] : undefined
      if (hidpi !== undefined) {
        img.setAttribute('srcset', `${hidpi} 192w`)
        img.sizes = `${spriteSize}px`
      } else {
        img.removeAttribute('srcset')
        img.removeAttribute('sizes')
      }
      // Only touch the src when it actually changes: re-assigning the same
      // data URI re-triggers a load and aborts a pending img.decode() promise
      // (which would flip imageReady to false and keep the gate closed —
      // the art cursor silently disappears). The 48px PNG remains the fallback
      // for browsers without srcset support; hot spots stay in 48px units.
      if (img.src !== next.image) img.src = next.image
      img.style.width = `${spriteSize}px`
      img.style.height = `${spriteSize}px`
    }
    // Mirror the hot spot into the dataset so the value stays inspectable from
    // devtools / probes in either renderer.
    img.dataset.hotX = String(hotX)
    img.dataset.hotY = String(hotY)
    setGate()
    return true
  }
  applyState(DEFAULT_STATE)
  // Park the follower off-screen and hidden; the first pointermove places it
  // under the pointer and only then does the gate hide the native cursor.
  whale.style.transform = 'translate(-10000px, -10000px)'
  syncNative()

  const onMove = (event: PointerEvent): void => {
    if (activeSkinId === 'minimal' && event.pointerType && event.pointerType !== 'mouse') {
      onLeave()
      return
    }
    lastX = event.clientX
    lastY = event.clientY
    placed = true
    // Detection runs BEFORE the gate early-return: once the gate closes
    // (petting, disabled state, iframe) the follower stops drawing, but we must
    // keep tracking the pointer so leaving that area re-opens the gate.

    // Pet hand-off runs in static mode too. The widget flips
    // html[data-dsh-whale-hover] and puts a native `cursor: grab` on the body;
    // our `cursor: none !important` would otherwise swallow that hand, so the
    // whale would only be pettable — not visibly grabbable.
    const whaleHover = root.hasAttribute('data-dsh-whale-hover')
    if (whaleHover !== lastWhaleHover) {
      lastWhaleHover = whaleHover
      hoverNative = whaleHover
      // Force re-detection on the way out of the pet, whichever element the
      // pointer lands on next.
      stateTarget = null
      current = ''
      if (whaleHover) {
        hide()
      } else {
        // Restore the art right away instead of waiting for the next hover
        // transition: in static mode nothing re-detects, so without this the
        // sprite would come back with no state published at all.
        applyState(explicit ?? DEFAULT_STATE)
      }
    }

    // The innermost element under the pointer (shadow-piercing); both branches
    // below need it, so resolve it once per event.
    const target = innerTarget(event)
    // An <iframe> owns its own document: no pointer events cross the boundary,
    // so the sprite would freeze at the frame edge while the frame paints its
    // own cursor. Close the gate and let the frame take over. Checked in static
    // mode too — a frozen sticker is independent of state detection.
    overFrame = isElement(target) && target.localName === 'iframe'

    // Per-target state detection (dynamic mode only: static keeps one art).
    if (!staticMode && !dragging && !hoverNative && target !== stateTarget) {
      stateTarget = target
      const state = explicit ?? stateForTarget(target)
      if (state !== current) applyState(state)
    }
    setGate()
    if (!enabled) return
    // Native mode is done: the browser paints the pointer from the attributes
    // the gate just published. Scheduling a frame here would only move a
    // detached element.
    if (isNative()) return
    if (raf !== 0) return
    raf = requestAnimationFrame(() => {
      raf = 0
      placeFollower()
      whale.setAttribute('data-dsh-whale-visible', '')
    })
  }

  const onLeave = (): void => {
    // Reset every transient interaction flag. A pointerup can be missed (drag
    // out of the window, alt-tab, iframe boundary) and `dragging` would stay
    // true forever, keeping the gate closed — the art cursor would silently
    // never come back. Leaving the window always restores a clean auto-detect
    // state, and drops the published `-state` attribute so nothing stale
    // survives while the sprite is hidden.
    dragging = false
    hoverNative = false
    overFrame = false
    stateTarget = null
    lastWhaleHover = root.hasAttribute('data-dsh-whale-hover')
    hide()
    // Un-`place` the follower so the gate closes too: with the sprite hidden
    // but `cursor: none` still live, a spurious leave (the event also fires on
    // an iframe boundary) would leave the page with *no* cursor until the next
    // move. Closing the gate means the worst case is the native arrow, and the
    // next pointermove re-opens it.
    placed = false
    // Restore the baseline art before the gate can open again. `current` is the
    // only thing `setGate` can publish as the live state, and the native
    // stylesheet keys *every* rule on that attribute: leaving it empty meant the
    // next pointermove opened the gate with nothing to publish, so the selector
    // stopped matching and the platform cursor silently took over — the art
    // never came back until some unrelated state change happened.
    current = ''
    applyState(explicit ?? DEFAULT_STATE)
    setGate()
  }
  // Window blur / page hide can also lose pointerup without a pointerleave;
  // reset the same way so the art cursor always comes back.
  const onBlurReset = (): void => { onLeave() }

  // Primary-button press switches to the drag state; release returns to
  // automatic target detection. A disabled drag state falls back to the
  // native OS cursor (the grab/grabbing hand) via the per-state gate.
  const onPointerDown = (event: PointerEvent): void => {
    if (dragging) return
    if (activeSkinId === 'minimal' && event.pointerType && event.pointerType !== 'mouse') return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    dragging = true
    // Pet hit areas own the native grab/grabbing cursor for the whole gesture.
    // Switching art here would briefly hide that hand even though drag is disabled.
    if (hoverNative) {
      hide()
      setGate()
      return
    }
    current = ''
    applyState('drag')
  }
  const onPointerUp = (event: PointerEvent): void => {
    if (!dragging) return
    dragging = false
    current = ''
    applyState(explicit ?? (staticMode ? DEFAULT_STATE : stateForTarget(innerTarget(event))))
    stateTarget = null
  }

  // Warm the sprite's readiness before hiding the native cursor, so a refresh
  // never shows a gap where neither cursor is visible. Readiness is driven by
  // the load event (fires on every src swap, never stuck): decode() alone is
  // unreliable because re-assigning the same data URI later aborts its pending
  // promise, which would permanently keep the gate closed.
  const markReady = (): void => {
    if (imageReady) return
    imageReady = true
    setGate()
  }
  // A failed sprite load closes the gate immediately (native cursor back);
  // without the re-evaluation the follower would stay hidden until the next
  // pointermove while `cursor: none` was still active.
  const markError = (): void => {
    // Native mode has no sprite of its own to lose: a stray error event from
    // the detached `<img>` must not close the gate.
    if (isNative()) return
    imageReady = false
    setGate()
  }
  img.addEventListener('load', markReady)
  img.addEventListener('error', markError)
  if (typeof img.decode === 'function') {
    img.decode().then(markReady).catch((): void => {
      // Fallback: the load event will still fire when the sprite decodes.
    })
  }
  setGate()
  reducedMotionQuery?.addEventListener('change', onReducedMotionChange)

  document.addEventListener('pointermove', onMove, { passive: true })
  document.addEventListener('pointerleave', onLeave)
  document.addEventListener('pointerdown', onPointerDown, { passive: true })
  document.addEventListener('pointerup', onPointerUp, { passive: true })
  document.addEventListener('pointercancel', onPointerUp)
  window.addEventListener('blur', onBlurReset)
  document.addEventListener('visibilitychange', onBlurReset)

  return {
    refresh: setGate,
    setState: (state: string | null): boolean => {
      explicit = state
      if (state === null) {
        // Hand control back to hover detection: forget the last target so the
        // next move re-derives the element state instead of short-circuiting
        // on "same target as the previous event".
        stateTarget = null
        current = ''
        return applyState(DEFAULT_STATE)
      }
      // No `enabled` guard: the gate is on the other side of `placed` /
      // `imageReady`, so applying while it is still closed is exactly how an
      // explicit state set right after boot takes effect at first paint.
      current = ''
      return applyState(state)
    },
    setSkin: (id: CursorSkinId): void => {
      const active = current || explicit || DEFAULT_STATE
      activeSkinId = id
      skin = cursorSkinFor(activeSkinId)
      // Re-apply the current state so the new art takes effect immediately
      // (force by clearing `current`; a state name match would otherwise skip).
      current = ''
      applyState(active)
      syncNative()
    },
    setSize: (px: number): void => {
      const clamped = Math.min(64, Math.max(24, px))
      if (clamped === spriteSize) return
      spriteSize = clamped
      // Re-apply so the sprite and scaled hot spot update together.
      const active = current || explicit || DEFAULT_STATE
      current = ''
      applyState(active)
      syncNative()
    },
    setStateOverrides: (overrides: Record<string, boolean>): void => {
      stateOverrides = overrides
      // Re-evaluate the active state against the new map: force re-draw so a
      // toggled-off state drops the sprite (native cursor returns) and a
      // toggled-on state restores it immediately. `explicit` belongs in the
      // fallback chain: after a pointerleave `current` is empty, and replaying
      // `default` there would throw away an explicit busy/background state.
      const active = current || explicit || DEFAULT_STATE
      current = ''
      applyState(active)
      syncNative()
    },
    setRenderer: (next: CursorRenderer): void => {
      if (next === rendererId) return
      rendererId = next
      if (next === 'native') {
        unmountFollower()
        // No sprite to decode: the platform cursor may take over immediately.
        imageReady = true
        syncNative()
      } else {
        nativeRenderer.dispose()
        mountFollower()
        // The sprite may already be decoded (it was assigned while detached);
        // otherwise its `load` event flips this back on.
        imageReady = img.complete && img.naturalWidth > 0
      }
      // Redraw with whichever renderer is now live: clearing `current` defeats
      // the no-change early return in `applyState`.
      current = ''
      applyState(explicit ?? DEFAULT_STATE)
      setGate()
    },
    dispose: () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('blur', onBlurReset)
      document.removeEventListener('visibilitychange', onBlurReset)
      reducedMotionQuery?.removeEventListener('change', onReducedMotionChange)
      img.removeEventListener('load', markReady)
      img.removeEventListener('error', markError)
      if (raf !== 0) cancelAnimationFrame(raf)
      root.removeAttribute(WHALE_CURSOR_ATTRIBUTE)
      root.removeAttribute(WHALE_CURSOR_STATE_ATTRIBUTE)
      nativeRenderer.dispose()
      whale.remove()
      styleEl.remove()
    },
  }
}
