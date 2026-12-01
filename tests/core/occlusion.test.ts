import { describe, expect, it } from 'vitest'
import type { Occluder, PaintProbe } from '../../src/core/occlusion'
import { blocksImage, classifyPaint, colorAlpha, isOccluded } from '../../src/core/occlusion'
import { makeRect } from '../helpers'

function probe(overrides: Partial<PaintProbe> = {}): PaintProbe {
  return {
    visible: true,
    media: 'none',
    opacity: 1,
    backgroundColor: 'rgba(0, 0, 0, 0)',
    backgroundImage: 'none',
    backdropFilter: 'none',
    ...overrides,
  }
}

describe('colorAlpha', () => {
  it.each([
    ['rgba(0, 0, 0, 0)', 0],
    ['transparent', 0],
    ['', 0],
    ['rgb(255, 255, 255)', 1],
    ['rgba(0, 0, 0, 0.4)', 0.4],
    ['rgb(0 0 0 / 0.25)', 0.25],
    ['rgb(0 0 0 / 60%)', 0.6],
    ['color(srgb 1 0 0)', 1],
    ['oklch(0.7 0.1 200 / 0.5)', 0.5],
    ['white', 1],
  ])('reads the alpha of %s', (value, alpha) => {
    expect(colorAlpha(value)).toBeCloseTo(alpha)
  })
})

describe('classifyPaint', () => {
  it('treats an element that draws nothing as transparent', () => {
    expect(classifyPaint(probe())).toBe('none')
  })

  it('treats a hidden element as transparent whatever its styles say', () => {
    expect(classifyPaint(probe({ visible: false, backgroundColor: 'rgb(0, 0, 0)' }))).toBe('none')
    expect(classifyPaint(probe({ visible: false, media: 'surface' }))).toBe('none')
  })

  it('treats solid backgrounds and video-like surfaces as opaque', () => {
    expect(classifyPaint(probe({ backgroundColor: 'rgb(255, 255, 255)' }))).toBe('opaque')
    expect(classifyPaint(probe({ backgroundColor: 'rgba(0, 0, 0, 0.95)' }))).toBe('opaque')
    expect(classifyPaint(probe({ media: 'surface' }))).toBe('opaque')
  })

  it('treats tints, gradients, blurs and graphics as translucent', () => {
    expect(classifyPaint(probe({ backgroundColor: 'rgba(0, 0, 0, 0.4)' }))).toBe('translucent')
    expect(classifyPaint(probe({ backgroundImage: 'linear-gradient(rgba(0, 0, 0, 0), rgb(0, 0, 0))' }))).toBe('translucent')
    expect(classifyPaint(probe({ backdropFilter: 'blur(6px)' }))).toBe('translucent')
    expect(classifyPaint(probe({ media: 'graphic' }))).toBe('translucent')
  })

  it('treats a faded solid element as translucent', () => {
    expect(classifyPaint(probe({ backgroundColor: 'rgb(0, 0, 0)', opacity: 0.5 }))).toBe('translucent')
  })
})

describe('blocksImage', () => {
  const image = makeRect({ left: 100, top: 100, width: 400, height: 300 })
  const inside = makeRect({ left: 100, top: 300, width: 400, height: 100 })
  const beyond = makeRect({ left: 0, top: 0, width: 1200, height: 800 })

  function occluder(overrides: Partial<Occluder>): Occluder {
    return { rect: inside, paint: 'none', ancestor: false, ...overrides }
  }

  it('lets transparent covers through, however large', () => {
    expect(blocksImage(image, occluder({ rect: beyond, paint: 'none' }))).toBe(false)
  })

  it('lets a tint, caption or badge inside the image through', () => {
    expect(blocksImage(image, occluder({ rect: inside, paint: 'translucent' }))).toBe(false)
    expect(blocksImage(image, occluder({ rect: image, paint: 'translucent' }))).toBe(false)
  })

  it('allows an overlay to stick out of the image by a few pixels', () => {
    const padded = makeRect({ left: 94, top: 94, width: 412, height: 312 })
    expect(blocksImage(image, occluder({ rect: padded, paint: 'translucent' }))).toBe(false)
    const card = makeRect({ left: 80, top: 80, width: 440, height: 340 })
    expect(blocksImage(image, occluder({ rect: card, paint: 'translucent' }))).toBe(true)
  })

  it('blocks on a backdrop or sticky bar that reaches beyond the image', () => {
    expect(blocksImage(image, occluder({ rect: beyond, paint: 'translucent' }))).toBe(true)
  })

  it('blocks on a solid surface even inside the image', () => {
    expect(blocksImage(image, occluder({ rect: inside, paint: 'opaque' }))).toBe(true)
  })

  it('never blocks on an ancestor of the image', () => {
    expect(blocksImage(image, occluder({ rect: beyond, paint: 'opaque', ancestor: true }))).toBe(false)
  })

  it('is occluded when any element above blocks', () => {
    expect(isOccluded(image, [])).toBe(false)
    expect(isOccluded(image, [
      occluder({ rect: beyond, paint: 'none' }),
      occluder({ rect: inside, paint: 'translucent' }),
    ])).toBe(false)
    expect(isOccluded(image, [
      occluder({ rect: inside, paint: 'translucent' }),
      occluder({ rect: beyond, paint: 'translucent' }),
    ])).toBe(true)
  })
})
