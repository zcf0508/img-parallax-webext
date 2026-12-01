import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatDuration,
  initialDiagnostics,
  isDiagnosticsReport,
  reduceDiagnostics,
} from '../../src/core/diagnostics'
import type { DiagnosticsReport } from '../../src/core/diagnostics'

function report(): DiagnosticsReport {
  return {
    webgpu: { status: 'ok', detail: 'WebGPU' },
    wasm: { status: 'ok', detail: 'WASM' },
    model: { status: 'ok', detail: 'Model' },
    runtime: { status: 'ok', detail: 'Runtime' },
    startedAt: 1,
    finishedAt: 2,
  }
}

describe('diagnostics reducer', () => {
  it('starts with four pending checks', () => {
    const state = initialDiagnostics()
    expect(state.webgpu.status).toBe('pending')
    expect(state.wasm.status).toBe('pending')
    expect(state.model.status).toBe('pending')
    expect(state.runtime.status).toBe('pending')
    expect(state.startedAt).toBe(0)
  })

  it('resets all checks on start', () => {
    const state = reduceDiagnostics(report(), { type: 'start', at: 42 })
    expect(state.webgpu.status).toBe('pending')
    expect(state.finishedAt).toBeUndefined()
    expect(state.startedAt).toBe(42)
  })

  it('updates one check without mutating the previous report', () => {
    const before = initialDiagnostics()
    const after = reduceDiagnostics(before, {
      type: 'check',
      check: 'wasm',
      result: { status: 'ok', detail: '已打包', durationMs: 12 },
    })
    expect(before.wasm.status).toBe('pending')
    expect(after.wasm).toEqual({ status: 'ok', detail: '已打包', durationMs: 12 })
    expect(after.webgpu).toBe(before.webgpu)
  })

  it('formats model progress with and without a total', () => {
    const withTotal = reduceDiagnostics(initialDiagnostics(), {
      type: 'model-progress',
      loaded: 1024 * 1024,
      total: 5 * 1024 * 1024,
    })
    expect(withTotal.model.status).toBe('running')
    expect(withTotal.model.detail).toBe('模型下载 1.0 MB / 5.0 MB')
    const withoutTotal = reduceDiagnostics(initialDiagnostics(), {
      type: 'model-progress',
      loaded: 2048,
    })
    expect(withoutTotal.model.detail).toBe('模型下载 2.0 KB')
  })

  it('records the finish time', () => {
    expect(reduceDiagnostics(initialDiagnostics(), { type: 'finish', at: 99 }).finishedAt).toBe(99)
  })
})

describe('diagnostics formatting', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatBytes(Number.NaN)).toBe('未知大小')
  })

  it('formats durations', () => {
    expect(formatDuration(undefined)).toBe('')
    expect(formatDuration(12)).toBe('12 ms')
    expect(formatDuration(1500)).toBe('1.5 s')
  })
})

describe('isDiagnosticsReport', () => {
  it('accepts a complete report and rejects malformed ones', () => {
    expect(isDiagnosticsReport(report())).toBe(true)
    expect(isDiagnosticsReport({ ...report(), webgpu: { status: 'nope', detail: '' } })).toBe(false)
    expect(isDiagnosticsReport({ ...report(), startedAt: 'now' })).toBe(false)
    expect(isDiagnosticsReport(null)).toBe(false)
  })
})
