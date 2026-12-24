/**
 * Cross-plugin collision data on the client half.
 *
 * The host decides which upstream plugins collide with ours (it is the only
 * side that can see the profile's package table) and publishes the verdict on
 * `/dsh-beautify/status.json`. The client has to act on that verdict *before*
 * it paints a skin, but the endpoint is an HTTP round-trip — so the last
 * verdict is cached and read synchronously at startup, then refreshed in the
 * background.
 *
 * Why the cache is not just an optimisation: without it the first paint would
 * have to choose between painting our skin and waiting for the network. Both
 * are visible — one flashes a second palette, the other delays the theme. A
 * cached verdict from the previous run is correct in the only case that
 * matters: the set of installed plugins does not change while a session runs.
 */
/**
 * One collision as published by the host.
 *
 * Declared here rather than imported from the host half: the client bundle
 * must not pull in `src/conflicts.js` (it reaches for `node:fs`), so the two
 * sides agree on a JSON shape instead of a module edge.
 */
export interface ConflictRow {
    feature: string;
    label: string;
    package: string;
    version?: string;
    state: 'running' | 'installed';
    scope?: 'installation' | 'profile';
    standDown: 'host' | 'client';
}
/**
 * A neighbouring plugin that runs alongside ours.
 *
 * Never listed in `delegated`: this shape exists so the card can explain "you
 * have two creatures because you installed two plugins", which is a different
 * message from "we turned something off".
 */
export interface CoexistRow {
    id: string;
    label: string;
    package: string;
    version?: string;
    state: 'running' | 'installed';
    scope?: 'installation' | 'profile';
    note?: string;
}
/** What the host publishes under `diagnostics`. */
export interface ConflictDiagnostics {
    /** Collisions found at host boot. */
    conflicts: ConflictRow[];
    /** Plugins that coexist with ours; reported, never stood down. */
    coexisting: CoexistRow[];
    /** Feature → upstream package that owns it; empty when nothing stands down. */
    delegated: Record<string, string>;
    /** Host `@deepseek-ai/dsh` version, for the report header. */
    hostVersion: string | null;
    /** Markdown report, empty when there is nothing to report. */
    report: string;
}
/** The state a client acts on when nothing has been detected yet. */
export declare const NO_CONFLICTS: ConflictDiagnostics;
/**
 * The verdict from the previous run, for synchronous startup decisions.
 * @returns cached diagnostics, or {@link NO_CONFLICTS} when absent/corrupt.
 */
export declare function readCachedDiagnostics(): ConflictDiagnostics;
/**
 * Remember the latest verdict so the next startup can act without a round-trip.
 * @param diagnostics - value fetched from the host.
 */
export declare function writeCachedDiagnostics(diagnostics: ConflictDiagnostics): void;
/**
 * Read the whole status payload from the host.
 *
 * One request feeds both consumers: the settings surface wants the per-feature
 * failures *and* the collision verdict, and two fetches of the same document
 * would eventually disagree.
 * @returns the parsed payload, or undefined when the endpoint is absent.
 */
export declare function fetchStatus(): Promise<{
    features: Record<string, {
        ok: boolean;
        reason?: string;
    }>;
    diagnostics: ConflictDiagnostics;
} | undefined>;
/**
 * Read the current verdict from the host.
 * @returns diagnostics, or undefined when the endpoint is absent or unusable.
 */
export declare function fetchDiagnostics(): Promise<ConflictDiagnostics | undefined>;
/**
 * Features the host reported as owned elsewhere.
 * @param diagnostics - verdict to read.
 * @returns feature ids that must not mount on this half.
 */
export declare function standDownFeatures(diagnostics: ConflictDiagnostics): ReadonlySet<string>;
//# sourceMappingURL=conflict-status.d.ts.map