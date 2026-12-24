// Vendored client layer from elysia395/dsh-wallpaper-engine (MIT), kept as JavaScript for a faithful port.
/**
 * dsh-wallpaper-engine — client (browser) half source.
 *
 * CANONICAL source; `scripts/build-client.mjs` emits `lib/client.js`. Edit this
 * file, run `npm run build`. Do not hand-edit `lib/client.js`.
 *
 * The plugin:
 *   1. Fetches the wallpaper inventory from the host half's same-origin route
 *      (GET /wallpaper-engine/inventory). A "刷新" button refetches on demand so
 *      newly downloaded Wallpaper Engine wallpapers appear without a page reload.
 *   2. Renders the selected wallpaper BEHIND the DSH GUI: a `position:fixed;
 *      z-index:-1` child of `document.body`, plus a scrim (darkened overlay). The
 *      app frame + sidebar backgrounds are made transparent so the wallpaper
 *      shows through the whole frame while the scrim keeps text readable.
 *   3. Applies four user-adjustable effects, each with its own slider:
 *      - 壁纸模糊 (wallpaper blur) → `--we-wallpaper-blur`
 *      - 暗化 (scrim strength)      → `--we-scrim-color`
 *      - 边框 (border emphasis)     → `--dsw-alias-border-l1/l2` alpha
 *      - 玻璃 (glass blur on panels)→ `--we-blur` + frosted-glass backgrounds
 *      The "glass" effect turns the opaque conversation surfaces (composer card,
 *      message bubbles, raised panels) into translucent frosted glass backed by
 *      `backdrop-filter`, so the wallpaper shows through them softly.
 *   4. Automatic rotation over USER-DEFINED carousel lists (轮播列表): the user
 *      can create any number of lists, pick wallpapers into each from the
 *      inventory, and give each list its own switch interval and order. Lists
 *      are persisted client-side (localStorage), so rotation never depends on
 *      Wallpaper Engine's own config.json playlist paths. A playable WE
 *      playlist is imported as the first list on first run so the feature
 *      starts working out of the box.
 */

import React from 'react'

/**
 * @typedef {object} WallpaperKnobSettings
 * @property {number} blur Wallpaper blur in pixels.
 * @property {number} focusX Horizontal focus, or -1 for the preset default.
 * @property {number} focusY Vertical focus, or -1 for the preset default.
 * @property {number} scrim Scrim strength, or -1 for the preset default.
 */

/**
 * @typedef {object} GlassSettings
 * @property {number} blur Glass blur in pixels.
 * @property {number} saturate Glass saturation multiplier.
 * @property {number} highlight Glass highlight opacity.
 * @property {number} border Glass border opacity.
 */

/**
 * @typedef {object} WallpaperInventoryItem
 * @property {string} id Wallpaper identifier.
 * @property {string} title Display title.
 * @property {boolean} playable Whether the wallpaper can be rendered.
 * @property {string | null} preview Preview image URL.
 */

/**
 * @typedef {object} WallpaperSelectionState
 * @property {string} id Selected wallpaper identifier.
 * @property {boolean} loaded Whether inventory loading has completed.
 * @property {number} wallpaperBlur Wallpaper blur in pixels.
 * @property {number} scrim Scrim strength from 0 to 1.
 * @property {{ wallpapers: WallpaperInventoryItem[], error: string | null }} inventory Inventory state.
 */

const SETTINGS_KEY = 'dsh-beautify:we-selection'
const INVENTORY_URL = '/wallpaper-engine/inventory'
// Body attribute set while a wallpaper is active; CSS uses it to make the frame
// background transparent so the behind-body layer shows through.
const ACTIVE_ATTR = 'data-we-wallpaper'
// Set while the ACTIVE media is measured to be dark (relative luminance of its
// pixels below DARK_MEDIA_THRESHOLD). CSS uses it to keep the light text ramp
// instead of the near-black one, which otherwise disappears on a dark wallpaper.
const DARK_MEDIA_ATTR = 'data-we-dark-media'
// Set only after a readable frame or poster proves the media is bright. Until
// then the default light ramp is safer than dark text on an unreadable backdrop.
const LIGHT_MEDIA_ATTR = 'data-we-light-media'
const LAYER_ID = 'dsh-wallpaper-engine-layer'
const SCRIM_ID = 'dsh-wallpaper-engine-scrim'

// ── Defaults ─────────────────────────────────────────────────────────────────
// scrim default is intentionally LOW now: iOS liquid glass needs the wallpaper
// colour to pass through the glass, so we no longer crush it behind a near-black
// scrim. Users can raise it back via the 暗化 slider for busy wallpapers.
const DEFAULTS = {
  scrim: 0.25,
  border: 0.35,
  blur: 24,
  wallpaperBlur: 0,
  rotationEnabled: false,
  rotationInterval: 30,
  rotationGroupId: '',
  rotationGroups: [],
  rotationSeeded: false,
}

// ── Persisted selection ─────────────────────────────────────────────────────
function clampNum(v, lo, hi, fallback) {
  return typeof v === 'number' && v >= lo && v <= hi ? v : fallback
}

// Rotation groups are user-defined carousel lists: each holds a set of
// wallpaper ids picked from the inventory, its own switch interval (minutes),
// and its own playback order. They are fully client-side (localStorage), so
// rotation never depends on Wallpaper Engine's own config.json paths.
function readRotationGroups(raw) {
  if (!Array.isArray(raw)) return []
  const groups = []
  for (const g of raw) {
    if (!g || typeof g !== 'object') continue
    const id = typeof g.id === 'string' && g.id ? g.id : ''
    if (!id) continue
    groups.push({
      id,
      name: typeof g.name === 'string' && g.name.trim() ? g.name.trim() : '轮播列表',
      interval: clampNum(g.interval, 1, 1440, DEFAULTS.rotationInterval),
      order: g.order === 'random' ? 'random' : 'sequence',
      wallpaperIds: Array.isArray(g.wallpaperIds)
        ? g.wallpaperIds.filter(x => typeof x === 'string' && x)
        : [],
    })
  }
  return groups
}

function readPersisted() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { id: '', ...DEFAULTS }
    const o = JSON.parse(raw)
    return {
      id: typeof o.id === 'string' ? o.id : '',
      scrim: clampNum(o.scrim, 0, 1, DEFAULTS.scrim),
      border: clampNum(o.border, 0, 1, DEFAULTS.border),
      blur: clampNum(o.blur, 0, 40, DEFAULTS.blur),
      wallpaperBlur: clampNum(o.wallpaperBlur, 0, 60, DEFAULTS.wallpaperBlur),
      rotationEnabled: o.rotationEnabled === true,
      rotationGroupId: typeof o.rotationGroupId === 'string' ? o.rotationGroupId : '',
      rotationGroups: readRotationGroups(o.rotationGroups),
      rotationSeeded: o.rotationSeeded === true,
    }
  } catch {
    return { id: '', ...DEFAULTS }
  }
}

// ── Shared selection store (React + DOM layer share it) ────────────────────
const selection = {
  ...readPersisted(),
  url: null,
  type: null,
  playing: true,
  loading: false,
  rotationTimer: null,
  // Draft of the rotation group currently being created/edited in the picker
  // (null when the editor is closed). Mutated live; committed on 保存.
  editing: null,
  inventory: { installDir: null, wallpapers: [], total: 0, portableCount: 0, playlists: [], error: null },
  loaded: false,
}

const listeners = new Set()
function emit() { for (const fn of [...listeners]) fn() }
function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }

// ── React hook for the picker UI ────────────────────────────────────────────
/**
 * Subscribes a React picker to wallpaper selection changes.
 * @returns {WallpaperSelectionState} Current wallpaper selection state.
 */
export function useStore() {
  const [, setTick] = React.useState(0)
  React.useEffect(() => subscribe(() =>{  setTick(n => n + 1) }), [])
  return selection
}

function persistSelection() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      id: selection.id,
      scrim: selection.scrim,
      border: selection.border,
      blur: selection.blur,
      wallpaperBlur: selection.wallpaperBlur,
      rotationEnabled: selection.rotationEnabled,
      rotationGroupId: selection.rotationGroupId,
      rotationGroups: selection.rotationGroups,
      rotationSeeded: selection.rotationSeeded,
    }))
  } catch { /* ignore */ }
}

/**
 * Fetches Wallpaper Engine inventory without discarding the persisted selection.
 * @returns Promise resolving after the inventory and selection have been reconciled.
 */
export async function loadInventory() {
  selection.loading = true
  emit()
  try {
    const res = await fetch(INVENTORY_URL, { cache: 'no-store' })
    if (!res.ok) throw new Error('inventory HTTP ' + res.status)
    const data = await res.json()
    selection.inventory = {
      installDir: data.installDir,
      wallpapers: data.wallpapers || [],
      total: data.total || 0,
      portableCount: data.portableCount || 0,
      playlists: Array.isArray(data.playlists) ? data.playlists : [],
      error: null,
    }
  } catch (err) {
    selection.inventory = {
      installDir: null,
      wallpapers: [],
      total: 0,
      portableCount: 0,
      playlists: [],
      error: String(err && err.message ? err.message : err),
    }
  }
  selection.loading = false
  selection.loaded = true

  // inventory 拉取失败（WE 后端没启动/网络断了/等）时不要清空已持久化的选择
  // —— 否则用户重启页面或开关液态玻璃时，已选的壁纸会被丢掉，"WE 持久化"失效。
  // 这里也绝不能 applySelection：空清单里 find 不到 id 会把 url/type 置空，
  // 正在显示的壁纸会被当场拆掉。保留显示层不动，只刷新错误提示。
  if (selection.inventory.error) {
    emit()
    return
  }

  // Rotation groups: validate the active one and seed a first group from a
  // playable Wallpaper Engine playlist when the user has none yet (so the
  // rotation feature starts working out of the box, using ids the host already
  // resolved — no WE config.json path matching involved). Seeding happens once
  // (`rotationSeeded`), so deleting every list stays respected on refresh.
  if (!selection.rotationGroups.length && !selection.rotationSeeded) {
    selection.rotationSeeded = true
    seedGroupsFromPlaylists()
    persistSelection()
  }
  if (selection.rotationGroupId && !activeRotationGroup()) {
    selection.rotationGroupId = ''
    persistSelection()
  }
  if (selection.rotationEnabled) {
    if (!selection.rotationGroupId) {
      const usable = firstUsableGroup()
      if (usable) selection.rotationGroupId = usable.id
      else selection.rotationEnabled = false
    } else if (rotationCandidates().length < 2) {
      const usable = firstUsableGroup()
      if (usable && usable.id !== selection.rotationGroupId) selection.rotationGroupId = usable.id
      else if (!usable) selection.rotationEnabled = false
    }
    persistSelection()
  }

  // After a refresh, drop the selection if the chosen wallpaper vanished or is
  // no longer playable (avoids a dangling media URL).
  if (selection.id && !selection.inventory.wallpapers.some(w => w.id === selection.id && isRotatableWallpaper(w))) {
    selection.id = ''
    persistSelection()
  }
  if (selection.rotationEnabled && selection.id && !rotationCandidates().some(w => w.id === selection.id)) {
    selection.id = ''
    persistSelection()
  }
  if (!selection.id && selection.rotationEnabled) {
    const first = rotationCandidates()[0]
    if (first) selection.id = first.id
  }
  applySelection(selection.id)
  emit()
}

