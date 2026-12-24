// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInThisContext } from 'node:vm'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ACTIVE_PROVIDER_EVENT,
  ACTIVE_PROVIDER_READY_EVENT,
  type ModelProviderSessionSummary,
  type ModelProviderWatcherContext,
  type OptionalModelDirectories,
  initModelProviderWatcher,
} from '../src/client/model-provider-watcher.ts'

const SCRIPT_PATH = resolve(import.meta.dirname, '../assets/whale-widget-local.js')
const SCRIPT_SOURCE = readFileSync(SCRIPT_PATH, 'utf8')

interface TrackedTargetListener {
  readonly remove: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => void
  readonly type: string
  readonly listener: EventListenerOrEventListenerObject
  readonly options?: boolean | AddEventListenerOptions
}

interface MountOptions {
  readonly summary?: Record<string, unknown> | null
  readonly summaryOk?: boolean
  readonly usageToday?: Record<string, unknown> | null
  readonly usageOk?: boolean
  readonly apiModels?: Record<string, unknown> | null
  readonly apiModelsOk?: boolean
  readonly legacyBubble?: boolean
}

interface AliyunBubbleHarness {
  readonly emitActiveProvider: (provider: string | null) => void
  readonly textBox: () => HTMLDivElement
  readonly bubbleBox: () => HTMLDivElement
  readonly renderDeepSeekStep0: () => void
  readonly renderRandomStep1: () => void
  readonly aliRows: () => HTMLDivElement[]
  readonly visibleNativeTexts: () => string[]
  readonly unmount: () => void
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 16; i++) {
    await Promise.resolve()
  }
}

function clearWhaleCompatFlag(): void {
  const compatWindow = window as Window & { __dshBeautifyWhaleCompat?: boolean }
  delete compatWindow.__dshBeautifyWhaleCompat
}

function buildDeepSeekRows(textBox: HTMLElement): void {
  textBox.innerHTML = ''
  const title = document.createElement('div')
  title.className = 'dshwv-trow'
  title.textContent = 'DeepSeek 余额'

  const amount = document.createElement('div')
  amount.className = 'dshwv-trow dshwv-rgb dshwv-rgb-indigo'
  amount.textContent = '¥ 9.00'

  const today = document.createElement('div')
  today.className = 'dshwv-trow'
  today.textContent = '今日已用 ¥ 0.00'

  const peak = document.createElement('div')
  peak.className = 'dshwv-trow dshwv-trowline'
  peak.textContent = '谷 60:48:24'

  textBox.append(title, amount, today, peak)
}

function buildLegacyBubble(textBox: HTMLElement): void {
  textBox.innerHTML = ''
  const label = document.createElement('div')
  label.className = 'dshwv-label'
  label.textContent = 'DeepSeek 余额'
  const amount = document.createElement('div')
  amount.className = 'dshwv-amount'
  amount.textContent = '¥ 9.00'
  const hint = document.createElement('div')
  hint.className = 'dshwv-hint'
  hint.textContent = '今日已用 ¥ 0.00'
  textBox.append(label, amount, hint)
}

