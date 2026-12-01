import type { ExtensionSettings, ModelChoice } from './types'
import { DEFAULT_CDN_BASE_URL, normalizeCdnBaseUrl } from './cdn'

export const MODEL_CHOICES = ['fastdepth', 'depth-anything'] as const

export const SETTINGS_LIMITS = {
  minImageWidth: { min: 80, max: 800 },
  minImageHeight: { min: 60, max: 600 },
  strength: { min: 0.01, max: 0.1 },
  smoothing: { min: 0, max: 1000 },
  defocus: { min: 0, max: 1 },
} as const

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  minImageWidth: 160,
  minImageHeight: 120,
  strength: 0.03,
  smoothing: 300,
  defocus: 0.4,
  refocus: true,
  model: 'fastdepth',
  cdnBaseUrl: DEFAULT_CDN_BASE_URL,
  useCdn: false,
}

export const SETTINGS_KEY = 'settings:v1'
export const DIAGNOSTICS_KEY = 'diagnostics:last:v1'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clampNumber(value: unknown, fallback: number, min: number, max: number, integer: boolean): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return fallback
  const normalized = integer ? Math.round(value) : value
  return Math.min(max, Math.max(min, normalized))
}

export function isModelChoice(value: unknown): value is ModelChoice {
  return value === 'fastdepth' || value === 'depth-anything'
}

export function normalizeSettings(value: unknown): ExtensionSettings {
  const source = isRecord(value) ? value : {}
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_SETTINGS.enabled,
    minImageWidth: clampNumber(
      source.minImageWidth,
      DEFAULT_SETTINGS.minImageWidth,
      SETTINGS_LIMITS.minImageWidth.min,
      SETTINGS_LIMITS.minImageWidth.max,
      true,
    ),
    minImageHeight: clampNumber(
      source.minImageHeight,
      DEFAULT_SETTINGS.minImageHeight,
      SETTINGS_LIMITS.minImageHeight.min,
      SETTINGS_LIMITS.minImageHeight.max,
      true,
    ),
    strength: clampNumber(
      source.strength,
      DEFAULT_SETTINGS.strength,
      SETTINGS_LIMITS.strength.min,
      SETTINGS_LIMITS.strength.max,
      false,
    ),
    smoothing: clampNumber(
      source.smoothing,
      DEFAULT_SETTINGS.smoothing,
      SETTINGS_LIMITS.smoothing.min,
      SETTINGS_LIMITS.smoothing.max,
      true,
    ),
    defocus: clampNumber(
      source.defocus,
      DEFAULT_SETTINGS.defocus,
      SETTINGS_LIMITS.defocus.min,
      SETTINGS_LIMITS.defocus.max,
      false,
    ),
    refocus: typeof source.refocus === 'boolean' ? source.refocus : DEFAULT_SETTINGS.refocus,
    model: isModelChoice(source.model) ? source.model : DEFAULT_SETTINGS.model,
    cdnBaseUrl: normalizeCdnBaseUrl(source.cdnBaseUrl),
    useCdn: typeof source.useCdn === 'boolean' ? source.useCdn : DEFAULT_SETTINGS.useCdn,
  }
}

export function mergeSettings(current: ExtensionSettings, patch: unknown): ExtensionSettings {
  const source = isRecord(patch) ? patch : {}
  return normalizeSettings({ ...current, ...source })
}

export function effectSettingsEqual(a: ExtensionSettings, b: ExtensionSettings): boolean {
  return a.strength === b.strength
    && a.smoothing === b.smoothing
    && a.defocus === b.defocus
    && a.refocus === b.refocus
    && a.model === b.model
    && a.cdnBaseUrl === b.cdnBaseUrl
    && a.useCdn === b.useCdn
}

export function scanSettingsEqual(a: ExtensionSettings, b: ExtensionSettings): boolean {
  return a.enabled === b.enabled
    && a.minImageWidth === b.minImageWidth
    && a.minImageHeight === b.minImageHeight
}
