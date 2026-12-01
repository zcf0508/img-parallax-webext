import type { CheckName, CheckResult, DiagnosticsEvent, DiagnosticsReport } from '../core/diagnostics'
import { formatBytes, initialDiagnostics, reduceDiagnostics } from '../core/diagnostics'
import type { ModelChoice } from '../core/types'
import type { ModelProgress } from '../parallax/vendor'
import { errorMessage } from '../core/errors'

export const WASM_ASSET_PATH = 'vendor/img-auto-parallax/dist/ort-wasm-simd-threaded.asyncify.wasm'

export interface WebGpuCheck {
  readonly available: boolean
  readonly f16: boolean
  readonly detail: string
}

export interface AssetCheck {
  readonly available: boolean
  readonly bytes: number
  readonly detail: string
}

export interface RuntimeCheck {
  readonly supported: boolean
  readonly detail: string
  readonly error?: string
}

export interface DiagnosticsDeps {
  readonly checkWebGpu: () => Promise<WebGpuCheck>
  readonly checkWasmAsset: (path: string) => Promise<AssetCheck>
  readonly loadRuntime: (model: ModelChoice, cdnBaseUrl: string, useCdn: boolean, onProgress: (progress: ModelProgress) => void) => Promise<RuntimeCheck>
}

export type DiagnosticsEmit = (event: DiagnosticsEvent) => void

function duration(startedAt: number, now: () => number): number {
  return Math.max(0, now() - startedAt)
}

export async function runDiagnostics(
  deps: DiagnosticsDeps,
  model: ModelChoice,
  cdnBaseUrl: string,
  useCdn: boolean,
  emit: DiagnosticsEmit,
  now: () => number = Date.now,
): Promise<DiagnosticsReport> {
  const start = now()
  emit({ type: 'start', at: start })
  let report = reduceDiagnostics(initialDiagnostics(), { type: 'start', at: start })
  const update = (check: CheckName, result: CheckResult): void => {
    const event: DiagnosticsEvent = { type: 'check', check, result }
    report = reduceDiagnostics(report, event)
    emit(event)
  }

  update('webgpu', { status: 'running', detail: '正在检测 WebGPU…' })
  const webgpuStarted = now()
  let webgpu: WebGpuCheck
  try {
    webgpu = await deps.checkWebGpu()
  }
  catch (error) {
    webgpu = { available: false, f16: false, detail: errorMessage(error) }
  }
  update('webgpu', {
    status: webgpu.available ? 'ok' : 'error',
    detail: webgpu.detail,
    durationMs: duration(webgpuStarted, now),
  })

  update('wasm', { status: 'running', detail: '正在检查打包的 ONNX Runtime WASM…' })
  const wasmStarted = now()
  let wasm: AssetCheck
  try {
    wasm = await deps.checkWasmAsset(WASM_ASSET_PATH)
  }
  catch (error) {
    wasm = { available: false, bytes: 0, detail: errorMessage(error) }
  }
  update('wasm', {
    status: wasm.available ? 'ok' : 'error',
    detail: wasm.detail,
    durationMs: duration(wasmStarted, now),
  })

  if (!webgpu.available || !wasm.available) {
    const reason = !webgpu.available ? 'WebGPU 不可用，已跳过模型加载。' : 'WASM 资源不可用，已跳过模型加载。'
    update('model', { status: 'skipped', detail: reason })
    update('runtime', { status: 'skipped', detail: reason })
    const finished = now()
    emit({ type: 'finish', at: finished })
    return reduceDiagnostics(report, { type: 'finish', at: finished })
  }

  update('model', { status: 'running', detail: '正在加载深度模型…' })
  update('runtime', { status: 'running', detail: '正在初始化 WASM + WebGPU 会话…' })
  const runtimeStarted = now()
  let runtime: RuntimeCheck
  try {
    runtime = await deps.loadRuntime(model, cdnBaseUrl, useCdn, (progress) => {
      const event: DiagnosticsEvent = progress.total === undefined
        ? { type: 'model-progress', loaded: progress.loaded }
        : { type: 'model-progress', loaded: progress.loaded, total: progress.total }
      report = reduceDiagnostics(report, event)
      emit(event)
    })
  }
  catch (error) {
    runtime = { supported: false, detail: errorMessage(error), error: errorMessage(error) }
  }

  if (runtime.supported) {
    update('model', {
      status: 'ok',
      detail: `模型已加载${wasm.bytes > 0 ? ` · ${formatBytes(wasm.bytes)} WASM` : ''}`,
      durationMs: duration(runtimeStarted, now),
    })
    update('runtime', {
      status: 'ok',
      detail: runtime.detail,
      durationMs: duration(runtimeStarted, now),
    })
  }
  else {
    const detail = runtime.error ?? runtime.detail
    update('model', {
      status: 'error',
      detail: `模型未完成加载：${detail}`,
      durationMs: duration(runtimeStarted, now),
    })
    update('runtime', {
      status: 'error',
      detail: runtime.detail,
      durationMs: duration(runtimeStarted, now),
    })
  }

  const finished = now()
  emit({ type: 'finish', at: finished })
  return reduceDiagnostics(report, { type: 'finish', at: finished })
}
