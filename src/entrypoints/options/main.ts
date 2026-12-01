import { browser } from '#imports'
import type { DiagnosticsReport } from '../../core/diagnostics'
import { initialDiagnostics, reduceDiagnostics } from '../../core/diagnostics'
import type { ExtensionSettings } from '../../core/types'
import { DEFAULT_SETTINGS, isModelChoice, mergeSettings } from '../../core/settings'
import { DEFAULT_CDN_BASE_URL } from '../../core/cdn'
import { errorMessage } from '../../core/errors'
import { createDiagnosticsDeps } from '../../options/diagnostics-real'
import { runDiagnostics } from '../../options/diagnostics-runner'
import { loadLastDiagnostics, loadSettings, saveLastDiagnostics, saveSettings } from '../../core/settings-store'
import { renderDiagnostics, renderLastChecked } from '../../options/render'
import './style.css'

function mustQuery<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element)
    throw new Error(`Missing options element: ${selector}`)
  return element
}

const enabled = mustQuery<HTMLInputElement>('#enabled')
const minWidth = mustQuery<HTMLInputElement>('#min-width')
const minHeight = mustQuery<HTMLInputElement>('#min-height')
const strength = mustQuery<HTMLInputElement>('#strength')
const strengthValue = mustQuery<HTMLOutputElement>('#strength-value')
const smoothing = mustQuery<HTMLInputElement>('#smoothing')
const smoothingValue = mustQuery<HTMLOutputElement>('#smoothing-value')
const defocus = mustQuery<HTMLInputElement>('#defocus')
const defocusValue = mustQuery<HTMLOutputElement>('#defocus-value')
const refocus = mustQuery<HTMLInputElement>('#refocus')
const model = mustQuery<HTMLSelectElement>('#model')
const useCdn = mustQuery<HTMLInputElement>('#use-cdn')
const cdnBase = mustQuery<HTMLInputElement>('#cdn-base')
const cdnDefault = mustQuery<HTMLElement>('#cdn-default')
const cdnReset = mustQuery<HTMLButtonElement>('#cdn-reset')
const saveStatus = mustQuery<HTMLElement>('#save-status')
const diagnosticsList = mustQuery<HTMLElement>('#diagnostics-list')
const lastChecked = mustQuery<HTMLElement>('#last-checked')
const runButton = mustQuery<HTMLButtonElement>('#run-diagnostics')
const version = mustQuery<HTMLElement>('#version')

let current: ExtensionSettings = DEFAULT_SETTINGS
let report: DiagnosticsReport = initialDiagnostics()
let running = false
let rerunRequested = false
let saveRevision = 0
let saveChain: Promise<void> = Promise.resolve()
let statusTimer: ReturnType<typeof setTimeout> | undefined

function setSaveStatus(message: string, tone: 'ok' | 'error' = 'ok'): void {
  if (statusTimer !== undefined)
    clearTimeout(statusTimer)
  saveStatus.textContent = message
  saveStatus.dataset.tone = tone
  if (tone === 'ok' && message === '已保存') {
    statusTimer = setTimeout(() => {
      saveStatus.textContent = ''
    }, 2400)
  }
}

function updateOutputs(): void {
  const strengthNumber = Number.isFinite(strength.valueAsNumber) ? strength.valueAsNumber : current.strength
  const smoothingNumber = Number.isFinite(smoothing.valueAsNumber) ? smoothing.valueAsNumber : current.smoothing
  const defocusNumber = Number.isFinite(defocus.valueAsNumber) ? defocus.valueAsNumber : current.defocus
  strengthValue.textContent = `${(strengthNumber * 100).toFixed(1)}%`
  smoothingValue.textContent = `${Math.round(smoothingNumber)} ms`
  defocusValue.textContent = `${Math.round(defocusNumber * 100)}%`
}

function applyForm(settings: ExtensionSettings): void {
  enabled.checked = settings.enabled
  minWidth.value = String(settings.minImageWidth)
  minHeight.value = String(settings.minImageHeight)
  strength.value = String(settings.strength)
  smoothing.value = String(settings.smoothing)
  defocus.value = String(settings.defocus)
  refocus.checked = settings.refocus
  model.value = settings.model
  useCdn.checked = settings.useCdn
  cdnBase.value = settings.cdnBaseUrl
  cdnBase.disabled = !settings.useCdn
  cdnDefault.textContent = DEFAULT_CDN_BASE_URL
  updateOutputs()
}

