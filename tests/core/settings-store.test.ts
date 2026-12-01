import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { DEFAULT_SETTINGS, DIAGNOSTICS_KEY, SETTINGS_KEY } from '../../src/core/settings'
import type { DiagnosticsReport } from '../../src/core/diagnostics'
import {
  loadLastDiagnostics,
  loadSettings,
  saveLastDiagnostics,
  saveSettings,
  watchSettings,
} from '../../src/core/settings-store'

function diagnostics(): DiagnosticsReport {
  return {
    webgpu: { status: 'ok', detail: 'WebGPU' },
    wasm: { status: 'ok', detail: 'WASM' },
    model: { status: 'ok', detail: 'Model' },
    runtime: { status: 'ok', detail: 'Runtime' },
    startedAt: 1,
    finishedAt: 2,
  }
}

describe('settings store', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('loads defaults when nothing is stored', async () => {
    await expect(loadSettings()).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('saves a merged patch and reads it back', async () => {
    const first = await saveSettings({ minImageWidth: 300, model: 'depth-anything' })
    expect(first.minImageWidth).toBe(300)
    expect(first.model).toBe('depth-anything')
    const second = await saveSettings({ strength: 0.08 })
    expect(second.minImageWidth).toBe(300)
    expect(second.model).toBe('depth-anything')
    expect(second.strength).toBe(0.08)
    await expect(loadSettings()).resolves.toEqual(second)
  })

  it('normalizes invalid stored values', async () => {
    await fakeBrowser.storage.local.set({
      [SETTINGS_KEY]: { minImageWidth: 'huge', model: 'nope', enabled: 'yes' },
    })
    const loaded = await loadSettings()
    expect(loaded.minImageWidth).toBe(DEFAULT_SETTINGS.minImageWidth)
    expect(loaded.model).toBe(DEFAULT_SETTINGS.model)
    expect(loaded.enabled).toBe(true)
  })

  it('notifies watchers and stops after unwatching', async () => {
    const listener = vi.fn()
    const unwatch = watchSettings(listener)
    await saveSettings({ strength: 0.09 })
    await vi.waitFor(() => expect(listener).toHaveBeenCalled())
    expect(listener.mock.calls[0]?.[0]).toMatchObject({ strength: 0.09 })

    unwatch()
    await saveSettings({ strength: 0.02 })
    await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('stores and validates the last diagnostics report', async () => {
    await expect(loadLastDiagnostics()).resolves.toBeNull()
    const report = diagnostics()
    await saveLastDiagnostics(report)
    await expect(loadLastDiagnostics()).resolves.toEqual(report)

    await fakeBrowser.storage.local.set({ [DIAGNOSTICS_KEY]: { nope: true } })
    await expect(loadLastDiagnostics()).resolves.toBeNull()
  })
})
