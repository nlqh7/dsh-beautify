import type { DreamSkinInjected, DreamSkinSettingsProps } from './DreamSkinSettings.tsx';
import { type CursorSkinId } from './cursor-images.ts';
import type { CursorRenderer } from './cursor-native.ts';
type CursorSettingsProps = Pick<DreamSkinInjected, 'setCursorEnabled' | 'setCursorSkin' | 'setCursorSize' | 'setCursorRenderer' | 'saveCursorUpload' | 'setCursorStateOverride'> & {
    enabled: boolean;
    skin: CursorSkinId;
    size: number;
    renderer: CursorRenderer;
    stateOverrides: Record<string, boolean>;
    t: DreamSkinSettingsProps['t'];
};
/**
 * Render the cursor controls and preview.
 * @param props Current cursor settings and their update actions.
 * @returns Cursor settings card.
 */
export declare function CursorSettings({ enabled, skin, size, renderer, stateOverrides, t, setCursorEnabled, setCursorSkin, setCursorSize, setCursorRenderer, saveCursorUpload, setCursorStateOverride, }: CursorSettingsProps): import("react").JSX.Element;
export {};
//# sourceMappingURL=CursorSettings.d.ts.map