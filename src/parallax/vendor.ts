import { extensionUrl } from '../utils/extension-url'

export interface ModelProgress {
  readonly loaded: number
  readonly total?: number
}

export interface VendorConfigureOptions {
  readonly model?: string
  readonly onProgress?: (progress: ModelProgress) => void
}

export interface VendorModule {
  configure: (options: VendorConfigureOptions) => void
  defineImgAutoParallax: (tag?: string) => unknown
  preload: (model?: string) => Promise<void>
}

export function isVendorModule(value: unknown): value is VendorModule {
  if (typeof value !== 'object' || value === null)
    return false
  const record = value as Record<string, unknown>
  return typeof record.configure === 'function'
    && typeof record.defineImgAutoParallax === 'function'
    && typeof record.preload === 'function'
}

export async function loadVendorModule(): Promise<VendorModule> {
  const url = extensionUrl('/vendor/img-auto-parallax/dist/index.mjs')
  const value: unknown = await import(/* @vite-ignore */ url)
  if (!isVendorModule(value))
    throw new Error('img-auto-parallax 运行时模块格式不正确。')
  return value
}
