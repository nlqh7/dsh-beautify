import type { ConflictDiagnostics } from './conflict-status.ts';
import type { BeautifyLocaleKey } from './locales.ts';
/** Translator shape shared with the settings section. */
type Translate = (key: BeautifyLocaleKey, params?: Record<string, string | number>) => string;
/**
 * Render the collision report.
 * @param props.diagnostics - host verdict; renders nothing when neither a
 *   collision nor a neighbour is present.
 * @param props.t - section translator.
 * @returns the card, or null.
 */
export declare function ConflictReport({ diagnostics, t }: {
    diagnostics: ConflictDiagnostics;
    t: Translate;
}): import("react").JSX.Element | null;
export {};
//# sourceMappingURL=ConflictReport.d.ts.map