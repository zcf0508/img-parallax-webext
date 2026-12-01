import { describe, expect, it, vi } from 'vitest'
import { createPageImageResolver } from '../../src/content/image-source'

function response(body: BodyInit | null, status = 200): Response {
  return new Response(body, { status })
}

describe('createPageImageResolver', () => {
  it('converts page blob URLs to data URLs', async () => {
    const readAsDataUrl = vi.fn(async () => 'data:image/png;base64,abc')
    const resolver = createPageImageResolver({
      fetch: async () => response(new Blob(['photo'])),
      readAsDataUrl,
    })
    await expect(resolver('blob:https://example.com/photo')).resolves.toBe('data:image/png;base64,abc')
    expect(readAsDataUrl).toHaveBeenCalledTimes(1)
  })

  it('passes http, https and data URLs through unchanged', async () => {
    const fetchImpl = vi.fn(async () => response(new Blob(['photo'])))
    const resolver = createPageImageResolver({ fetch: fetchImpl, readAsDataUrl: async () => 'data:' })
    await expect(resolver('https://example.com/photo.jpg')).resolves.toBe('https://example.com/photo.jpg')
    await expect(resolver('data:image/png;base64,abc')).resolves.toBe('data:image/png;base64,abc')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects failed and oversized blob reads', async () => {
    const failed = createPageImageResolver({
      fetch: async () => response(null, 404),
      readAsDataUrl: async () => 'data:',
    })
    await expect(failed('blob:https://example.com/a')).rejects.toThrow('HTTP 404')

    const oversized = createPageImageResolver({
      fetch: async () => response(new Blob(['too large'])),
      readAsDataUrl: async () => 'data:',
      maxBytes: 1,
    })
    await expect(oversized('blob:https://example.com/a')).rejects.toThrow('图片过大')
  })
})
