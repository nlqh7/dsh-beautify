import { describe, expect, it } from 'vitest'
import { createDreamSkinStore } from '../src/client/settings-store.ts'

describe('dream skin preference selection', () => {
  it('keeps custom skin selection independent from host revision tracking', () => {
    const store = createDreamSkinStore().create()

    store.actions.syncPreference('light', 0)
    store.actions.syncSkinPreference('dream-codex')
    expect(store.getSnapshot().preference).toBe('dream-codex')

    store.actions.syncPreference('dark', 0)
    expect(store.getSnapshot().preference).toBe('dream-codex')

    store.actions.syncPreference('dark', 1)
    expect(store.getSnapshot().preference).toBe('dark')
  })
})
