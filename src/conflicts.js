/**
 * Upstream-collision detection and graceful stand-down.
 *
 * This package vendors artwork and behaviour that several plugins now publish
 * on their own (see NOTICE). When a user installs one of those plugins
 * themselves, both copies mount: two pets on screen, two skins fighting over
 * the same CSS custom properties, two settings rows for one decision.
 *
 * The rule here is *stand down, never block*. Every failure path — an
 * unavailable service, a loader that moved, a package table that cannot be
 * read — degrades to "no conflicts detected" and the plugin keeps working
 * exactly as it did before. Nothing in this module may throw: the host is
 * booting, and a collision report is not worth a failed start.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * One upstream implementation this package can defer to — **one package per
 * entry, never a group**.
 *
 * Collapsing two names into one row was a real bug: `dsh-pet` and
 * `dsh-whale-widget` are unrelated plugins (a pet, and a balance widget this
 * package actually vendors). Treating them as one "pet" feature meant a user
 * who installed `dsh-pet` lost the balance widget too — one plugin hit, whole
 * block gone. Each row now maps exactly one upstream package to exactly one
 * capability, so standing down is as narrow as the thing that was found.
 */
export const CONFLICT_TARGETS = [
  {
    feature: 'wallet',
    label: '余额小鲸鱼挂件',
    package: 'dsh-whale-widget',
    /** Host half: skip mounting the widget routes and its page script. */
    standDown: 'host',
  },
  {
    feature: 'theme',
    label: 'Dream Skin 主题',
    package: 'dsh-dream-skin',
    /** Client half: skip painting the token overrides. */
    standDown: 'client',
  },
  {
    feature: 'maid',
    label: '深海女仆工坊',
    package: '@smalltailqwq/dsh-client-ui-skin-maid-atelier',
    standDown: 'client',
  },
  {
    feature: 'glass',
    label: '液态玻璃',
    package: 'dsh-liquid-glass-theme',
    standDown: 'client',
  },
]

/**
 * Plugins that are neighbours rather than collisions.
 *
 * `dsh-pet` draws its own creature from its own art pipeline; it is not this
 * package's vendored source and it does not replace anything here, so there is
 * nothing to stand down. It is still worth naming in the report: a user who
 * sees two creatures on screen should be told why, instead of guessing which
 * plugin to remove.
 */
export const COEXIST_TARGETS = [
  {
    id: 'pet',
    label: 'dsh-pet 宠物',
    package: 'dsh-pet',
    note: '独立宠物插件，与本插件的余额挂件互不替代，同时启用',
  },
]

/**
 * Packages resolved for this profile, keyed by name.
 *
 * `pluginPackages.resolution.entries` is the host's own view: it carries the
 * version and whether the package came from the installation or the profile.
 * A package listed here is *installed*; it may or may not be enabled.
 * @param ctx - host context.
 * @returns metadata per installed package name (empty when unavailable).
 */
function installedPackages(ctx) {
  const out = new Map()
  try {
    const entries = ctx?.pluginPackages?.resolution?.entries
    if (!Array.isArray(entries)) return out
    for (const entry of entries) {
      const name = entry?.name
      if (typeof name !== 'string' || name === '') continue
      out.set(name, {
        version: typeof entry.version === 'string' ? entry.version : undefined,
        scope: entry.scope === 'profile' ? 'profile' : 'installation',
      })
    }
  } catch {
    // A loader without runtime resolution simply reports nothing.
  }
  return out
}

/**
 * Entry ids and names the Loader actually has mounted.
 *
 * Installed-but-disabled is a different state from running, and the report is
 * worth distinguishing: "installed and running" explains a visible double pet,
 * while "installed but disabled" means the user is mid-experiment.
 * @param ctx - host context.
 * @returns mounted ids/names (empty when the loader is unavailable).
 */
function mountedIds(ctx) {
  const out = new Set()
  try {
    const entries = ctx?.loader?.entries?.()
    if (entries === undefined || entries === null) return out
    for (const entry of entries) {
      const id = entry?.options?.id
      const name = entry?.options?.name
      if (typeof id === 'string') out.add(id)
      if (typeof name === 'string') out.add(name)
    }
  } catch {
    // Treat an unreadable loader as "nothing mounted"; conservative and silent.
  }
  return out
}

