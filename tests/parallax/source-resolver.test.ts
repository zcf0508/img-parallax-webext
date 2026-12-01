import { describe, expect, it, vi } from 'vitest'
import { createBlobSourceResolver } from '../../src/parallax/source-resolver'

function response(body: BodyInit | null, status = 200): Response {
  return new Response(body, { status })
}

describe('createBlobSourceResolver', () => {
  it('fetches a remote image once and reuses the object URL', async () => {
    const fetchImpl = vi.fn(async () => response(new Blob(['photo'])))
    const createObjectUrl = vi.fn(() => 'blob:fake-1')
    const revokeObjectUrl = vi.fn()
    const resolver = createBlobSourceResolver({ fetch: fetchImpl, createObjectUrl, revokeObjectUrl })

    await expect(resolver.resolve('https://example.com/photo.jpg')).resolves.toBe('blob:fake-1')
    await expect(resolver.resolve('https://example.com/photo.jpg')).resolves.toBe('blob:fake-1')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledWith('https://example.com/photo.jpg', {
      credentials: 'include',
      cache: 'force-cache',
    })
    expect(createObjectUrl).toHaveBeenCalledTimes(1)
  })

  it('passes data URLs through without fetching', async () => {
    const fetchImpl = vi.fn(async () => response(new Blob(['photo'])))
    const resolver = createBlobSourceResolver({
      fetch: fetchImpl,
      createObjectUrl: () => 'blob:unused',
      revokeObjectUrl: () => {},
    })
    await expect(resolver.resolve('data:image/png;base64,abc')).resolves.toBe('data:image/png;base64,abc')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects page blob URLs that were not converted by the content script', async () => {
    const resolver = createBlobSourceResolver({
      fetch: async () => response(new Blob(['photo'])),
      createObjectUrl: () => 'blob:unused',
      revokeObjectUrl: () => {},
    })
    await expect(resolver.resolve('blob:https://example.com/abc')).rejects.toThrow('内容脚本')
  })

  it('rejects non-OK responses and oversized images', async () => {
    const notFound = createBlobSourceResolver({
      fetch: async () => response(null, 404),
      createObjectUrl: () => 'blob:unused',
      revokeObjectUrl: () => {},
    })
    await expect(notFound.resolve('https://example.com/missing.jpg')).rejects.toThrow('HTTP 404')

    const tooLarge = createBlobSourceResolver({
      fetch: async () => response(new Blob(['too large'])),
      createObjectUrl: () => 'blob:unused',
      revokeObjectUrl: () => {},
      maxBytes: 1,
    })
    await expect(tooLarge.resolve('https://example.com/large.jpg')).rejects.toThrow('图片过大')
  })

  it('revokes every cached object URL on dispose', async () => {
    const revokeObjectUrl = vi.fn()
    const resolver = createBlobSourceResolver({
      fetch: async () => response(new Blob(['a'])),
      createObjectUrl: () => 'blob:fake-1',
      revokeObjectUrl,
    })
    await resolver.resolve('https://example.com/a.jpg')
    resolver.dispose()
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:fake-1')
    expect(revokeObjectUrl).toHaveBeenCalledTimes(1)
  })
})
