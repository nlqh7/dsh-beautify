import { type FrameMode } from './frame-art.generated.ts';
/** Controls decorative frame resources, host markers, and cleanup. */
export interface FrameController {
    sync(): void;
    setMode(mode: FrameMode): void;
    dispose(): void;
}
/**
 * Creates frame decoration for a host root.
 * @param body Host root observed for frame targets.
 * @returns Controller for synchronization, color mode, and disposal.
 */
export declare function createFrameController(body: HTMLElement): FrameController;
//# sourceMappingURL=frames.d.ts.map