/**
 * DSH home this process is serving.
 * @returns `DSH_HOME` when set, else `~/.dsh`.
 */
export function defaultHome() {
  return process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.dsh')
}

/**
 * Active profile directory exposed by runtime resolution when available.
 * @param ctx - host context.
 * @returns absolute profile directory, or undefined when unavailable.
 */
function activeProfileDir(ctx) {
  try {
    const profileDir = ctx?.pluginPackages?.resolution?.profileDir
    return typeof profileDir === 'string' && profileDir !== '' ? profileDir : undefined
  } catch {
    return undefined
  }
}

/**
 * Packages the profile declares, read straight from disk.
 *
 * This is the "what did the user actually install" record, and it is the one
 * source that does not depend on a service being ready or on the Loader
 * exposing its table. `pluginPackages` is authoritative when present, but it
 * resolves to nothing in some compositions, and a collision check that only
 * works in one composition is worse than useless — it reports "no conflicts"
 * with the same confidence as a real clean bill.
 * @param home - DSH home to inspect.
 * @param profileDir - Active profile directory; when omitted, scans every
 *   subdirectory under `<home>/profiles`.
 * @returns package name → { version, scope }, empty when the home is unreadable.
 */
function profilePackages(home, profileDir) {
  const out = new Map()
  try {
    let dirs
    if (profileDir !== undefined) {
      dirs = [profileDir]
    } else {
      const profilesDir = join(home, 'profiles')
      let profileNames
      try {
        profileNames = readdirSync(profilesDir)
      } catch {
        return out
      }
      dirs = profileNames.map(profile => join(profilesDir, profile))
    }
    for (const dir of dirs) {
      let manifest
      try {
        manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
      } catch {
        continue
      }
      const names = [
        ...Object.keys(manifest?.dependencies ?? {}),
        ...(Array.isArray(manifest?.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : []),
      ]
      for (const name of names) {
        if (typeof name !== 'string' || out.has(name)) continue
        // The declared range is not the installed version; read the real one
        // when the package is physically there.
        let version
        try {
          version = JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8')).version
        } catch {
          version = undefined
        }
        out.set(name, { version: typeof version === 'string' ? version : undefined, scope: 'profile' })
      }
    }
  } catch {
    // Any surprise here means "cannot tell"; the caller reports no conflicts.
  }
  return out
}

/** This package's own names, so it can never collide with itself. */
const SELF = new Set(['@nlqh/dsh-beautify', 'dsh-beautify'])

/**
 * Detect collisions with independently installed implementations.
 * @param ctx - host context.
 * @param options.home - DSH home to read the profile manifests from; defaults
 *   to `DSH_HOME`. Injected rather than read from the environment inside, so a
 *   test (or a second profile) can point it somewhere deterministic.
 * @returns Conflicts found, neighbouring plugins that merely coexist, the
 *   features that must stand down, host facts for the report, and how many
 *   packages each source contributed (so an empty result can be told apart
 *   from a blind one). Never throws.
 */
export function detectConflicts(ctx, options = {}) {
  const conflicts = []
  const delegated = {}
  const resolved = installedPackages(ctx)
  const mounted = mountedIds(ctx)
  const home = options.home ?? defaultHome()
  const profileDir = options.profileDir
    ?? (typeof options.profile === 'string' && options.profile !== '' ? join(home, 'profiles', options.profile) : activeProfileDir(ctx))
  const declared = profilePackages(home, profileDir)

  // Union, most specific source first: runtime resolution carries the resolved
  // version, the profile manifest carries packages the resolver never saw.
  const installed = new Map()
  for (const [name, meta] of declared) installed.set(name, meta)
  for (const [name, meta] of resolved) installed.set(name, { ...installed.get(name), ...meta })

  for (const target of CONFLICT_TARGETS) {
    const pkg = target.package
    if (SELF.has(pkg)) continue
    const meta = installed.get(pkg)
    const isMounted = mounted.has(pkg)
    // Absent from both the package tables and the loader: nothing to stand
    // down for *this* feature, and the other rows are unaffected.
    if (meta === undefined && !isMounted) continue
    conflicts.push({
      feature: target.feature,
      label: target.label,
      package: pkg,
      version: meta?.version,
      // "Running" is what the user sees; "installed" is a leftover they may
      // have forgotten. Both stand down — a disabled plugin can be enabled
      // between two sessions and we would otherwise double-mount on that boot.
      state: isMounted ? 'running' : 'installed',
      scope: meta?.scope,
      standDown: target.standDown,
    })
    delegated[target.feature] = pkg
  }

  // Neighbours, not collisions: reported so two creatures on screen are
  // explained, but never added to `delegated` — standing down for something
  // that does not replace us would be exactly the over-reach this table exists
  // to prevent.
  const coexisting = []
  for (const target of COEXIST_TARGETS) {
    const pkg = target.package
    if (SELF.has(pkg)) continue
    const meta = installed.get(pkg)
    const isMounted = mounted.has(pkg)
    if (meta === undefined && !isMounted) continue
    coexisting.push({
      id: target.id,
      label: target.label,
      package: pkg,
      version: meta?.version,
      state: isMounted ? 'running' : 'installed',
      scope: meta?.scope,
      note: target.note,
    })
  }

  return {
    conflicts,
    coexisting,
    delegated,
    hostVersion: installed.get('@deepseek-ai/dsh')?.version,
    sources: { declared: declared.size, resolved: resolved.size, mounted: mounted.size },
  }
}

/**
 * Render the collision report as Markdown.
 *
 * Markdown is the one format that survives a paste anywhere: the settings card
 * shows the same text it copies, and the user can drop it into a note as-is.
 * @param detection - value returned by {@link detectConflicts}.
 * @param options - package identity and clock, injected so the text is testable.
 * @returns Markdown report; empty string when there is nothing to report.
 */
export function renderReport(detection, options = {}) {
  const rows = Array.isArray(detection?.conflicts) ? detection.conflicts : []
  const neighbours = Array.isArray(detection?.coexisting) ? detection.coexisting : []
  // A neighbour alone is still worth a report: two creatures on screen with no
  // explanation is the question this document answers.
  if (rows.length === 0 && neighbours.length === 0) return ''
  const name = options.packageName ?? '@nlqh/dsh-beautify'
  const version = options.packageVersion ?? '?'
  const now = options.now instanceof Date ? options.now : new Date()
  const stamp = `${now.toISOString().slice(0, 19).replace('T', ' ')}Z`
  const lines = [
    '# dsh-beautify 冲突报告',
    '',
    `- 生成时间：${stamp}`,
    `- 宿主版本：${detection?.hostVersion ?? '未知'}`,
    `- 本插件：${name} ${version}`,
  ]
  if (rows.length > 0) {
    lines.push(
      '',
      '## 已让位',
      '',
      '| 功能 | 上游包 | 版本 | 状态 | 来源 | 处置 |',
      '| --- | --- | --- | --- | --- | --- |',
    )
    for (const row of rows) {
      const state = row.state === 'running' ? '已启用' : '已安装未启用'
      const scope = row.scope === 'profile' ? '当前 profile' : '宿主安装'
      const action = row.standDown === 'host' ? '本插件不挂载该功能' : '本插件不注入该层'
      lines.push(`| ${row.label} | \`${row.package}\` | ${row.version ?? '未知'} | ${state} | ${scope} | ${action} |`)
    }
  }
  if (neighbours.length > 0) {
    lines.push(
      '',
      '## 同时启用（非冲突）',
      '',
      '| 插件 | 版本 | 状态 | 说明 |',
      '| --- | --- | --- | --- |',
    )
    for (const row of neighbours) {
      const state = row.state === 'running' ? '已启用' : '已安装未启用'
      lines.push(`| ${row.label} | \`${row.package}\` @ ${row.version ?? '未知'} | ${state} | ${row.note ?? ''} |`)
    }
  }
  lines.push(
    '',
    '## 说明',
    '',
    '检测到同一功能已由其它插件提供时，本插件**只停用对应的那一块**，避免重复挂载与样式互相覆盖。',
    '其余功能不受影响；移除上表中的上游插件后，本插件会在下次启动时恢复。',
    '"同时启用"一栏里的插件与本插件互不替代，两者都会正常运行。',
  )
  return lines.join('\n')
}
