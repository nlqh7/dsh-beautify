/**
 * Host registration for the Dream Skin theme layer: no-op for appearance
 * (browser localStorage), plus the vendored Wallpaper Engine bridge (inventory
 * enumeration + HTTP media routes) and the vendored DeepSeek balance whale
 * widget (pet + balance) when the webserver is composed.
 *
 * Every sub-feature is fault-isolated: a missing optional service or a failed
 * mount degrades to a warning instead of taking the whole plugin (and the dsh
 * boot) down. The per-feature status is exposed over
 * `GET /dsh-beautify/status.json` so the settings surface can show a visible
 * notice instead of leaving the user guessing why a feature is missing.
 */
import { readFileSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import { registerWallpaperEngine } from './wallpaper-engine.js'
import { apply as applyWhaleWidget } from './whale-widget.js'
import { registerAssetRoutes } from './beautify-assets.js'
import { detectConflicts, renderReport } from './conflicts.js'

export const name = 'dsh-beautify'

/**
 * Web-only bridge: the webserver serves the WE routes + whale widget + the
 * status endpoint; the credentials service feeds the whale's balance fetch. On
 * profiles without a credentials provider the loader skips this plugin with a
 * warning (never crashes the boot), per the loader's partial-failure tolerance.
 */
export const inject = ['webServer', 'credentials']

/** Per-feature health, surfaced to the settings UI via /dsh-beautify/status.json. */
export interface BeautifyFeatureStatus {
  ok: boolean
  reason?: string
  /** Feature is intentionally not mounted because an upstream plugin owns it. */
  delegatedTo?: string
}

/** Cross-plugin collision, as reported to the settings surface and copied by the user. */
export interface BeautifyConflict {
  feature: string
  label: string
  package: string
  version?: string
  state: 'running' | 'installed'
  scope?: 'installation' | 'profile'
  standDown: 'host' | 'client'
}

/** Neighbouring plugin that runs alongside this one; reported, never replaced. */
export interface BeautifyCoexist {
  id: string
  label: string
  package: string
  version?: string
  state: 'running' | 'installed'
  scope?: 'installation' | 'profile'
  note?: string
}

/** Package identity for the report header; falls back when the manifest is unreadable. */
function ownIdentity(): { packageName: string; packageVersion: string } {
  try {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      name?: unknown
      version?: unknown
    }
    return {
      packageName: typeof manifest.name === 'string' ? manifest.name : '@nlqh/dsh-beautify',
      packageVersion: typeof manifest.version === 'string' ? manifest.version : '?',
    }
  } catch {
    return { packageName: '@nlqh/dsh-beautify', packageVersion: '?' }
  }
}

/**
 * Mount the wallpaper-engine bridge and the balance whale widget; appearance
 * state itself persists via browser localStorage on the Client half. Each
 * mount is guarded so a failure in one surface never crashes the plugin or
 * the boot, and the failure is recorded for the settings surface to display.
 * @param ctx - Host context carrying the webserver.
 */
export function apply(ctx: Context): void {
  const status: Record<string, unknown> = {}

  // Collision detection runs first and cannot throw: the whole point is that a
  // user who already installed an upstream plugin still gets a working host,
  // just without our duplicate of that one feature.
  const detection = detectConflicts(ctx) as {
    conflicts: BeautifyConflict[]
    coexisting: BeautifyCoexist[]
    delegated: Record<string, string | undefined>
    hostVersion?: string
    sources: { declared: number; resolved: number; mounted: number }
  }
  const delegated = detection.delegated
  let report = ''
  try {
    report = renderReport(detection, ownIdentity())
  } catch {
    report = ''
  }
  // Kept in a nested `diagnostics` object rather than beside the per-feature
  // records: every top-level key in this payload reads as a feature status, and
  // a list of conflicts would have shown up as a "failed feature" in settings.
  status.diagnostics = {
    conflicts: detection.conflicts,
    // Neighbours are published separately from `delegated` on purpose: the
    // client reads `delegated` as "do not paint this feature", so a coexist
    // entry leaking into it would blank out a feature that has a live owner.
    coexisting: detection.coexisting,
    delegated,
    hostVersion: detection.hostVersion ?? null,
    // Per-source counts: an empty `conflicts` with every source at 0 means the
    // host could not see the package tables at all, not that the profile is clean.
    sources: detection.sources,
    report,
  }

  // Artwork route first: the client bundle references these URLs for cursor
  // bitmaps (and, as the base paths move out, wallpapers). Without it the art
  // silently degrades to the platform default instead of failing loudly.
  try {
    const webServer = (ctx as { webServer?: { register?: (route: unknown) => unknown } }).webServer
    if (webServer?.register !== undefined) {
      const disposeAssets = registerAssetRoutes(webServer) as () => void
      ctx.effect(() => disposeAssets)
      status.assets = { ok: true }
    } else {
      status.assets = { ok: false, reason: '未检测到 webServer' }
    }
  } catch (err) {
    status.assets = { ok: false, reason: err instanceof Error ? err.message : String(err) }
    console.warn('[dsh-beautify] 素材路由注册失败，光标/壁纸素材将不可用:', err)
  }

  try {
    const disposeWallpaper = registerWallpaperEngine(ctx)
    // Registrations are effects: the route disposer must unwind with the fiber,
    // or a plugin reload hits a duplicate-route error and the feature stays
    // broken until the process restarts.
    ctx.effect(() => disposeWallpaper)
    status.wallpaper = { ok: true }
  } catch (err) {
    status.wallpaper = { ok: false, reason: err instanceof Error ? err.message : String(err) }
    console.warn('[dsh-beautify] 壁纸引擎加载失败，已跳过（其余功能不受影响）:', err)
  }

  const walletOwner = delegated.wallet
  if (walletOwner !== undefined) {
    // Stand down — and only this block. The user already runs a balance-widget
    // plugin, so mounting ours would put a second creature on screen and
    // register a second set of routes for the same job. Everything else
    // (skin, cursor, wallpaper, settings) still mounts: a hit on one upstream
    // plugin must never take the whole plugin off the page.
    status.whale = { ok: true, delegatedTo: walletOwner }
    console.info(`[dsh-beautify] 检测到 ${walletOwner}，余额小鲸鱼让位（其余功能不受影响）。`)
  } else {
    try {
      const credentials = (ctx as { credentials?: unknown }).credentials
      if (credentials !== undefined && typeof (credentials as { resolve?: unknown }).resolve === 'function') {
        applyWhaleWidget(ctx)
        status.whale = { ok: true }
      } else {
        status.whale = { ok: false, reason: '未检测到凭据服务' }
        console.warn('[dsh-beautify] 未检测到凭据服务，余额小鲸鱼已跳过；皮肤/光标/设置优化不受影响。')
      }
    } catch (err) {
      status.whale = { ok: false, reason: err instanceof Error ? err.message : String(err) }
      console.warn('[dsh-beautify] 余额小鲸鱼加载失败，已跳过（其余功能不受影响）:', err)
    }
  }

  // Expose the health so the settings surface can show a visible notice.
  try {
    const webServer = (ctx as { webServer?: { register?: (route: unknown) => unknown } }).webServer
    if (webServer?.register !== undefined) {
      const disposeStatus = webServer.register({
        kind: 'exact',
        path: '/dsh-beautify/status.json',
        handler: (_req: unknown, res: {
          writeHead: (code: number, headers: Record<string, string>) => void
          end: (body: string) => void
        }) => {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify(status))
        },
      })
      ctx.effect(() => disposeStatus as () => void)
    }
  } catch (err) {
    console.warn('[dsh-beautify] 状态接口注册失败:', err)
  }
}
