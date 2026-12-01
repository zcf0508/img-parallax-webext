export interface Rect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly width: number
  readonly height: number
}

export interface Viewport {
  readonly width: number
  readonly height: number
}

export type ModelChoice = 'fastdepth' | 'depth-anything'

export interface ExtensionSettings {
  readonly enabled: boolean
  readonly minImageWidth: number
  readonly minImageHeight: number
  readonly strength: number
  readonly smoothing: number
  readonly defocus: number
  readonly refocus: boolean
  readonly model: ModelChoice
  readonly cdnBaseUrl: string
  readonly useCdn: boolean
}

export type ActivationStatus = 'idle' | 'loading' | 'active' | 'error'

export interface ActivationState {
  readonly status: ActivationStatus
  readonly activeId: string | null
  readonly requestId: number
  readonly message: string | null
}

export interface ImageCandidate {
  readonly id: string
  readonly element: HTMLImageElement
  readonly rectSource?: Element
  readonly src: string
  readonly alt: string
  readonly rect: Rect
  readonly objectFit: string
  readonly objectPosition: string
  readonly borderRadius: string
  readonly boxShadow: string
  readonly naturalWidth: number
  readonly naturalHeight: number
}

export type OverlayState = 'idle' | 'loading' | 'active' | 'error'

export interface ButtonPlacement {
  readonly x: number
  readonly y: number
  readonly visible: boolean
}

export interface OverlayItem {
  readonly id: string
  readonly rect: Rect
  readonly state: OverlayState
  readonly message: string | null
  readonly button: ButtonPlacement
}
