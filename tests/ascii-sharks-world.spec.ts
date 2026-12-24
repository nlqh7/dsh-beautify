import { describe, expect, it } from 'vitest'
import { World } from '../src/client/ascii-sharks/world.ts'

const sharks = [
  { kind: 'classic' as const, size: 1, depth: 1 },
  { kind: 'classic' as const, size: 0.7, depth: 0.18 },
  { kind: 'classic' as const, size: 0.84, depth: 0.52 },
  { kind: 'classic' as const, size: 0.77, depth: 0.32 },
]

describe('ascii sharks world', () => {
  it('keeps the seeded cast fixed throughout a wide patrol', () => {
    const world = new World(sharks, 0, false, false, true)
    world.resize(1320, 1000, 11, 16)
    for (let frame = 0; frame < 1800; frame++) world.step(1 / 60)

    expect(world.sharks).toHaveLength(4)
    expect(world.sharks.map(shark => shark.depth)).toEqual([0.18, 0.32, 0.52, 1])
    for (const shark of world.sharks) {
      expect(Number.isFinite(shark.nodes[0])).toBe(true)
      expect(Number.isFinite(shark.nodes[1])).toBe(true)
      expect(Number.isFinite(shark.heading)).toBe(true)
    }
  })

  it('turns at an edge without teleporting the shark back to the centre', () => {
    const world = new World([sharks[0]], 0, false, false, true)
    world.resize(1320, 1000, 11, 16)
    const shark = world.sharks[0]
    if (!shark) throw new Error('Expected one shark')
    const segment = shark.length / 19
    const headX = 1320 + shark.length * 0.9
    shark.heading = 0
    shark.speed = 50
    for (let node = 0; node < 20; node++) {
      shark.nodes[node * 2] = headX - node * segment
      shark.nodes[node * 2 + 1] = 500
    }

    world.step(1 / 60)

    expect(shark.nodes[0]).toBeGreaterThanOrEqual(headX)
    expect(shark.nodes[0]).toBeLessThan(headX + 1)
    expect(Math.abs(shark.nodes[1] - 500)).toBeLessThan(1)
    expect(Math.abs(shark.heading)).toBeLessThanOrEqual(0.8 / 60 + 1e-6)
  })
})
