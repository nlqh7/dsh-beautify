/**
 * Vendored from stackedlol/ascii-sharks (`src/life.ts`, MIT).
 *
 * Conway's Game of Life on the renderer's cell grid: B3/S23 with dead
 * borders, so gliders leave the frame and are gone. Cells remember their
 * age, so still lifes can be drawn as ash while movers stay bright.
 */
/** A Life pattern, one string per row, `O` for a live cell. */
export type Pattern = string[];
/** The glider, travelling down and to the right. */
export declare const GLIDER: Pattern;
/** Lightweight spaceship, travelling left. */
export declare const LWSS: Pattern;
export declare const flipH: (p: Pattern) => Pattern;
export declare const flipV: (p: Pattern) => Pattern;
export declare class Life {
    cols: number;
    rows: number;
    cells: Uint8Array<ArrayBuffer>;
    /** Generations alive, capped at 255. */
    age: Uint8Array<ArrayBuffer>;
    private next;
    /** Generations per second. */
    rate: number;
    /** Birth cells where the wake field is above `sowAbove`. */
    sowing: boolean;
    sowAbove: number;
    sowChance: number;
    generation: number;
    private acc;
    private seed;
    /**
     * @param seed Populates a freshly resized grid.
     */
    constructor(seed?: (life: Life) => void);
    /**
     * Rebuild the grid for a new cell count.
     * @param cols Grid columns.
     * @param rows Grid rows.
     */
    resize(cols: number, rows: number): void;
    /** Clear the grid and let the seed repopulate it. */
    reset(): void;
    /**
     * Bring one cell to life.
     * @param c Column.
     * @param r Row.
     */
    set(c: number, r: number): void;
    /**
     * Stamp a pattern onto the grid.
     * @param pattern Rows of `O` and `.`.
     * @param col Left column.
     * @param row Top row.
     */
    put(pattern: Pattern, col: number, row: number): void;
    /**
     * Random cells in a box.
     * @param c0 Left column.
     * @param r0 Top row.
     * @param c1 Right column, exclusive.
     * @param r1 Bottom row, exclusive.
     * @param density Fraction of cells to bring to life.
     */
    soup(c0: number, r0: number, c1: number, r1: number, density: number): void;
    /**
     * Count live cells.
     * @returns the population.
     */
    population(): number;
    /**
     * Advance by wall time.
     * @param dt Seconds since the last step.
     * @param occupied Cells under sharks, which die.
     * @param field Wake field that seeds births when `sowing` is on.
     */
    step(dt: number, occupied: Uint8Array | null, field: Float32Array | null): void;
}
//# sourceMappingURL=life.d.ts.map