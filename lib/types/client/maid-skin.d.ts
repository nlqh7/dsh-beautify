/** Controls the active maid skin's color scheme, layout, and cleanup. */
export interface MaidSkinController {
    setMode(mode: 'light' | 'dark'): void;
    setWide(wide: boolean): void;
    dispose(): void;
}
/**
 * Mount the maid-whale chrome (backdrop, mascot, favicon, sidebar surface,
 * frames, ornaments). The caller owns mode propagation.
 * @returns Controller that retracts the chrome on disposal.
 */
export declare function initMaidSkin(): MaidSkinController;
//# sourceMappingURL=maid-skin.d.ts.map