import type { ExtensionSettings } from './types'

export interface ImageProbe {
  readonly src: string
  readonly naturalWidth: number
  readonly naturalHeight: number
  readonly renderedWidth: number
  readonly renderedHeight: number
  readonly connected: boolean
  readonly visible: boolean
  readonly decorative: boolean
  readonly extensionOwned: boolean
}

export type EligibilityReason =
  | 'eligible'
  | 'disconnected'
  | 'hidden'
  | 'too-small'
  | 'low-resolution'
  | 'missing-source'
  | 'decorative'
  | 'extension-owned'

export interface Eligibility {
  readonly eligible: boolean
  readonly reason: EligibilityReason
}

const MIN_NATURAL_EDGE = 64

export function evaluateImage(probe: ImageProbe, settings: Pick<ExtensionSettings, 'minImageWidth' | 'minImageHeight'>): Eligibility {
  if (!probe.connected)
    return { eligible: false, reason: 'disconnected' }
  if (!probe.visible)
    return { eligible: false, reason: 'hidden' }
  if (probe.renderedWidth < settings.minImageWidth || probe.renderedHeight < settings.minImageHeight)
    return { eligible: false, reason: 'too-small' }
  if (probe.naturalWidth < MIN_NATURAL_EDGE || probe.naturalHeight < MIN_NATURAL_EDGE)
    return { eligible: false, reason: 'low-resolution' }
  if (!probe.src.trim())
    return { eligible: false, reason: 'missing-source' }
  if (probe.decorative)
    return { eligible: false, reason: 'decorative' }
  if (probe.extensionOwned)
    return { eligible: false, reason: 'extension-owned' }
  return { eligible: true, reason: 'eligible' }
}
