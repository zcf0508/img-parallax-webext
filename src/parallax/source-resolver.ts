export interface SourceResolverDeps {
  readonly fetch: (input: string, init?: RequestInit) => Promise<Response>
  readonly createObjectUrl: (blob: Blob) => string
  readonly revokeObjectUrl: (url: string) => void
  readonly maxBytes?: number
}

export interface SourceResolver {
  resolve: (url: string) => Promise<string>
  dispose: () => void
}

const DEFAULT_MAX_BYTES = 40 * 1024 * 1024

export function createBlobSourceResolver(deps: SourceResolverDeps): SourceResolver {
  const maxBytes = deps.maxBytes ?? DEFAULT_MAX_BYTES
  const cache = new Map<string, string>()

  return {
    async resolve(url) {
      if (url.startsWith('data:'))
        return url
      const cached = cache.get(url)
      if (cached)
        return cached
      if (url.startsWith('blob:'))
        throw new Error('页面内 blob 图片需要先由内容脚本转换。')
      const response = await deps.fetch(url, { credentials: 'include', cache: 'force-cache' })
      if (!response.ok)
        throw new Error(`图片加载失败（HTTP ${response.status}）。`)
      const blob = await response.blob()
      if (blob.size > maxBytes)
        throw new Error('图片过大，无法生成视差。')
      const objectUrl = deps.createObjectUrl(blob)
      cache.set(url, objectUrl)
      return objectUrl
    },

    dispose() {
      for (const url of cache.values())
        deps.revokeObjectUrl(url)
      cache.clear()
    },
  }
}
