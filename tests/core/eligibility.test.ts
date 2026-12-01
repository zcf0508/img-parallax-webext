import { describe, expect, it } from 'vitest'
import { evaluateImage } from '../../src/core/eligibility'
import type { ImageProbe } from '../../src/core/eligibility'
import { makeSettings } from '../helpers'

function probe(overrides: Partial<ImageProbe> = {}): ImageProbe {
  return {
    src: 'https://example.com/photo.jpg',
    naturalWidth: 1200,
    naturalHeight: 800,
    renderedWidth: 400,
    renderedHeight: 300,
    connected: true,
    visible: true,
    decorative: false,
    extensionOwned: false,
    ...overrides,
  }
}

const settings = makeSettings({ minImageWidth: 160, minImageHeight: 120 })

describe('evaluateImage', () => {
  it('accepts a normal image at the exact minimum size', () => {
    expect(evaluateImage(probe({ renderedWidth: 160, renderedHeight: 120 }), settings)).toEqual({
      eligible: true,
      reason: 'eligible',
    })
  })

  it('rejects images below either rendered boundary', () => {
    expect(evaluateImage(probe({ renderedWidth: 159 }), settings).reason).toBe('too-small')
    expect(evaluateImage(probe({ renderedHeight: 119 }), settings).reason).toBe('too-small')
  })

  it('rejects disconnected and hidden images', () => {
    expect(evaluateImage(probe({ connected: false }), settings).reason).toBe('disconnected')
    expect(evaluateImage(probe({ visible: false }), settings).reason).toBe('hidden')
  })

  it('rejects images without enough intrinsic resolution', () => {
    expect(evaluateImage(probe({ naturalWidth: 63 }), settings).reason).toBe('low-resolution')
    expect(evaluateImage(probe({ naturalHeight: 63 }), settings).reason).toBe('low-resolution')
  })

  it('rejects empty sources, decorative images and extension-owned images', () => {
    expect(evaluateImage(probe({ src: '   ' }), settings).reason).toBe('missing-source')
    expect(evaluateImage(probe({ decorative: true }), settings).reason).toBe('decorative')
    expect(evaluateImage(probe({ extensionOwned: true }), settings).reason).toBe('extension-owned')
  })

  it('honours custom minimum dimensions', () => {
    const large = makeSettings({ minImageWidth: 500, minImageHeight: 400 })
    expect(evaluateImage(probe({ renderedWidth: 499, renderedHeight: 500 }), large).reason).toBe('too-small')
    expect(evaluateImage(probe({ renderedWidth: 500, renderedHeight: 400 }), large).eligible).toBe(true)
  })
})
