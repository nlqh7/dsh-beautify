import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'

/** Tunable CSS frosted-glass and backdrop options for liquid glass. */
export interface LiquidGlassSettings {
  enabled: boolean
  /** Sidebar and side-rail backdrop blur in pixels (0..40). */
  l1Blur: number
  /** Surface frost opacity keeping foreground labels legible (0.25..0.92). */
  l1Opacity: number
  /** Hairline specular border opacity (0..0.4). */
  l1Border: number
  /** Floating composer and raised-card blur in pixels (0..32). */
  lensBlur: number
  /** Backdrop tint/dimming strength over the wallpaper (0..0.8). */
  l3MaskOpacity: number
  /** Whether the backdrop uses packaged presets or user uploads. */
  background: 'gradient' | 'wallpaper'
  /** Active wallpaper URL (image URL or `video:<url>|<poster>`). */
  wallpaper: string
  /** Blur applied directly to the backdrop wallpaper in pixels (0..40). */
  bgBlur: number
}

/** Legacy localStorage key retained for one-time migration. */
export const LIQUID_GLASS_LEVEL_KEY = 'dsh-beautify:liquidGlass'
/** Current localStorage key for liquid-glass settings. */
export const LIQUID_GLASS_SETTINGS_KEY = 'dsh.ui-liquid-glass.settings'
/** Local-storage key for the user's saved liquid-glass preset. */
export const USER_PRESET_KEY = 'dsh.ui-liquid-glass.user-preset'

/** Default liquid-glass settings; disabled until explicitly opted in. */
export const LIQUID_GLASS_DEFAULTS: LiquidGlassSettings = {
  enabled: false,
  l1Blur: 18,
  l1Opacity: 0.72,
  l1Border: 0.16,
  lensBlur: 14,
  l3MaskOpacity: 0.46,
  background: 'gradient',
  wallpaper: '',
  bgBlur: 0,
}

const NUMBER_RANGES = {
  l1Blur: [0, 40],
  l1Opacity: [0.25, 0.92],
  l1Border: [0, 0.4],
  lensBlur: [0, 32],
  l3MaskOpacity: [0, 0.8],
  bgBlur: [0, 40],
} as const satisfies Record<string, readonly [number, number]>

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Validates known fields from an untrusted persistence payload.
 * @param value Parsed JSON from localStorage.
 * @returns Validated partial settings; unknown and legacy fields are dropped.
 */
export function readLiquidGlassSettings(value: unknown): Partial<LiquidGlassSettings> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  const record = value as Record<string, unknown>
  const patch: Partial<LiquidGlassSettings> = {}
  for (const [key, [min, max]] of Object.entries(NUMBER_RANGES) as [keyof typeof NUMBER_RANGES, readonly [number, number]][]) {
    const field = record[key]
    if (typeof field === 'number' && Number.isFinite(field)) {
      patch[key] = clampNumber(field, min, max)
    }
  }
  if (typeof record.enabled === 'boolean') patch.enabled = record.enabled
  if (record.background === 'gradient' || record.background === 'wallpaper') patch.background = record.background
  if (typeof record.wallpaper === 'string') patch.wallpaper = record.wallpaper
  return patch
}

/** Reactive settings state with its last accepted synchronization revision. */
export interface LiquidGlassRowState extends LiquidGlassSettings {
  revision: number
}

/** Settings payload synchronized into the store. */
export interface LiquidGlassSettingsPayload extends LiquidGlassSettings {}

type LiquidGlassRowActions = {
  sync: (draft: LiquidGlassRowState, next: LiquidGlassSettingsPayload, revision: number) => void
}

/**
 * Creates the reactive store backing the liquid-glass settings card.
 * @param initial Initial settings snapshot, defaulting to factory values.
 * @returns Store handle with monotonic revision synchronization.
 */
export function createLiquidGlassRowStore(
  initial: LiquidGlassSettings = LIQUID_GLASS_DEFAULTS,
): EngineStoreHandle<LiquidGlassRowState, LiquidGlassRowActions> {
  return defineStore({
    init: () => ({ ...initial, revision: -1 }),
    actions: {
      sync: (draft, next, revision) => {
        if (revision <= draft.revision) return
        Object.assign(draft, next)
        draft.revision = revision
      },
    },
  })
}
