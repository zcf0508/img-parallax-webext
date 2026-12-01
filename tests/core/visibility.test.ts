import { describe, expect, it } from 'vitest'
import { intersectRect, isVisibleWithin } from '../../src/core/visibility'
import { makeRect } from '../helpers'

describe('intersectRect', () => {
  it('returns the overlap of two rectangles', () => {
    expect(intersectRect(
      makeRect({ left: 100, top: 100, width: 300, height: 200 }),
      makeRect({ left: 250, top: 150, width: 300, height: 200 }),
    )).toEqual({
      left: 250,
      top: 150,
      right: 400,
      bottom: 300,
      width: 150,
      height: 150,
    })
  })

  it('returns null for disjoint or touching rectangles', () => {
    expect(intersectRect(
      makeRect({ left: 100, top: 100, width: 100, height: 100 }),
      makeRect({ left: 200, top: 100, width: 100, height: 100 }),
    )).toBeNull()
    expect(intersectRect(
      makeRect({ left: 0, top: 0, width: 100, height: 100 }),
      makeRect({ left: 100, top: 0, width: 100, height: 100 }),
    )).toBeNull()
  })
})

describe('isVisibleWithin', () => {
  it('accepts an image when every clipping ancestor still contains it', () => {
    expect(isVisibleWithin(
      makeRect({ left: 100, top: 100, width: 200, height: 150 }),
      [makeRect({ left: 50, top: 50, width: 400, height: 300 })],
    )).toBe(true)
  })

  it('rejects an image fully clipped by a carousel ancestor', () => {
    expect(isVisibleWithin(
      makeRect({ left: 600, top: 100, width: 200, height: 150 }),
      [makeRect({ left: 50, top: 50, width: 400, height: 300 })],
    )).toBe(false)
  })
})
