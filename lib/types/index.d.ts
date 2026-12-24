import type { Context } from '@deepseek-ai/cordis';
export declare const name = "dsh-beautify";
/**
 * Web-only bridge: the webserver serves the WE routes + whale widget + the
 * status endpoint; the credentials service feeds the whale's balance fetch. On
 * profiles without a credentials provider the loader skips this plugin with a
 * warning (never crashes the boot), per the loader's partial-failure tolerance.
 */
export declare const inject: string[];
/** Per-feature health, surfaced to the settings UI via /dsh-beautify/status.json. */
export interface BeautifyFeatureStatus {
    ok: boolean;
    reason?: string;
    /** Feature is intentionally not mounted because an upstream plugin owns it. */
    delegatedTo?: string;
}
/** Cross-plugin collision, as reported to the settings surface and copied by the user. */
export interface BeautifyConflict {
    feature: string;
    label: string;
    package: string;
    version?: string;
    state: 'running' | 'installed';
    scope?: 'installation' | 'profile';
    standDown: 'host' | 'client';
}
/** Neighbouring plugin that runs alongside this one; reported, never replaced. */
export interface BeautifyCoexist {
    id: string;
    label: string;
    package: string;
    version?: string;
    state: 'running' | 'installed';
    scope?: 'installation' | 'profile';
    note?: string;
}
/**
 * Mount the wallpaper-engine bridge and the balance whale widget; appearance
 * state itself persists via browser localStorage on the Client half. Each
 * mount is guarded so a failure in one surface never crashes the plugin or
 * the boot, and the failure is recorded for the settings surface to display.
 * @param ctx - Host context carrying the webserver.
 */
export declare function apply(ctx: Context): void;
//# sourceMappingURL=index.d.ts.map