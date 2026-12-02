import type { ParallaxInitMessage } from '../core/messages'
import { errorMessage } from '../core/errors'

export interface ParallaxElementPort {
  setAttribute: (name: string, value: string) => void
  removeAttribute: (name: string) => void
  style: Pick<CSSStyleDeclaration, 'objectFit' | 'objectPosition' | 'width' | 'height'>
  setPointer: (x: number | null, y?: number) => void
  addEventListener: (type: string, listener: EventListener) => void
  removeEventListener: (type: string, listener: EventListener) => void
}

export interface ParallaxElementFactory {
  create: () => ParallaxElementPort
  append: (element: ParallaxElementPort) => void
  remove: (element: ParallaxElementPort) => void
}

export interface ParallaxRuntimeSink {
  ready: (activationId: string) => void
  error: (activationId: string, message: string) => void
  status: (activationId: string, phase: 'fetching' | 'loading' | 'inferencing', detail?: string) => void
}

export interface ParallaxRuntimeDeps {
  readonly factory: ParallaxElementFactory
  readonly resolveSource: (url: string) => Promise<string>
  readonly sink: ParallaxRuntimeSink
}

function eventError(event: Event): unknown {
  if (event instanceof CustomEvent) {
    const detail: unknown = event.detail
    if (typeof detail === 'object' && detail !== null && 'error' in detail)
      return detail.error
  }
  return event
}

export class ParallaxRuntime {
  readonly #deps: ParallaxRuntimeDeps
  #generation = 0
  #element: ParallaxElementPort | null = null
  #activationId: string | null = null
  #focusBlur = 0
  #refocus = false
  #pointerInside: boolean | null = null

  constructor(deps: ParallaxRuntimeDeps) {
    this.#deps = deps
  }

  get currentActivationId(): string | null {
    return this.#activationId
  }

  async init(config: ParallaxInitMessage): Promise<void> {
    this.dispose()
    const generation = ++this.#generation
    const activationId = config.activationId
    this.#activationId = activationId
    this.#focusBlur = config.defocus
    this.#refocus = config.refocus
    this.#pointerInside = null
    this.#deps.sink.status(activationId, 'fetching')

    let source: string
    try {
      source = await this.#deps.resolveSource(config.imageUrl)
    }
    catch (error) {
      if (generation === this.#generation) {
        this.#activationId = null
        this.#deps.sink.error(activationId, errorMessage(error))
      }
      return
    }
    if (generation !== this.#generation)
      return

    this.#deps.sink.status(activationId, 'loading')
    const element = this.#deps.factory.create()
    const onReady = (): void => {
      if (generation === this.#generation)
        this.#deps.sink.ready(activationId)
    }
    const onError = (event: Event): void => {
      if (generation === this.#generation)
        this.#deps.sink.error(activationId, errorMessage(eventError(event)))
    }
    element.addEventListener('parallax-ready', onReady)
    element.addEventListener('parallax-error', onError)
    element.addEventListener('error', onError)
    element.style.width = '100%'
    element.style.height = '100%'
    element.style.objectFit = config.objectFit
    element.style.objectPosition = config.objectPosition
    element.setAttribute('trigger', 'manual')
    element.setAttribute('idle', 'none')
    element.setAttribute('strength', String(config.strength))
    element.setAttribute('smoothing', String(config.smoothing))
    // `focus-blur-on="hover"` only reacts to real hover, which a manual `setPointer`
    // never produces, so keep blur always on and gate it ourselves in setPointer.
    element.setAttribute('focus-blur-on', 'always')
    element.setAttribute('focus-blur', String(config.refocus ? 0 : config.defocus))
    element.setAttribute('alt', config.alt)
    this.#deps.factory.append(element)
    this.#element = element
    element.setAttribute('src', source)
  }

  setPointer(activationId: string, x: number | null, y = 0): void {
    if (activationId !== this.#activationId || !this.#element)
      return
    this.#element.setPointer(x, y)
    if (!this.#refocus)
      return
    const inside = x !== null
    if (inside === this.#pointerInside)
      return
    this.#pointerInside = inside
    this.#element.setAttribute('focus-blur', String(inside ? this.#focusBlur : 0))
  }

  dispose(activationId?: string): void {
    if (activationId !== undefined && activationId !== this.#activationId)
      return
    this.#generation += 1
    if (this.#element) {
      this.#deps.factory.remove(this.#element)
      this.#element = null
    }
    this.#activationId = null
    this.#focusBlur = 0
    this.#refocus = false
    this.#pointerInside = null
  }

  destroy(): void {
    this.dispose()
  }
}
