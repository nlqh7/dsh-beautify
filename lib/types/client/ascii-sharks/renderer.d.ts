/**
 * Vendored from stackedlol/ascii-sharks (`src/renderer.ts`, MIT).
 *
 * Draws the World as a grid of ASCII cells: a cell grid, a wake field that
 * diffuses where things swim, fish as minimal dashes, and sharks rasterised
 * cell-by-cell with supersampled edges and glyph shading.
 */
import type { Life } from './life.ts';
import { type World } from './world.ts';
/** Black stage, or paper. */
export type Theme = 'dark' | 'light';
/** How much of each shark to build. The blueprint pages step through these. */
export type Stage = 'spine' | 'silhouette' | 'shaded' | 'full';
/**
 * Visible dark-grey cell grid, snapped to device pixels. Shared with the sidebar backdrop.
 * @param g Target context.
 * @param W Width in CSS pixels.
 * @param H Height in CSS pixels.
 * @param cw Cell width.
 * @param ch Cell height.
 * @param dpr Device pixel ratio.
 * @param stroke Grid colour.
 */
export declare function paintGrid(g: CanvasRenderingContext2D, W: number, H: number, cw: number, ch: number, dpr: number, stroke?: string): void;
export declare class AsciiRenderer {
    private canvas;
    private ctx;
    private bg;
    private dpr;
    private width;
    private height;
    private cw;
    private ch;
    private cols;
    private rows;
    private fontFamily;
    private palette;
    /** How much of each shark to draw. */
    stage: Stage;
    /**
     * Paint the palette's own stage colour under the grid. The demo does; on the
     * host page we turn it off so the app's background shows through and the
     * ocean reads as a layer rather than a poster.
     */
    opaqueBackdrop: boolean;
    /**
     * Fraction of its original contrast retained by the farthest shark.
     */
    minDepthDim: number;
    /** Whether to paint the cell hairlines under the moving water. */
    gridVisible: boolean;
    /** Optional host hairline color. */
    gridColour: string | null;
    /** Fade for the sharks; at 0 they are neither drawn nor rasterised. */
    sharkOpacity: number;
    /** A Game of Life on the same cells, drawn under the fish. Set before the first resize. */
    life: Life | null;
    lifeOpacity: number;
    private dotKind;
    private dotPhase;
    private dotFreq;
    private energy;
    private energyTmp;
    private heat;
    private bucketOf;
    private bucketOrder;
    private bucketCounts;
    private dotStyles;
    private sharkFlag;
    private sharkShade;
    private sharkKey;
    private sharkIndex;
    /** Cells darkened by a shark's shadow on the seabed. */
    private sharkShadow;
    private spine;
    private arc;
    private segAx;
    private segAy;
    private segDx;
    private segDy;
    private segInvLen2;
    private segLen;
    private segArcNorm;
    private arcTotal;
    private invArcTotal;
    private shape;
    private sharkId;
    private finTipLeft;
    private finTipRight;
    private hitFlag;
    private hitShade;
    private hitS;
    private hitV;
    private hitDist;
    /** Cells holding a fish this frame (frame stamp); dots skip them. */
    private fishStamp;
    private frameId;
    /** Fish cells bucketed by brightness, so each bucket is one fillStyle. */
    private fishBuckets;
    private fishStyles;
    /**
     * @param canvas Target canvas; it must have a 2D context.
     */
    constructor(canvas: HTMLCanvasElement);
    /**
     * Black stage (the original) or paper (graphite on off-white).
     * @param theme Palette to draw with.
     */
    setTheme(theme: Theme): void;
    /** Rasterised cell width. */
    get cellWidth(): number;
    /** Rasterised cell height. */
    get cellHeight(): number;
    /**
     * Use the canvas's own font as the glyph source.
     * @param family CSS font family list.
     */
    setFontFamily(family: string): void;
    /**
     * Rebuild the cell grid for a new canvas box.
     * @param width Width in CSS pixels.
     * @param height Height in CSS pixels.
     * @param dpr Device pixel ratio.
     */
    resize(width: number, height: number, dpr: number): void;
    /** Repaint the lattice layer; public so a host can re-theme it after `setTheme`. */
    paintBackground(): void;
    /**
     * Draw one frame.
     * @param world Sim to draw.
     * @param dt Seconds since the previous frame.
     */
    render(world: World, dt: number): void;
    /** Live cells as plain blocks. Movers and oscillators stay bright; still lifes fade to ash. */
    private drawLife;
    private cellIndex;
    private stamp;
    private consumeEvents;
    private depositWake;
    /** Blur + decay so wakes spread out like ripples and fade. */
    private diffuse;
    /**
     * Classify one point against the current shark (spine/arc already built).
     * Body coordinates: s along the spine (0 snout → 1 tail), v across it.
     * Writes hit* fields and returns whether the point is on the shark.
     * @param px Point x.
     * @param py Point y.
     * @param L Shark length.
     * @returns whether the point lands on the animal.
     */
    private sampleShark;
    /**
     * The whale shark's pale spots: rows of them down the body and over the pectorals, finer and denser on
     * the head. The lattice is sized to the raster so each spot takes one cell and reads as a dot.
     */
    private spotted;
    /** Whether a body point (s along, v across) falls on a dark marking. */
    private marked;
    /**
     * Build a smooth, undulating render spine from the sim spine, then
     * supersample every cell in the shark's bounding box against the shape.
     * Fully covered cells become solid skin; partial cells become edge glyphs.
     */
    private rasterizeSharks;
    private drawSharks;
    /** Spine stage: the simulation skeleton alone, twenty points following the snout. */
    private drawSpines;
    /**
     * Snap each fish to a cell and bucket it by brightness: far fish are dim,
     * near fish brighter, and turning or panicking fish glint. Nearer fish
     * claim a cell first when two land in the same one.
     */
    private markFish;
    private drawFish;
    private drawHeat;
    /**
     * Every cell's dot twinkles on its own clock, is modulated by slow
     * caustic light bands, and flares cyan where the wake field is strong.
     * Dots are bucketed by colour/alpha so each bucket is one fillStyle.
     */
    private drawDots;
}
//# sourceMappingURL=renderer.d.ts.map