function isRotatableWallpaper(w) {
  return Boolean(w && w.playable && (w.type === 'video' || w.type === 'web'))
}

function playableInventory() {
  return selection.inventory.wallpapers.filter(isRotatableWallpaper)
}

// ── Rotation groups (user-defined carousel lists) ───────────────────────────
function activeRotationGroup() {
  return selection.rotationGroups.find(g => g.id === selection.rotationGroupId) || null
}

function groupWallpapers(group) {
  if (!group || !Array.isArray(group.wallpaperIds)) return []
  const byId = new Map(selection.inventory.wallpapers.map(w => [w.id, w]))
  return group.wallpaperIds.map(id => byId.get(id)).filter(isRotatableWallpaper)
}

function rotationCandidates() {
  return groupWallpapers(activeRotationGroup())
}

function firstUsableGroup() {
  return selection.rotationGroups.find(g => groupWallpapers(g).length >= 2) || null
}

// First run / upgrade path: turn the first playable Wallpaper Engine playlist
// into a rotation group so existing setups keep working without any WE-side
// configuration. Returns true when a group was created.
function seedGroupsFromPlaylists() {
  const playable = selection.inventory.playlists.filter(p => (p.portableCount || 0) >= 2)
  const source = playable[0]
  if (!source) return false
  const ids = Array.isArray(source.wallpaperIds) ? source.wallpaperIds.slice() : []
  if (!ids.length) return false
  selection.rotationGroups.push({
    id: nextGroupId(),
    name: typeof source.name === 'string' && source.name.trim() ? source.name.trim() : '轮播列表',
    interval: DEFAULTS.rotationInterval,
    order: source.order === 'random' ? 'random' : 'sequence',
    wallpaperIds: ids,
  })
  selection.rotationGroupId = selection.rotationGroups[selection.rotationGroups.length - 1].id
  return true
}

function nextGroupId() {
  return 'grp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
}

function nextRotationWallpaper() {
  const list = rotationCandidates()
  if (list.length < 2) return null
  const group = activeRotationGroup()
  if (group && group.order === 'random') {
    const candidates = list.filter(w => w.id !== selection.id)
    return candidates[Math.floor(Math.random() * candidates.length)] || null
  }
  const current = list.findIndex(w => w.id === selection.id)
  return list[(current + 1 + list.length) % list.length] || null
}

function clearRotationTimer() {
  if (selection.rotationTimer === null) return
  if (typeof window !== 'undefined' && typeof window.clearTimeout === 'function') {
    window.clearTimeout(selection.rotationTimer)
  }
  selection.rotationTimer = null
}

function syncRotationTimer() {
  clearRotationTimer()
  if (!selection.rotationEnabled || !selection.id) return
  if (rotationCandidates().length < 2) return
  if (typeof window === 'undefined' || typeof window.setTimeout !== 'function') return
  const group = activeRotationGroup()
  const minutes = group ? group.interval : DEFAULTS.rotationInterval
  selection.rotationTimer = window.setTimeout(() => {
    selection.rotationTimer = null
    if (!selection.rotationEnabled || !selection.id) return
    const next = nextRotationWallpaper()
    if (next) applySelection(next.id)
  }, minutes * 60 * 1000)
}

// ── Rotation group CRUD (draft-based editor) ────────────────────────────────
function startEditGroup(id) {
  const group = selection.rotationGroups.find(g => g.id === id)
  if (!group) return
  selection.editing = JSON.parse(JSON.stringify(group))
  emit()
}

function startCreateGroup() {
  selection.editing = {
    id: nextGroupId(),
    name: '轮播列表 ' + (selection.rotationGroups.length + 1),
    interval: DEFAULTS.rotationInterval,
    order: 'sequence',
    wallpaperIds: [],
  }
  emit()
}

function saveEditingGroup() {
  const draft = selection.editing
  if (!draft) return
  const idx = selection.rotationGroups.findIndex(g => g.id === draft.id)
  const cleaned = {
    id: draft.id,
    name: typeof draft.name === 'string' && draft.name.trim() ? draft.name.trim() : '轮播列表',
    interval: clampNum(draft.interval, 1, 1440, DEFAULTS.rotationInterval),
    order: draft.order === 'random' ? 'random' : 'sequence',
    wallpaperIds: Array.isArray(draft.wallpaperIds)
      ? draft.wallpaperIds.filter(x => typeof x === 'string' && x)
      : [],
  }
  if (idx >= 0) selection.rotationGroups[idx] = cleaned
  else selection.rotationGroups.push(cleaned)
  selection.rotationGroupId = cleaned.id
  selection.editing = null
  if (selection.rotationEnabled && !rotationCandidates().some(w => w.id === selection.id)) {
    const first = rotationCandidates()[0]
    applySelection(first ? first.id : '')
    return
  }
  persistSelection()
  syncRotationTimer()
  emit()
}

function cancelEditGroup() {
  selection.editing = null
  emit()
}

function deleteGroup(id) {
  const idx = selection.rotationGroups.findIndex(g => g.id === id)
  if (idx < 0) return
  selection.rotationGroups.splice(idx, 1)
  if (selection.rotationGroupId === id) {
    selection.rotationGroupId = ''
    if (selection.rotationEnabled) {
      const fallback = firstUsableGroup()
      if (fallback) selection.rotationGroupId = fallback.id
      else selection.rotationEnabled = false
    }
  }
  if (selection.editing && selection.editing.id === id) selection.editing = null
  persistSelection()
  syncRotationTimer()
  emit()
}

function importPlaylistIntoDraft(playlist) {
  if (!selection.editing || !playlist || !Array.isArray(playlist.wallpaperIds)) return
  selection.editing.wallpaperIds = playlist.wallpaperIds.slice()
  emit()
}

/**
 * Persists and displays an inventory wallpaper, or clears it when unavailable.
 * @param id Wallpaper identifier, or an empty value to clear the selection.
 * @param [options] Optional close behavior.
 * @param [options.restoreMaid] Whether the deferred close may restore the maid
 * theme suspended by this wallpaper; theme switches disable that restoration.
 */
export function applySelection(id, options) {
  if (!id && options?.restoreMaid === false) discardMaidThemeRestore()
  selection.id = id || ''
  persistSelection()
  if (!selection.id) {
    selection.url = null
    selection.type = null
    syncRotationTimer()
    emit()
    return
  }
  const w = selection.inventory.wallpapers.find(x => x.id === selection.id)
  if (!w || !isRotatableWallpaper(w)) {
    selection.url = null
    selection.type = null
    syncRotationTimer()
    emit()
    return
  }
  selection.url = w.media
  selection.type = w.type
  syncRotationTimer()
  emit()
}

/**
 * Sets and persists one Wallpaper Engine effect knob.
 * @param kind One of 'scrim', 'border', 'blur', or 'wallpaperBlur'.
 * @param value New slider value.
 */
export function setWeEffect(kind, value) {
  if (kind === 'scrim') selection.scrim = value / 100
  else if (kind === 'border') selection.border = value / 100
  else if (kind === 'blur') selection.blur = value
  else if (kind === 'wallpaperBlur') selection.wallpaperBlur = value
  persistSelection()
  applyEffects()
  emit()
}

// ── Global wallpaper knobs (blur/focus/scrim apply to any wallpaper) ────────
const WALLPAPER_KEY = 'dsh-beautify:wallpaper'
// -1 sentinels for focusX/focusY/scrim mean "use the preset default" until the
// user first drags that knob; blur defaults to a sharp 0px.
const WALLPAPER_DEFAULTS = { blur: 0, focusX: -1, focusY: -1, scrim: -1 }

/**
 * Reads global wallpaper knobs, falling back to defaults for invalid data.
 * @returns {WallpaperKnobSettings} Blur, focus, and scrim settings.
 */
export function readWallpaper() {
  try {
    const raw = JSON.parse(localStorage.getItem(WALLPAPER_KEY) || 'null')
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ...WALLPAPER_DEFAULTS }
    return {
      blur: clampNum(raw.blur, 0, 60, WALLPAPER_DEFAULTS.blur),
      focusX: typeof raw.focusX === 'number' ? Math.max(-1, Math.min(1, raw.focusX)) : WALLPAPER_DEFAULTS.focusX,
      focusY: typeof raw.focusY === 'number' ? Math.max(-1, Math.min(1, raw.focusY)) : WALLPAPER_DEFAULTS.focusY,
      scrim: typeof raw.scrim === 'number' ? Math.max(-1, Math.min(1, raw.scrim)) : WALLPAPER_DEFAULTS.scrim,
    }
  } catch { return { ...WALLPAPER_DEFAULTS } }
}

/**
 * Merges and persists wallpaper knob overrides.
 * @param partial Partial blur, focus, or scrim settings.
 */
export function setWallpaper(partial) {
  const w = readWallpaper()
  for (const k of Object.keys(partial)) {
    w[k] = partial[k]
  }
  try { localStorage.setItem(WALLPAPER_KEY, JSON.stringify(w)) } catch { /* ignore */ }
  emit()
}

/** Toggles play/pause of the active wallpaper. */
export function toggleWePlay() {
  selection.playing = !selection.playing
  emit()
  syncLayers()
}

// ── Behind-body layer: wallpaper + scrim (plain DOM, NOT a slot) ───────────
function buildMedia(sel) {
  const media = sel.type === 'video'
    ? document.createElement('video')
    : document.createElement('iframe')
  if (sel.type === 'video') {
    media.src = sel.url
    media.autoplay = true
    media.loop = true
    media.muted = true
    media.setAttribute('playsinline', '')
    media.className = 'we-media'
  } else {
    // CORSAIR Collection declares no root Angular route, so its real entry URL
    // needs the shipped circuit route rather than the blank `/` destination.
    media.src = sel.id === 'corsair_collection' ? `${sel.url}circuit` : sel.url
    media.setAttribute('frameborder', '0')
    media.setAttribute('scrolling', 'no')
    media.className = 'we-media we-iframe'
  }
  return media
}

