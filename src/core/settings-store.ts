import { browser } from '#imports'
import type { DiagnosticsReport } from './diagnostics'
import { isDiagnosticsReport } from './diagnostics'
import type { ExtensionSettings } from './types'
import { DIAGNOSTICS_KEY, SETTINGS_KEY, mergeSettings, normalizeSettings } from './settings'

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const stored: unknown = await browser.storage.local.get(SETTINGS_KEY)
  return normalizeSettings(asRecord(stored)[SETTINGS_KEY])
}

export async function saveSettings(patch: unknown): Promise<ExtensionSettings> {
  const current = await loadSettings()
  const next = mergeSettings(current, patch)
  await browser.storage.local.set({ [SETTINGS_KEY]: next })
  return next
}

export function watchSettings(listener: (settings: ExtensionSettings) => void): () => void {
  const onChange = (changes: Record<string, unknown>, areaName: string): void => {
    if (areaName !== 'local')
      return
    const change = asRecord(changes[SETTINGS_KEY])
    if (!('newValue' in change))
      return
    listener(normalizeSettings(change.newValue))
  }
  browser.storage.onChanged.addListener(onChange)
  return () => browser.storage.onChanged.removeListener(onChange)
}

export async function loadLastDiagnostics(): Promise<DiagnosticsReport | null> {
  const stored: unknown = await browser.storage.local.get(DIAGNOSTICS_KEY)
  const value = asRecord(stored)[DIAGNOSTICS_KEY]
  return isDiagnosticsReport(value) ? value : null
}

export async function saveLastDiagnostics(report: DiagnosticsReport): Promise<void> {
  await browser.storage.local.set({ [DIAGNOSTICS_KEY]: report })
}
