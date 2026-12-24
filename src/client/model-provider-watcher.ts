/**
 * Active model provider relay from session list and optional `modelDirectories` store to DOM event `dshw:active-provider`.
 */

/** DOM event dispatched whenever the main view session's active model provider changes. */
export const ACTIVE_PROVIDER_EVENT = 'dshw:active-provider'

/** DOM event emitted by the whale widget once its active-provider listener is attached. */
export const ACTIVE_PROVIDER_READY_EVENT = 'dshw:active-provider-ready'

/** Minimal session summary fields required to resolve the active provider. */
export interface ModelProviderSessionSummary {
  readonly id: string
  readonly retainedBy: { readonly mainView?: number }
  readonly projectionValues?: {
    readonly modelSelection?: {
      readonly lastUsed: { readonly provider: string; readonly model?: string } | null
      readonly next: { readonly provider: string; readonly model?: string } | null
    }
  }
}

/** Session list store surface consumed from `sessions.list`. */
export interface ModelProviderSessionListStore {
  readonly getSnapshot: () => { readonly byId: Readonly<Record<string, ModelProviderSessionSummary>> }
  readonly subscribe: (listener: () => void) => () => void
}

/** Optional `sessions` service surface. */
export interface ModelProviderSessionsService {
  readonly list?: ModelProviderSessionListStore
}

/** Optional `modelDirectories` service store snapshot read when available on client context. */
export interface OptionalModelDirectorySnapshot {
  readonly pending?: { readonly provider?: string } | null
  readonly current?: { readonly provider?: string } | null
}

/** Minimal `ModelDirectory` surface consumed without adding a package dependency. */
export interface OptionalModelDirectory {
  readonly store?: {
    readonly getSnapshot?: () => OptionalModelDirectorySnapshot
    readonly subscribe?: (listener: () => void) => () => void
  }
}

/** Optional `ctx.modelDirectories` service surface. */
export interface OptionalModelDirectories {
  directoryFor?(sessionId: string): OptionalModelDirectory | undefined
}

/** Structural client context required by `initModelProviderWatcher`. */
export interface ModelProviderWatcherContext {
  readonly sessions?: ModelProviderSessionsService
  readonly modelDirectories?: OptionalModelDirectories
  get?(name: 'sessions', strict?: boolean): ModelProviderSessionsService | undefined
  get?(name: 'modelDirectories', strict?: boolean): OptionalModelDirectories | undefined
  on(event: 'internal/service', listener: (serviceName?: string) => void): () => void
}

function readSessionsService(ctx: ModelProviderWatcherContext): ModelProviderSessionsService | undefined {
  try {
    if (typeof ctx.get === 'function') return ctx.get('sessions', false)
    return ctx.sessions
  } catch {
    return undefined
  }
}

function readModelDirectoriesService(ctx: ModelProviderWatcherContext): OptionalModelDirectories | undefined {
  try {
    // Cordis proxies throw `cannot get property without inject` on uninjected property reads; always go through `ctx.get`.
    if (typeof ctx.get === 'function') return ctx.get('modelDirectories', false)
    return ctx.modelDirectories
  } catch {
    return undefined
  }
}

function findMainViewSession(list: ModelProviderSessionListStore | undefined): ModelProviderSessionSummary | undefined {
  if (!list || typeof list.getSnapshot !== 'function') return undefined
  try {
    const snapshot = list.getSnapshot()
    return Object.values(snapshot.byId).find(session => (session.retainedBy.mainView ?? 0) > 0)
  } catch {
    return undefined
  }
}

function resolveProvider(
  list: ModelProviderSessionListStore | undefined,
  dirs: OptionalModelDirectories | undefined,
): string | null {
  const current = findMainViewSession(list)
  if (current === undefined) return null
  try {
    const dirSnap = dirs?.directoryFor?.(current.id)?.store?.getSnapshot?.()
    const fromDir = dirSnap?.pending?.provider || dirSnap?.current?.provider || ''
    if (fromDir) return fromDir
  } catch {
    // Fall back to durable session projections if directory resolution fails during transitions.
  }
  const ms = current.projectionValues?.modelSelection
  const fromProjection = ms?.next?.provider || ms?.lastUsed?.provider || ''
  return fromProjection || null
}

/**
 * Resolves the active model provider for the current main-view session, preferring `ctx.get('modelDirectories')`
 * over durable `modelSelection`.
 * @param ctx - Client context providing `sessions.list` and optional `modelDirectories`.
 * @returns The active provider identifier, or `null` when unavailable.
 */