// Removing a media element from the DOM does not stop it: the decoder keeps
// running until GC. Pause + drop the source first so switching wallpapers
// (rapidly, or back and forth) does not pile up live decoder contexts.
function removeLayer(el) {
  const v = el.querySelector('video')
  if (v) {
    try { v.pause(); v.removeAttribute('src'); v.load() } catch { /* already gone */ }
  }
  el.remove()
}

/** Ease an outgoing layer to opacity 0, then release it (switch / close).
 * `removeLayer` alone is a hard cut; keeping the pixels on screen while it
 * fades lets the incoming wallpaper — or the restored page background —
 * cross-fade underneath instead of appearing in one frame. The element keeps
 * painting during the fade, so the video is paused (frame frozen) but its `src`
 * is left alone: dropping it now would blank the box and the fade would run
 * over nothing. `id` is released immediately so LAYER_ID resolves to the
 * incoming layer for the tone probe and for later syncs. */
function fadeOutLayer(el) {
  if (!el || el.dataset.weLeaving === '1') return
  el.dataset.weLeaving = '1'
  const v = el.querySelector('video')
  if (v) { try { v.pause() } catch { /* already gone */ } }
  el.removeAttribute('id')
  el.classList.remove('is-visible')
  el.classList.add('is-leaving')
  let killed = false
  const kill = () => { if (!killed) { killed = true; removeLayer(el) } }
  el.addEventListener('transitionend', (e) => { if (e.propertyName === 'opacity') kill() }, { once: true })
  // Fallback: a hidden document, a `prefers-reduced-motion` override that drops
  // the transition, or a detached node never fires transitionend.
  if (typeof window !== 'undefined') window.setTimeout(kill, FADE_OUT_MS + 200)
}

/** Reveal the incoming layer the moment its media is actually painted, so the
 * ease-in never ramps up over an empty box.
 *
 * A video is gated on `readyState >= 2` — a cheap, exact "a frame exists"
 * signal — and a fade over an un-decoded video box is a visible blank.
 * An <iframe> is NOT gated: waiting for its document would mean holding the
 * page dimmed with nothing behind it (the scrim ramps from creation) for as
 * long as a slow page takes. The 480ms opacity ramp already masks its first
 * paint, so revealing at once is both smoother and more responsive. */
function revealWhenReady(node) {
  const video = node.querySelector('video')
  let shown = false
  const show = () => {
    if (shown) return
    shown = true
    // Force a style flush first: if the class lands in the same frame the node
    // was inserted, the browser sees no change of computed opacity and skips
    // the transition (the layer would pop in instead of fading).
    void node.offsetWidth
    node.classList.add('is-visible')
    const scrim = document.getElementById(SCRIM_ID)
    // Re-enabling a wallpaper mid-fade-out leaves the scrim on `.is-leaving`;
    // drop it so the class tie (equal specificity) cannot hold it at opacity 0.
    if (scrim) { scrim.classList.remove('is-leaving'); scrim.classList.add('is-visible') }
    // Reveal starts the ease-in, and the ease-in is what carries the backdrop
    // across the luminance crossover: the tone verdict is re-taken TONE_GATE_MS
    // from here, not now and not a second later (see TONE_GATE_MS).
    revealedAt = performance.now()
    scheduleEagerTone()
  }
  if (video === null) { show(); return }      // iframe, or nothing to wait for
  if (video.readyState >= 2) { show(); return }
  const paint = () => { if (video.readyState >= 2) show() }
  video.addEventListener('loadeddata', paint, { once: true })
  video.addEventListener('canplay', paint, { once: true })
  if (typeof window !== 'undefined') window.setTimeout(show, REVEAL_GRACE_VIDEO)
}

// ── Adaptive text contrast: how dark is the active wallpaper? ───────────────
// The light-scheme ramp assumes every wallpaper is BRIGHT: over a bright media
// the translucent white glass panels resolve light, so near-black labels read.
// Over a dark media they resolve dark and near-black text vanishes. So we read
// the media's own WCAG relative luminance and mark <body> when the backdrop
// ends up dark, letting CSS switch to the light ramp the dark theme uses.
//
// The decision is taken from, in order:
//   1. the LIVE layer — for a video the frame actually on screen (centre-cropped
//      the way `object-fit: cover` presents it); for a web page the colour the
//      page really paints (a canvas/video covering its box, else the background
//      it declares);
//   2. the entry's `preview` poster, but only while (1) is unreadable.
// The poster must not be the primary source: it is a PROMO image and regularly
// disagrees with the media. Across the 24 wallpapers measured here it reads
// >2x too bright in 10 of them and up to 30x (video 2358176341: poster 0.86,
// render 0.03), so a poster-led probe fails on exactly the darkest wallpapers —
// the ones this whole branch exists for.
//
// Frames are sampled across a spread window and judged on their MEDIAN, because
// the first seconds of a video need not represent the loop, and the scrim is
// composited in pixel space (see pixelLuma) so the number compared against the
// threshold is the one the screen shows. Anything still unmeasurable (no frame
// before the window ends, cross-origin page, decode failure, timeout) leaves the
// poster's verdict in place.
const DARK_MEDIA_THRESHOLD = 0.18
const TONE_PROBE_TIMEOUT = 4000
// Sampled ms after the layer mounts (so 1s, 3s, 6s, 10s in): spread out on
// purpose, because a video may open on a bright title card or fade in from
// black, and judging it on the first second alone gets either one backwards.
const TONE_SAMPLE_DELAYS = [1000, 2000, 3000, 4000]
const TONE_MAX_FRAMES = 3
// ── Lifecycle easing ────────────────────────────────────────────────────────
// Mount / switch / close used to be a hard cut: the layer, the scrim and the
// maid-theme suspension all flipped inside a single frame, so a wallpaper
// "popped" in and the stock page "popped" back. These durations drive the
// opacity ramps in the CSS block further down. The JS keeps `ACTIVE_ATTR`
// (body transparent + #root lift) and the suspended maid theme in place until
// the outgoing layer has finished fading — restoring them on the first frame
// would paint the stock background OVER the fade and hide it again.
const FADE_IN_MS = 480
const FADE_OUT_MS = 380
// Reveal is gated on a video frame actually existing (`readyState`), else the
// ramp would ease up over an empty — i.e. page-background — box; the grace is
// the fallback so a broken/slow URL still ends up on screen. An <iframe> is
// revealed at once instead; see revealWhenReady() for why.
const REVEAL_GRACE_VIDEO = 250
// ── When the ramp is allowed to change ──────────────────────────────────────
// The tone schedule's first sample is a whole second out, well past the ease-in
// (FADE_IN_MS). For a dark wallpaper that the poster reads bright, that left the
// near-black ramp sitting on a near-black backdrop for most of a second —
// measured live at 2.14:1 (unreadable) at 262ms, corrected only at 1263ms.
//
// Simply flipping earlier is NOT the fix: the backdrop is a blend of the stock
// page and the wallpaper, so it sweeps across the black/white luminance
// crossover (0.18) part-way through the ease-in. Light text before that crossing
// is as unreadable as dark text after it. `ease-out` front-loads the ramp, so
// the crossing lands around 40% of FADE_IN_MS — that is the instant the ramp may
// change, and therefore when the verdict is taken. Before it, the flag must keep
// whatever it had: on a fresh mount that is "no flag", i.e. the ambient ramp,
// which is right because the backdrop is still the stock page.
const TONE_GATE_MS = Math.round(FADE_IN_MS * 0.4)
// `performance.now()` of the last reveal; 0 = no layer has been revealed yet.
let revealedAt = 0
const TONE_EDGE = 32 // readback canvas long edge, px
const posterPixels = new Map() // poster URL -> sampled RGBA (scrim-independent)
// Painted `background-image` URL -> sampled RGBA. Bounded by how many distinct
// backgrounds the user browses; cleared wholesale rather than evicted singly.
const bgPixels = new Map()
const BG_PIXELS_MAX = 32
let toneToken = 0 // invalidates an in-flight probe when the selection changes
let toneTimer = null // pending live re-sample
let toneKey = '' // wallpaper the collected frames belong to
let toneNothing = false // the active page was read and paints no large surface
let toneFrames = [] // live sampled frames for toneKey
let tonePoster = null // poster sample, used only until a live frame exists

/** sRGB channel (0..255) to linear-light (0..1), per WCAG 2.x. */
function srgbToLinear(c) {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

/** Source rect reproducing what `object-fit: cover` puts on screen. `scale` is
 * the factor the image is multiplied by, so the visible source size is the BOX
 * size divided by it — dividing the image size gives a rect larger than the
 * image, which the browser clamps, sampling something other than the screen. */
function coverCrop(iw, ih, boxW, boxH) {
  const scale = Math.max(boxW / iw, boxH / ih)
  const w = boxW / scale
  const h = boxH / scale
  return { x: (iw - w) / 2, y: (ih - h) / 2, w, h }
}

/** Downscaled RGBA readback of a drawable source (image / video / canvas), or
 * null when the pixels cannot be read (no frame yet, tainted canvas, no 2D
 * context). Kept un-composited so one sample serves every scrim setting. */
function grabPixels(el, iw, ih, crop) {
  try {
    if (!iw || !ih) return null
    const w = Math.max(1, Math.min(TONE_EDGE, Math.round(iw)))
    const h = Math.max(1, Math.round((w * ih) / iw))
    const cv = document.createElement('canvas')
    cv.width = w
    cv.height = h
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    if (crop) ctx.drawImage(el, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h)
    else ctx.drawImage(el, 0, 0, w, h)
    return ctx.getImageData(0, 0, w, h).data
  } catch {
    return null // tainted canvas / decode failure
  }
}

/** WCAG relative luminance of a sampled frame as it will actually appear on
 * screen. The scrim is black at alpha = scrim and the browser composites it in
 * sRGB space, so the darkening must be applied to each channel BEFORE the linear
 * conversion. Multiplying the linear mean by (1 - scrim) instead reads 25-30%
 * too bright: a 0.5 sRGB tone under a 0.25 scrim scores 0.161 that way and 0.115
 * as painted. Measured against real screenshots, the pixel-space version
 * predicts 0.0272 where 0.0282 was rendered; the linear one says 0.0353. */
function pixelLuma(px, scrim) {
  const k = 1 - scrim
  let sum = 0
  let n = 0
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 8) continue // transparent: the wallpaper paints nothing here
    sum += 0.2126 * srgbToLinear(px[i] * k)
      + 0.7152 * srgbToLinear(px[i + 1] * k)
      + 0.0722 * srgbToLinear(px[i + 2] * k)
    n++
  }
  return n ? sum / n : null
}

