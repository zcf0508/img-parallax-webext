import type { AssetCheck, DiagnosticsDeps, RuntimeCheck, WebGpuCheck } from './diagnostics-runner'
import type { ModelChoice } from '../core/types'
import type { ModelProgress } from '../parallax/vendor'
import { prepareVendorModel } from '../parallax/model-source'
import { formatBytes } from '../core/diagnostics'
import { errorMessage, formatRuntimeError } from '../core/errors'
import { loadVendorModule } from '../parallax/vendor'
import { extensionUrl } from '../utils/extension-url'

interface GpuAdapterLike {
  readonly features: { has: (name: string) => boolean }
  readonly info?: unknown
}

interface GpuLike {
  requestAdapter: () => Promise<GpuAdapterLike | null>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isAdapter(value: unknown): value is GpuAdapterLike {
  if (!isRecord(value))
    return false
  const features = value.features
  return isRecord(features) && typeof features.has === 'function'
}

function readGpu(): GpuLike | null {
  const nav: unknown = navigator
  if (!isRecord(nav))
    return null
  const gpu = nav.gpu
  if (!isRecord(gpu) || typeof gpu.requestAdapter !== 'function')
    return null
  const requestAdapter = gpu.requestAdapter as (this: unknown) => Promise<unknown>
  return {
    async requestAdapter() {
      const value: unknown = await requestAdapter.call(gpu)
      return isAdapter(value) ? value : null
    },
  }
}

function adapterDetail(adapter: GpuAdapterLike, f16: boolean): string {
  const info = isRecord(adapter.info) ? adapter.info : {}
  const vendor = typeof info.vendor === 'string' ? info.vendor : ''
  const architecture = typeof info.architecture === 'string' ? info.architecture : ''
  const name = [vendor, architecture].filter(Boolean).join(' · ')
  return `WebGPU 可用${name ? ` · ${name}` : ''}${f16 ? ' · shader-f16' : ' · 无 shader-f16'}`
}

export async function checkWebGpu(): Promise<WebGpuCheck> {
  const gpu = readGpu()
  if (!gpu)
    return { available: false, f16: false, detail: '浏览器未暴露 WebGPU（navigator.gpu 不可用）。' }
  try {
    const adapter = await gpu.requestAdapter()
    if (!adapter)
      return { available: false, f16: false, detail: '没有可用的 WebGPU 适配器。' }
    const f16 = adapter.features.has('shader-f16')
    return { available: true, f16, detail: adapterDetail(adapter, f16) }
  }
  catch (error) {
    return { available: false, f16: false, detail: formatRuntimeError(error) }
  }
}

export async function checkWasmAsset(path: string): Promise<AssetCheck> {
  const url = extensionUrl(path)
  try {
    let bytes = 0
    const head = await fetch(url, { method: 'HEAD' })
    if (head.ok) {
      const length = Number(head.headers.get('content-length'))
      if (Number.isFinite(length) && length > 0)
        bytes = length
    }
    if (bytes === 0) {
      const full = await fetch(url)
      if (!full.ok)
        throw new Error(`WASM 资源返回 HTTP ${full.status}。`)
      const blob = await full.blob()
      bytes = blob.size
    }
    if (bytes <= 0)
      throw new Error('WASM 资源为空。')
    return { available: true, bytes, detail: `已打包 · ${formatBytes(bytes)}` }
  }
  catch (error) {
    return { available: false, bytes: 0, detail: formatRuntimeError(error) }
  }
}

export async function loadRuntime(
  model: ModelChoice,
  cdnBaseUrl: string,
  useCdn: boolean,
  onProgress: (progress: ModelProgress) => void,
): Promise<RuntimeCheck> {
  try {
    const vendor = await loadVendorModule()
    const prepared = await prepareVendorModel(vendor, { model, cdnBaseUrl, useCdn }, onProgress)
    vendor.configure({ model: prepared.option })
    const sourceDetail = prepared.source === 'cdn'
      ? `CDN 模型已加载：${prepared.url ?? prepared.label}`
      : prepared.source === 'builtin-fallback'
        ? `CDN 加载失败，已回退内置模型${prepared.fallbackError ? `（${prepared.fallbackError}）` : ''}`
        : `内置模型已加载：${prepared.label}`
    return {
      supported: true,
      detail: `${sourceDetail}；WASM 与 WebGPU 会话可用。`,
    }
  }
  catch (error) {
    return {
      supported: false,
      detail: formatRuntimeError(error),
      error: errorMessage(error),
    }
  }
}

export function createDiagnosticsDeps(): DiagnosticsDeps {
  return {
    checkWebGpu,
    checkWasmAsset,
    loadRuntime,
  }
}
