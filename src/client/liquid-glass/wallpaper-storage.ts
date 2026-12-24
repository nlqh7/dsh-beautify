/**
 * High-Performance IndexedDB + LocalStorage Wallpaper Persistence.
 * Integrates Built-in Default Packaged Wallpapers + User Custom Uploads.
 */

import { BUILTIN_WALLPAPERS } from './builtin-wallpapers.ts'

/** A built-in or uploaded wallpaper and its playable media. */
export interface WallpaperItem {
  localPath?: string
  id: string
  name: string
  type: 'image' | 'video'
  blob?: Blob
  url: string
  poster?: string
  isBuiltin?: boolean
}

/** Persisted wallpaper inventory and active selections. */
export interface WallpaperStoreState {
  customWallpapers: WallpaperItem[]
  activeBuiltinId: string
  activeCustomId: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

function builtinId(value: unknown): string | undefined {
  return typeof value === 'string' && BUILTIN_WALLPAPERS.some(wallpaper => wallpaper.id === value)
    ? value
    : undefined
}

function readWallpaperItem(value: unknown): WallpaperItem | null {
  const record = asRecord(value)
  if (!record) return null
  const id = stringField(record, 'id')
  if (!id || id.startsWith('builtin-')) return null
  const type = record.type === 'video' ? 'video' : record.type === 'image' ? 'image' : null
  if (!type) return null
  const blob = record.blob instanceof Blob ? record.blob : undefined
  let url = stringField(record, 'url') || ''
  if (blob) {
    try { url = URL.createObjectURL(blob) } catch { /* Keep the stored URL when object URLs are unavailable. */ }
  }
  const localPath = stringField(record, 'localPath')
  const poster = stringField(record, 'poster')
  return {
    id,
    name: stringField(record, 'name') || 'Custom Wallpaper',
    type,
    ...(localPath !== undefined ? { localPath } : {}),
    ...(blob ? { blob } : {}),
    url,
    ...(poster !== undefined ? { poster } : {}),
    isBuiltin: false,
  }
}

const DB_NAME = 'dsh_liquid_glass_wallpapers'
const DB_VERSION = 4
const STORE_NAME = 'wallpaper_slots'
const LOCAL_FALLBACK_KEY = 'dsh.ui-liquid-glass.wallpapers'
const ACTIVE_POSTER_KEY = 'dsh.ui-liquid-glass.active_poster'
void ACTIVE_POSTER_KEY

function openDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined') {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => {
        resolve(req.result)
      }
      req.onerror = () => {
        resolve(null)
      }
    } catch {
      resolve(null)
    }
  })
}

let memoryStoreCache: WallpaperStoreState | null = null

/**
 * Persists wallpaper selection and custom assets in IndexedDB and localStorage.
 * @param state Wallpaper inventory and selection to save.
 */
export async function saveWallpaperStore(state: WallpaperStoreState): Promise<void> {
  memoryStoreCache = { ...state }
  const customList = Array.isArray(state.customWallpapers) ? state.customWallpapers : []

  const rawItems = customList.filter(it => !it.isBuiltin).map(it => ({
    id: it.id,
    name: it.name,
    type: it.type,
    localPath: it.localPath || '',
    blob: it.blob ?? null,
    url: it.url,
    poster: it.poster ?? '',
  }))

  const payload = {
    customWallpapers: rawItems,
    activeBuiltinId: state.activeBuiltinId,
    activeCustomId: state.activeCustomId,
  }

  try { localStorage.removeItem('dsh.ui-liquid-glass.active_poster') } catch {}

  const db = await openDB()
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        store.put(payload, 'current_state_v4')
        tx.oncomplete = () => { resolve() }
        tx.onerror = () => { resolve() }
      } catch {
        resolve()
      }
    })
  }
  try {
    localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(payload))
  } catch {}
}

// In-flight loader promise: two concurrent callers (constructor sync + boot
// hydration) must share one pass, or each mints its own set of object URLs and
// the earlier set leaks.
let storeLoadPromise: Promise<WallpaperStoreState> | null = null

/**
 * Loads the saved wallpaper inventory and selection, sharing concurrent hydration.
 * @returns Saved or default wallpaper state.
 */
export async function loadWallpaperStore(): Promise<WallpaperStoreState> {
  if (memoryStoreCache) {
    return { ...memoryStoreCache }
  }
  if (storeLoadPromise) return storeLoadPromise
  storeLoadPromise = doLoadWallpaperStore().finally(() => { storeLoadPromise = null })
  return storeLoadPromise
}

async function doLoadWallpaperStore(): Promise<WallpaperStoreState> {
  let customWallpapers: WallpaperItem[] = []
  let activeBuiltinId = BUILTIN_WALLPAPERS.find(w => w.id === 'builtin-6')?.id ?? BUILTIN_WALLPAPERS[0]?.id ?? 'builtin-1'
  let activeCustomId = ''

  const db = await openDB()
  if (db) {
    const data: unknown = await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const req = store.get('current_state_v4')
        req.onsuccess = () => {
          resolve(req.result ?? null)
        }
        req.onerror = () => {
          resolve(null)
        }
      } catch {
        resolve(null)
      }
    })
    const record = asRecord(data)
    if (record) {
      activeBuiltinId = builtinId(record.activeBuiltinId) ?? activeBuiltinId
      activeCustomId = stringField(record, 'activeCustomId') ?? activeCustomId
      if (Array.isArray(record.customWallpapers)) {
        customWallpapers = record.customWallpapers
          .map(readWallpaperItem)
          .filter((item): item is WallpaperItem => item !== null)
      }
    }
  }

  const result: WallpaperStoreState = {
    customWallpapers,
    activeBuiltinId,
    activeCustomId,
  }
  memoryStoreCache = result
  return result
}
