import type { OrnamentId } from './ornament-art.generated.ts'

/** Host elements and layout conditions that determine ornament placement. */
export interface OrnamentState {
  wide: boolean
  selectedNav: boolean
  dialog: boolean
  composerEngaged: boolean
  heading: boolean
  mascot: boolean
}

/**
 * Selects non-conflicting ornaments for the current host layout.
 * @param state Available targets and layout conditions.
 * @returns Ornaments to display.
 */
export function chooseOrnaments(state: OrnamentState): OrnamentId[] {
  const selected: OrnamentId[] = ['whaleTail']

  if (state.selectedNav) selected.push('bow')

  if (!state.wide) {
    if (state.dialog) selected.push('headbandCorner')
    return selected
  }

  selected.push(state.composerEngaged ? 'ribbonTab' : 'bubbles')
  if (state.dialog) selected.push('apronCrest')
  else if (state.heading) selected.push('hairWave')
  if (state.mascot) selected.push('cloudTide')

  return selected
}
