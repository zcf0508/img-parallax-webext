export interface PageImageResolverDeps {
  readonly fetch: (input: string, init?: RequestInit) => Promise<Response>
  readonly readAsDataUrl: (blob: Blob) => Promise<string>
  readonly maxBytes?: number
}

const DEFAULT_MAX_BYTES = 40 * 1024 * 1024

function defaultReadAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string')
        resolve(reader.result)
      else
        reject(new Error('无法读取图片数据。'))
    })
    reader.addEventListener('error', () => reject(reader.error ?? new Error('无法读取图片数据。')))
    reader.readAsDataURL(blob)
  })
}

export function createPageImageResolver(deps: PageImageResolverDeps): (src: string) => Promise<string> {
  const maxBytes = deps.maxBytes ?? DEFAULT_MAX_BYTES
  return async (src: string): Promise<string> => {
    if (!src.startsWith('blob:'))
      return src
    const response = await deps.fetch(src)
    if (!response.ok)
      throw new Error(`无法读取页面内的图片（HTTP ${response.status}）。`)
    const blob = await response.blob()
    if (blob.size > maxBytes)
      throw new Error('图片过大，无法生成视差。')
    return deps.readAsDataUrl(blob)
  }
}

export const resolvePageImageUrl = createPageImageResolver({
  fetch: (input, init) => fetch(input, init),
  readAsDataUrl: defaultReadAsDataUrl,
})
