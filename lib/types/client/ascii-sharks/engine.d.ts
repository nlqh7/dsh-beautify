/**
 * Vendored from stackedlol/ascii-sharks (`src/engine.ts`, MIT).
 *
 * Wires World + AsciiRenderer to a canvas: fixed-timestep loop, resize,
 * pointer input, pausing off-screen, and prefers-reduced-motion.
 */
import { Life } from './life.ts';
import { AsciiRenderer, type Stage, type Theme } from './renderer.ts';
import { World, type SharkSpec } from './world.ts';
/** Everything the engine lets a host decide. */
export interface OceanOptions {
    /** Fish population. 0 leaves only the sharks. Default: scaled to the canvas area. */
    fish?: number;
    /** Black stage (default) or paper. */
    theme?: Theme;
    /** How much of each shark to draw. */
    stage?: Stage;
    /** Fish flee the cursor and a click splashes. Default true. */
    pointer?: boolean;
    /** Settle the sim, draw one frame, and stop. Reduced-motion users get this regardless. */
    still?: boolean;
    /** Keep a soft ellipse in the middle clear for a headline. Default true. */
    clearCentre?: boolean;
    /** Keep every shark wholly inside the canvas. Default false: bodies may dip off the edges. */
    contain?: boolean;
    /** Use broad, tangential cruising arcs instead of tight circuits around the centre. Default false. */
    widePatrol?: boolean;
    /** Run a Game of Life on the same cells, seeded by this function on every resize. */
    life?: (life: Life) => void;
}
/**
 * Wires World + AsciiRenderer to a canvas: fixed-timestep loop, resize,
 * pointer input, pausing off-screen, and prefers-reduced-motion.
 */
export declare class OceanEngine {
    private canvas;
    readonly world: World;
    readonly renderer: AsciiRenderer;
    private raf;
    private last;
    private acc;
    private visible;
    private still;
    private pointer;
    private reducedMotion;
    private resizeObserver;
    private intersectionObserver;
    private disposed;
    /**
     * @param canvas Canvas the ocean is drawn on.
     * @param sharks Which sharks to seed; the demo's landing hero uses four classics.
     * @param options Population, theme, stage, pointer, and stillness.
     */
    constructor(canvas: HTMLCanvasElement, sharks?: SharkSpec[], options?: OceanOptions);
    /** Stop the loop and drop every listener. */
    destroy(): void;
    /** A single frame instead of a loop: asked for, or the user's motion preference. */
    private get frozen();
    private resize;
    private schedule;
    private frame;
    private onVisibilityChange;
    /** Let the ecosystem settle, then show a single frame. */
    private drawStill;
    private onMotionPreference;
    private toLocal;
    private onPointerMove;
    private onPointerDown;
    private onPointerLeave;
}
//# sourceMappingURL=engine.d.ts.map