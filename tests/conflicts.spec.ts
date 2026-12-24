import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { CONFLICT_TARGETS, COEXIST_TARGETS, detectConflicts, renderReport } from '../src/conflicts.js'

/**
 * A home with no profiles, so the on-disk source contributes nothing and the
 * tests describe only the tables they set up. Without this the suite would read
 * the developer's real `~/.dsh` and pass or fail depending on what they happen
 * to have installed — the first version did exactly that.
 */
const EMPTY_HOME = mkdtempSync(join(tmpdir(), 'dsh-beautify-nohome-'))
afterAll(() => { rmSync(EMPTY_HOME, { recursive: true, force: true }) })

/** Detect against the empty home unless a test needs the manifest source. */
function detect(ctx: unknown, home = EMPTY_HOME) {
  return detectConflicts(ctx, { home })
}

/** Host context stand-in: only the two tables the detector reads. */
function ctxWith(options: {
  installed?: { name: string, version?: string, scope?: 'installation' | 'profile' }[]
  mounted?: string[]
} = {}) {
  return {
    pluginPackages: {
      resolution: { entries: options.installed ?? [] },
    },
    loader: {
      entries: () => (options.mounted ?? []).map(id => ({ options: { id, name: id } })),
    },
  }
}

/** Build a throwaway home whose profile manifest declares `deps`. */
function homeWithProfile(deps: Record<string, string>, versions: Record<string, string> = {}) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-beautify-home-'))
  const profileDir = join(home, 'profiles', 'desktop')
  mkdirSync(profileDir, { recursive: true })
  writeFileSync(join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-desktop',
    private: true,
    dependencies: deps,
    dsh: { profile: { bundles: Object.keys(deps) } },
  }))
  for (const [name, version] of Object.entries(versions)) {
    const dir = join(profileDir, 'node_modules', name)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version }))
  }
  return home
}

