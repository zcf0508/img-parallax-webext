import { describe, expect, it } from 'vitest'
import { DEFAULT_CDN_BASE_URL, cdnModelUrl, normalizeCdnBaseUrl } from '../../src/core/cdn'

describe('normalizeCdnBaseUrl', () => {
  it('keeps the default for missing or invalid values', () => {
    expect(normalizeCdnBaseUrl(undefined)).toBe(DEFAULT_CDN_BASE_URL)
    expect(normalizeCdnBaseUrl('')).toBe(DEFAULT_CDN_BASE_URL)
    expect(normalizeCdnBaseUrl('not a url')).toBe(DEFAULT_CDN_BASE_URL)
    expect(normalizeCdnBaseUrl('http://example.com/')).toBe(DEFAULT_CDN_BASE_URL)
    expect(normalizeCdnBaseUrl('https://user:pass@example.com/')).toBe(DEFAULT_CDN_BASE_URL)
  })

  it('normalizes https and local development URLs', () => {
    expect(normalizeCdnBaseUrl('https://models.example.com/base')).toBe('https://models.example.com/base/')
    expect(normalizeCdnBaseUrl('http://localhost:8080/models')).toBe('http://localhost:8080/models/')
    expect(normalizeCdnBaseUrl('http://127.0.0.1:8080')).toBe('http://127.0.0.1:8080/')
  })

  it('strips query strings and fragments before appending model paths', () => {
    expect(normalizeCdnBaseUrl('https://models.example.com/base?token=1#x')).toBe('https://models.example.com/base/')
    expect(cdnModelUrl('https://models.example.com/base', 'fastdepth-320x256.onnx'))
      .toBe('https://models.example.com/base/models/fastdepth-320x256.onnx')
  })
})