export function readActiveModelProvider(ctx: ModelProviderWatcherContext): string | null {
  const list = readSessionsService(ctx)?.list
  const dirs = readModelDirectoriesService(ctx)
  return resolveProvider(list, dirs)
}

/**
 * Subscribes to session selection, model directory updates, late `modelDirectories` mounts,
 * and widget handshakes to broadcast `dshw:active-provider`.
 * @param ctx - Client context whose subscriptions and event listeners are released by the returned disposer.
 * @returns Disposer releasing all store subscriptions and window listeners.
 */
export function initModelProviderWatcher(ctx: ModelProviderWatcherContext): () => void {
  let disposed = false
  let syncing = false
  let lastKey = '\0'
  let unsubList: (() => void) | null = null
  let boundListRef: ModelProviderSessionListStore | undefined
  let unsubDirectory: (() => void) | null = null
  let boundSessionId: string | null = null
  let boundDirectoriesRef: OptionalModelDirectories | undefined
  let boundHasStore = false

  const emit = (provider: string | null): void => {
    if (typeof window === 'undefined') return
    window.dispatchEvent(new CustomEvent(ACTIVE_PROVIDER_EVENT, { detail: { provider } }))
  }

  const bindListStore = (rebind: boolean): ModelProviderSessionListStore | undefined => {
    const nextList = readSessionsService(ctx)?.list
    if (!rebind && unsubList !== null && nextList !== undefined) return nextList
    if (nextList === boundListRef) return nextList
    try { unsubList?.() } catch { /* noop */ }
    unsubList = null
    boundListRef = nextList
    if (nextList && typeof nextList.subscribe === 'function') {
      unsubList = nextList.subscribe(() => { sync(false, false) })
    }
    return nextList
  }

  const bindDirectoryStore = (
    list: ModelProviderSessionListStore | undefined,
    dirs: OptionalModelDirectories | undefined,
    rebind: boolean,
  ): void => {
    const current = findMainViewSession(list)
    let store: OptionalModelDirectory['store'] | undefined
    try {
      store = current ? dirs?.directoryFor?.(current.id)?.store : undefined
    } catch {
      store = undefined
    }
    const nextSessionId = current?.id ?? null
    const hasStore = store !== undefined
    // Cordis `ctx.get()` can hand back fresh proxy wrappers on each read; only
    // re-subscribe when the session/availability changes or a service event asks
    // to rebind, never inside a live store notification loop.
    if (
      nextSessionId === boundSessionId
      && hasStore === boundHasStore
      && (!rebind || dirs === boundDirectoriesRef)
    ) return
    try { unsubDirectory?.() } catch { /* noop */ }
    unsubDirectory = null
    boundSessionId = nextSessionId
    boundDirectoriesRef = dirs
    boundHasStore = hasStore
    if (store?.subscribe) {
      unsubDirectory = store.subscribe(() => { sync(false, false) })
    }
  }

  const sync = (force: boolean, rebind: boolean): void => {
    if (disposed || syncing) return
    syncing = true
    try {
      const list = bindListStore(rebind)
      const dirs = readModelDirectoriesService(ctx)
      bindDirectoryStore(list, dirs, rebind)
      if (list === undefined) return
      const provider = resolveProvider(list, dirs)
      const key = provider ?? ''
      if (!force && key === lastKey) return
      lastKey = key
      emit(provider)
    } catch {
      // Never let watcher callbacks escape into client-store or crash Cordis boot.
    } finally {
      syncing = false
    }
  }

  const onReady = (): void => { sync(true, true) }
  if (typeof window !== 'undefined') {
    window.addEventListener(ACTIVE_PROVIDER_READY_EVENT, onReady)
  }
  const disposeService = ctx.on('internal/service', (serviceName?: string) => {
    if (serviceName !== undefined && serviceName !== 'modelDirectories' && serviceName !== 'sessions') return
    sync(false, true)
  })
  sync(true, true)

  return () => {
    disposed = true
    try { unsubDirectory?.() } catch { /* noop */ }
    unsubDirectory = null
    try { unsubList?.() } catch { /* noop */ }
    unsubList = null
    try { disposeService() } catch { /* noop */ }
    if (typeof window !== 'undefined') {
      window.removeEventListener(ACTIVE_PROVIDER_READY_EVENT, onReady)
    }
  }
}
