import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  SETTINGS_LIMITS,
  effectSettingsEqual,
  isModelChoice,
  mergeSettings,
  normalizeSettings,
  scanSettingsEqual,
} from '../../src/core/settings'

describe('normalizeSettings', () => {
  it('returns defaults for missing or non-object input', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings('nope')).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings([])).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps valid values and rejects invalid booleans and models', () => {
    expect(normalizeSettings({
      enabled: false,
      minImageWidth: 320,
      minImageHeight: 200,
      strength: 0.05,
      smoothing: 300,
      defocus: 0.6,
      refocus: false,
      model: 'depth-anything',
      cdnBaseUrl: 'https://models.example.com/base/',
      useCdn: true,
    })).toEqual({
      enabled: false,
      minImageWidth: 320,
      minImageHeight: 200,
      strength: 0.05,
      smoothing: 300,
      defocus: 0.6,
      refocus: false,
      model: 'depth-anything',
      cdnBaseUrl: 'https://models.example.com/base/',
      useCdn: true,
    })
    expect(normalizeSettings({ enabled: 'yes', model: 'midas' })).toMatchObject({
      enabled: true,
      model: 'fastdepth',
    })
  })

  it('clamps and rounds numbers at both boundaries', () => {
    expect(normalizeSettings({ minImageWidth: 1 }).minImageWidth).toBe(SETTINGS_LIMITS.minImageWidth.min)
    expect(normalizeSettings({ minImageWidth: 9999 }).minImageWidth).toBe(SETTINGS_LIMITS.minImageWidth.max)
    expect(normalizeSettings({ minImageHeight: 1 }).minImageHeight).toBe(SETTINGS_LIMITS.minImageHeight.min)
    expect(normalizeSettings({ minImageHeight: 9999 }).minImageHeight).toBe(SETTINGS_LIMITS.minImageHeight.max)
    expect(normalizeSettings({ strength: 0 }).strength).toBe(SETTINGS_LIMITS.strength.min)
    expect(normalizeSettings({ strength: 1 }).strength).toBe(SETTINGS_LIMITS.strength.max)
    expect(normalizeSettings({ smoothing: -10 }).smoothing).toBe(SETTINGS_LIMITS.smoothing.min)
    expect(normalizeSettings({ smoothing: 5000 }).smoothing).toBe(SETTINGS_LIMITS.smoothing.max)
    expect(normalizeSettings({ smoothing: 123.7 }).smoothing).toBe(124)
    expect(normalizeSettings({ defocus: -1 }).defocus).toBe(SETTINGS_LIMITS.defocus.min)
    expect(normalizeSettings({ defocus: 2 }).defocus).toBe(SETTINGS_LIMITS.defocus.max)
  })

  it('normalizes the CDN address and rejects unsafe protocols', () => {
    expect(normalizeSettings({ cdnBaseUrl: 'https://models.example.com/base' }).cdnBaseUrl).toBe('https://models.example.com/base/')
    expect(normalizeSettings({ cdnBaseUrl: 'http://localhost:8080/models' }).cdnBaseUrl).toBe('http://localhost:8080/models/')
    expect(normalizeSettings({ cdnBaseUrl: 'http://evil.example.com/base/' }).cdnBaseUrl).toBe(DEFAULT_SETTINGS.cdnBaseUrl)
    expect(normalizeSettings({ cdnBaseUrl: 'not a url' }).cdnBaseUrl).toBe(DEFAULT_SETTINGS.cdnBaseUrl)
    expect(normalizeSettings({ cdnBaseUrl: 'https://user:pass@example.com/' }).cdnBaseUrl).toBe(DEFAULT_SETTINGS.cdnBaseUrl)
  })

  it('falls back for non-finite numbers instead of clamping them', () => {
    expect(normalizeSettings({ minImageWidth: Number.NaN }).minImageWidth).toBe(DEFAULT_SETTINGS.minImageWidth)
    expect(normalizeSettings({ strength: Number.POSITIVE_INFINITY }).strength).toBe(DEFAULT_SETTINGS.strength)
    expect(normalizeSettings({ smoothing: '300' }).smoothing).toBe(DEFAULT_SETTINGS.smoothing)
    expect(normalizeSettings({ refocus: 'yes' }).refocus).toBe(DEFAULT_SETTINGS.refocus)
  })
})

describe('mergeSettings', () => {
  it('preserves unspecified fields and applies the patch', () => {
    const current = normalizeSettings({ minImageWidth: 300, model: 'depth-anything' })
    const next = mergeSettings(current, { strength: 0.07 })
    expect(next.minImageWidth).toBe(300)
    expect(next.model).toBe('depth-anything')
    expect(next.strength).toBe(0.07)
  })

  it('ignores non-object patches', () => {
    const current = normalizeSettings({ minImageWidth: 300 })
    expect(mergeSettings(current, null)).toEqual(current)
  })
})

describe('settings equality helpers', () => {
  it('separates effect changes from scan changes', () => {
    const base = makeBase()
    expect(effectSettingsEqual(base, { ...base, minImageWidth: 400 })).toBe(true)
    expect(effectSettingsEqual(base, { ...base, strength: 0.08 })).toBe(false)
    expect(effectSettingsEqual(base, { ...base, defocus: 0.2 })).toBe(false)
    expect(effectSettingsEqual(base, { ...base, refocus: false })).toBe(false)
    expect(effectSettingsEqual(base, { ...base, useCdn: true })).toBe(false)
    expect(effectSettingsEqual(base, { ...base, cdnBaseUrl: 'https://models.example.com/' })).toBe(false)
    expect(scanSettingsEqual(base, { ...base, strength: 0.08 })).toBe(true)
    expect(scanSettingsEqual(base, { ...base, minImageHeight: 200 })).toBe(false)
    expect(scanSettingsEqual(base, { ...base, enabled: false })).toBe(false)
  })
})

describe('isModelChoice', () => {
  it('accepts only the shipped models', () => {
    expect(isModelChoice('fastdepth')).toBe(true)
    expect(isModelChoice('depth-anything')).toBe(true)
    expect(isModelChoice('midas')).toBe(false)
    expect(isModelChoice(undefined)).toBe(false)
  })
})

function makeBase() {
  return normalizeSettings({})
}
