import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WASM_ASSET_PATH } from '../../src/options/diagnostics-runner'

const vendorRoot = resolve('public', 'vendor', 'img-auto-parallax')

function expectFile(path: string): void {
  const absolute = resolve(vendorRoot, path)
  expect(existsSync(absolute), `${path} should exist`).toBe(true)
  expect(statSync(absolute).size, `${path} should not be empty`).toBeGreaterThan(0)
}

describe('packaged img-auto-parallax vendor assets', () => {
  it('contains the runtime entry, WASM and both models', () => {
    expectFile('dist/index.mjs')
    expectFile('dist/ort-wasm-simd-threaded.asyncify.mjs')
    expectFile('dist/ort-wasm-simd-threaded.asyncify.wasm')
    expectFile('models/fastdepth-320x256.onnx')
    expectFile('models/depth-anything-v2-small-q4f16.onnx')
    expectFile('LICENSE.md')
    expectFile('models/NOTICE.md')
  })

  it('resolves the diagnostics WASM path inside the vendor directory', () => {
    const absolute = resolve('public', WASM_ASSET_PATH)
    expect(existsSync(absolute)).toBe(true)
    expect(statSync(absolute).size).toBeGreaterThan(0)
  })
})
