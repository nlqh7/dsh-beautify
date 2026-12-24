import { EventEmitter, once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerWallpaperEngine as rawRegisterWallpaperEngine } from '../src/wallpaper-engine.js'
import { apply as rawApplyWhaleGirl, EVENTS_PATH as rawEventsPath } from '../src/whale-girl/index.mjs'
import { ASSETS_PATH as rawAssetsPath } from '../src/whale-girl/src/assets.mjs'

const registerWallpaperEngine = rawRegisterWallpaperEngine as (ctx: { webServer: { register: (route: Route) => () => void } }) => () => void
const applyWhaleGirl = rawApplyWhaleGirl as (ctx: unknown, config: Record<string, never>, assetRoot: string, webServer: unknown) => void
const EVENTS_PATH = String(rawEventsPath)
const ASSETS_PATH = String(rawAssetsPath)

interface Route {
  kind: string
  path: string
  handler: (req: unknown, res: unknown) => void | Promise<void>
}

interface MockRes extends Writable {
  statusCode: number
  headers: Record<string, string>
  setHeader: (name: string, value: string) => void
  writeHead: (code: number, headers?: Record<string, string>) => void
  flushHeaders: () => void
  body: () => Buffer
}

function createMockRes(): MockRes {
  const chunks: Buffer[] = []
  const res = new Writable({
    write(chunk: Buffer | string, _enc, cb) {
      chunks.push(Buffer.from(chunk))
      cb()
    },
  }) as MockRes
  res.statusCode = 200
  res.headers = {}
  res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = value }
  res.writeHead = (code, headers = {}) => {
    res.statusCode = code
    for (const [k, v] of Object.entries(headers)) res.headers[k.toLowerCase()] = v
  }
  res.flushHeaders = () => {}
  res.body = () => Buffer.concat(chunks)
  return res
}

afterEach(() => {
  vi.useRealTimers()
})

describe('host regression guards', () => {
  it('clears whale-girl SSE heartbeats and ends clients on dispose, and omits HEAD asset bodies', async () => {
    vi.useFakeTimers()
    const routes = new Map<string, Route>()
    const disposers: (() => void)[] = []
    const webServer = {
      register(route: Route) {
        routes.set(route.path, route)
        return () => { routes.delete(route.path) }
      },
    }
    const ctx = {
      effect(fn: () => () => void) {
        disposers.push(fn())
      },
      provide() {
        return () => {}
      },
      on() {
        return () => {}
      },
      get(name: string) {
        return name === 'webServer' ? webServer : undefined
      },
      jobs: {
        events: { subscribe: () => () => {} },
        list: () => [],
      },
      agents: { list: () => [] },
      sessions: { list: () => [] },
    }
    const tmpAssets = mkdtempSync(join(tmpdir(), 'dsh-beautify-wg-assets-'))
    const charDir = join(tmpAssets, 'characters', 'whale')
    mkdirSync(charDir, { recursive: true })
    writeFileSync(join(charDir, 'idle.png'), Buffer.from('PNGDATA'))

    try {
      applyWhaleGirl(ctx, {}, tmpAssets, webServer)
      const headRes = createMockRes()
      await routes.get(ASSETS_PATH)?.handler({ method: 'HEAD', url: `${ASSETS_PATH}/characters/whale/idle.png`, headers: {} }, headRes)
      expect(headRes.statusCode).toBe(200)
      expect(headRes.headers['content-length']).toBe('7')
      expect(headRes.body().length).toBe(0)

      const headers: Record<string, string> = {}
      const writes: string[] = []
      const sseRes = Object.assign(new EventEmitter(), {
        statusCode: 200,
        headers,
        writes,
        ended: false,
        writeHead(code: number, nextHeaders: Record<string, string> = {}) {
          this.statusCode = code
          this.headers = nextHeaders
        },
        flushHeaders() {},
        write(chunk: string) {
          this.writes.push(chunk)
        },
        end() {
          this.ended = true
        },
      })
      await routes.get(EVENTS_PATH)?.handler({ method: 'GET', url: EVENTS_PATH, headers: {} }, sseRes)
      expect(sseRes.writes).toEqual(['retry: 3000\n\n'])

      for (const dispose of disposers) dispose()
      expect(sseRes.ended).toBe(true)

      const countAfterDispose = sseRes.writes.length
      vi.advanceTimersByTime(60_000)
      expect(sseRes.writes.length).toBe(countAfterDispose)
    } finally {
      rmSync(tmpAssets, { recursive: true, force: true })
    }
  })

  it('returns 400 for malformed percent-escapes in wallpaper-engine media routes', async () => {
    const routes = new Map<string, Route>()
    const webServer = {
      register(route: Route) {
        routes.set(route.path, route)
        return () => { routes.delete(route.path) }
      },
    }
    const dispose = registerWallpaperEngine({ webServer })
    try {
      const route = routes.get('/wallpaper-engine/media')
      expect(route).toBeDefined()
      const res = createMockRes()
      const done = once(res, 'finish')
      await route?.handler({ method: 'GET', url: '/wallpaper-engine/media/%E0%A4%A', headers: {} }, res)
      await done
      expect(res.statusCode).toBe(400)
    } finally {
      dispose()
    }
  })
})
