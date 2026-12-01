import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { checkWasmAsset } from '../../src/options/diagnostics-real'

describe('checkWasmAsset', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reports the packaged WASM size from a HEAD response', async () => {
    const fetchMock = vi.fn(async () => new Response(null, {
      status: 200,
      headers: { 'content-length': '12345' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await checkWasmAsset('vendor/img-auto-parallax/dist/ort-wasm-simd-threaded.asyncify.wasm')

    expect(result.available).toBe(true)
    expect(result.bytes).toBe(12345)
    expect(result.detail).toContain('12.1 KB')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), { method: 'HEAD' })
  })

  it('falls back to a GET when HEAD has no content length', async () => {
    const fetchMock = vi.fn(async (_input: string, init?: RequestInit) => {
      if (init?.method === 'HEAD')
        return new Response(null, { status: 200 })
      return new Response(new Blob(['wasm']), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await checkWasmAsset('vendor/img-auto-parallax/dist/ort-wasm-simd-threaded.asyncify.wasm')

    expect(result.available).toBe(true)
    expect(result.bytes).toBe(4)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports a missing or failed asset', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    const result = await checkWasmAsset('vendor/img-auto-parallax/dist/ort-wasm-simd-threaded.asyncify.wasm')
    expect(result.available).toBe(false)
    expect(result.detail).toContain('404')
  })
})