async function mountAliyunBubble(opts: MountOptions = {}): Promise<AliyunBubbleHarness> {
  clearWhaleCompatFlag()

  const root = document.createElement('div')
  root.className = 'dshwv-root'
  const img = document.createElement('img')
  img.className = 'dshwv-img'
  img.src = '/dsh-whale/image.png'
  const pop = document.createElement('div')
  pop.className = 'dshwv-pop dshwv-pop-open'
  const tb = document.createElement('div')
  tb.className = 'dshwv-text'
  if (opts.legacyBubble) buildLegacyBubble(tb)
  else buildDeepSeekRows(tb)
  pop.appendChild(tb)
  root.append(img, pop)
  document.body.appendChild(root)

  const tracked: TrackedTargetListener[] = []
  const origWinAdd = window.addEventListener.bind(window)
  const origWinRemove = window.removeEventListener.bind(window)
  const origDocAdd = document.addEventListener.bind(document)
  const origDocRemove = document.removeEventListener.bind(document)

  vi.spyOn(window, 'addEventListener').mockImplementation((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    tracked.push({ remove: origWinRemove, type, listener, options })
    origWinAdd(type, listener, options)
  })
  vi.spyOn(document, 'addEventListener').mockImplementation((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    tracked.push({ remove: origDocRemove, type, listener, options })
    origDocAdd(type, listener, options)
  })

  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    if (input.includes('/token-plan-quota/summary')) {
      return { ok: opts.summaryOk ?? true, json: async () => opts.summary ?? null }
    }
    if (input.includes('/token-plan-quota/usage')) {
      return { ok: opts.usageOk ?? true, json: async () => opts.usageToday ?? null }
    }
    if (input.includes('/dsh-whale/api-models.json')) {
      return { ok: opts.apiModelsOk ?? true, json: async () => opts.apiModels ?? null }
    }
    return { ok: false, json: async () => null }
  }))

  runInThisContext(SCRIPT_SOURCE)
  await flushMicrotasks()

  return {
    emitActiveProvider(provider: string | null) {
      window.dispatchEvent(new CustomEvent(ACTIVE_PROVIDER_EVENT, { detail: { provider } }))
    },
    textBox() {
      return tb
    },
    bubbleBox() {
      return pop
    },
    renderDeepSeekStep0() {
      buildDeepSeekRows(tb)
    },
    renderRandomStep1() {
      tb.innerHTML = ''
      const row = document.createElement('div')
      row.className = 'dshwv-trow'
      row.textContent = '好模型...↓'
      tb.appendChild(row)
    },
    aliRows() {
      return Array.from(tb.querySelectorAll<HTMLDivElement>('[data-dshq-ali="1"]'))
    },
    visibleNativeTexts() {
      return Array.from(tb.children)
        .filter((el): el is HTMLElement => el instanceof HTMLElement && el.getAttribute('data-dshq-ali') !== '1')
        .filter(el => el.style.display !== 'none')
        .map(el => (el.textContent ?? '').trim())
    },
    unmount() {
      for (const item of tracked) {
        item.remove(item.type, item.listener, item.options)
      }
      vi.clearAllTimers()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
      for (const el of document.head.querySelectorAll('style')) el.remove()
      document.body.innerHTML = ''
      clearWhaleCompatFlag()
    },
  }
}

