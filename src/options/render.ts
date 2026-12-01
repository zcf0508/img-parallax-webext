import type { CheckName, DiagnosticsReport } from '../core/diagnostics'
import { formatDuration } from '../core/diagnostics'

const CHECKS: ReadonlyArray<{ name: CheckName; label: string }> = [
  { name: 'webgpu', label: 'WebGPU' },
  { name: 'wasm', label: 'WASM 运行时资源' },
  { name: 'model', label: '深度模型' },
  { name: 'runtime', label: '推理运行时' },
]

function ensureRow(container: HTMLElement, name: CheckName, label: string): HTMLElement {
  const existing = container.querySelector<HTMLElement>(`[data-check="${name}"]`)
  if (existing)
    return existing
  const doc = container.ownerDocument
  const row = doc.createElement('div')
  row.className = 'check'
  row.dataset.check = name
  const dot = doc.createElement('span')
  dot.className = 'check-dot'
  dot.dataset.status = 'pending'
  const copy = doc.createElement('div')
  copy.className = 'check-copy'
  const title = doc.createElement('div')
  title.className = 'check-label'
  title.textContent = label
  const detail = doc.createElement('div')
  detail.className = 'check-detail'
  detail.textContent = '等待检测'
  const duration = doc.createElement('span')
  duration.className = 'check-duration'
  copy.append(title, detail)
  row.append(dot, copy, duration)
  container.append(row)
  return row
}

export function renderDiagnostics(container: HTMLElement, report: DiagnosticsReport): void {
  for (const { name, label } of CHECKS) {
    const row = ensureRow(container, name, label)
    const result = report[name]
    row.dataset.status = result.status
    const dot = row.querySelector<HTMLElement>('.check-dot')
    if (dot)
      dot.dataset.status = result.status
    const detail = row.querySelector<HTMLElement>('.check-detail')
    if (detail)
      detail.textContent = result.detail
    const duration = row.querySelector<HTMLElement>('.check-duration')
    if (duration)
      duration.textContent = formatDuration(result.durationMs)
  }
}

export function renderLastChecked(element: HTMLElement, report: DiagnosticsReport): void {
  if (report.finishedAt !== undefined) {
    element.textContent = `上次检测：${new Date(report.finishedAt).toLocaleString('zh-CN')}`
    return
  }
  if (report.startedAt > 0) {
    element.textContent = '检测中…'
    return
  }
  element.textContent = '尚未检测'
}
