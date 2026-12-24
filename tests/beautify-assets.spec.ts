import { once } from 'node:events'
import { Writable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { ASSET_BASE, registerAssetRoutes } from '../src/beautify-assets.js'

/**
 * `res` is a Node `ServerResponse`, which is a Writable — the route streams file
 * bodies into it. Modelling it as a real Writable keeps `pipe()`, `end()` and
 * `destroy()` honest instead of hand-faking three methods that could drift.
 */
interface Harness {
  res: Writable & { statusCode: number, headers: Record<string, string>, setHeader: (n: string, v: string) => void }
  body: () => Buffer
  registration: { kind?: string, path?: string } | undefined
}

/** Invoke the registered handler and wait for the response to finish. */
async function request(
  path: string,
  init: { method?: string, headers?: Record<string, string> } = {},
): Promise<Harness> {
  let handler: ((req: unknown, res: unknown) => void) | undefined
  let registration: { kind?: string, path?: string } | undefined
  registerAssetRoutes({
    register: (route: { kind: string, path: string, handler: (req: unknown, res: unknown) => void }) => {
      registration = route
      handler = route.handler
      return () => undefined
    },
  })
  expect(handler, 'route handler must be registered').toBeTypeOf('function')

  const chunks: Buffer[] = []
  const res = Object.assign(
    new Writable({ write(chunk: Buffer, _enc, done) { chunks.push(Buffer.from(chunk)); done() } }),
    { statusCode: 200, headers: {} as Record<string, string> },
  ) as Harness['res']
  res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = value }

  const finished = once(res, 'finish')
  handler!({ method: init.method ?? 'GET', url: path, headers: init.headers ?? {} }, res)
  await finished
  return { res, body: () => Buffer.concat(chunks), registration }
}

describe('beautify asset route', () => {
  it('serves a real cursor bitmap with a stable content type', async () => {
    const { res, body, registration } = await request(`${ASSET_BASE}/cursor-hidpi/default.webp`)
    expect(registration?.kind, 'must be a prefix route so nested files resolve').toBe('prefix')
    expect(registration?.path).toBe(ASSET_BASE)
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('image/webp')
    expect(res.headers['cache-control']).toBe('no-cache')
    const bytes = body()
    // Real bytes, not an empty 200: WebP starts with RIFF.
    expect(bytes.length).toBeGreaterThan(10_000)
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF')
    expect(res.headers['content-length']).toBe(String(bytes.length))
  })

  it('revalidates with a 304 when the client already has the same version', async () => {
    const first = await request(`${ASSET_BASE}/cursor-hidpi/default.webp`)
    const etag = first.res.headers.etag
    expect(etag).toBeTypeOf('string')
    const second = await request(`${ASSET_BASE}/cursor-hidpi/default.webp`, { headers: { 'if-none-match': etag } })
    expect(second.res.statusCode).toBe(304)
    expect(second.body().length).toBe(0)
  })

  it('ignores the query string so cache-busting URLs still resolve', async () => {
    const { res } = await request(`${ASSET_BASE}/cursor-hidpi/default.webp?v=123`)
    expect(res.statusCode).toBe(200)
  })

  it('refuses traversal out of the asset root', async () => {
    for (const path of [
      `${ASSET_BASE}/../package.json`,
      `${ASSET_BASE}/%2e%2e/package.json`,
      `${ASSET_BASE}/..%2fpackage.json`,
      `${ASSET_BASE}/..%5cpackage.json`,
      `${ASSET_BASE}/cursor-hidpi/../../package.json`,
    ]) {
      const { res } = await request(path)
      expect(res.statusCode, path).toBe(404)
    }
  })

  it('rejects a malformed escape instead of throwing', async () => {
    const { res } = await request(`${ASSET_BASE}/%E0%A4%A`)
    expect(res.statusCode).toBe(404)
  })

  it('answers a missing file and a directory with 404', async () => {
    expect((await request(`${ASSET_BASE}/cursor-hidpi/nope.webp`)).res.statusCode).toBe(404)
    expect((await request(`${ASSET_BASE}/cursor-hidpi`)).res.statusCode).toBe(404)
  })

  it('rejects non-GET verbs and answers HEAD without a body', async () => {
    const post = await request(`${ASSET_BASE}/cursor-hidpi/default.webp`, { method: 'POST' })
    expect(post.res.statusCode).toBe(405)
    expect(post.res.headers.allow).toBe('GET, HEAD')

    const head = await request(`${ASSET_BASE}/cursor-hidpi/default.webp`, { method: 'HEAD' })
    expect(head.res.statusCode).toBe(200)
    expect(head.res.headers['content-type']).toBe('image/webp')
    expect(head.body().length).toBe(0)
  })
})
