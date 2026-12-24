/** Segmented single-choice picker with the shared control's visual treatment. */
import { useEffect, useId, useRef } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import css from './Segmented.module.css'

export interface SegmentedOption<T extends string> {
  id: T
  label: string
}

export interface SegmentedProps<T extends string> {
  /** Accessible name for the radio group. */
  label: string
  value: T
  options: readonly SegmentedOption<T>[]
  onSelect: (value: T) => void
}

type WalkKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'

function isWalkKey(key: string): key is WalkKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown'
    || key === 'Home' || key === 'End'
}

/**
 * Render a segmented picker.
 * @param props - picker props; selection is controlled by the owner.
 * @returns the radio group element.
 */
export function Segmented<T extends string>({ label, value, options, onSelect }: SegmentedProps<T>) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const selected = options.findIndex(option => option.id === value)

  useEffect(() => {
    const root = list.current
    if (root === null || !root.contains(document.activeElement)) return
    root.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')?.focus()
  }, [value])

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (!isWalkKey(event.key)) return
    event.preventDefault()
    let target: SegmentedOption<T> | undefined
    if (event.key === 'Home') target = options[0]
    else if (event.key === 'End') target = options[options.length - 1]
    else {
      const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
      target = options[(index + step + options.length) % options.length]
    }
    if (target !== undefined && target.id !== value) onSelect(target.id)
  }

  const indicator = {
    '--dsh-segment-count': String(options.length),
    '--dsh-segment-index': String(selected),
  } as CSSProperties

  return (
    <div ref={list} role="radiogroup" aria-label={label} className={css.segmented} style={indicator}>
      {selected >= 0 && <span aria-hidden="true" className={css.indicator} />}
      {options.map((option, index) => {
        const active = option.id === value
        return (
          <button
            key={option.id}
            id={`${id}-${option.id}`}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || (selected < 0 && index === 0) ? 0 : -1}
            className={css.tab}
            onClick={() => { if (!active) onSelect(option.id) }}
            onKeyDown={(event) => { onKeyDown(event, index) }}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
