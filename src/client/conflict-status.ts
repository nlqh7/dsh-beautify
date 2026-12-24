/**
 * Cross-plugin collision data on the client half.
 *
 * The host decides which upstream plugins collide with ours (it is the only
 * side that can see the profile's package table) and publishes the verdict on
 * `/dsh-beautify/status.json`. The client has to act on that verdict *before*
 * it paints a skin, but the endpoint is an HTTP round-trip — so the last
 * verdict is cached and read synchronously at startup, then refreshed in the
 * background.
 *
 * Why the cache is not just an optimisation: without it the first paint would
 * have to choose between painting our skin and waiting for the network. Both
 * are visible — one flashes a second palette, the other delays the theme. A
 * cached verdict from the previous run is correct in the only case that
 * matters: the set of installed plugins does not change while a session runs.
 */
/**
 * One collision as published by the host.
 *
 * Declared here rather than imported from the host half: the client bundle
 * must not pull in `src/conflicts.js` (it reaches for `node:fs`), so the two
 * sides agree on a JSON shape instead of a module edge.
 */
export interface ConflictRow {
  feature: string
  label: string
  package: string
  version?: string
  state: 'running' | 'installed'
  scope?: 'installation' | 'profile'
  standDown: 'host' | 'client'
}

/**
 * A neighbouring plugin that runs alongside ours.
 *
 * Never listed in `delegated`: this shape exists so the card can explain "you
 * have two creatures because you installed two plugins", which is a different
 * message from "we turned something off".
 */
export interface CoexistRow {
  id: string
  label: string
  package: string
  version?: string
  state: 'running' | 'installed'
  scope?: 'installation' | 'profile'
  note?: string
}

/** What the host publishes under `diagnostics`. */
export interface ConflictDiagnostics {
  /** Collisions found at host boot. */
  conflicts: ConflictRow[]
  /** Plugins that coexist with ours; reported, never stood down. */
  coexisting: CoexistRow[]
  /** Feature → upstream package that owns it; empty when nothing stands down. */
  delegated: Record<string, string>
  /** Host `@deepseek-ai/dsh` version, for the report header. */
  hostVersion: string | null
  /** Markdown report, empty when there is nothing to report. */
  report: string
}

/** The state a client acts on when nothing has been detected yet. */
export const NO_CONFLICTS: ConflictDiagnostics = {
  conflicts: [],
  coexisting: [],
  delegated: {},
  hostVersion: null,
  report: '',
}

/** localStorage key for the last host verdict. */
const CACHE_KEY = 'dshw:conflict-diagnostics'

/**
 * Narrow an unknown payload to the diagnostics shape.
 * @param value - parsed JSON field.
 * @returns diagnostics, or undefined when the field is missing or malformed.
 */
function asDiagnostics(value: unknown): ConflictDiagnostics | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const raw = value as Record<string, unknown>
  const conflicts = Array.isArray(raw.conflicts)
    ? raw.conflicts.filter((row): row is ConflictRow =>
      typeof row === 'object' && row !== null
      && typeof (row as ConflictRow).feature === 'string'
      && typeof (row as ConflictRow).package === 'string')
    : []
  const coexisting = Array.isArray(raw.coexisting)
    ? raw.coexisting.filter((row): row is CoexistRow =>
      typeof row === 'object' && row !== null
      && typeof (row as CoexistRow).id === 'string'
      && typeof (row as CoexistRow).package === 'string')
    : []
  const delegated: Record<string, string> = {}
  if (typeof raw.delegated === 'object' && raw.delegated !== null) {
    for (const [feature, pkg] of Object.entries(raw.delegated as Record<string, unknown>)) {
      if (typeof pkg === 'string') delegated[feature] = pkg
    }
  }
  return {
    conflicts,
    coexisting,
    delegated,
    hostVersion: typeof raw.hostVersion === 'string' ? raw.hostVersion : null,
    report: typeof raw.report === 'string' ? raw.report : '',
  }
}

/**
 * The verdict from the previous run, for synchronous startup decisions.
 * @returns cached diagnostics, or {@link NO_CONFLICTS} when absent/corrupt.
 */
export function readCachedDiagnostics(): ConflictDiagnostics {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw === null) return NO_CONFLICTS
    return asDiagnostics(JSON.parse(raw)) ?? NO_CONFLICTS
  } catch {
    return NO_CONFLICTS
  }
}

/**
 * Remember the latest verdict so the next startup can act without a round-trip.
 * @param diagnostics - value fetched from the host.
 */
export function writeCachedDiagnostics(diagnostics: ConflictDiagnostics): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(diagnostics))
  } catch {
    // Private mode / quota: the cache is a fast path, never a requirement.
  }
}

/**
 * Read the whole status payload from the host.
 *
 * One request feeds both consumers: the settings surface wants the per-feature
 * failures *and* the collision verdict, and two fetches of the same document
 * would eventually disagree.
 * @returns the parsed payload, or undefined when the endpoint is absent.
 */
export async function fetchStatus(): Promise<{
  features: Record<string, { ok: boolean; reason?: string }>
  diagnostics: ConflictDiagnostics
} | undefined> {
  try {
    const res = await fetch('/dsh-beautify/status.json', { cache: 'no-store' })
    if (!res.ok) return undefined
    const data = (await res.json()) as Record<string, unknown>
    const features: Record<string, { ok: boolean; reason?: string }> = {}
    for (const [key, value] of Object.entries(data)) {
      // `diagnostics` is deliberately not a feature record; reading it as one
      // would report a list of conflicts as a failed feature.
      if (key === 'diagnostics') continue
      if (typeof value !== 'object' || value === null) continue
      const row = value as { ok?: unknown; reason?: unknown }
      if (typeof row.ok !== 'boolean') continue
      features[key] = { ok: row.ok, ...(typeof row.reason === 'string' ? { reason: row.reason } : {}) }
    }
    return { features, diagnostics: asDiagnostics(data.diagnostics) ?? NO_CONFLICTS }
  } catch {
    return undefined
  }
}

/**
 * Read the current verdict from the host.
 * @returns diagnostics, or undefined when the endpoint is absent or unusable.
 */
export async function fetchDiagnostics(): Promise<ConflictDiagnostics | undefined> {
  const status = await fetchStatus()
  return status?.diagnostics
}

/**
 * Features the host reported as owned elsewhere.
 * @param diagnostics - verdict to read.
 * @returns feature ids that must not mount on this half.
 */
export function standDownFeatures(diagnostics: ConflictDiagnostics): ReadonlySet<string> {
  return new Set(Object.keys(diagnostics.delegated))
}
