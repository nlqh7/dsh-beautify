/**
 * DSH home this process is serving.
 * @returns `DSH_HOME` when set, else `~/.dsh`.
 */
export function defaultHome(): string;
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
export function detectConflicts(ctx: any, options?: {}): {
    conflicts: {
        feature: string;
        label: string;
        package: string;
        version: any;
        state: string;
        scope: any;
        standDown: string;
    }[];
    coexisting: {
        id: string;
        label: string;
        package: string;
        version: any;
        state: string;
        scope: any;
        note: string;
    }[];
    delegated: {};
    hostVersion: any;
    sources: {
        declared: number;
        resolved: number;
        mounted: number;
    };
};
/**
 * Render the collision report as Markdown.
 *
 * Markdown is the one format that survives a paste anywhere: the settings card
 * shows the same text it copies, and the user can drop it into a note as-is.
 * @param detection - value returned by {@link detectConflicts}.
 * @param options - package identity and clock, injected so the text is testable.
 * @returns Markdown report; empty string when there is nothing to report.
 */
export function renderReport(detection: any, options?: {}): string;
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
export const CONFLICT_TARGETS: {
    feature: string;
    label: string;
    package: string;
    /** Host half: skip mounting the widget routes and its page script. */
    standDown: string;
}[];
/**
 * Plugins that are neighbours rather than collisions.
 *
 * `dsh-pet` draws its own creature from its own art pipeline; it is not this
 * package's vendored source and it does not replace anything here, so there is
 * nothing to stand down. It is still worth naming in the report: a user who
 * sees two creatures on screen should be told why, instead of guessing which
 * plugin to remove.
 */
export const COEXIST_TARGETS: {
    id: string;
    label: string;
    package: string;
    note: string;
}[];
//# sourceMappingURL=conflicts.d.ts.map