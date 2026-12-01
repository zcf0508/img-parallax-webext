import { describe, expect, it, vi } from 'vitest'
import type { DiagnosticsDeps, WebGpuCheck } from '../../src/options/diagnostics-runner'
import { WASM_ASSET_PATH, runDiagnostics } from '../../src/options/diagnostics-runner'
import type { DiagnosticsEvent } from '../../src/core/diagnostics'
import type { ModelChoice } from '../../src/core/types'
import type { ModelProgress } from '../../src/parallax/vendor'

function deps(overrides: Partial<DiagnosticsDeps> = {}): DiagnosticsDeps {
  return {
    checkWebGpu: async (): Promise<WebGpuCheck> => ({ available: true, f16: true, detail: 'WebGPU 可用' }),
    checkWasmAsset: async () => ({ available: true, bytes: 5 * 1024 * 1024, detail: '已打包 · 5.0 MB' }),
    loadRuntime: async (_model: ModelChoice, _cdnBaseUrl: string, _useCdn: boolean, onProgress: (progress: ModelProgress) => void) => {
      onProgress({ loaded: 1024, total: 2048 })
      return { supported: true, detail: '运行时可用' }
    },
    ...overrides,
  }
}

function clock(): { now: () => number; advance: (ms: number) => void } {
  let value = 1000
  return {
    now: () => value,
    advance: (ms) => {
      value += ms
    },
  }
}

describe('runDiagnostics', () => {
  it('runs WebGPU, WASM, model and runtime checks in order', async () => {
    const time = clock()
    const events: DiagnosticsEvent[] = []
    const loadRuntime = vi.fn(async (_model: ModelChoice, _cdnBaseUrl: string, _useCdn: boolean, onProgress: (progress: ModelProgress) => void) => {
      time.advance(500)
      onProgress({ loaded: 1024, total: 2048 })
      time.advance(500)
      return { supported: true, detail: '运行时可用' }
    })
    const report = await runDiagnostics(
      deps({ loadRuntime }),
      'fastdepth',
      'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/',
      false,
      event => events.push(event),
      time.now,
    )

    expect(report.webgpu.status).toBe('ok')
    expect(report.wasm.status).toBe('ok')
    expect(report.model.status).toBe('ok')
    expect(report.model.detail).toContain('5.0 MB WASM')
    expect(report.runtime.status).toBe('ok')
    expect(report.startedAt).toBe(1000)
    expect(report.finishedAt).toBeGreaterThan(1000)
    expect(loadRuntime).toHaveBeenCalledWith('fastdepth', 'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/', false, expect.any(Function))
    expect(events.some(event => event.type === 'model-progress')).toBe(true)
    expect(events.at(-1)?.type).toBe('finish')
  })

  it('passes the selected CDN settings to the runtime loader', async () => {
    const loadRuntime = vi.fn(async (_model: ModelChoice, _cdnBaseUrl: string, _useCdn: boolean) => ({
      supported: true,
      detail: 'CDN 模型已加载',
    }))
    await runDiagnostics(
      deps({ loadRuntime }),
      'depth-anything',
      'https://models.example.com/base/',
      true,
      () => {},
      clock().now,
    )

    expect(loadRuntime).toHaveBeenCalledWith(
      'depth-anything',
      'https://models.example.com/base/',
      true,
      expect.any(Function),
    )
  })

  it('checks WASM but skips model loading when WebGPU is unavailable', async () => {
    const loadRuntime = vi.fn()
    const report = await runDiagnostics(
      deps({
        checkWebGpu: async () => ({ available: false, f16: false, detail: '没有适配器' }),
        loadRuntime,
      }),
      'fastdepth',
      'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/',
      false,
      () => {},
      clock().now,
    )

    expect(report.webgpu.status).toBe('error')
    expect(report.wasm.status).toBe('ok')
    expect(report.model.status).toBe('skipped')
    expect(report.runtime.status).toBe('skipped')
    expect(loadRuntime).not.toHaveBeenCalled()
  })

  it('skips runtime when the WASM asset is missing', async () => {
    const loadRuntime = vi.fn()
    const report = await runDiagnostics(
      deps({
        checkWasmAsset: async path => ({
          available: false,
          bytes: 0,
          detail: path === WASM_ASSET_PATH ? 'WASM 资源为空' : 'wrong path',
        }),
        loadRuntime,
      }),
      'fastdepth',
      'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/',
      false,
      () => {},
      clock().now,
    )

    expect(report.wasm.status).toBe('error')
    expect(report.model.status).toBe('skipped')
    expect(report.runtime.status).toBe('skipped')
    expect(loadRuntime).not.toHaveBeenCalled()
  })

  it('reports a runtime failure on both model and runtime rows', async () => {
    const report = await runDiagnostics(
      deps({
        loadRuntime: async () => ({
          supported: false,
          detail: '模型加载失败：WebGPU 会话创建失败',
          error: 'WebGPU 会话创建失败',
        }),
      }),
      'depth-anything',
      'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/',
      false,
      () => {},
      clock().now,
    )

    expect(report.model.status).toBe('error')
    expect(report.model.detail).toContain('WebGPU 会话创建失败')
    expect(report.runtime.status).toBe('error')
  })

  it('turns a thrown WebGPU check into an error and still checks WASM', async () => {
    const report = await runDiagnostics(
      deps({
        checkWebGpu: async () => {
          throw new Error('gpu crashed')
        },
      }),
      'fastdepth',
      'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/',
      false,
      () => {},
      clock().now,
    )

    expect(report.webgpu.status).toBe('error')
    expect(report.webgpu.detail).toContain('gpu crashed')
    expect(report.wasm.status).toBe('ok')
    expect(report.model.status).toBe('skipped')
  })
})
