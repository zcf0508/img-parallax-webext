import { describe, expect, it } from 'vitest'
import { isParallaxCommand, isParallaxEvent } from '../../src/core/messages'

const init = {
  type: 'parallax:init',
  activationId: 'activation-1',
  imageUrl: 'https://example.com/photo.jpg',
  alt: 'A photo',
  objectFit: 'cover',
  objectPosition: '50% 50%',
  borderRadius: '12px',
  boxShadow: '0 0 10px black',
  strength: 0.035,
  smoothing: 150,
  defocus: 0.4,
  refocus: true,
  model: 'fastdepth',
  cdnBaseUrl: 'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/',
  useCdn: false,
} as const

describe('isParallaxCommand', () => {
  it('accepts a complete init command', () => {
    expect(isParallaxCommand(init)).toBe(true)
    expect(isParallaxCommand({ ...init, extra: 'ignored' })).toBe(true)
  })

  it('rejects malformed init commands', () => {
    expect(isParallaxCommand(null)).toBe(false)
    expect(isParallaxCommand([])).toBe(false)
    expect(isParallaxCommand({ ...init, activationId: '' })).toBe(false)
    expect(isParallaxCommand({ ...init, model: 'midas' })).toBe(false)
    expect(isParallaxCommand({ ...init, strength: Number.NaN })).toBe(false)
    expect(isParallaxCommand({ ...init, smoothing: '150' })).toBe(false)
    expect(isParallaxCommand({ ...init, defocus: Number.NaN })).toBe(false)
    expect(isParallaxCommand({ ...init, refocus: 'yes' })).toBe(false)
    expect(isParallaxCommand({ ...init, cdnBaseUrl: undefined })).toBe(false)
    expect(isParallaxCommand({ ...init, cdnBaseUrl: 1 })).toBe(false)
    expect(isParallaxCommand({ ...init, useCdn: 'yes' })).toBe(false)
  })

  it('accepts pointer and dispose commands', () => {
    expect(isParallaxCommand({ type: 'parallax:pointer', activationId: 'a', x: 0.5, y: -0.5 })).toBe(true)
    expect(isParallaxCommand({ type: 'parallax:pointer', activationId: 'a', x: null, y: 0 })).toBe(true)
    expect(isParallaxCommand({ type: 'parallax:pointer', activationId: 'a', x: '0.5', y: 0 })).toBe(false)
    expect(isParallaxCommand({ type: 'parallax:pointer', activationId: 'a', x: 0.5 })).toBe(false)
    expect(isParallaxCommand({ type: 'parallax:dispose', activationId: 'a' })).toBe(true)
    expect(isParallaxCommand({ type: 'parallax:dispose' })).toBe(false)
  })

  it('rejects event types and unknown commands', () => {
    expect(isParallaxCommand({ type: 'parallax:ready', activationId: 'a' })).toBe(false)
    expect(isParallaxCommand({ type: 'other' })).toBe(false)
  })
})

describe('isParallaxEvent', () => {
  it('accepts hello, ready, error and status events', () => {
    expect(isParallaxEvent({ type: 'parallax:hello' })).toBe(true)
    expect(isParallaxEvent({ type: 'parallax:ready', activationId: 'a' })).toBe(true)
    expect(isParallaxEvent({ type: 'parallax:error', activationId: 'a', message: 'boom' })).toBe(true)
    expect(isParallaxEvent({ type: 'parallax:status', activationId: 'a', phase: 'loading' })).toBe(true)
    expect(isParallaxEvent({ type: 'parallax:status', activationId: 'a', phase: 'inferencing', detail: 'model' })).toBe(true)
  })

  it('rejects malformed events', () => {
    expect(isParallaxEvent(null)).toBe(false)
    expect(isParallaxEvent({ type: 'parallax:ready' })).toBe(false)
    expect(isParallaxEvent({ type: 'parallax:error', activationId: 'a' })).toBe(false)
    expect(isParallaxEvent({ type: 'parallax:status', activationId: 'a', phase: 'nope' })).toBe(false)
    expect(isParallaxEvent({ type: 'parallax:status', activationId: 'a', phase: 'loading', detail: 1 })).toBe(false)
    expect(isParallaxEvent({ type: 'parallax:init', activationId: 'a' })).toBe(false)
  })
})