/** Fraction of a sampled frame that is actually painted. */
function opaqueFraction(px) {
  let n = 0
  for (let i = 3; i < px.length; i += 4) if (px[i] >= 8) n++
  return n / (px.length / 4)
}

/** Sampled pixels of an image URL, or null when unreadable. */
function sampleImage(url, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false
    const done = (v) => { if (!settled) { settled = true; resolve(v) } }
    const img = new Image()
    const timer = setTimeout(() =>{  done(null) }, timeoutMs)
    img.onerror = () => { clearTimeout(timer); done(null) }
    img.onload = () => {
      clearTimeout(timer)
      done(grabPixels(img, img.naturalWidth, img.naturalHeight, null))
    }
    img.src = url
  })
}

/** A declared background colour as a one-pixel sample, or null when it is
 * see-through (a translucent base says nothing about what the page paints). */
function cssBgPixels(win, el) {
  if (!el || !win) return null
  const m = win.getComputedStyle(el).backgroundColor.match(/rgba?\(([^)]+)\)/)
  if (!m) return null
  const p = m[1].split(',').map(v => Number(v.trim()))
  const alpha = p.length > 3 ? p[3] : 1
  if (!(alpha >= 0.5)) return null
  return new Uint8ClampedArray([p[0], p[1], p[2], 255])
}

/** Resolve a declared `background-image` to a single URL, or null when the layer
 * is absent or a gradient (which cannot be rasterised from the DOM). The very
 * common "black base + full-bleed image" wallpaper paints the IMAGE, so reading
 * only `background-color` reports the colour behind it. */
