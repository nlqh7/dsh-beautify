/**
 * Centered modal dialog over a page mask, styled with `--dsw-*` tokens.
 * Portals to `document.body` so ancestor stacking contexts cannot trap it.
 * Escape and mask click close; the grid inside decides whether a select commits.
 */
import { useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useModalLayer } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './Modal.module.css'

export interface ModalProps {
  /** Whether the dialog is showing. */
  open: boolean
  /** Dialog heading; also the aria-label. */
  title: string
  /** Localized label for the close button. */
  closeLabel: string
  /** Close on mask click and Escape. */
  onClose: () => void
  /** Dialog body. */
  children: ReactNode
  /** Optional class on the dialog card. */
  className?: string | undefined
}

/**
 * Render a centered modal dialog over a dimmed mask.
 * @param props - modal props.
 * @returns the dialog tree or null when closed.
 */
export function Modal({ open, title, closeLabel, onClose, children, className }: ModalProps) {
  const dialog = useRef<HTMLDivElement>(null)
  useModalLayer(dialog, open, onClose)

  if (!open) return null

  return createPortal((
    /* `data-dshw-surface` is a stable contract with the vendored maid-atelier
       stylesheet: that skin writes its dialog palette/border/shadow on any
       `[role='dialog']` (it targets the HOST settings dialog, which is portaled
       into the sidebar DOM). This modal portals to `document.body` instead, so
       those broad rules were repainting it by accident — measured: 56 elements
       changed (border-color turned gold, the two authored box-shadows were
       replaced by the skin's, tiles went cream). The skin excludes this
       subtree via `PLUGIN_OWNED_EXCLUDE`; keep the attribute name in sync. */
    <div className={css.root} role="presentation" data-dshw-surface="">
      <div className={css.mask} aria-hidden="true" onClick={onClose} />
      <div ref={dialog} tabIndex={-1} className={[css.dialog, className ?? ''].filter(Boolean).join(' ')} role="dialog" aria-modal="true" aria-label={title}>
        <div className={css.header}>
          <h2 className={css.title}>{title}</h2>
          <button type="button" className={css.close} aria-label={closeLabel} onClick={onClose}>✕</button>
        </div>
        <div className={css.body}>{children}</div>
      </div>
    </div>
  ), document.body)
}
