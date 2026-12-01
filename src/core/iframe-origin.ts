export function originOf(url: string): string {
  const parsed = new URL(url)
  if (parsed.origin !== 'null')
    return parsed.origin
  return `${parsed.protocol}//${parsed.host}`
}
