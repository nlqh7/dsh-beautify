import { type OrnamentMode } from './ornament-art.generated.ts';
/** Controls ornament layout, color mode, and cleanup. */
export interface OrnamentController {
    sync(): void;
    setMode(mode: OrnamentMode): void;
    setWide(wide: boolean): void;
    dispose(): void;
}
/**
 * Creates and mounts ornament decoration for a host root.
 * @param body Host root receiving the ornament layer.
 * @param options Initial responsive layout options.
 * @returns Controller for layout, color mode, and disposal.
 */
export declare function createOrnamentController(body: HTMLElement, options: {
    wide: boolean;
}): OrnamentController;
//# sourceMappingURL=ornaments.d.ts.map