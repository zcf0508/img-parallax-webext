import { describe, expect, it } from 'vitest'
import { renderDiagnostics, renderLastChecked } from '../../src/options/render'
import type { DiagnosticsReport } from '../../src/core/diagnostics'
import { initialDiagnostics } from '../../src/core/diagnostics'

function report(overrides: Partial<DiagnosticsReport> = {}): DiagnosticsReport {
  return {
    webgpu: { status: 'ok', detail: 'WebGPU 可用', durationMs: 12 },
    wasm: { status: 'ok', detail: '已打包 · 5.0 MB' },
    model: { status: 'running', detail: '模型下载 1.0 MB / 5.0 MB' },
    runtime: { status: 'pending', detail: '等待检测' },
    startedAt: 100,
    ...overrides,
  }
}

describe('renderDiagnostics', () => {
  it('creates four labelled rows for an initial report', () => {
    const container = document.createElement('div')
    renderDiagnostics(container, initialDiagnostics())
    expect(container.querySelectorAll('[data-check]')).toHaveLength(4)
    expect(container.textContent).toContain('WebGPU')
    expect(container.textContent).toContain('WASM 运行时资源')
    expect(container.textContent).toContain('深度模型')
    expect(container.textContent).toContain('推理运行时')
    expect(container.querySelector('[data-check="webgpu"] .check-detail')?.textContent).toBe('等待检测')
  })

  it('updates status, detail and duration in place', () => {
    const container = document.createElement('div')
    renderDiagnostics(container, initialDiagnostics())
    renderDiagnostics(container, report())

    const webgpu = container.querySelector('[data-check="webgpu"]')
    expect(webgpu?.getAttribute('data-status')).toBe('ok')
    expect(webgpu?.querySelector('.check-detail')?.textContent).toBe('WebGPU 可用')
    expect(webgpu?.querySelector('.check-duration')?.textContent).toBe('12 ms')
    expect(container.querySelector('[data-check="model"]')?.getAttribute('data-status')).toBe('running')
    expect(container.querySelectorAll('[data-check]')).toHaveLength(4)
  })

  it('renders the last checked state', () => {
    const element = document.createElement('span')
    renderLastChecked(element, initialDiagnostics())
    expect(element.textContent).toBe('尚未检测')
    renderLastChecked(element, report({ startedAt: 100 }))
    expect(element.textContent).toBe('检测中…')
    renderLastChecked(element, report({ startedAt: 100, finishedAt: 200 }))
    expect(element.textContent).toContain('上次检测')
  })
})