describe('Aliyun bubble integration in whale-widget-local', () => {
  let harness: AliyunBubbleHarness | undefined

  beforeEach(() => {
    vi.useFakeTimers()
    clearWhaleCompatFlag()
    localStorage.clear()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    harness?.unmount()
    harness = undefined
    for (const el of document.head.querySelectorAll('style')) el.remove()
    document.body.innerHTML = ''
    localStorage.clear()
    clearWhaleCompatFlag()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('never renders a floating .dshq-quota-chip capsule and shows default measured today usage on qwen-token-plan-cn without AK/SK error', async () => {
    harness = await mountAliyunBubble({
      summary: {
        credentials: { configured: false, missing: ['ALIBABA_CLOUD_ACCESS_KEY_ID', 'ALIBABA_CLOUD_ACCESS_KEY_SECRET'] },
        detection: { skipped: [{ preset: 'token-plan-console', route: 'qwen-token-plan-cn', reason: 'no-credential' }] },
        cards: [
          {
            id: 'deepseek-balance',
            label: 'DeepSeek 余额',
            metric: 'money',
            unit: 'CNY',
            remaining: 9,
            veracity: 'verified',
            bindProviders: ['deepseek', 'deepseek-official'],
          },
          {
            id: 'instance-usage',
            veracity: 'local',
            estimated: true,
            items: [{ provider: 'qwen-token-plan-cn', monthTokens: 556000000, monthCalls: 2372 }],
          },
        ],
        throughput: { byProvider: [{ provider: 'qwen-token-plan-cn', genTps: 42 }] },
      },
      usageToday: {
        enabled: true,
        models: [
          { provider: 'qwen-token-plan-cn', model: 'deepseek-v4.1-flash', totals: { tokens: 123000, input: 10000, cacheRead: 110000, output: 3000, cacheWrite: 0, calls: 18 } },
          { provider: 'deepseek-official', model: 'deepseek-v4', totals: { tokens: 999999, input: 0, cacheRead: 0, output: 0, cacheWrite: 0, calls: 9 } },
        ],
      },
    })
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()

    expect(document.querySelector('.dshq-quota-chip')).toBeNull()
    expect(harness.visibleNativeTexts()).toEqual([])
    const rows = harness.aliRows().map(el => el.textContent)
    expect(rows).toEqual(['阿里云千问', '12.3万', '今日 18 次 · tokens', '实测42 tok/s'])
    expect(harness.aliRows()[1]?.className).toContain('dshwv-rgb-indigo')
    expect(harness.aliRows()[3]?.firstElementChild?.className).toContain('dshwv-bgrgb-bamboo')
    expect(rows.join(' ')).not.toContain('未配置 AK/SK')
  })

  it('ignores explicit NoCredentials error cards on Aliyun default routes and falls back to today measured tokens', async () => {
    harness = await mountAliyunBubble({
      summary: {
        cards: [
          {
            id: 'account-balance',
            label: '阿里云余额',
            metric: 'money',
            error: '未配置 AK/SK',
            errorCode: 'NoCredentials',
            veracity: 'verified',
            bindProviders: [],
          },
        ],
      },
      usageToday: {
        enabled: true,
        models: [{ provider: 'dashscope', model: 'qwen3.8-max', totals: { tokens: 850, input: 600, output: 250, cacheRead: 0, cacheWrite: 0, calls: 2 } }],
      },
    })
    harness.emitActiveProvider('dashscope')
    await flushMicrotasks()

    const rows = harness.aliRows().map(el => el.textContent)
    expect(rows).toEqual(['阿里云百炼', '850', '今日 2 次 · tokens', '实测本机实测'])
    expect(rows.join(' ')).not.toContain('未配置')
  })

  it('renders official token-plan-console percentage, reset text, ratio-only mode, and low-quota styling', async () => {
    const resetAt = Date.now() + 3 * 24 * 3600 * 1000 + 3600 * 1000
    harness = await mountAliyunBubble({
      summary: {
        cards: [
          {
            id: 'token-plan-console',
            label: 'Token Plan 余量',
            metric: 'credits',
            remaining: 8200,
            total: 10000,
            remainingPercent: 82,
            resetAt,
            sourceNote: '百炼控制台',
            veracity: 'verified',
            bindProviders: ['qwen-token-plan-cn'],
          },
        ],
      },
      usageToday: {
        enabled: true,
        models: [{ provider: 'qwen-token-plan-cn', model: 'qwen', totals: { tokens: 245000, input: 10000, output: 5000, cacheRead: 230000, cacheWrite: 0, calls: 6 } }],
      },
    })
    harness.emitActiveProvider('bailian/Qwen-Token-Plan-CN')
    await flushMicrotasks()

    expect(harness.aliRows().map(el => el.textContent)).toEqual([
      '千问 Token Plan',
      '82%',
      '今日 24.5万 tok',
      '官方3天后重置',
    ])
    expect(harness.bubbleBox().getAttribute('title')).toContain('百炼控制台')
    harness.unmount()

    harness = await mountAliyunBubble({
      summary: {
        cards: [
          {
            id: 'token-plan-console',
            label: 'Token Plan 余量',
            metric: 'credits',
            extra: { usedPercent: 85, denominatorFailed: true },
            veracity: 'verified',
            bindProviders: ['qwen-token-plan-cn'],
          },
        ],
      },
      usageToday: { enabled: true, models: [] },
    })
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()

    const ali = harness.aliRows()
    expect(ali.map(el => el.textContent)).toEqual([
      '千问 Token Plan',
      '15%',
      '今日 0 tok',
      '官方已用 85%',
    ])
    expect(ali[1]?.className).toContain('dshwv-rgb-amber')
    expect(ali[3]?.firstElementChild?.className).toContain('dshwv-bgrgb-rouge')
  })

  it('renders official Aliyun account-balance with resource-package status and USD formatting', async () => {
    harness = await mountAliyunBubble({
      summary: {
        cards: [
          {
            id: 'account-balance',
            label: '阿里云余额',
            metric: 'money',
            unit: 'CNY',
            remaining: 128.5,
            extra: { cash: 100, credit: 28.5 },
            sourceNote: 'BSS QueryAccountBalance',
            veracity: 'verified',
            bindProviders: [],
          },
          {
            id: 'fr-instances',
            label: '资源包余量',
            metric: 'credits',
            remainingPercent: 64,
            veracity: 'verified',
            bindProviders: [],
          },
        ],
      },
      usageToday: {
        enabled: true,
        models: [{ provider: 'dashscope', model: 'qwen', totals: { tokens: 50000, input: 40000, output: 10000, cacheRead: 0, cacheWrite: 0, calls: 4 } }],
      },
    })
    harness.emitActiveProvider('dashscope')
    await flushMicrotasks()

    expect(harness.aliRows().map(el => el.textContent)).toEqual([
      '阿里云余额',
      '¥ 128.50',
      '今日 5万 tok',
      '官方资源包 64%',
    ])
    expect(harness.bubbleBox().getAttribute('title')).toContain('现金 ¥100.00')
    harness.unmount()

    harness = await mountAliyunBubble({
      summary: {
        cards: [
          {
            id: 'account-balance',
            label: '阿里云余额',
            metric: 'money',
            unit: 'USD',
            remaining: 12,
            veracity: 'verified',
            bindProviders: [],
          },
        ],
      },
      usageToday: { enabled: true, models: [] },
    })
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()

    expect(harness.aliRows().map(el => el.textContent)).toEqual([
      '阿里云余额',
      '$ 12.00',
      '今日 0 tok',
      '官方费用中心',
    ])
  })

  it('surfaces configured credential failures in the status pill while keeping today measured tokens visible', async () => {
    const cases = [
      { id: 'token-plan-console', errorCode: 'BailianGateway.Login.NotLogined', bindProviders: ['qwen-token-plan-cn'], expectedStatus: 'Cookie 已失效' },
      { id: 'token-plan-console', errorCode: 'MissingSecToken', bindProviders: ['qwen-token-plan-cn'], expectedStatus: '缺少 sec_token' },
      { id: 'account-balance', errorCode: 'InvalidAccessKeyId', bindProviders: [], expectedStatus: 'AK/SK 无效' },
      { id: 'account-balance', errorCode: 'NotAuthorized', bindProviders: [], expectedStatus: 'RAM 无权限' },
    ]
    for (const c of cases) {
      harness = await mountAliyunBubble({
        summary: {
          cards: [
            {
              id: c.id,
              label: c.id,
              metric: 'credits',
              error: `err:${c.errorCode}`,
              errorCode: c.errorCode,
              hint: '请重新检查凭据配置',
              veracity: 'verified',
              bindProviders: c.bindProviders,
            },
          ],
        },
        usageToday: {
          enabled: true,
          models: [{ provider: 'qwen-token-plan-cn', model: 'qwen', totals: { tokens: 15000, input: 10000, output: 5000, cacheRead: 0, cacheWrite: 0, calls: 3 } }],
        },
      })
      harness.emitActiveProvider('qwen-token-plan-cn')
      await flushMicrotasks()

      const ali = harness.aliRows()
      expect(ali.map(el => el.textContent)).toEqual([
        '阿里云千问',
        '1.5万',
        '今日 3 次 · tokens',
        `异常${c.expectedStatus}`,
      ])
      expect(ali[3]?.firstElementChild?.className).toContain('dshwv-bgrgb-rouge')
      expect(harness.bubbleBox().getAttribute('title')).toContain('请重新检查凭据配置')
      harness.unmount()
      harness = undefined
    }
  })

  it('falls back to /dsh-whale/api-models.json when dsh-token-plan-quota routes are unavailable', async () => {
    harness = await mountAliyunBubble({
      summaryOk: false,
      usageOk: false,
      apiModels: {
        ok: true,
        models: [{ id: 'custom-qwen', name: '阿里云百炼（通义千问）', provider: 'dashscope', currency: 'CNY', balance: null, todayUsage: 1.45, todayUsageCurrency: 'CNY', builtin: false }],
      },
    })
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()

    expect(harness.aliRows().map(el => el.textContent)).toEqual([
      '阿里云千问',
      '—',
      '今日已用 ¥ 1.45',
      '实测本机实测',
    ])
  })

  it('switches cleanly between Aliyun and DeepSeek, leaves Step 1 random lines untouched, and handles legacy bubble DOM', async () => {
    harness = await mountAliyunBubble({
      usageToday: {
        enabled: true,
        models: [{ provider: 'qwen-token-plan-cn', model: 'deepseek-v4.1-flash', totals: { tokens: 20000, input: 15000, output: 5000, cacheRead: 0, cacheWrite: 0, calls: 2 } }],
      },
    })
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()
    expect(harness.aliRows()[0]?.textContent).toBe('阿里云千问')

    // Switch back to DeepSeek -> restores hidden native rows & removes ali rows
    harness.emitActiveProvider('deepseek-official')
    await flushMicrotasks()
    expect(harness.aliRows()).toEqual([])
    expect(harness.visibleNativeTexts()).toEqual(['DeepSeek 余额', '¥ 9.00', '今日已用 ¥ 0.00', '谷 60:48:24'])
    expect(harness.bubbleBox().hasAttribute('title')).toBe(false)

    // Switch back to Aliyun, then open Step 1 random line -> leaves random line alone
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()
    harness.renderRandomStep1()
    await flushMicrotasks()
    expect(harness.aliRows()).toEqual([])
    expect(harness.visibleNativeTexts()).toEqual(['好模型...↓'])

    // Click pet back to Step 0 -> MutationObserver automatically renders Aliyun again
    harness.renderDeepSeekStep0()
    await flushMicrotasks()
    expect(harness.aliRows()[0]?.textContent).toBe('阿里云千问')
    harness.unmount()

    // Legacy .dshwv-label / .dshwv-amount / .dshwv-hint DOM path
    harness = await mountAliyunBubble({
      legacyBubble: true,
      usageToday: {
        enabled: true,
        models: [{ provider: 'qwen-token-plan-cn', model: 'qwen', totals: { tokens: 30000, input: 20000, output: 10000, cacheRead: 0, cacheWrite: 0, calls: 5 } }],
      },
    })
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()
    expect(harness.aliRows()[1]?.textContent).toBe('3万')
    harness.emitActiveProvider('deepseek')
    await flushMicrotasks()
    expect(harness.visibleNativeTexts()).toEqual(['DeepSeek 余额', '¥ 9.00', '今日已用 ¥ 0.00'])

    // Switch back to Aliyun, then open a Step-1 GIF scene (sibling .dshwv-gif under .dshwv-pop)
    harness.emitActiveProvider('qwen-token-plan-cn')
    await flushMicrotasks()
    expect(harness.aliRows()[0]?.textContent).toBe('阿里云千问')
    const gifEl = document.createElement('img')
    gifEl.className = 'dshwv-gif'
    gifEl.style.display = 'block'
    harness.bubbleBox().insertBefore(gifEl, harness.textBox())
    const labelEl = harness.textBox().querySelector<HTMLElement>('.dshwv-label')
    if (labelEl) labelEl.style.display = 'none'
    await flushMicrotasks()
    expect(harness.aliRows()).toEqual([])
    expect(harness.textBox().querySelectorAll('[data-dshq-hidden="1"]').length).toBe(0)
  })
})

describe('initModelProviderWatcher', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('tracks projectionValues, late modelDirectories mount, store pending/current updates, and active-provider-ready replay', () => {
    let listState: Record<string, ModelProviderSessionSummary> = {
      s1: {
        id: 's1',
        retainedBy: { mainView: 1 },
        projectionValues: { modelSelection: { lastUsed: { provider: 'deepseek', model: 'v4' }, next: null } },
      },
    }
    const listListeners = new Set<() => void>()
    const dirListeners = new Set<() => void>()
    const serviceListeners = new Set<() => void>()
    let dirSnapshot: { pending: { provider: string } | null; current: { provider: string } | null } = {
      pending: null,
      current: { provider: 'qwen-token-plan-cn' },
    }

    const fakeCtx: ModelProviderWatcherContext & { modelDirectories?: OptionalModelDirectories } = {
      sessions: {
        list: {
          getSnapshot: () => ({ byId: listState }),
          subscribe: (fn: () => void) => {
            listListeners.add(fn)
            return () => { listListeners.delete(fn) }
          },
        },
      },
      on: (_event: 'internal/service', fn: () => void) => {
        serviceListeners.add(fn)
        return () => { serviceListeners.delete(fn) }
      },
    }

    const received: Array<string | null> = []
    const onProvider = (event: Event): void => {
      const ce = event as CustomEvent<{ provider: string | null }>
      received.push(ce.detail.provider)
    }
    window.addEventListener(ACTIVE_PROVIDER_EVENT, onProvider)

    const dispose = initModelProviderWatcher(fakeCtx)
    expect(received).toEqual(['deepseek'])

    const s1Directory = {
      store: {
        getSnapshot: () => dirSnapshot,
        subscribe: (fn: () => void) => {
          dirListeners.add(fn)
          return () => { dirListeners.delete(fn) }
        },
      },
    }
    fakeCtx.modelDirectories = {
      directoryFor: (sessionId: string) => (sessionId === 's1' ? s1Directory : undefined),
    }
    for (const fn of [...serviceListeners]) fn()
    expect(received).toEqual(['deepseek', 'qwen-token-plan-cn'])

    dirSnapshot = { pending: { provider: 'deepseek-account' }, current: { provider: 'qwen-token-plan-cn' } }
    for (const fn of [...dirListeners]) fn()
    expect(received).toEqual(['deepseek', 'qwen-token-plan-cn', 'deepseek-account'])

    window.dispatchEvent(new CustomEvent(ACTIVE_PROVIDER_READY_EVENT))
    expect(received).toEqual(['deepseek', 'qwen-token-plan-cn', 'deepseek-account', 'deepseek-account'])

    listState = {
      s2: {
        id: 's2',
        retainedBy: { mainView: 1 },
        projectionValues: { modelSelection: { lastUsed: null, next: { provider: 'deepseek', model: 'v4' } } },
      },
    }
    for (const fn of [...listListeners]) fn()
    expect(received.at(-1)).toBe('deepseek')

    dispose()
    expect(listListeners.size).toBe(0)
    expect(dirListeners.size).toBe(0)
    expect(serviceListeners.size).toBe(0)
    window.removeEventListener(ACTIVE_PROVIDER_EVENT, onProvider)
  })

  it('works inside a real Cordis Context without injecting modelDirectories and stays silent after disposal', async () => {
    let listState: Record<string, ModelProviderSessionSummary> = {
      s1: {
        id: 's1',
        retainedBy: { mainView: 1 },
        projectionValues: { modelSelection: { lastUsed: { provider: 'deepseek', model: 'v4' }, next: null } },
      },
    }
    const listListeners = new Set<() => void>()
    const dirListeners = new Set<() => void>()
    let dirSnapshot: { pending: { provider: string } | null; current: { provider: string } | null } = {
      pending: null,
      current: { provider: 'qwen-token-plan-cn' },
    }
    const s1Directory = {
      store: {
        getSnapshot: () => dirSnapshot,
        subscribe: (fn: () => void) => {
          dirListeners.add(fn)
          return () => { dirListeners.delete(fn) }
        },
      },
    }

    const received: Array<string | null> = []
    const onProvider = (event: Event): void => {
      const ce = event as CustomEvent<{ provider: string | null }>
      received.push(ce.detail.provider)
    }
    window.addEventListener(ACTIVE_PROVIDER_EVENT, onProvider)

    const root = new Context()
    try {
      const sessionsValue = {
        list: {
          getSnapshot: () => ({ byId: listState }),
          subscribe: (fn: () => void) => {
            listListeners.add(fn)
            return () => { listListeners.delete(fn) }
          },
        },
      }
      const rootInternal = root as Context & {
        provide(name: string, value: unknown): void
      }
      rootInternal.provide('sessions', sessionsValue)

      root.plugin({
        name: 'test-beautify',
        inject: ['sessions'],
        apply(ctx: Context) {
          ctx.effect(() => initModelProviderWatcher(ctx))
        },
      })
      await flushMicrotasks()
      expect(received).toEqual(['deepseek'])

      // Mount modelDirectories AFTER test-beautify without modelDirectories in its inject list.
      root.plugin({
        name: 'test-model-directories',
        apply(ctx: Context) {
          const dirsInternal = ctx as Context & { provide(name: string, value: unknown): void }
          dirsInternal.provide('modelDirectories', {
            directoryFor: (sessionId: string) => (sessionId === 's1' ? s1Directory : undefined),
          })
        },
      })
      await flushMicrotasks()
      expect(received).toEqual(['deepseek', 'qwen-token-plan-cn'])

      dirSnapshot = { pending: { provider: 'deepseek-official' }, current: { provider: 'qwen-token-plan-cn' } }
      for (const fn of [...dirListeners]) fn()
      expect(received).toEqual(['deepseek', 'qwen-token-plan-cn', 'deepseek-official'])

      await root.fiber.dispose()
      // Firing stale listeners after fiber deactivation must not throw inactive-context errors or emit.
      listState = {
        s1: {
          id: 's1',
          retainedBy: { mainView: 1 },
          projectionValues: { modelSelection: { lastUsed: { provider: 'qwen-token-plan-cn', model: 'qwen' }, next: null } },
        },
      }
      expect(() => {
        for (const fn of [...listListeners]) fn()
        for (const fn of [...dirListeners]) fn()
      }).not.toThrow()
      expect(received).toEqual(['deepseek', 'qwen-token-plan-cn', 'deepseek-official'])
    } finally {
      window.removeEventListener(ACTIVE_PROVIDER_EVENT, onProvider)
    }
  })
})
