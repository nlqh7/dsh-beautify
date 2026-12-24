// @ts-nocheck — vendored verbatim from ascii-sharks (MIT); upstream is not written for noUncheckedIndexedAccess.
/**
 * Vendored from stackedlol/ascii-sharks (`src/engine.ts`, MIT).
 *
 * Wires World + AsciiRenderer to a canvas: fixed-timestep loop, resize,
 * pointer input, pausing off-screen, and prefers-reduced-motion.
 */
import { Life } from './life.ts'
import { AsciiRenderer, type Stage, type Theme } from './renderer.ts'
import { World, type SharkSpec } from './world.ts'

const STEP = 1 / 60
const MAX_STEPS = 6
const FRAME_INTERVAL_MS = 1000 / 20

/** Stand-in for hosts without `matchMedia`; a still ocean, no listener to leak. */
const NO_MOTION_PREFERENCE: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'> = {
  matches: false,
  addEventListener() {},
  removeEventListener() {},
}

/** Everything the engine lets a host decide. */
export interface OceanOptions {
  /** Fish population. 0 leaves only the sharks. Default: scaled to the canvas area. */
  fish?: number
  /** Black stage (default) or paper. */
  theme?: Theme
  /** How much of each shark to draw. */
  stage?: Stage
  /** Fish flee the cursor and a click splashes. Default true. */
  pointer?: boolean
  /** Settle the sim, draw one frame, and stop. Reduced-motion users get this regardless. */
  still?: boolean
  /** Keep a soft ellipse in the middle clear for a headline. Default true. */
  clearCentre?: boolean
  /** Keep every shark wholly inside the canvas. Default false: bodies may dip off the edges. */
  contain?: boolean
  /** Use broad, tangential cruising arcs instead of tight circuits around the centre. Default false. */
  widePatrol?: boolean
  /** Run a Game of Life on the same cells, seeded by this function on every resize. */
  life?: (life: Life) => void
}

/**
 * Wires World + AsciiRenderer to a canvas: fixed-timestep loop, resize,
 * pointer input, pausing off-screen, and prefers-reduced-motion.
 */
export class OceanEngine {
  readonly world: World
  readonly renderer: AsciiRenderer
  private raf = 0
  private last = 0
  private acc = 0
  private visible = true
  private still: boolean
  private pointer: boolean
  private reducedMotion: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>
  private resizeObserver: ResizeObserver | undefined
  private intersectionObserver: IntersectionObserver | undefined
  private disposed = false

  /**
   * @param canvas Canvas the ocean is drawn on.
   * @param sharks Which sharks to seed; the demo's landing hero uses four classics.
   * @param options Population, theme, stage, pointer, and stillness.
   */
  constructor(
    private canvas: HTMLCanvasElement,
    sharks?: SharkSpec[],
    options: OceanOptions = {},
  ) {
    this.world = new World(
      sharks,
      options.fish,
      options.clearCentre ?? true,
      options.contain ?? false,
      options.widePatrol ?? false,
    )
    this.renderer = new AsciiRenderer(canvas)
    this.renderer.setFontFamily(getComputedStyle(canvas).fontFamily)
    this.renderer.setTheme(options.theme ?? 'dark')
    this.renderer.stage = options.stage ?? 'full'
    if (options.life) this.renderer.life = new Life(options.life)
    this.still = options.still ?? false
    this.pointer = options.pointer ?? true
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? NO_MOTION_PREFERENCE
    // Observation APIs are the only size/visibility input; a host without them
    // (tests, very old embeds) still gets one frame of the ocean.
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => this.resize())
      this.resizeObserver.observe(canvas)
    }
    if (typeof IntersectionObserver === 'function') {
      this.intersectionObserver = new IntersectionObserver(([entry]) => {
        this.visible = entry?.isIntersecting ?? true
        this.schedule()
      })
      this.intersectionObserver.observe(canvas)
    }
    this.reducedMotion.addEventListener('change', this.onMotionPreference)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    if (this.pointer) {
      window.addEventListener('pointermove', this.onPointerMove, { passive: true })
      window.addEventListener('pointerdown', this.onPointerDown, { passive: true })
      document.documentElement.addEventListener('pointerleave', this.onPointerLeave)
      window.addEventListener('blur', this.onPointerLeave)
    }
    this.resize()
    // Canvas text can't trigger a webfont load; once the mono face is in, redraw.
    void document.fonts?.load(`600 16px ${getComputedStyle(canvas).fontFamily}`).then(() => {
      if (!this.disposed && this.frozen) this.drawStill()
    })
    this.schedule()
  }

  /** Stop the loop and drop every listener. */
  destroy() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.resizeObserver?.disconnect()
    this.intersectionObserver?.disconnect()
    this.reducedMotion.removeEventListener('change', this.onMotionPreference)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerdown', this.onPointerDown)
    document.documentElement.removeEventListener('pointerleave', this.onPointerLeave)
    window.removeEventListener('blur', this.onPointerLeave)
  }

  /** A single frame instead of a loop: asked for, or the user's motion preference. */
  private get frozen() {
    return this.still || this.reducedMotion.matches
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.renderer.resize(rect.width, rect.height, dpr)
    this.world.resize(rect.width, rect.height, this.renderer.cellWidth, this.renderer.cellHeight)
    if (this.frozen) this.drawStill()
  }

  private schedule() {
    cancelAnimationFrame(this.raf)
    if (this.disposed || !this.visible || this.frozen || document.hidden) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (now: number) => {
    // A host that detaches the canvas (or loads this module twice) must not
    // keep a sim running against it.
    if (this.disposed || !this.canvas.isConnected) {
      this.destroy()
      return
    }
    const elapsed = now - this.last
    if (elapsed < FRAME_INTERVAL_MS - 1) {
      this.raf = requestAnimationFrame(this.frame)
      return
    }
    const dt = Math.min(0.1, elapsed / 1000)
    this.last = now
    this.acc += dt
    let steps = 0
    while (this.acc >= STEP && steps < MAX_STEPS) {
      this.world.step(STEP)
      this.acc -= STEP
      steps++
    }
    if (steps === MAX_STEPS) this.acc = 0
    this.renderer.render(this.world, dt)
    this.raf = requestAnimationFrame(this.frame)
  }

  private onVisibilityChange = () => {
    this.schedule()
  }

  /** Let the ecosystem settle, then show a single frame. */
  private drawStill() {
    if (this.world.time < 4) {
      for (let i = 0; i < 240; i++) this.world.step(STEP)
    }
    this.renderer.render(this.world, STEP)
  }

  private onMotionPreference = () => {
    if (this.frozen) {
      cancelAnimationFrame(this.raf)
      this.drawStill()
    } else {
      this.schedule()
    }
  }

  private toLocal(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height
    return { x, y, inside }
  }

  private onPointerMove = (e: PointerEvent) => {
    const { x, y, inside } = this.toLocal(e)
    const p = this.world.pointer
    p.x = x
    p.y = y
    p.active = inside && e.pointerType !== 'touch'
  }

  private onPointerDown = (e: PointerEvent) => {
    const { x, y, inside } = this.toLocal(e)
    if (inside && !this.frozen) this.world.splash(x, y)
  }

  private onPointerLeave = () => {
    this.world.pointer.active = false
  }
}
