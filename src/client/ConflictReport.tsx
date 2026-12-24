/**
 * Collision report card for the appearance settings.
 *
 * Visual language follows Obsidian's default theme, because that is what the
 * user compares it against: a hairline border instead of a shadow, no card
 * fill, one accent used sparingly, monospace only where it identifies a thing
 * (package names, versions), and type at the same size as the surrounding
 * settings rows. Everything derives from `currentColor`, so the card inherits
 * the active skin's palette instead of importing a second one.
 *
 * It renders nothing at all when there is no collision — a settings page that
 * always shows an empty "conflicts" box teaches people to ignore it.
 */
import { useEffect, useRef, useState } from 'react'
import type { ConflictDiagnostics } from './conflict-status.ts'
import type { BeautifyLocaleKey } from './locales.ts'

/** Translator shape shared with the settings section. */
type Translate = (key: BeautifyLocaleKey, params?: Record<string, string | number>) => string

/** Hairline that survives both light and dark skins. */
const LINE = 'color-mix(in srgb, currentColor 16%, transparent)'
const MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace'

/**
 * Copy text to the clipboard, falling back to a selection-based copy.
 * @param text - text to place on the clipboard.
 * @returns whether the copy succeeded.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Clipboard API is gated on a secure context and permissions; the
    // deprecated path still works in the desktop shell.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    // oxlint-disable-next-line typescript/no-deprecated -- desktop shell fallback when navigator.clipboard is unavailable.
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

/**
 * Render the collision report.
 * @param props.diagnostics - host verdict; renders nothing when neither a
 *   collision nor a neighbour is present.
 * @param props.t - section translator.
 * @returns the card, or null.
 */
export function ConflictReport({ diagnostics, t }: {
  diagnostics: ConflictDiagnostics
  t: Translate
}) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle')
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current)
  }, [])
  const conflicts = diagnostics.conflicts
  const neighbours = diagnostics.coexisting
  if (conflicts.length === 0 && neighbours.length === 0) return null

  const onCopy = async (): Promise<void> => {
    setState(await copyText(diagnostics.report) ? 'ok' : 'fail')
    // Reset so a second copy gives feedback again instead of looking dead.
    if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current)
    resetTimerRef.current = setTimeout(() => {
      resetTimerRef.current = null
      setState('idle')
    }, 2000)
  }

  /** One row: label on the left, package identity and state on the right. */
  const row = (key: string, label: string, pkg: string, version: string | undefined, running: boolean, top: boolean) => (
    <div
      key={key}
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto',
        alignItems: 'baseline',
        gap: 8,
        padding: '5px 0',
        ...(top ? { borderTop: `1px solid ${LINE}` } : {}),
      }}
    >
      <span>{label}</span>
      <span style={{ fontFamily: MONO, fontSize: 11, opacity: 0.8 }}>
        {pkg}{version === undefined ? '' : ` @ ${version}`}
        <span style={{ opacity: 0.6 }}>
          {' · '}
          {running ? t('conflictRunning') : t('conflictInstalled')}
        </span>
      </span>
    </div>
  )

  return (
    <div
      style={{
        marginTop: 12,
        border: `1px solid ${LINE}`,
        borderRadius: 6,
        padding: '10px 12px',
        fontSize: 12,
        lineHeight: 1.5,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontWeight: 600, letterSpacing: '0.01em' }}>{t('conflictTitle')}</span>
        <button
          type='button'
          onClick={() => { void onCopy() }}
          style={{
            border: `1px solid ${LINE}`,
            borderRadius: 4,
            background: 'transparent',
            color: 'inherit',
            font: 'inherit',
            fontSize: 11,
            padding: '2px 8px',
            cursor: 'pointer',
            opacity: state === 'fail' ? 0.6 : 1,
          }}
        >
          {state === 'ok' ? t('conflictCopied') : state === 'fail' ? t('conflictCopyFailed') : t('conflictCopy')}
        </button>
      </div>
      {conflicts.length > 0 && (
        <>
          <div style={{ marginTop: 2, opacity: 0.72 }}>{t('conflictHint')}</div>
          <div style={{ marginTop: 8 }}>
            {conflicts.map(item => row(
              `${item.feature}:${item.package}`,
              item.label,
              item.package,
              item.version,
              item.state === 'running',
              true,
            ))}
          </div>
        </>
      )}
      {neighbours.length > 0 && (
        <>
          <div style={{ marginTop: conflicts.length > 0 ? 12 : 2, fontWeight: 500 }}>
            {t('conflictCoexist')}
          </div>
          <div style={{ marginTop: 2, opacity: 0.72 }}>{t('conflictCoexistHint')}</div>
          <div style={{ marginTop: 6 }}>
            {neighbours.map(item => row(
              `coexist:${item.id}`,
              item.label,
              item.package,
              item.version,
              item.state === 'running',
              true,
            ))}
          </div>
        </>
      )}
    </div>
  )
}
