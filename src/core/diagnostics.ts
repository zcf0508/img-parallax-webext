export type CheckName = 'webgpu' | 'wasm' | 'model' | 'runtime'

export type CheckStatus = 'pending' | 'running' | 'ok' | 'warn' | 'error' | 'skipped'

export interface CheckResult {
  readonly status: CheckStatus
  readonly detail: string
  readonly durationMs?: number
}

export interface DiagnosticsReport {
  readonly webgpu: CheckResult
  readonly wasm: CheckResult
  readonly model: CheckResult
  readonly runtime: CheckResult
  readonly startedAt: number
  readonly finishedAt?: number
}

export type DiagnosticsEvent =
  | { readonly type: 'start'; readonly at: number }
  | { readonly type: 'check'; readonly check: CheckName; readonly result: CheckResult }
  | { readonly type: 'model-progress'; readonly loaded: number; readonly total?: number }
  | { readonly type: 'finish'; readonly at: number }

const PENDING: CheckResult = { status: 'pending', detail: '等待检测' }

export function initialDiagnostics(): DiagnosticsReport {
  return {
    webgpu: PENDING,
    wasm: PENDING,
    model: PENDING,
    runtime: PENDING,
    startedAt: 0,
  }
}

export function reduceDiagnostics(state: DiagnosticsReport, event: DiagnosticsEvent): DiagnosticsReport {
  switch (event.type) {
    case 'start':
      return {
        ...initialDiagnostics(),
        startedAt: event.at,
      }
    case 'check':
      return {
        ...state,
        [event.check]: event.result,
      }
    case 'model-progress': {
      const total = event.total && event.total > 0 ? event.total : undefined
      const detail = total
        ? `模型下载 ${formatBytes(event.loaded)} / ${formatBytes(total)}`
        : `模型下载 ${formatBytes(event.loaded)}`
      return {
        ...state,
        model: { status: 'running', detail },
      }
    }
    case 'finish':
      return {
        ...state,
        finishedAt: event.at,
      }
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0)
    return '未知大小'
  if (bytes < 1024)
    return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatDuration(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0)
    return ''
  if (ms < 1000)
    return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(1)} s`
}

function isCheckStatus(value: unknown): value is CheckStatus {
  return value === 'pending'
    || value === 'running'
    || value === 'ok'
    || value === 'warn'
    || value === 'error'
    || value === 'skipped'
}

function isCheckResult(value: unknown): value is CheckResult {
  if (typeof value !== 'object' || value === null)
    return false
  const record = value as Record<string, unknown>
  return isCheckStatus(record.status)
    && typeof record.detail === 'string'
    && (record.durationMs === undefined || (typeof record.durationMs === 'number' && Number.isFinite(record.durationMs)))
}

export function isDiagnosticsReport(value: unknown): value is DiagnosticsReport {
  if (typeof value !== 'object' || value === null)
    return false
  const record = value as Record<string, unknown>
  return isCheckResult(record.webgpu)
    && isCheckResult(record.wasm)
    && isCheckResult(record.model)
    && isCheckResult(record.runtime)
    && typeof record.startedAt === 'number'
    && Number.isFinite(record.startedAt)
    && (record.finishedAt === undefined || (typeof record.finishedAt === 'number' && Number.isFinite(record.finishedAt)))
}
