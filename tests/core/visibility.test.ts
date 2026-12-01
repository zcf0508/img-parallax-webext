import { describe, expect, it } from 'vitest'
import { clipRect, intersectRect } from '../../src/core/visibility'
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

describe('clipRect', () => {
  it('keeps the whole rectangle when every clipping ancestor contains it', () => {
    const rect = makeRect({ left: 100, top: 100, width: 200, height: 150 })
    expect(clipRect(rect, [makeRect({ left: 50, top: 50, width: 400, height: 300 })])).toEqual(rect)
    expect(clipRect(rect, [])).toEqual(rect)
  })

  it('cuts the rectangle by every clipping ancestor in turn', () => {
    expect(clipRect(
      makeRect({ left: 100, top: 100, width: 400, height: 300 }),
      [
        makeRect({ left: 0, top: 0, width: 300, height: 1000 }),
        makeRect({ left: 0, top: 200, width: 1000, height: 1000 }),
      ],
    )).toEqual({ left: 100, top: 200, right: 300, bottom: 400, width: 200, height: 200 })
  })

  it('returns null for an image a carousel ancestor clips away entirely', () => {
    expect(clipRect(
      makeRect({ left: 600, top: 100, width: 200, height: 150 }),
      [makeRect({ left: 50, top: 50, width: 400, height: 300 })],
    )).toBeNull()
  })
})
