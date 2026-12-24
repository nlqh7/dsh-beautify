export declare const SHARK_NODES = 20;
/** Every species the renderer can draw. */
export type SharkKind = 'classic' | 'hammerhead' | 'zebra' | 'tiger' | 'greathammer' | 'mako' | 'thresher' | 'nurse' | 'whale';
/** Which sharks to put in the water; size is relative to the biggest. */
export interface SharkSpec {
    kind: SharkKind;
    size: number;
    /** Optional visual depth, independent of body length. Defaults to size. */
    depth?: number;
    /** Optional RGB tint multipliers for the drawn skin. */
    tint?: [number, number, number];
}
/** One schooling fish. */
export interface Fish {
    x: number;
    y: number;
    vx: number;
    vy: number;
    species: number;
    /** 0 calm → 1 panicking. Spreads to neighbours. */
    alarm: number;
    alive: boolean;
    respawnAt: number;
    /** Tail-beat phase. */
    phase: number;
    /** Smoothed angular velocity (rad/s); hard turns flash silver. */
    turn: number;
    /** 0.55 far → 1 near. */
    depth: number;
    /** Rotation sense shared by a school when it mills into a bait ball. */
    millDir: 1 | -1;
}
/** One shark, simulated as a chain of spine nodes. */
export interface Shark {
    id: number;
    kind: SharkKind;
    length: number;
    /** Spine positions, snout first: [x0, y0, x1, y1, ...]. */
    nodes: Float32Array;
    heading: number;
    speed: number;
    /** Tail-beat phase; drives the body wave in the renderer. */
    phase: number;
    /** Smoothed angular velocity (rad/s); the shark banks its fins into turns. */
    turn: number;
    hunger: number;
    wander: number;
    orbitDir: 1 | -1;
    orbitRadius: number;
    target: Fish | null;
    retargetAt: number;
    /** 0 far → 1 near. */
    depth: number;
    tint?: SharkSpec['tint'];
}
/** Something the renderer turns into a splash or a bite mark. */
export interface WorldEvent {
    kind: 'eat' | 'splash';
    x: number;
    y: number;
}
export declare class World {
    private sharkSpecs;
    private fishCount?;
    private clearCentre;
    private contain;
    private widePatrol;
    width: number;
    height: number;
    time: number;
    fish: Fish[];
    sharks: Shark[];
    events: WorldEvent[];
    pointer: {
        x: number;
        y: number;
        active: boolean;
    };
    /** Fish neighbourhood radius; the spatial hash bucket size matches it. */
    private perception;
    /** Per-species personal space in px (x, y). */
    private sepX;
    private sepY;
    private foreignSep;
    private bucketCols;
    private bucketRows;
    private bucketHead;
    private bucketCount;
    private bucketNext;
    private lastSpawn;
    private tmp;
    /**
     * @param sharkSpecs Which sharks to seed.
     * @param fishCount Overrides the area-based population (0 leaves only sharks).
     * @param clearCentre Keeps a soft ellipse in the middle free for the hero copy.
     * @param contain Keeps every shark wholly in frame.
     * @param widePatrol Uses broad, tangential cruising arcs instead of tight circuits around the centre.
     */
    constructor(sharkSpecs?: SharkSpec[], fishCount?: number | undefined, clearCentre?: boolean, contain?: boolean, widePatrol?: boolean);
    /** How far every part of a contained shark keeps from the frame. */
    private insetFor;
    /** Slide a spine so none of it lies within `inset` of the frame. */
    private fitInFrame;
    /**
     * Fit the sim to the canvas.
     * @param width Canvas width in CSS pixels.
     * @param height Canvas height in CSS pixels.
     * @param cellW Renderer cell width.
     * @param cellH Renderer cell height.
     */
    resize(width: number, height: number, cellW: number, cellH: number): void;
    /** Lay out the sharks on their circuits and drop in the first schools. */
    seed(): void;
    /**
     * Scatter the school around a point, as a click does in the original demo.
     * @param x Canvas x.
     * @param y Canvas y.
     */
    splash(x: number, y: number): void;
    /**
     * Advance the sim.
     * @param dt Seconds.
     */
    step(dt: number): void;
    private rebuildHash;
    private bucketOf;
    private stepFish;
    private stepSharks;
    /**
     * Pick prey in the shark's forward cone, preferring close fish in sparse
     * buckets (stragglers) over fish buried in a dense school.
     */
    private findPrey;
    private respawn;
}
//# sourceMappingURL=world.d.ts.map