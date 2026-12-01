export function errorMessage(error: unknown): string {
  if (error instanceof Error)
    return error.message
  if (typeof Event !== 'undefined' && error instanceof Event)
    return error.type
  if (typeof error === 'string')
    return error
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string')
    return error.message
  return String(error)
}

export function errorChain(error: unknown): string[] {
  const messages: string[] = []
  let current: unknown = error
  for (let depth = 0; depth < 4; depth += 1) {
    const message = errorMessage(current)
    if (message && !messages.includes(message))
      messages.push(message)
    if (typeof current === 'object' && current !== null && 'cause' in current)
      current = current.cause
    else
      break
  }
  return messages
}

export function formatActivationError(error: unknown): string {
  const message = errorMessage(error)
  if (/webgpu|gpu adapter|shader-f16|adapter is available/i.test(message))
    return '此设备不支持所需的 WebGPU 功能。'
  if (/timeout|timed out/i.test(message))
    return '加载超时，请重试。'
  if (/csp|content security policy/i.test(message))
    return '页面的安全策略阻止了视差运行时加载。'
  if (/fetch|network|cors|cross-origin|failed to load|http \d{3}/i.test(message))
    return '无法读取这张图片，可能受跨域、登录或防盗链限制。'
  return `无法启用视差：${message}`
}

export function formatRuntimeError(error: unknown): string {
  const messages = errorChain(error)
  const message = messages.at(-1) ?? errorMessage(error)
  if (/webgpu|gpu adapter|shader-f16|adapter is available/i.test(message))
    return `WebGPU 不可用：${message}`
  if (/wasm|webassembly/i.test(message))
    return `WASM 加载失败：${message}`
  if (/model|onnx/i.test(message))
    return `模型加载失败：${message}`
  return message
}
