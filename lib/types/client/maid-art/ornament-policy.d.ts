import type { OrnamentId } from './ornament-art.generated.ts';
/** Host elements and layout conditions that determine ornament placement. */
export interface OrnamentState {
    wide: boolean;
    selectedNav: boolean;
    dialog: boolean;
    composerEngaged: boolean;
    heading: boolean;
    mascot: boolean;
}
/**
 * Selects non-conflicting ornaments for the current host layout.
 * @param state Available targets and layout conditions.
 * @returns Ornaments to display.
 */
export declare function chooseOrnaments(state: OrnamentState): OrnamentId[];
//# sourceMappingURL=ornament-policy.d.ts.map