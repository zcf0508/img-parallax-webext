import type { ModelChoice } from '../core/types'
import { cdnModelUrl, normalizeCdnBaseUrl } from '../core/cdn'
import { errorMessage } from '../core/errors'
import type { VendorModelOption, VendorModelSpec, VendorModule } from './vendor'

export interface ModelSourceSettings {
  readonly model: ModelChoice
  readonly cdnBaseUrl: string
  readonly useCdn: boolean
}

export interface ModelOption {
  readonly option: VendorModelOption
  readonly source: 'builtin' | 'cdn'
  readonly label: string
  readonly url?: string
}

export interface PreparedModel {
  readonly option: VendorModelOption
  readonly source: 'builtin' | 'cdn' | 'builtin-fallback'
  readonly label: string
  readonly url?: string
  readonly fallbackError?: string
}

export function cdnModelSpec(model: ModelChoice, baseUrl: string): VendorModelSpec {
  const base = normalizeCdnBaseUrl(baseUrl)
  if (model === 'fastdepth') {
    return {
      url: cdnModelUrl(base, 'fastdepth-320x256.onnx'),
      label: 'FastDepth (CDN)',
      bytes: 5_420_454,
      inputName: 'input.1',
      outputName: '424',
      fixedSize: [320, 256],
      normalization: 'unit',
      output: { kind: 'metric', near: 0.6, far: 8 },
    }
  }
  return {
    url: cdnModelUrl(base, 'depth-anything-v2-small-q4f16.onnx'),
    label: 'Depth Anything V2 small (CDN)',
    bytes: 19_126_267,
    inputName: 'pixel_values',
    outputName: 'predicted_depth',
    multiple: 14,
    normalization: 'imagenet',
    output: { kind: 'relative' },
    requiresF16: true,
  }
}

export function modelOption(settings: ModelSourceSettings): ModelOption {
  if (!settings.useCdn)
    return {
      option: settings.model,
      source: 'builtin',
      label: settings.model === 'fastdepth' ? 'FastDepth（内置）' : 'Depth Anything V2（内置）',
    }
  const spec = cdnModelSpec(settings.model, settings.cdnBaseUrl)
  return {
    option: spec,
    source: 'cdn',
    label: spec.label ?? settings.model,
    url: String(spec.url),
  }
}

/**
 * Warm the selected model before mounting the element. When a custom CDN
 * fails, the packaged model is used instead so the extension still works.
 */
export async function prepareVendorModel(
  vendor: VendorModule,
  settings: ModelSourceSettings,
  onProgress?: (progress: { loaded: number; total?: number }) => void,
): Promise<PreparedModel> {
  if (onProgress)
    vendor.configure({ onProgress })
  const primary = modelOption(settings)
  try {
    await vendor.preload(primary.option)
    return primary
  }
  catch (error) {
    if (primary.source !== 'cdn')
      throw error
    const fallback = modelOption({ ...settings, useCdn: false })
    try {
      await vendor.preload(fallback.option)
      return {
        ...fallback,
        source: 'builtin-fallback',
        fallbackError: errorMessage(error),
      }
    }
    catch (fallbackError) {
      throw new Error(`CDN 模型加载失败：${errorMessage(error)}；内置模型也失败：${errorMessage(fallbackError)}`)
    }
  }
}