function readPatch(): Record<string, unknown> {
  const modelValue = model.value
  return {
    enabled: enabled.checked,
    minImageWidth: numberOr(minWidth.valueAsNumber, current.minImageWidth),
    minImageHeight: numberOr(minHeight.valueAsNumber, current.minImageHeight),
    strength: numberOr(strength.valueAsNumber, current.strength),
    smoothing: numberOr(smoothing.valueAsNumber, current.smoothing),
    defocus: numberOr(defocus.valueAsNumber, current.defocus),
    refocus: refocus.checked,
    model: isModelChoice(modelValue) ? modelValue : current.model,
    useCdn: useCdn.checked,
    cdnBaseUrl: cdnBase.value,
  }
}

function numberOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

function queueSave(patch: unknown): void {
  current = mergeSettings(current, patch)
  updateOutputs()
  saveRevision += 1
  const revision = saveRevision
  setSaveStatus('保存中…')
  saveChain = saveChain.then(async () => {
    const saved = await saveSettings(patch)
    if (revision === saveRevision) {
      current = saved
      applyForm(current)
      setSaveStatus('已保存')
    }
  }).catch((error: unknown) => {
    setSaveStatus(`保存失败：${errorMessage(error)}`, 'error')
  })
}

async function run(): Promise<void> {
  if (running) {
    rerunRequested = true
    return
  }
  running = true
  runButton.disabled = true
  runButton.textContent = '检测中…'
  try {
    report = await runDiagnostics(createDiagnosticsDeps(), current.model, current.cdnBaseUrl, current.useCdn, (event) => {
      report = reduceDiagnostics(report, event)
      renderDiagnostics(diagnosticsList, report)
      renderLastChecked(lastChecked, report)
    })
    await saveLastDiagnostics(report)
  }
  catch (error) {
    setSaveStatus(`检测失败：${errorMessage(error)}`, 'error')
  }
  finally {
    running = false
    runButton.disabled = false
    runButton.textContent = '重新检测'
    if (rerunRequested) {
      rerunRequested = false
      void run()
    }
  }
}

function bind(): void {
  enabled.addEventListener('change', () => {
    queueSave(readPatch())
  })
  minWidth.addEventListener('input', () => {
    queueSave(readPatch())
  })
  minHeight.addEventListener('input', () => {
    queueSave(readPatch())
  })
  strength.addEventListener('input', () => {
    updateOutputs()
    queueSave(readPatch())
  })
  smoothing.addEventListener('input', () => {
    updateOutputs()
    queueSave(readPatch())
  })
  defocus.addEventListener('input', () => {
    updateOutputs()
    queueSave(readPatch())
  })
  refocus.addEventListener('change', () => {
    queueSave(readPatch())
  })
  model.addEventListener('change', () => {
    queueSave(readPatch())
    void run()
  })
  useCdn.addEventListener('change', () => {
    cdnBase.disabled = !useCdn.checked
    queueSave(readPatch())
    void run()
  })
  cdnBase.addEventListener('change', () => {
    queueSave(readPatch())
    if (useCdn.checked)
      void run()
  })
  cdnReset.addEventListener('click', () => {
    cdnBase.value = DEFAULT_CDN_BASE_URL
    queueSave(readPatch())
    if (useCdn.checked)
      void run()
  })
  runButton.addEventListener('click', () => {
    void run()
  })
}

async function main(): Promise<void> {
  try {
    current = await loadSettings()
  }
  catch (error) {
    setSaveStatus(`读取设置失败，使用默认值：${errorMessage(error)}`, 'error')
    current = DEFAULT_SETTINGS
  }
  applyForm(current)
  version.textContent = browser.runtime.getManifest().version

  const cached = await loadLastDiagnostics().catch(() => null)
  if (cached) {
    report = cached
    renderDiagnostics(diagnosticsList, report)
    renderLastChecked(lastChecked, report)
  }
  else {
    renderDiagnostics(diagnosticsList, report)
  }

  bind()
  void run()
}

void main()
