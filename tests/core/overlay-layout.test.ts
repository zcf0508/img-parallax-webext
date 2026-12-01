import { describe, expect, it } from 'vitest'
import { BUTTON_INSET, BUTTON_SIZE, placeButton } from '../../src/core/overlay-layout'
import { makeRect } from '../helpers'

const viewport = { width: 1200, height: 800 }

describe('placeButton', () => {
  it('places the button inside the top-right corner of the image', () => {
    expect(placeButton(makeRect({ left: 100, top: 100, width: 400, height: 300 }), viewport)).toEqual({
      x: 100 + 400 - BUTTON_SIZE.width - BUTTON_INSET,
      y: 100 + BUTTON_INSET,
      visible: true,
    })
  })

  it('hides the button when the image does not intersect the viewport', () => {
    expect(placeButton(makeRect({ left: -500, width: 400 }), viewport).visible).toBe(false)
    expect(placeButton(makeRect({ left: 1300, width: 400 }), viewport).visible).toBe(false)
    expect(placeButton(makeRect({ top: -400, height: 300 }), viewport).visible).toBe(false)
    expect(placeButton(makeRect({ top: 900, height: 300 }), viewport).visible).toBe(false)
  })

  it('keeps a partially visible image button on screen', () => {
    const placement = placeButton(makeRect({ left: -50, top: -50, width: 400, height: 300 }), viewport)
    expect(placement.visible).toBe(true)
    expect(placement.x).toBeGreaterThanOrEqual(4)
    expect(placement.y).toBeGreaterThanOrEqual(4)
  })

  it('moves the button above the bottom edge when the image is short', () => {
    const placement = placeButton(makeRect({ top: 100, height: 40 }), viewport)
    expect(placement.y).toBe(100 + 40 - BUTTON_SIZE.height - BUTTON_INSET)
  })

  it('clamps to the viewport on the right and bottom edges', () => {
    const right = placeButton(makeRect({ left: 1100, top: 100, width: 400, height: 300 }), viewport)
    expect(right.x).toBe(viewport.width - BUTTON_SIZE.width - 4)
    const bottom = placeButton(makeRect({ left: 100, top: 760, width: 400, height: 300 }), viewport)
    expect(bottom.y).toBe(viewport.height - BUTTON_SIZE.height - 4)
  })

  it('is hidden when the viewport itself is too small for the button', () => {
    expect(placeButton(makeRect(), { width: 80, height: 30 }).visible).toBe(false)
  })
})
