/**
 * dsh-beautify client: theme skins applied the "maid-whale way" — direct body
 * token overrides, no theme-service register/setTheme for skins (which avoids
 * the registration race and change-loop entirely), persisted via localStorage.
 * Built-in light/dark/system still go through the theme service (they are
 * built-in, so no registration race).
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis';
import { type BeautifyLocaleKey } from './locales.ts';
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        /** Appearance settings, cursor, wallpaper, and widget copy. */
        'settings.beautify': BeautifyLocaleKey;
    }
}
/** Required services for themes, localized settings, and subagent presence. */
export declare const inject: string[];
export declare function apply(ctx: ClientContext): void;
//# sourceMappingURL=index.d.ts.map