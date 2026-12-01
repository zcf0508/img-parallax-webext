import { describe, expect, it } from 'vitest'
import { originOf } from '../../src/core/iframe-origin'

describe('originOf', () => {
  it('keeps standard web origins', () => {
    expect(originOf('https://example.com/parallax.html')).toBe('https://example.com')
    expect(originOf('http://localhost:3000/x')).toBe('http://localhost:3000')
  })

  it('reconstructs opaque extension origins', () => {
    expect(originOf('chrome-extension://abc/parallax.html')).toBe('chrome-extension://abc')
    expect(originOf('moz-extension://abc/parallax.html')).toBe('moz-extension://abc')
  })

  it('handles about:blank used by the iframe tests', () => {
    expect(originOf('about:blank')).toBe('about://')
  })
})
