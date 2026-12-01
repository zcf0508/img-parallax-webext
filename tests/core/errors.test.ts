import { describe, expect, it } from 'vitest'
import { errorChain, errorMessage, formatActivationError, formatRuntimeError } from '../../src/core/errors'

describe('errorMessage', () => {
  it('extracts messages from common error shapes', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom')
    expect(errorMessage('plain')).toBe('plain')
    expect(errorMessage({ message: 'object message' })).toBe('object message')
    expect(errorMessage(42)).toBe('42')
    expect(errorMessage(undefined)).toBe('undefined')
  })
})

describe('errorChain', () => {
  it('walks nested causes without repeating messages', () => {
    const root = new Error('root')
    const middle = new Error('middle', { cause: root })
    const outer = new Error('outer', { cause: middle })
    expect(errorChain(outer)).toEqual(['outer', 'middle', 'root'])
    expect(errorChain(new Error('root', { cause: new Error('root') }))).toEqual(['root'])
  })
})

describe('formatActivationError', () => {
  it('turns common failures into actionable Chinese messages', () => {
    expect(formatActivationError(new Error('WebGPU is not available'))).toContain('WebGPU')
    expect(formatActivationError(new Error('loading timeout'))).toContain('超时')
    expect(formatActivationError(new Error('blocked by Content Security Policy'))).toContain('安全策略')
    expect(formatActivationError(new Error('Failed to fetch'))).toContain('跨域')
    expect(formatActivationError(new Error('HTTP 403'))).toContain('跨域')
  })

  it('keeps an unexpected error detail', () => {
    expect(formatActivationError(new Error('weird'))).toBe('无法启用视差：weird')
  })
})

describe('formatRuntimeError', () => {
  it('labels WebGPU, WASM and model failures', () => {
    expect(formatRuntimeError(new Error('WebGPU is not available'))).toContain('WebGPU 不可用')
    expect(formatRuntimeError(new Error('WebAssembly compile failed'))).toContain('WASM 加载失败')
    expect(formatRuntimeError(new Error('ONNX model missing'))).toContain('模型加载失败')
  })

  it('uses the deepest cause for classification', () => {
    const error = new Error('Could not create session', {
      cause: new Error('WebAssembly compile failed'),
    })
    expect(formatRuntimeError(error)).toContain('WASM 加载失败')
  })
})
