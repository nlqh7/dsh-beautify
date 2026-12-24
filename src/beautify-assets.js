/**
 * Static asset route for artwork that used to be inlined as base64.
 *
 * The client bundle is served as a single `lib/client.js`; anything embedded
 * there is parsed by the page before first paint. Cursor artwork alone was
 * 525KB of base64 (10 WebP data URIs), and the wallpaper sets were another
 * ~2.8MB. Those are plain files, so they belong on disk and over HTTP — the
 * page then fetches only the ones a session actually uses.
 *
 * Scope is deliberately narrow: this serves `assets/**` of this package and
 * nothing else. Every request is resolved against ASSET_ROOT and rejected if
 * the real path escapes it, because the route is reachable without the page
 * token (`/plugins/*` is unauthenticated, and so is this — matching how the
 * whale widget already serves its media).
 */
import { createReadStream, realpathSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mimeFor } from './wallpaper-engine-mime.js'

/** Request path prefix; the client builds URLs as `${ASSET_BASE}/<relative>`. */
export const ASSET_BASE = '/dsh-beautify/assets'

/** Package root, from either `lib/index.js` (published) or `src/index.ts` (dev). */
const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ASSET_ROOT = join(PACKAGE_ROOT, 'assets')
const REAL_ASSET_ROOT = (() => {
  try { return realpathSync(ASSET_ROOT) } catch { return ASSET_ROOT }
})()

/**
 * Check whether an absolute path stays inside a root directory.
 * @param candidate - Candidate absolute path.
 * @param root - Directory root to stay inside.
 * @returns true when `candidate` equals `root` or sits underneath it.
 */
function isInsideRoot(candidate, root) {
  const prefix = root.endsWith(sep) ? root : root + sep
  if (process.platform === 'win32') {
    const lowCandidate = candidate.toLowerCase()
    const lowRoot = root.toLowerCase()
    return lowCandidate === lowRoot || lowCandidate.startsWith(prefix.toLowerCase())
  }
  return candidate === root || candidate.startsWith(prefix)
}

/**
 * Map a request pathname to a file inside `assets/`.
 * @param pathname - Request pathname, already stripped of the query string.
 * @returns Absolute path, or undefined when it is outside the asset root.
 */
function resolveInsideAssets(pathname) {
  let rel
  try {
    rel = decodeURIComponent(pathname.slice(ASSET_BASE.length))
  } catch {
    return undefined // malformed percent escapes
  }
  if (rel === '' || rel === '/') return undefined
  // Windows accepts both separators; strip leading ones and let `resolve`
  // normalise, then verify containment (`..\..\secrets` must not escape).
  const candidate = resolve(ASSET_ROOT, rel.replace(/^[/\\]+/, ''))
  if (!isInsideRoot(candidate, ASSET_ROOT)) return undefined
  return candidate
}

/**
 * Register the asset route.
 * @param webServer - webserver service with `register({kind, path, handler})`.
 * @returns A disposer that unregisters the route.
 */
export function registerAssetRoutes(webServer) {
  const handler = (req, res) => {
    const method = req.method || 'GET'
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405
      res.setHeader('Allow', 'GET, HEAD')
      res.end()
      return
    }
    const pathname = (req.url || '').split('?')[0].split('#')[0]
    const absPath = resolveInsideAssets(pathname)
    if (absPath === undefined) {
      res.statusCode = 404
      res.end('not found')
      return
    }
    let st
    try {
      st = statSync(absPath)
    } catch {
      res.statusCode = 404
      res.end('not found')
      return
    }
    if (!st.isFile()) {
      res.statusCode = 404
      res.end('not found')
      return
    }
    // Reject symlinks whose target escapes `assets/`.
    let realPath
    try {
      realPath = realpathSync(absPath)
    } catch {
      res.statusCode = 404
      res.end('not found')
      return
    }
    if (!isInsideRoot(realPath, REAL_ASSET_ROOT)) {
      res.statusCode = 404
      res.end('not found')
      return
    }
    // Weak validator: artwork is regenerated rarely, but during development a
    // rebuild must show up on reload — so revalidate instead of caching blind.
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`
    res.setHeader('Content-Type', mimeFor(absPath))
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('ETag', etag)
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304
      res.end()
      return
    }
    res.setHeader('Content-Length', String(st.size))
    if (method === 'HEAD') {
      res.end()
      return
    }
    // `pipe()` does not forward source errors: an unhandled 'error' on the
    // Readable becomes an uncaughtException that takes the host process down
    // (the file can vanish between statSync and createReadStream).
    const stream = createReadStream(absPath)
    stream.on('error', (err) => {
      try { res.destroy() } catch { /* already gone */ }
      console.warn('[dsh-beautify] asset read failed:', String(err && err.message ? err.message : err), absPath)
    })
    res.on('close', () => { try { stream.destroy() } catch { /* already ended */ } })
    stream.pipe(res)
  }

  return webServer.register({ kind: 'prefix', path: ASSET_BASE, handler })
}
