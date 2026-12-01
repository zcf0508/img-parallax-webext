export const DEFAULT_CDN_BASE_URL = 'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.2.0/'

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost'
    || hostname === '127.0.0.1'
    || hostname === '[::1]'
    || hostname === '::1'
}

export function normalizeCdnBaseUrl(value: unknown): string {
  if (typeof value !== 'string')
    return DEFAULT_CDN_BASE_URL
  const trimmed = value.trim()
  if (!trimmed)
    return DEFAULT_CDN_BASE_URL
  let url: URL
  try {
    url = new URL(trimmed)
  }
  catch {
    return DEFAULT_CDN_BASE_URL
  }
  if (url.username || url.password)
    return DEFAULT_CDN_BASE_URL
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname)))
    return DEFAULT_CDN_BASE_URL
  url.hash = ''
  url.search = ''
  if (!url.pathname.endsWith('/'))
    url.pathname += '/'
  return url.href
}

export function cdnModelUrl(baseUrl: string, file: string): string {
  return `${normalizeCdnBaseUrl(baseUrl)}models/${file}`
}