function bgImageUrl(win, el) {
  if (!el || !win) return null
  const raw = win.getComputedStyle(el).backgroundImage || ''
  const m = /^url\((['"]?)([^'")]+)\1\)$/.exec(raw.trim())
  if (!m) return null
  const url = m[2].trim()
  if (!url || url.startsWith('data:')) return null
  try { return new URL(url, doc_base(win)).href } catch { return null }
}

/** The document's own base, so a relative `url(1.jpg)` resolves against the
 * wallpaper directory rather than the dsh page. */
function doc_base(win) {
  const doc = win.document
  return (doc && doc.baseURI) || win.location.href
}

/** Sampled pixels of a page's painted background image, cached per URL because
 * the tone schedule samples up to TONE_MAX_FRAMES times. A null entry caches a
 * failed load so a broken image is not re-fetched on every sample. */
async function bgImagePixels(win, el, cached) {
  const url = bgImageUrl(win, el)
  if (url === null) return null
  if (cached.has(url)) return cached.get(url)
  const px = await sampleImage(url, TONE_PROBE_TIMEOUT)
  cached.set(url, px)
  return px
}

/** A `web` wallpaper is a live same-origin page, so read what it paints: a
 * canvas/video/img that covers its own box, else the background IMAGE it
 * declares, else the background colour. A mostly-transparent canvas is an
 * overlay, not the paint — trusting one gave 0.21 for a page that rendered 0.00
 * (a small bright clock canvas over a black page).
 *
 * Returns null when the page is NOT readable (cross-origin, tainted, not yet
 * there) and NOTHING_PAINTED when it was readable and paints no large surface at
 * all. The two are different facts and conflating them is what let a wrong
 * poster verdict stand for a whole session: with a null the caller falls back to
 * the poster, and a page that paints nothing kept the poster's verdict forever.
 * A page that paints nothing leaves the app's own background as the backdrop,
 * so the ambient ramp is not a guess there — it is the measured answer. */
const NOTHING_PAINTED = 'nothing-painted'

async function iframePixels(frame, cached) {
  let doc = null
  try { doc = frame.contentDocument } catch { return null }
  const win = doc && doc.defaultView
  if (!doc || !doc.body || !win) return null
  let covered = null
  for (const el of doc.querySelectorAll('canvas, video, img')) {
    const isVideo = el.tagName === 'VIDEO'
    const isImg = el.tagName === 'IMG'
    // A small <img> is decoration; only one that covers the frame is the paint.
    if (isImg) {
      const r = el.getBoundingClientRect()
      if (r.width < win.innerWidth * 0.8 || r.height < win.innerHeight * 0.8) continue
    }
    const w = isVideo ? el.videoWidth : (isImg ? el.naturalWidth : el.width)
    const h = isVideo ? el.videoHeight : (isImg ? el.naturalHeight : el.height)
    const px = grabPixels(el, w, h, null)
    if (px && opaqueFraction(px) >= 0.5) covered = px
  }
  if (covered !== null) return covered
  /* background-image paints ON TOP of background-color, so try it first. */
  for (const el of [doc.body, doc.documentElement]) {
    const px = await bgImagePixels(win, el, cached)
    if (px !== null) return px
  }
  const base = cssBgPixels(win, doc.body)
  if (base !== null) return base
  const root = cssBgPixels(win, doc.documentElement)
  if (root !== null) return root
  return NOTHING_PAINTED
}

/** Pixels of what the wallpaper layer is painting right now, or null when they
 * cannot be read yet (the caller then falls back to the poster). Async because a
 * web page's paint may only be knowable by loading its background image. */
async function livePixels(cached) {
  const layer = document.getElementById(LAYER_ID)
  if (!layer) return null
  const video = layer.querySelector('video')
  if (video) {
    if (video.readyState < 2) return null
    const iw = video.videoWidth
    const ih = video.videoHeight
    if (!iw || !ih) return null
    const box = { w: window.innerWidth || iw, h: window.innerHeight || ih }
    return grabPixels(video, iw, ih, coverCrop(iw, ih, box.w, box.h))
  }
  const frame = layer.querySelector('iframe')
  return frame ? await iframePixels(frame, cached) : null
}

/** Poster URL, used only while the live layer cannot be read. Served by the host,
 * so it is same-origin and safe to rasterise. */
function toneProbeUrl() {
  const entry = selection.inventory.wallpapers.find(x => x.id === selection.id)
  const preview = entry && typeof entry.preview === 'string' ? entry.preview : ''
  return preview || selection.url || ''
}

/** Single write path for the ramp flag, so the settled (median) verdict and the
 * gated provisional one cannot disagree about how it is spelled. */
function applyToneFlag(dark) {
  if (!document.body) return
  document.body.toggleAttribute(DARK_MEDIA_ATTR, dark)
  document.body.toggleAttribute(LIGHT_MEDIA_ATTR, !dark)
}

/** True once the ease-in has carried the wallpaper across the luminance
 * crossover, i.e. once the backdrop can legitimately be either bright or dark.
 * Until then the composited backdrop is still the stock page and the existing
 * ramp is the correct one, so no verdict — poster or live — may change it. */
function gateOpen() {
  return revealedAt !== 0 && (performance.now() - revealedAt) >= TONE_GATE_MS
}

/** Judge the collected samples: the MEDIAN of their composited luminances, so a
 * single unrepresentative frame cannot decide on its own. The scrim is applied
 * here rather than at sample time, which also makes a scrim change free — the
 * frames are already in hand.
 *
 * `force` is for the spread schedule: its samples are deliberate and late, so
 * they own the settled answer and are not subject to the reveal gate. */
function judgeTone(force) {
  if (!document.body) return
  // A page that paints no large surface leaves the app's own background as the
  // backdrop, so the ambient ramp is the measured answer there — not the
  // poster's guess (which is how a bright page ran light text for a whole
  // session at 1.67:1).
  if (toneNothing) { applyToneFlag(false); return }
  const frames = toneFrames.length ? toneFrames : (tonePoster ? [tonePoster] : [])
  const lumas = []
  for (const px of frames) {
    const l = pixelLuma(px, selection.scrim)
    if (l !== null) lumas.push(l)
  }
  if (!lumas.length) return
  if (force !== true && !gateOpen()) return
  lumas.sort((a, b) => a - b)
  applyToneFlag(lumas[Math.floor(lumas.length / 2)] < DARK_MEDIA_THRESHOLD)
}

/** Forget the per-wallpaper samples (the layer they describe is gone). */
function resetTone() {
  toneKey = ''
  toneFrames = []
  tonePoster = null
  toneNothing = false
  revealedAt = 0
  cancelEagerTone()
  if (toneTimer !== null) {
    if (typeof window !== 'undefined') window.clearTimeout(toneTimer)
    toneTimer = null
  }
}

/** Walk the sample schedule, then stop. Judging on a spread of frames is what
 * keeps a video whose first seconds disagree with the rest of its loop honest:
 * 斯卡蒂 opens at 0.44 and settles at 0.17, "Can't Stop Lovin'" fades in from
 * black to 0.48 — sampling only the first second gets both of them backwards. */
function scheduleToneSamples(step) {
  if (toneTimer !== null) {
    if (typeof window !== 'undefined') window.clearTimeout(toneTimer)
    toneTimer = null
  }
  if (typeof window === 'undefined' || step >= TONE_SAMPLE_DELAYS.length) return
  toneTimer = window.setTimeout(() => {
    toneTimer = null
    void collectLiveTone()
    scheduleToneSamples(step + 1)
  }, TONE_SAMPLE_DELAYS[step])
}

/** Take one live frame. Only the schedule calls this, so a scrim drag or a burst
 * of effect re-applications cannot inject an early (unrepresentative) frame. */
async function collectLiveTone() {
  if (!selection.url) return
  const token = ++toneToken
  const key = selection.type + '\u0000' + selection.url
  if (key !== toneKey) {
    toneKey = key
    toneFrames = []
    tonePoster = null
    toneNothing = false
  }
  if (toneFrames.length >= TONE_MAX_FRAMES) return
  if (bgPixels.size > BG_PIXELS_MAX) bgPixels.clear()
  const live = await livePixels(bgPixels)
  if (live === null) return // not readable yet: the next sample will try again
  if (live === NOTHING_PAINTED) toneNothing = true
  else toneFrames.push(live)
  if (token === toneToken) judgeTone(true)
}

// ── Gated provisional verdict ───────────────────────────────────────────────
// Fired once the ease-in reaches the luminance crossover (TONE_GATE_MS after the
// reveal). Reads the live media; a <video> can be read as soon as a frame exists,
// which is why it is preferred. Falls back to the poster — the only evidence
// there is while a web page has not painted — and defers to the spread schedule
// for the settled answer.
let gateTimer = null
let gateRetry = false

function cancelEagerTone() {
  if (gateTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(gateTimer)
    gateTimer = null
  }
  gateRetry = false
}

function scheduleEagerTone() {
  if (typeof window === 'undefined' || !selection.url) return
  cancelEagerTone()
  // Margin over the gate: a timer that fires a hair early would otherwise find
  // the gate shut and the provisional verdict would never be taken at all.
  gateTimer = window.setTimeout(() => {
    gateTimer = null
    void collectEagerTone()
  }, TONE_GATE_MS + 40)
}

async function collectEagerTone() {
  const url = selection.url
  if (!url) return
  if (!gateOpen()) {
    if (!gateRetry) {
      gateRetry = true
      gateTimer = window.setTimeout(() => { gateTimer = null; void collectEagerTone() }, 60)
    }
    return // otherwise: a newer reveal re-gated us; its own timer will fire
  }
  gateRetry = false
  const layer = document.getElementById(LAYER_ID)
  const video = layer === null ? null : layer.querySelector('video')
  if (video !== null) {
    if (bgPixels.size > BG_PIXELS_MAX) bgPixels.clear()
    const frame = await livePixels(bgPixels)
    // The selection may have moved on while the frame was being read.
    if (selection.url !== url) return
    if (frame === NOTHING_PAINTED) {
      toneNothing = true
      applyToneFlag(false)
      return
    }
    if (frame !== null) {
      const luma = pixelLuma(frame, selection.scrim)
      if (luma !== null) { applyToneFlag(luma < DARK_MEDIA_THRESHOLD); return }
    }
  }
  /* No readable frame yet (a web page that has not painted, a video that never
     decoded): the poster is the only evidence available, and applying it here
     rather than at t=0 keeps it from painting the wrong ramp over the stock page
     during the ease-in. */
  judgeToneFromPoster()
}

/** The poster-only verdict, subject to the same gate. */
function judgeToneFromPoster() {
  if (!tonePoster || !document.body || !gateOpen()) return
  const luma = pixelLuma(tonePoster, selection.scrim)
  if (luma === null) return
  applyToneFlag(luma < DARK_MEDIA_THRESHOLD)
}

/** Re-evaluate the dark-media flag for the current selection + scrim from the
 * samples already in hand, falling back to the poster while there are none.
 * Allocation-free, so it may run on every effect application. */
async function refreshMediaTone() {
  const token = ++toneToken
  if (!selection.url) {
    resetTone()
    // Hold the ramp while an outgoing layer is still fading; the teardown timer
    // (scheduleClose) clears it. Dropping it here would flip to the ambient ramp
    // on the very frame the close starts — dark text painted over a wallpaper
    // that is still on screen — which is the same mistake that deferring the
    // scrim and ACTIVE_ATTR exists to avoid.
    if (document.body && document.querySelector('.we-layer.is-leaving') === null) {
      document.body.removeAttribute(DARK_MEDIA_ATTR)
      document.body.removeAttribute(LIGHT_MEDIA_ATTR)
    }
    return
  }
  const key = selection.type + '\u0000' + selection.url
  if (key !== toneKey) {
    toneKey = key
    toneFrames = []
    tonePoster = null
    toneNothing = false
  }
  if (toneFrames.length) {
    if (token === toneToken) judgeTone()
    return
  }
  const url = toneProbeUrl()
  if (!url) return
  if (tonePoster === null) {
    tonePoster = posterPixels.get(url) || null
    if (tonePoster === null) {
      tonePoster = await sampleImage(url, TONE_PROBE_TIMEOUT)
      if (tonePoster === null) return
      posterPixels.set(url, tonePoster)
    }
  }
  if (token !== toneToken) return // a newer selection superseded this probe
  judgeTone()
}

// ── Deferred WE-mode teardown ───────────────────────────────────────────────
// Closing used to restore the stock page in the same frame the layer was
// removed: the fade-out (if any) would have been painted over, and the UI
// snapped. The layer, the scrim and the maid-theme suspension now come down
// together only once the outgoing wallpaper has finished fading.
let closeTimer = null

function cancelPendingClose() {
  if (closeTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(closeTimer)
    closeTimer = null
  }
}

function scheduleClose() {
  if (closeTimer !== null || typeof window === 'undefined') return
  closeTimer = window.setTimeout(() => {
    closeTimer = null
    if (selection.url) return // re-enabled mid-fade: keep WE mode up
    const scrim = document.getElementById(SCRIM_ID)
    if (scrim) scrim.remove()
    document.body.removeAttribute(ACTIVE_ATTR)
    // The ramp belongs to the wallpaper, so it comes down with the rest of the
    // teardown rather than on the frame the close started (see refreshMediaTone).
    document.body.removeAttribute(DARK_MEDIA_ATTR)
    document.body.removeAttribute(LIGHT_MEDIA_ATTR)
    restoreMaidTheme()
    resetTone()
  }, FADE_OUT_MS + 60)
}

function syncLayers() {
  // 1. Wallpaper element.
  const existing = document.getElementById(LAYER_ID)
  if (selection.url) {
    cancelPendingClose()
    const wantKey = selection.type + '\u0000' + selection.url
    const gotKey = existing && existing.dataset.weKey
    // Switch: cross-fade the old wallpaper out while the new one eases in.
    // fadeOutLayer releases LAYER_ID at once, so the lookup below misses and a
    // fresh node is created (and lands after the outgoing one in the DOM, i.e.
    // on top of it — both are fixed at z-index 0).
    if (existing && gotKey !== wantKey) fadeOutLayer(existing)
    let node = document.getElementById(LAYER_ID)
    if (!node) {
      node = document.createElement('div')
      node.id = LAYER_ID
      node.className = 'we-layer'
      node.dataset.weKey = wantKey
      node.appendChild(buildMedia(selection))
      document.body.appendChild(node)
      // Re-gate before revealing: the incoming wallpaper has its own ease-in, and
      // a stale `revealedAt` from the outgoing one would hold the gate open and
      // let a verdict change while the backdrop is still the stock page.
      revealedAt = 0
      revealWhenReady(node)
    }
    const video = node.querySelector('video')
    if (video) {
      if (selection.playing) { try { video.play().catch(() => {}) } catch {} }
      else video.pause()
      // No frame is readable until one has decoded, so restart the sample window
      // once that happens — the samples are deliberately spread over time.
      video.addEventListener('loadeddata', () =>{  scheduleToneSamples(0) }, { once: true })
    }
    // A web page paints asynchronously too, and the window also covers the case
    // where the media never reports readiness.
    scheduleToneSamples(0)
  } else if (existing) {
    fadeOutLayer(existing)
    resetTone()
  }

  // 2. Scrim element (always present while a wallpaper is active).
  const scrim = document.getElementById(SCRIM_ID)
  if (selection.url) {
    // Use the element appended HERE on the first pass: `scrim` above is the
    // pre-create lookup and is still null then (reading `.classList` off it
    // threw, which aborted the rest of this sync — ACTIVE_ATTR never got set).
    let scrimEl = scrim
    if (!scrimEl) {
      scrimEl = document.createElement('div')
      scrimEl.id = SCRIM_ID
      scrimEl.className = 'we-scrim'
      document.body.appendChild(scrimEl)
    }
    // Covers the case where the layer was already revealed before the scrim
    // existed in this pass; otherwise revealWhenReady adds the class itself.
    const live = document.getElementById(LAYER_ID)
    // A re-enable during a close fade leaves `.is-leaving` on a reused scrim.
    scrimEl.classList.remove('is-leaving')
    if (live && live.classList.contains('is-visible')) scrimEl.classList.add('is-visible')
    document.body.setAttribute(ACTIVE_ATTR, 'on')
    suspendMaidTheme()
  } else {
    // Tearing down here (removing the scrim, dropping ACTIVE_ATTR, restoring the
    // maid theme) would paint the stock background over the fade-out, so it is
    // deferred to scheduleClose() instead. The scrim's base opacity is 1, so it
    // needs an explicit leaving class to fade rather than just lose `is-visible`.
    if (scrim) { scrim.classList.remove('is-visible'); scrim.classList.add('is-leaving') }
    if (scrim || document.body.hasAttribute(ACTIVE_ATTR)) scheduleClose()
  }
}

// ── Maid theme suspension while a wallpaper is active ───────────────────────
// Both maid skins own palette and component rules that can outrank wallpaper
// contrast. Stash and remove their activation attributes until the wallpaper
// closes; the observer also covers a skin selected while a wallpaper is open.
const MAID_THEMES = [
  ['data-dsh-maid-atelier', 'data-dsh-we-maid-suspended'],
  ['data-dsh-maid-skin', 'data-dsh-we-maid-skin-suspended'],
]
let maidWatch = null
// Inline theme-palette custom properties stashed while either maid skin is
// suspended. Values are collected through CSSStyleDeclaration because data URLs
// may contain semicolons.
let maidVarStash = null

function suspendMaidTheme() {
  for (const [attribute, stash] of MAID_THEMES) {
    const value = document.body.getAttribute(attribute)
    if (value === null) continue
    if (!document.body.hasAttribute(stash)) document.body.setAttribute(stash, value)
    document.body.removeAttribute(attribute)
  }
  if (!maidVarStash) {
    const css = document.body.style
    const names = []
    for (let i = 0; i < css.length; i++) {
      const n = css[i]
      if (!n.startsWith('--we-')) names.push(n)
    }
    if (names.length) {
      maidVarStash = Object.fromEntries(names.map(n => [n, css.getPropertyValue(n)]))
      for (const n of names) css.removeProperty(n)
    }
  }
  if (maidWatch) return
  maidWatch = new MutationObserver(() => {
    if (document.body.getAttribute(ACTIVE_ATTR) !== 'on') return
    for (const [attribute, stash] of MAID_THEMES) {
      const value = document.body.getAttribute(attribute)
      if (value === null) continue
      if (!document.body.hasAttribute(stash)) document.body.setAttribute(stash, value)
      document.body.removeAttribute(attribute)
    }
  })
  maidWatch.observe(document.body, {
    attributes: true,
    attributeFilter: MAID_THEMES.map(([attribute]) => attribute),
  })
}

/** Drop a suspended theme whose controller is being replaced by a theme switch. */
function discardMaidThemeRestore() {
  if (maidWatch) { maidWatch.disconnect(); maidWatch = null }
  for (const [, stash] of MAID_THEMES) document.body.removeAttribute(stash)
  maidVarStash = null
}

function restoreMaidTheme() {
  if (maidWatch) { maidWatch.disconnect(); maidWatch = null }
  for (const [attribute, stash] of MAID_THEMES) {
    if (!document.body.hasAttribute(stash)) continue
    document.body.setAttribute(attribute, document.body.getAttribute(stash) || '')
    document.body.removeAttribute(stash)
  }
  if (maidVarStash) {
    const css = document.body.style
    for (const [n, v] of Object.entries(maidVarStash)) css.setProperty(n, v)
    maidVarStash = null
  }
}

// ── Effect application: push the knobs into CSS variables ───────────────────
// Glass knobs (blur/highlight/saturate/border) are global: they live in the
// shared glass store and apply to every theme, not just WE wallpapers. The WE
// per-selection store keeps only wallpaper-scoped knobs (scrim, wallpaperBlur).
const GLASS_KEY = 'dsh-beautify:glass'
const GLASS_DEFAULTS = { blur: 0, saturate: 1.8, highlight: 0.3, border: 0.35 } // 默认关闭毛玻璃（避免开机整片白雾）

/**
 * Reads global glass knobs, inheriting legacy settings on first use.
 * @returns {GlassSettings} Validated glass settings, or defaults for invalid data.
 */
export function readGlass() {
  try {
    const raw = JSON.parse(localStorage.getItem(GLASS_KEY) || 'null')
    if (raw === null) {
      // First run: inherit the legacy WE glass knobs so existing setups keep
      // their look after the knobs moved from the WE picker to the global block.
      const migrated = {
        blur: clampNum(selection.blur, 0, 40, GLASS_DEFAULTS.blur),
        saturate: GLASS_DEFAULTS.saturate,
        highlight: GLASS_DEFAULTS.highlight,
        border: clampNum(selection.border, 0, 1, GLASS_DEFAULTS.border),
      }
      try { localStorage.setItem(GLASS_KEY, JSON.stringify(migrated)) } catch { /* ignore */ }
      return migrated
    }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ...GLASS_DEFAULTS }
    return {
      blur: clampNum(raw.blur, 0, 40, GLASS_DEFAULTS.blur),
      saturate: clampNum(raw.saturate, 1, 3, GLASS_DEFAULTS.saturate),
      highlight: clampNum(raw.highlight, 0, 0.8, GLASS_DEFAULTS.highlight),
      border: clampNum(raw.border, 0, 1, GLASS_DEFAULTS.border),
    }
  } catch { return { ...GLASS_DEFAULTS } }
}

/**
 * Sets, persists, and applies one glass knob.
 * @param kind One of 'blur', 'saturate', 'highlight', or 'border'.
 * @param value New knob value.
 */
export function setGlass(kind, value) {
  const g = readGlass()
  g[kind] = value
  try { localStorage.setItem(GLASS_KEY, JSON.stringify(g)) } catch { /* ignore */ }
  applyGlass()
  emit()
}

/** Push the glass knobs into body CSS variables and gate the glass rules. */
let glassStyleEl = null
function ensureGlassStyle() {
  if (glassStyleEl && document.head.contains(glassStyleEl)) return glassStyleEl
  if (glassStyleEl && !document.head.contains(glassStyleEl)) { glassStyleEl.remove(); glassStyleEl = null }
  glassStyleEl = document.createElement('style')
  glassStyleEl.dataset.dshGlass = 'rules'
  glassStyleEl.textContent = [
    'body[data-ds-glass] [data-composer-card],',
    'body[data-ds-glass] [data-input-mirror],',
    "body[data-ds-glass] [class*='composerSeat'],",
    "body[data-ds-glass] [class*='MessageRow'] [class*='card']",
    '{',
    '  backdrop-filter: blur(var(--we-blur, 24px)) saturate(var(--we-saturate, 1.8)) !important;',
    '  -webkit-backdrop-filter: blur(var(--we-blur, 24px)) saturate(var(--we-saturate, 1.8)) !important;',
    '  background-color: rgba(255,255,255,0.045) !important;',
    '}',
    "body[data-ds-glass] [class*='composerSeat'] {",
    '  background-image: linear-gradient(135deg, rgba(255,255,255, calc(var(--we-glass-highlight, 0.3) * 0.5)) 0%, rgba(255,255,255,0.01) 100%) !important;',
    '  border-color: rgba(255,255,255, var(--we-border-alpha, 0.35)) !important;',
    '}',
  ].join('\n')
  document.head.appendChild(glassStyleEl)
  return glassStyleEl
}
/** Applies persisted glass settings to body attributes and CSS variables. */
export function applyGlass() {
  const g = readGlass()
  const s = document.body.style
  if (document.documentElement.hasAttribute('data-dsh-liquid-glass')) {
    document.body.removeAttribute('data-ds-glass')
    for (const name of ['--we-blur', '--we-saturate', '--we-glass-highlight', '--we-glass-shadow', '--we-border-alpha']) {
      s.removeProperty(name)
    }
    return
  }
  if (g.blur > 0) {
    document.body.setAttribute('data-ds-glass', 'on')
    s.setProperty('--we-blur', g.blur + 'px')
    s.setProperty('--we-saturate', String(g.saturate))
    s.setProperty('--we-glass-highlight', String(g.highlight))
    s.setProperty('--we-glass-shadow', '0.14')
    s.setProperty('--we-border-alpha', String(g.border))
    ensureGlassStyle()
  } else {
    document.body.removeAttribute('data-ds-glass')
    s.removeProperty('--we-blur')
    s.removeProperty('--we-saturate')
    s.removeProperty('--we-glass-highlight')
    s.removeProperty('--we-glass-shadow')
    s.removeProperty('--we-border-alpha')
  }
}

function applyEffects() {
  const s = document.body.style
  s.setProperty('--we-scrim-color', 'rgba(0,0,0,' + selection.scrim + ')')
  // Wallpaper blur strength in px (blurs the wallpaper itself).
  s.setProperty('--we-wallpaper-blur', selection.wallpaperBlur + 'px')
  // Compensate for the fringe the blur reveals by scaling the layer up.
  const scale = (1 + selection.wallpaperBlur * 0.006).toFixed(4)
  s.setProperty('--we-wallpaper-scale', scale)

  // Scrim immediacy: some composited/kiosk environments do not repaint a
  // z-index:-1 layer promptly when only an inherited CSS variable changes.
  // Write the resolved color DIRECTLY onto the scrim element's inline style and
  // then force a synchronous layout, so the change is visible on this frame no
  // matter how the browser layers the page.
  const scrim = document.getElementById(SCRIM_ID)
  if (scrim) {
    scrim.style.background = 'rgba(0,0,0,' + selection.scrim + ')'
  }
  // Force reflow so a stalled compositor picks up the new value immediately.
  if (document.body && document.body.offsetHeight !== undefined) {
    void document.body.offsetHeight
  }
  // Keep the text-contrast decision in step with the scrim and with whatever
  // wallpaper the selection resolved. Cached, so this is free on repeat calls.
  void refreshMediaTone()
}

function clearEffects() {
  const s = document.body.style
  s.removeProperty('--we-scrim-color')
  s.removeProperty('--we-wallpaper-blur')
  s.removeProperty('--we-wallpaper-scale')
  const scrim = document.getElementById(SCRIM_ID)
  if (scrim) scrim.style.background = ''
  // Drop the measured-tone state with the wallpaper: the flag only means
  // anything next to data-we-wallpaper, and the sample chain must not outlive
  // the layer it was reading.
  resetTone()
  document.body.removeAttribute(DARK_MEDIA_ATTR)
  document.body.removeAttribute(LIGHT_MEDIA_ATTR)
}

// ── Styles ──────────────────────────────────────────────────────────────────
const CSS = `
  /* Wallpaper layer: a fixed child of <body>. It lives at z-index:0 (not
     negative!) because Chromium refuses to paint <iframe> content that is
     nested inside a negative z-index stacking context — web wallpapers went
     black/transparent. The app UI is lifted above it via
     body[data-we-wallpaper] #root { z-index:2 } below, and the scrim sits
     between the two (z-index:1). */
  /* The wallpaper layer is eased in (JS reveals it once a frame exists, via
     .is-visible) and eased out on switch/close (.is-leaving), so a wallpaper
     never appears or vanishes in a single frame. Adding opacity was safe: the
     element already is a stacking context (position:fixed + z-index), so
     nothing about the paint order below changes. */
  .we-layer {
    position: fixed; inset: 0; z-index: 0; overflow: hidden; pointer-events: none;
    opacity: 0;
    transition: opacity var(--we-fade-in, 480ms) ease-out;
    will-change: opacity;
  }
  .we-layer.is-visible { opacity: 1; }
  .we-layer.is-leaving {
    animation: none;
    opacity: 0;
    transition: opacity var(--we-fade-out, 380ms) ease-in;
  }
  /* Blurring via CSS filter darkens/thins the edges, so the layer is scaled up
     (--we-wallpaper-scale tracks blur) to hide the transparent fringe the blur
     would otherwise reveal at the viewport edges. */
  .we-layer .we-media {
    width: 100%; height: 100%; object-fit: cover; display: block;
    background: transparent; border: 0;
    filter: blur(var(--we-wallpaper-blur, 0px));
    transform: scale(var(--we-wallpaper-scale, 1));
    transform-origin: center;
  }

  /* Scrim: sits ABOVE the wallpaper (z-index 1 > 0) and BELOW the app UI
     (#root z-index 2). Explicit z-index so it never depends on DOM insertion
     order — the wallpaper element is re-appended on wallpaper switch and
     could otherwise slide above the scrim.
     It also carries the mount easing: an entry ANIMATION (not a transition)
     because it is created and shown in the same pass, and the animation plays
     itself — no class has to be applied for it to end up fully opaque, so a
     missed class can never leave the scrim invisible. Its base opacity stays
     the default 1, which is also what prefers-reduced-motion falls back to.
     The leaving class cancels the animation explicitly: a running animation
     outranks a normal declaration, so without animation:none the fade-out
     would be ignored whenever a close lands inside the entry window. */
  .we-scrim {
    position: fixed; inset: 0; z-index: 1;
    pointer-events: none;
    background: var(--we-scrim-color, rgba(0, 0, 0, 0.25));
    animation: we-fade var(--we-fade-in, 480ms) ease-out;
  }
  .we-scrim.is-visible { opacity: 1; }
  .we-scrim.is-leaving {
    animation: none;
    opacity: 0;
    transition: opacity var(--we-fade-out, 380ms) ease-in;
  }
  @keyframes we-fade { from { opacity: 0 } to { opacity: 1 } }

  /* Respect the OS "reduce motion" setting: the layer still appears/disappears,
     just instantly, and the deferred teardown in JS still runs (it is timed,
     not transition-driven). */
  @media (prefers-reduced-motion: reduce) {
    .we-layer, .we-scrim {
      transition: none;
      animation: none;
    }
  }

  /* Lift the entire app frame above the wallpaper+scrim stack while a
     wallpaper is active. #root is z-auto normally, so this only kicks in
     under body[data-we-wallpaper]. The maid character stage, modals and the
     whale widget are appended to <body> AFTER #root with their own z-index,
     so they still paint above it (stage z=2, composer inputs z=100, dialogs
     z≈50+). */
  body[data-we-wallpaper] #root {
    position: relative;
    z-index: 2;
  }

  /* While a wallpaper is active the whole page becomes the wallpaper: wipe
     the layout shell's gradient/colour backgrounds AND hide the active
     theme's decorative skin chrome (maid atelier trim art, sidebar corners,
     bottom trim, character stage and characters). Those decorations are
     bound to the maid skin — in WE mode they must not be carried over.
     Frosted-glass surfaces (composer card, message bubbles) keep their own
     translucent backgrounds and are unaffected by these selectors. */
  body[data-we-wallpaper] [data-pane],
  body[data-we-wallpaper] [class*="sidebarCol"],
  body[data-we-wallpaper] [class*="sidebarCol"] > div,
  body[data-we-wallpaper] [class*="centerCol"],
  body[data-we-wallpaper] [class*="detailsCol"],
  body[data-we-wallpaper] [class*="_frame"],
  body[data-we-wallpaper] [class*="_root"] {
    background: transparent !important;
  }
  body[data-we-wallpaper] [data-skin-trim-layer],
  body[data-we-wallpaper] [data-skin-chrome],
  body[data-we-wallpaper] [data-maid-character] {
    display: none !important;
  }

  /* While a wallpaper is active: make the app frame AND sidebar transparent so
     all columns share the same wallpaper+scrim background, raise border alpha
     for visibility, and apply the frosted-glass effect to opaque surfaces. */
  body[data-we-wallpaper] {
    --dsw-alias-bg-base: transparent;
    --dsw-specific-sidebar-fill: transparent;
    /* Lifecycle easing hooks (read by .we-layer / .we-scrim above). Kept as
       variables so the ramps can be retuned from one place; the durations here
       mirror FADE_IN_MS / FADE_OUT_MS, which the JS uses to time the deferred
       teardown and the post-fade element removal. */
    --we-fade-in: 480ms;
    --we-fade-out: 380ms;
    /* Border emphasis: neutral gray so it reads on both light and dark themes;
       alpha is driven by the "边框" slider through --we-border-alpha. */
    --dsw-alias-border-l1: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l2: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
    --dsw-alias-border-l2-darkmode-thin: rgba(180, 180, 180, var(--we-border-alpha, 0.35));
  }

  /* The wallpaper layer lives at z-index:-2, which paints BELOW the body
     background. Theme systems (incl. the maid atelier skin) often paint a
     background-image onto <body> — either directly or through an inline
     --dsw-alias-bg-base custom property that outranks stylesheet overrides —
     which silently hides the wallpaper. Wipe the whole background (colour AND
     image) while a wallpaper is active so the behind-body layer shows through.
     !important is required to beat the inline custom-property-driven rule. */
  body[data-we-wallpaper] {
    background: transparent !important;
  }

  /* ── Light-scheme text contrast boost ──────────────────────────────────────
     In light mode the grays (tertiary/caption/secondary) were tuned against a
     near-white page. Over a busy wallpaper + light scrim they lose contrast, so
     push the whole gray ramp darker while a wallpaper is active. Primary text
     is already near-black; we still pin it to pure black for max legibility.
     (Dark mode is untouched: its white-on-dark text already reads fine.)
     Only explicitly measured bright media uses the dark text ramp. Unknown or
     failed measurements retain the default light text so dark wallpapers stay
     readable before and after probing. */
  body[data-we-wallpaper][data-we-light-media] {
    --dsw-alias-label-primary: rgb(0, 0, 0);
    --dsw-alias-label-primary-inverted: #ffffff;
    --dsw-alias-label-primary-dimmed: rgb(10, 10, 12);
    --dsw-alias-label-secondary: rgb(40, 42, 46);
    --dsw-alias-label-tertiary: rgb(70, 73, 79);
    --dsw-alias-label-caption: rgb(110, 114, 120);
    --dsw-alias-label-dimmed: rgb(50, 52, 56);
  }

  /* ── iOS liquid glass ──────────────────────────────────────────────────────
     The opaque conversation surfaces become translucent glass. The recipe is
     Apple-like, not a plain blur:
       - large-radius blur + HIGH saturation + slight brightness boost, so the
         wallpaper colour melts into a soft glow instead of a gray smear;
       - a light, low-alpha base (not a dark one) so the wallpaper shows through;
       - a 1px top highlight (refraction edge) + soft shadow for "thick glass";
       - blur radius + saturation both scale off --we-blur / --we-saturate.

     Transparency is driven through the design tokens the surfaces already read
     (--dsw-specific-input-major on the composer card, --dsw-specific-bubble on
     message bubbles) rather than through class selectors: CSS-module class
     names are build hashes and change whenever the shell frontend is rebuilt,
     which silently kills the effect. backdrop-filter cannot be expressed as a
     token, so the blur itself still needs an element selector — [data-composer-card]
     is authored in the shell source and survives rebuilds. Bubbles carry no such
     attribute, so they fall back to the module-CSS suffix convention; if that
     ever stops matching the bubble stays translucent, just without the blur. */
  body[data-we-wallpaper] {
    --dsw-specific-input-major: rgba(255, 255, 255, 0.18);
    --dsw-specific-bubble: rgba(255, 255, 255, 0.14);
    --dsw-specific-bubble-highlight: rgba(255, 255, 255, 0.18);
    --dsw-alias-markdown-inline-code: rgba(255, 255, 255, 0.18);
    --dsw-alias-markdown-tag: rgba(255, 255, 255, 0.16);
    --dsw-alias-markdown-citation: rgba(255, 255, 255, 0.16);
    --dsw-alias-markdown-code-block: rgba(255, 255, 255, 0.16);
    --dsw-alias-markdown-code-block-banner: rgba(255, 255, 255, 0.2);
    --dsw-alias-markdown-code-segment-selected: rgba(255, 255, 255, 0.22);
    --dsw-alias-markdown-code-segment-unselected: rgba(255, 255, 255, 0.14);
    --dsw-alias-markdown-placeholder: rgba(255, 255, 255, 0.45);
    --dsw-alias-bg-layer-1: rgba(255, 255, 255, 0.08);
    --dsw-alias-bg-layer-2: rgba(255, 255, 255, 0.1);
    --dsw-alias-bg-layer-3: rgba(255, 255, 255, 0.12);
    --dsw-alias-bg-module-platform: rgba(255, 255, 255, 0.08);
    --dsw-alias-bg-multi-select: rgba(255, 255, 255, 0.16);
    --dsw-alias-bg-overlay: rgba(255, 255, 255, 0.1);
    --dsw-alias-bg-skeleton: rgba(255, 255, 255, 0.1);
    --dsw-alias-border-l1: rgba(255, 255, 255, 0.1);
    --dsw-alias-border-l2: rgba(255, 255, 255, 0.16);
    --dsw-alias-border-l2-darkmode-thin: rgba(255, 255, 255, 0.1);
    --dsw-alias-border-l3: rgba(255, 255, 255, 0.2);
    --dsw-alias-border-l4: rgba(255, 255, 255, 0.24);
    --dsw-alias-border-subtle: rgba(255, 255, 255, 0.1);
    --dsw-alias-label-primary: rgba(255, 255, 255, 0.92);
    --dsw-alias-label-primary-inverted: #0d0f14;
    --dsw-alias-label-primary-bluish: rgba(255, 255, 255, 0.7);
    --dsw-alias-label-primary-dimmed: rgba(255, 255, 255, 0.55);
    --dsw-alias-label-secondary: rgba(255, 255, 255, 0.7);
    --dsw-alias-label-tertiary: rgba(255, 255, 255, 0.55);
    --dsw-alias-label-quaternary: rgba(255, 255, 255, 0.55);
    --dsw-alias-label-caption: rgba(255, 255, 255, 0.55);
    --dsw-alias-label-dimmed: rgba(255, 255, 255, 0.45);
    --dsw-alias-text-primary: rgba(255, 255, 255, 0.92);
    --dsw-alias-text-tertiary: rgba(255, 255, 255, 0.55);
    --dsw-alias-fill-tsp-secondary: rgba(255, 255, 255, 0.14);
    --dsw-specific-login-input: rgba(255, 255, 255, 0.08);
    --dsw-specific-tip: rgba(255, 255, 255, 0.12);
    --dsw-specific-sidebar-nav-item-hover: rgba(255, 255, 255, 0.12);
    --dsw-specific-sidebar-nav-item-active: rgba(255, 255, 255, 0.18);
    --dsw-specific-sidebar-nav-item-active-accent: rgba(255, 255, 255, 0.18);
    /* New-session bar + floating pills + buttons + hover states go glassy
       too, or they stay on the stock near-white while the frame around them
       turns transparent. */
    --dsw-alias-button-elevated-fill: rgba(255, 255, 255, 0.16);
    --dsw-alias-button-floating-fill: rgba(255, 255, 255, 0.16);
    --dsw-alias-button-floating-hover: rgba(255, 255, 255, 0.22);
    --dsw-alias-button-primary-fill: rgba(255, 255, 255, 0.22);
    --dsw-alias-button-primary-hover: rgba(255, 255, 255, 0.28);
    --dsw-alias-button-primary-dimmed: rgba(255, 255, 255, 0.1);
    --dsw-alias-button-tool-bar-fill: rgba(255, 255, 255, 0.14);
    --dsw-alias-button-tool-bar-fill-invisible: rgba(255, 255, 255, 0.08);
    --dsw-alias-button-tool-bar-hover: rgba(255, 255, 255, 0.2);
    --dsw-alias-button-ghost-active-fill: rgba(255, 255, 255, 0.16);
    --dsw-alias-button-ghost-active-border: rgba(255, 255, 255, 0.28);
    --dsw-alias-button-ghost-active-hover: rgba(255, 255, 255, 0.2);
    --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.14);
    --dsw-alias-interactive-bg-active: rgba(255, 255, 255, 0.2);
    --dsw-alias-interactive-bg-hover-solid: rgba(255, 255, 255, 0.14);
  }
  /* A DARK wallpaper needs the same light text ramp as the dark theme: the white
     glass panels resolve dark over it, so the near-black ramp above cannot be
     used (it is excluded via :not([data-we-dark-media])). The flag is measured
     by the client from the media's own pixels. */
  body[data-ds-dark-theme][data-we-wallpaper],
  body[data-we-wallpaper][data-we-dark-media] {
    --dsw-specific-input-major: rgba(255, 255, 255, 0.07);
    --dsw-specific-bubble: rgba(255, 255, 255, 0.06);
    --dsw-specific-bubble-highlight: rgba(255, 255, 255, 0.08);
    --dsw-alias-markdown-inline-code: rgba(15, 18, 24, 0.45);
    --dsw-alias-markdown-tag: rgba(15, 18, 24, 0.35);
    --dsw-alias-markdown-citation: rgba(15, 18, 24, 0.35);
    --dsw-alias-markdown-code-block: rgba(15, 18, 24, 0.5);
    --dsw-alias-markdown-code-block-banner: rgba(15, 18, 24, 0.55);
    --dsw-alias-markdown-code-segment-selected: rgba(255, 255, 255, 0.14);
    --dsw-alias-markdown-code-segment-unselected: rgba(15, 18, 24, 0.3);
    --dsw-alias-markdown-placeholder: rgba(255, 255, 255, 0.4);
    --dsw-alias-bg-layer-1: rgba(255, 255, 255, 0.04);
    --dsw-alias-bg-layer-2: rgba(255, 255, 255, 0.05);
    --dsw-alias-bg-layer-3: rgba(255, 255, 255, 0.06);
    --dsw-alias-bg-module-platform: rgba(255, 255, 255, 0.04);
    --dsw-alias-bg-multi-select: rgba(255, 255, 255, 0.08);
    --dsw-alias-bg-overlay: rgba(255, 255, 255, 0.05);
    --dsw-alias-bg-skeleton: rgba(255, 255, 255, 0.05);
    --dsw-alias-border-l1: rgba(255, 255, 255, 0.05);
    --dsw-alias-border-l2: rgba(255, 255, 255, 0.1);
    --dsw-alias-border-l2-darkmode-thin: rgba(255, 255, 255, 0.05);
    --dsw-alias-border-l3: rgba(255, 255, 255, 0.12);
    --dsw-alias-border-l4: rgba(255, 255, 255, 0.14);
    --dsw-alias-border-subtle: rgba(255, 255, 255, 0.05);
    --dsw-alias-label-primary: rgba(255, 255, 255, 0.85);
    --dsw-alias-label-primary-inverted: #0d0f14;
    --dsw-alias-label-primary-bluish: rgba(255, 255, 255, 0.6);
    --dsw-alias-label-primary-dimmed: rgba(255, 255, 255, 0.45);
    --dsw-alias-label-secondary: rgba(255, 255, 255, 0.6);
    --dsw-alias-label-tertiary: rgba(255, 255, 255, 0.45);
    --dsw-alias-label-quaternary: rgba(255, 255, 255, 0.45);
    --dsw-alias-label-caption: rgba(255, 255, 255, 0.45);
    --dsw-alias-label-dimmed: rgba(255, 255, 255, 0.35);
    --dsw-alias-text-primary: rgba(255, 255, 255, 0.85);
    --dsw-alias-text-tertiary: rgba(255, 255, 255, 0.45);
    --dsw-alias-fill-tsp-secondary: rgba(255, 255, 255, 0.07);
    --dsw-specific-login-input: rgba(255, 255, 255, 0.04);
    --dsw-specific-tip: rgba(255, 255, 255, 0.06);
    --dsw-specific-sidebar-nav-item-hover: rgba(255, 255, 255, 0.06);
    --dsw-specific-sidebar-nav-item-active: rgba(255, 255, 255, 0.1);
    --dsw-specific-sidebar-nav-item-active-accent: rgba(255, 255, 255, 0.1);
    --dsw-alias-button-elevated-fill: rgba(255, 255, 255, 0.08);
    --dsw-alias-button-floating-fill: rgba(255, 255, 255, 0.08);
    --dsw-alias-button-floating-hover: rgba(255, 255, 255, 0.12);
    --dsw-alias-button-primary-fill: rgba(255, 255, 255, 0.12);
    --dsw-alias-button-primary-hover: rgba(255, 255, 255, 0.16);
    --dsw-alias-button-primary-dimmed: rgba(255, 255, 255, 0.05);
    --dsw-alias-button-tool-bar-fill: rgba(255, 255, 255, 0.06);
    --dsw-alias-button-tool-bar-fill-invisible: rgba(255, 255, 255, 0.04);
    --dsw-alias-button-tool-bar-hover: rgba(255, 255, 255, 0.1);
    --dsw-alias-button-ghost-active-fill: rgba(255, 255, 255, 0.08);
    --dsw-alias-button-ghost-active-border: rgba(255, 255, 255, 0.16);
    --dsw-alias-button-ghost-active-hover: rgba(255, 255, 255, 0.1);
    --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.06);
    --dsw-alias-interactive-bg-active: rgba(255, 255, 255, 0.1);
    --dsw-alias-interactive-bg-hover-solid: rgba(255, 255, 255, 0.06);
  }

  /* Dialogs sit above a dark modal mask, so the wallpaper's translucent panel
     tokens cannot provide a reliable text backdrop. Bright media keeps the dark
     ink ramp on an opaque light dialog; all other media uses a dark dialog. */
  html:not([data-dsh-liquid-glass]) body[data-we-wallpaper][data-we-light-media] [role='dialog'][aria-modal='true'] {
    --dsw-alias-bg-base: var(--dsh-settings-surface-light, #f6f8fd) !important;
    --dsw-alias-bg-layer-2: var(--dsh-settings-surface-light, #f6f8fd) !important;
    background: var(--dsh-settings-surface-light, #f6f8fd) !important;
  }
  html:not([data-dsh-liquid-glass]) body[data-we-wallpaper]:not([data-we-light-media]) [role='dialog'][aria-modal='true'] {
    --dsw-alias-bg-base: var(--dsh-settings-surface-dark, #10172b) !important;
    --dsw-alias-bg-layer-2: var(--dsh-settings-surface-dark, #10172b) !important;
    background: var(--dsh-settings-surface-dark, #10172b) !important;
  }

  body[data-ds-glass] [data-composer-card],
  body[data-ds-glass] [class*="_bubble"],
  body[data-ds-glass] button[class*="newSession"] {
    -webkit-backdrop-filter: blur(var(--we-blur, 24px)) saturate(var(--we-saturate, 1.8)) brightness(1.08);
    backdrop-filter: blur(var(--we-blur, 24px)) saturate(var(--we-saturate, 1.8)) brightness(1.08);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, var(--we-glass-highlight, 0.3)),
      inset 0 -1px 0 rgba(255, 255, 255, 0.05),
      0 8px 32px rgba(0, 0, 0, var(--we-glass-shadow, 0.14));
  }
`

const TAG_ID = 'dsh-beautify/styles'
if (typeof document !== 'undefined' &&
    document.querySelector('style[data-plugin-css=' + JSON.stringify(TAG_ID) + ']') === null) {
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-beautify'
  tag.dataset.pluginCss = TAG_ID
  tag.textContent = CSS
  document.head.appendChild(tag)
}

// ── Idle cost while the tab is hidden ───────────────────────────────────────
// A looping wallpaper video keeps decoding behind a hidden tab, which steals
// CPU (and battery) from whatever the user switched to. Pause it on hide and
// resume on show, but only if the user left it playing — the paused frame stays
// on screen, so returning to the tab shows the same wallpaper, never a flash.
let visBound = false
function bindVisibility() {
  if (visBound || typeof document === 'undefined') return
  visBound = true
  document.addEventListener('visibilitychange', () => {
    const node = document.getElementById(LAYER_ID)
    const v = node && node.querySelector('video')
    if (!v) return
    if (document.hidden) {
      try { v.pause() } catch { /* already gone */ }
    } else if (selection.playing) {
      try { v.play().catch(() => {}) } catch { /* blocked: stays paused */ }
    }
  })
}

// ── Beautify integration ────────────────────────────────────────────────────
/**
 * Registers wallpaper rendering and effect subscriptions with the client lifecycle.
 * @param ctx Client plugin context providing effect registration.
 */
export function initWallpaperLayer(ctx) {
  if (ctx.effect) {
    ctx.effect(() => {
      const unsub = subscribe(syncLayers)
      const unsubEffects = subscribe(applyEffects)
      syncLayers()
      applyEffects()
      applyGlass() // 初始化玻璃参数与规则，滑块默认值一加载即生效
      bindVisibility() // 隐藏标签页时暂停壁纸视频（看得见的只有可见帧）
      // 「先关了」玻璃：上次滑块默认 blur=24，开机就给整片白雾；本次默认 0，
      // 一次性把残留的高 blur 值强制归零并打标记，避免覆盖用户主动调过的偏好。
      try {
        if (localStorage.getItem('dsh-beautify:glassQuarantined') !== '1') {
          const raw = localStorage.getItem(GLASS_KEY)
          if (raw !== null) {
            try {
              const parsed = JSON.parse(raw)
              if (parsed && typeof parsed === 'object' && (parsed.blur === undefined || parsed.blur > 0)) {
                localStorage.setItem(GLASS_KEY, JSON.stringify({ ...parsed, blur: 0 }))
              }
            } catch {}
          }
          localStorage.setItem('dsh-beautify:glassQuarantined', '1')
        }
      } catch {}
      return () => {
        unsub()
        unsubEffects()
        clearRotationTimer()
        cancelPendingClose()
        // Sweep rather than look up by id: during a cross-fade a leaving layer
        // has already released LAYER_ID and would otherwise be left behind
        // (it would still self-remove on its timer, but not before the plugin
        // is gone).
        document.querySelectorAll('.we-layer').forEach((el) =>{  removeLayer(el) })
        const scrim = document.getElementById(SCRIM_ID)
        if (scrim) scrim.remove()
        clearEffects()
        document.body.removeAttribute(ACTIVE_ATTR)
        restoreMaidTheme()
        // 玻璃档位同样随 fiber 还原：属性、变量、注入的样式表一并拆掉，
        // 否则插件卸载/HMR 后毛玻璃 backdrop-filter 残留（其余视觉都还原了）。
        try { document.body.removeAttribute('data-ds-glass') } catch {}
        const gs = document.body.style
        for (const n of ['--we-blur', '--we-saturate', '--we-glass-highlight', '--we-glass-shadow', '--we-border-alpha']) {
          gs.removeProperty(n)
        }
        const glassStyle = document.querySelector('style[data-dsh-glass]')
        if (glassStyle) glassStyle.remove()
      }
    })
  }

  // The inventory is scanned lazily: only the Wallpaper Engine picker (and its
  // refresh button) triggers loadInventory(), so opening the settings section
  // does not hit /wallpaper-engine/inventory until a change is actually wanted.
}
