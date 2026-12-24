/**
 * Active model provider relay from session list and optional `modelDirectories` store to DOM event `dshw:active-provider`.
 */
/** DOM event dispatched whenever the main view session's active model provider changes. */
export declare const ACTIVE_PROVIDER_EVENT = "dshw:active-provider";
/** DOM event emitted by the whale widget once its active-provider listener is attached. */
export declare const ACTIVE_PROVIDER_READY_EVENT = "dshw:active-provider-ready";
/** Minimal session summary fields required to resolve the active provider. */
export interface ModelProviderSessionSummary {
    readonly id: string;
    readonly retainedBy: {
        readonly mainView?: number;
    };
    readonly projectionValues?: {
        readonly modelSelection?: {
            readonly lastUsed: {
                readonly provider: string;
                readonly model?: string;
            } | null;
            readonly next: {
                readonly provider: string;
                readonly model?: string;
            } | null;
        };
    };
}
/** Session list store surface consumed from `sessions.list`. */
export interface ModelProviderSessionListStore {
    readonly getSnapshot: () => {
        readonly byId: Readonly<Record<string, ModelProviderSessionSummary>>;
    };
    readonly subscribe: (listener: () => void) => () => void;
}
/** Optional `sessions` service surface. */
export interface ModelProviderSessionsService {
    readonly list?: ModelProviderSessionListStore;
}
/** Optional `modelDirectories` service store snapshot read when available on client context. */
export interface OptionalModelDirectorySnapshot {
    readonly pending?: {
        readonly provider?: string;
    } | null;
    readonly current?: {
        readonly provider?: string;
    } | null;
}
/** Minimal `ModelDirectory` surface consumed without adding a package dependency. */
export interface OptionalModelDirectory {
    readonly store?: {
        readonly getSnapshot?: () => OptionalModelDirectorySnapshot;
        readonly subscribe?: (listener: () => void) => () => void;
    };
}
/** Optional `ctx.modelDirectories` service surface. */
export interface OptionalModelDirectories {
    directoryFor?(sessionId: string): OptionalModelDirectory | undefined;
}
/** Structural client context required by `initModelProviderWatcher`. */
export interface ModelProviderWatcherContext {
    readonly sessions?: ModelProviderSessionsService;
    readonly modelDirectories?: OptionalModelDirectories;
    get?(name: 'sessions', strict?: boolean): ModelProviderSessionsService | undefined;
    get?(name: 'modelDirectories', strict?: boolean): OptionalModelDirectories | undefined;
    on(event: 'internal/service', listener: (serviceName?: string) => void): () => void;
}
/**
 * Resolves the active model provider for the current main-view session, preferring `ctx.get('modelDirectories')`
 * over durable `modelSelection`.
 * @param ctx - Client context providing `sessions.list` and optional `modelDirectories`.
 * @returns The active provider identifier, or `null` when unavailable.
 */
export declare function readActiveModelProvider(ctx: ModelProviderWatcherContext): string | null;
/**
 * Subscribes to session selection, model directory updates, late `modelDirectories` mounts,
 * and widget handshakes to broadcast `dshw:active-provider`.
 * @param ctx - Client context whose subscriptions and event listeners are released by the returned disposer.
 * @returns Disposer releasing all store subscriptions and window listeners.
 */
export declare function initModelProviderWatcher(ctx: ModelProviderWatcherContext): () => void;
//# sourceMappingURL=model-provider-watcher.d.ts.map