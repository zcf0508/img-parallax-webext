import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { DEFAULT_CDN_BASE_URL } from '../../src/core/cdn'
import { SETTINGS_KEY } from '../../src/core/settings'
import { initialDiagnostics } from '../../src/core/diagnostics'

vi.mock('../../src/options/diagnostics-runner', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/options/diagnostics-runner')>()
  return {
    ...actual,
    runDiagnostics: vi.fn(async () => initialDiagnostics()),
  }
})

vi.mock('../../src/options/diagnostics-real', () => ({
  createDiagnosticsDeps: () => ({
    checkWebGpu: async () => ({ available: true, f16: true, detail: 'WebGPU' }),
    checkWasmAsset: async () => ({ available: true, bytes: 1, detail: 'WASM' }),
    loadRuntime: async () => ({ supported: true, detail: 'Runtime' }),
  }),
}))

describe('options page CDN controls', () => {
  beforeEach(() => {
    fakeBrowser.reset()
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      version: '1.0.0',
    } as ReturnType<typeof fakeBrowser.runtime.getManifest>)
    document.body.innerHTML = readFileSync(
      resolve(process.cwd(), 'src/entrypoints/options/index.html'),
      'utf8',
    ).replace(/<script[\s\S]*?<\/script>/g, '')
  })

  it('loads, saves and restores the custom CDN address', async () => {
    await import('../../src/entrypoints/options/main')

    const useCdn = document.querySelector<HTMLInputElement>('#use-cdn')
    const base = document.querySelector<HTMLInputElement>('#cdn-base')
    const reset = document.querySelector<HTMLButtonElement>('#cdn-reset')
    const defaultLabel = document.querySelector<HTMLElement>('#cdn-default')
    expect(useCdn).not.toBeNull()
    expect(base).not.toBeNull()
    expect(reset).not.toBeNull()
    expect(defaultLabel?.textContent).toBe(DEFAULT_CDN_BASE_URL)

    expect(base?.value).toBe(DEFAULT_CDN_BASE_URL)
    expect(base?.disabled).toBe(true)

    if (!useCdn || !base || !reset)
      throw new Error('Missing CDN controls')

    useCdn.checked = true
    useCdn.dispatchEvent(new Event('change'))
    expect(base.disabled).toBe(false)

    base.value = 'https://models.example.com/base'
    base.dispatchEvent(new Event('change'))
    await vi.waitFor(async () => {
      const stored = await fakeBrowser.storage.local.get(SETTINGS_KEY)
      expect(stored[SETTINGS_KEY]).toMatchObject({
        useCdn: true,
        cdnBaseUrl: 'https://models.example.com/base/',
      })
    })

    reset.click()
    await vi.waitFor(async () => {
      const stored = await fakeBrowser.storage.local.get(SETTINGS_KEY)
      expect(stored[SETTINGS_KEY]).toMatchObject({ cdnBaseUrl: DEFAULT_CDN_BASE_URL })
    })
    expect(base.value).toBe(DEFAULT_CDN_BASE_URL)

    const defocus = document.querySelector<HTMLInputElement>('#defocus')
    const refocus = document.querySelector<HTMLInputElement>('#refocus')
    expect(defocus?.value).toBe('0.4')
    expect(refocus?.checked).toBe(true)

    if (!defocus || !refocus)
      throw new Error('Missing depth-of-field controls')

    defocus.value = '0.65'
    defocus.dispatchEvent(new Event('input'))
    refocus.checked = false
    refocus.dispatchEvent(new Event('change'))
    await vi.waitFor(async () => {
      const stored = await fakeBrowser.storage.local.get(SETTINGS_KEY)
      expect(stored[SETTINGS_KEY]).toMatchObject({ defocus: 0.65, refocus: false })
    })
  })
})