describe('upstream collision detection', () => {
  it('reports nothing on a clean profile so the plugin behaves as before', () => {
    const result = detect(ctxWith())
    expect(result.conflicts).toEqual([])
    expect(result.coexisting).toEqual([])
    expect(result.delegated).toEqual({})
  })

  it('maps exactly one upstream package to exactly one feature', () => {
    // Regression guard for a real bug: `dsh-pet` and `dsh-whale-widget` were
    // once one row, so installing the pet switched off the balance widget too.
    // A group table would let that happen again without failing anything else.
    for (const target of CONFLICT_TARGETS) {
      expect(typeof target.package).toBe('string')
      expect(Object.hasOwn(target, 'packages')).toBe(false)
    }
    const names = CONFLICT_TARGETS.map(target => target.package)
    expect(new Set(names).size).toBe(names.length)
  })

  it('reports dsh-pet as a neighbour and stands nothing down', () => {
    const result = detect(ctxWith({ installed: [{ name: 'dsh-pet', version: '0.4.0', scope: 'profile' }] }))
    // A different creature, not a replacement for ours: no feature is disabled.
    expect(result.delegated).toEqual({})
    expect(result.conflicts).toEqual([])
    expect(result.coexisting).toEqual([{
      id: 'pet',
      label: 'dsh-pet 宠物',
      package: 'dsh-pet',
      version: '0.4.0',
      state: 'installed',
      scope: 'profile',
      note: '独立宠物插件，与本插件的余额挂件互不替代，同时启用',
    }])
  })

  it('stands the balance widget down when dsh-whale-widget is installed', () => {
    const result = detect(ctxWith({ installed: [{ name: 'dsh-whale-widget', version: '0.9.0', scope: 'profile' }] }))
    expect(result.delegated).toEqual({ wallet: 'dsh-whale-widget' })
    expect(result.conflicts).toEqual([{
      feature: 'wallet',
      label: '余额小鲸鱼挂件',
      package: 'dsh-whale-widget',
      version: '0.9.0',
      state: 'installed',
      scope: 'profile',
      standDown: 'host',
    }])
    // The pet was never installed here; a wallet hit must not invent one.
    expect(result.coexisting).toEqual([])
  })

  it('stands down only the hit block when both a neighbour and a collision exist', () => {
    const result = detect(ctxWith({
      installed: [{ name: 'dsh-whale-widget', version: '0.9.0' }],
      mounted: ['dsh-pet'],
    }))
    // One hit, one block: the wallet goes away, the pet is merely reported.
    expect(result.delegated).toEqual({ wallet: 'dsh-whale-widget' })
    expect(result.conflicts.map(row => row.feature)).toEqual(['wallet'])
    expect(result.coexisting.map(row => row.id)).toEqual(['pet'])
    expect(result.coexisting[0]?.state).toBe('running')
  })

  it('distinguishes a running plugin from an installed-but-disabled one', () => {
    const result = detect(ctxWith({ mounted: ['dsh-dream-skin'] }))
    expect(result.delegated).toEqual({ theme: 'dsh-dream-skin' })
    expect(result.conflicts[0]?.state).toBe('running')
    expect(result.conflicts[0]?.version).toBeUndefined()
  })

  it('covers every vendored upstream, not just the wallet', () => {
    const result = detect(ctxWith({
      installed: [
        { name: 'dsh-dream-skin', version: '11.7.0' },
        { name: '@smalltailqwq/dsh-client-ui-skin-maid-atelier', version: '0.1.10' },
        { name: 'dsh-liquid-glass-theme', version: '1.0.0' },
      ],
    }))
    expect(Object.keys(result.delegated).sort()).toEqual(['glass', 'maid', 'theme'])
    for (const row of result.conflicts) expect(row.standDown).toBe('client')
  })

  it('never treats this package as a collision with itself', () => {
    const own = [...CONFLICT_TARGETS, ...COEXIST_TARGETS].map(target => target.package)
    expect(own).not.toContain('@nlqh/dsh-beautify')
    const result = detect(ctxWith({ installed: [{ name: '@nlqh/dsh-beautify', version: '0.2.1' }] }))
    expect(result.conflicts).toEqual([])
    expect(result.coexisting).toEqual([])
  })

  it('reports the host version for the report header', () => {
    const result = detect(ctxWith({ installed: [{ name: '@deepseek-ai/dsh', version: '0.2.1-rc.3' }] }))
    expect(result.hostVersion).toBe('0.2.1-rc.3')
  })

  it('degrades to "no conflicts" instead of throwing when the host hides its tables', () => {
    const hostile = [
      {},
      { pluginPackages: undefined, loader: undefined },
      { pluginPackages: { get resolution(): never { throw new Error('no resolution') } } },
      { loader: { entries: () => { throw new Error('loader gone') } } },
      { pluginPackages: { resolution: { entries: [null, { name: '' }, { name: 42 }] } } },
    ]
    for (const ctx of hostile) {
      expect(() => detect(ctx)).not.toThrow()
      expect(detect(ctx).conflicts).toEqual([])
      expect(detect(ctx).coexisting).toEqual([])
    }
  })

  it('falls back to the profile manifest when the host exposes no package table', () => {
    // The composition that broke the first version: a host whose
    // `pluginPackages.resolution` is undefined but whose profile clearly has
    // dsh-whale-widget installed. Reporting "no conflicts" there would silently
    // keep a second balance widget on screen.
    const home = homeWithProfile({ 'dsh-whale-widget': '0.9.0' }, { 'dsh-whale-widget': '0.9.0' })
    try {
      const result = detect({}, home)
      expect(result.delegated).toEqual({ wallet: 'dsh-whale-widget' })
      expect(result.conflicts[0]?.version).toBe('0.9.0')
      expect(result.sources.declared).toBeGreaterThan(0)
      expect(result.sources.resolved).toBe(0)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('prefers the resolved version over the declared one', () => {
    const home = homeWithProfile({ 'dsh-whale-widget': '^0.8.0' }, { 'dsh-whale-widget': '0.9.0' })
    try {
      const result = detect(ctxWith({ installed: [{ name: 'dsh-whale-widget', version: '0.9.1' }] }), home)
      expect(result.conflicts[0]?.version).toBe('0.9.1')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('scopes profile manifest reads to the active profileDir when provided', () => {
    const home = mkdtempSync(join(tmpdir(), 'dsh-beautify-multiprofile-'))
    const desktopDir = join(home, 'profiles', 'desktop')
    const webDir = join(home, 'profiles', 'web')
    mkdirSync(desktopDir, { recursive: true })
    mkdirSync(webDir, { recursive: true })
    writeFileSync(join(desktopDir, 'package.json'), JSON.stringify({
      name: 'dsh-profile-desktop',
      private: true,
      dependencies: {},
    }))
    writeFileSync(join(webDir, 'package.json'), JSON.stringify({
      name: 'dsh-profile-web',
      private: true,
      dependencies: { 'dsh-whale-widget': '0.9.0' },
    }))
    try {
      const ctx = {
        pluginPackages: { resolution: { entries: [], profileDir: desktopDir } },
        loader: { entries: () => [] },
      }
      const result = detect(ctx, home)
      expect(result.conflicts).toEqual([])
      expect(result.delegated).toEqual({})
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})

describe('collision report text', () => {
  const now = new Date('2026-11-13T00:20:00Z')

  it('is empty when there is nothing to report', () => {
    expect(renderReport(detect(ctxWith()), { now })).toBe('')
  })

  it('renders a Markdown table the user can paste into a note', () => {
    const detection = detect(ctxWith({ installed: [{ name: 'dsh-whale-widget', version: '0.9.0', scope: 'profile' }] }))
    const text = renderReport(detection, { now, packageName: '@nlqh/dsh-beautify', packageVersion: '0.2.1' })
    expect(text).toContain('# dsh-beautify 冲突报告')
    expect(text).toContain('2026-11-13 00:20:00Z')
    expect(text).toContain('@nlqh/dsh-beautify 0.2.1')
    expect(text).toContain('| 余额小鲸鱼挂件 | `dsh-whale-widget` | 0.9.0 | 已安装未启用 | 当前 profile | 本插件不挂载该功能 |')
    // Nothing coexists in this scenario, so the section stays out of the text.
    expect(text).not.toContain('同时启用（非冲突）')
  })

  it('explains two creatures without claiming anything was disabled', () => {
    const detection = detect(ctxWith({ mounted: ['dsh-pet'] }))
    const text = renderReport(detection, { now })
    expect(text).toContain('## 同时启用（非冲突）')
    expect(text).toContain('| dsh-pet 宠物 | `dsh-pet` @ 未知 | 已启用 | 独立宠物插件')
    // The delegation table must not appear when no feature stood down.
    expect(text).not.toContain('## 已让位')
  })

  it('marks client-side delegations differently from host-side ones', () => {
    const detection = detect(ctxWith({ mounted: ['dsh-dream-skin'] }))
    const text = renderReport(detection, { now })
    expect(text).toContain('| Dream Skin 主题 | `dsh-dream-skin` | 未知 | 已启用 | 宿主安装 | 本插件不注入该层 |')
  })
})
