import { describe, expect, it } from 'vitest'
import { isVendorModule } from '../../src/parallax/vendor'

describe('isVendorModule', () => {
  it('accepts the functions the extension uses', () => {
    expect(isVendorModule({
      configure: () => {},
      defineImgAutoParallax: () => {},
      preload: async () => {},
    })).toBe(true)
  })

  it('rejects missing or non-function exports', () => {
    expect(isVendorModule(null)).toBe(false)
    expect(isVendorModule({})).toBe(false)
    expect(isVendorModule({
      configure: () => {},
      defineImgAutoParallax: () => {},
    })).toBe(false)
    expect(isVendorModule({
      configure: 'nope',
      defineImgAutoParallax: () => {},
      preload: async () => {},
    })).toBe(false)
  })
})
