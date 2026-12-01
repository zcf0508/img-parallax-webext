import { describe, expect, it, vi } from 'vitest'
import { cdnModelSpec, modelOption, prepareVendorModel } from '../../src/parallax/model-source'
import type { VendorModule } from '../../src/parallax/vendor'

const CDN = 'https://models.example.com/base/'

function vendor(overrides: Partial<VendorModule> = {}): VendorModule {
  return {
    configure: vi.fn(),
    defineImgAutoParallax: vi.fn(),
    preload: vi.fn(async () => {}),
    ...overrides,
  }
}

describe('cdnModelSpec', () => {
  it('builds the FastDepth spec from the CDN root', () => {
    const spec = cdnModelSpec('fastdepth', CDN)
    expect(spec).toMatchObject({
      url: `${CDN}models/fastdepth-320x256.onnx`,
      inputName: 'input.1',
      outputName: '424',
      fixedSize: [320, 256],
      normalization: 'unit',
      output: { kind: 'metric', near: 0.6, far: 8 },
    })
  })

  it('builds the Depth Anything spec and keeps the f16 requirement', () => {
    const spec = cdnModelSpec('depth-anything', CDN)
    expect(spec).toMatchObject({
      url: `${CDN}models/depth-anything-v2-small-q4f16.onnx`,
      inputName: 'pixel_values',
      outputName: 'predicted_depth',
      multiple: 14,
      normalization: 'imagenet',
      requiresF16: true,
    })
    expect(spec.fallback).toBeUndefined()
  })
})

describe('modelOption', () => {
  it('uses a preset when CDN is off', () => {
    expect(modelOption({ model: 'fastdepth', cdnBaseUrl: CDN, useCdn: false })).toMatchObject({
      option: 'fastdepth',
      source: 'builtin',
    })
  })

  it('uses a spec object when CDN is on', () => {
    const option = modelOption({ model: 'fastdepth', cdnBaseUrl: CDN, useCdn: true })
    expect(option.source).toBe('cdn')
    expect(option.url).toBe(`${CDN}models/fastdepth-320x256.onnx`)
    expect(typeof option.option).toBe('object')
  })
})

describe('prepareVendorModel', () => {
  it('preloads the CDN model and keeps the CDN option', async () => {
    const fake = vendor()
    const prepared = await prepareVendorModel(fake, { model: 'fastdepth', cdnBaseUrl: CDN, useCdn: true })
    expect(prepared.source).toBe('cdn')
    expect(fake.preload).toHaveBeenCalledWith(expect.objectContaining({
      url: `${CDN}models/fastdepth-320x256.onnx`,
    }))
  })

  it('falls back to the packaged model when the CDN fails', async () => {
    const preload = vi.fn(async (option?: unknown) => {
      if (typeof option === 'object')
        throw new Error('CDN offline')
    })
    const fake = vendor({ preload })
    const prepared = await prepareVendorModel(fake, { model: 'fastdepth', cdnBaseUrl: CDN, useCdn: true })
    expect(prepared.source).toBe('builtin-fallback')
    expect(prepared.fallbackError).toBe('CDN offline')
    expect(preload).toHaveBeenNthCalledWith(2, 'fastdepth')
  })

  it('falls back to the same packaged model when the CDN fails', async () => {
    const preload = vi.fn(async (option?: unknown) => {
      if (typeof option === 'object')
        throw new Error('CDN offline')
    })
    const fake = vendor({ preload })
    const prepared = await prepareVendorModel(fake, { model: 'depth-anything', cdnBaseUrl: CDN, useCdn: true })
    expect(prepared.source).toBe('builtin-fallback')
    expect(prepared.option).toBe('depth-anything')
    expect(preload).toHaveBeenNthCalledWith(2, 'depth-anything')
  })

  it('throws a combined error when both CDN and packaged models fail', async () => {
    const fake = vendor({
      preload: vi.fn(async () => {
        throw new Error('no model')
      }),
    })
    await expect(prepareVendorModel(fake, { model: 'fastdepth', cdnBaseUrl: CDN, useCdn: true }))
      .rejects.toThrow('CDN 模型加载失败：no model；内置模型也失败：no model')
  })

  it('does not attempt a CDN fallback when the built-in model fails', async () => {
    const fake = vendor({
      preload: vi.fn(async () => {
        throw new Error('built-in missing')
      }),
    })
    await expect(prepareVendorModel(fake, { model: 'fastdepth', cdnBaseUrl: CDN, useCdn: false }))
      .rejects.toThrow('built-in missing')
  })
})
