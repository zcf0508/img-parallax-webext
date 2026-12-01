import type { ActivationEvent } from '../core/activation'
import { INITIAL_ACTIVATION, reduceActivation } from '../core/activation'
import type { ActivationState, ExtensionSettings, ImageCandidate, OverlayItem, OverlayState, Viewport } from '../core/types'
import { formatActivationError } from '../core/errors'
import { placeButton } from '../core/overlay-layout'
import { effectSettingsEqual } from '../core/settings'
import { readElementRect } from './scan'

export class ActivationCancelledError extends Error {
  constructor() {
    super('Activation cancelled')
    this.name = 'ActivationCancelledError'
  }
}

export interface OverlayPort {
  render(items: readonly OverlayItem[]): void
  setToast(message: string | null): void
  destroy(): void
}

export interface ActivatorPort {
  show(candidate: ImageCandidate, settings: ExtensionSettings): Promise<void>
  hide(): void
  layout(candidate: ImageCandidate | null): void
  pointer(candidate: ImageCandidate, clientX: number, clientY: number): void
  releasePointer(): void
  destroy(): void
}

export interface ContentSessionDeps {
  readonly overlay: OverlayPort
  readonly activator: ActivatorPort
  readonly getSettings: () => ExtensionSettings
  readonly getViewport: () => Viewport
  readonly notify: (message: string) => void
}

export function toOverlayItems(
  candidates: readonly ImageCandidate[],
  activation: ActivationState,
  viewport: Viewport,
  hoveredId: string | null = null,
): OverlayItem[] {
  return candidates.map((candidate) => {
    const isActive = activation.activeId === candidate.id
    const state: OverlayState = isActive ? activation.status : 'idle'
    const placement = placeButton(candidate.rect, viewport)
    // The modal owns all interaction while it is open. Rendering any image
    // button above it would both look stray and steal clicks from the modal.
    const modalOpen = activation.status === 'loading' || activation.status === 'active'
    return {
      id: candidate.id,
      rect: candidate.rect,
      state,
      message: isActive ? activation.message : null,
      button: {
        ...placement,
        visible: placement.visible
          && !modalOpen
          && (isActive || hoveredId === candidate.id),
      },
    }
  })
}

function candidateKey(candidate: ImageCandidate): string {
  return candidate.src
}

export class ContentSession {
  readonly #deps: ContentSessionDeps
  #candidates = new Map<string, ImageCandidate>()
  #activation: ActivationState = INITIAL_ACTIVATION
  #hoveredId: string | null = null
  #settings: ExtensionSettings
  #destroyed = false

  constructor(deps: ContentSessionDeps) {
    this.#deps = deps
    this.#settings = deps.getSettings()
  }

  get activation(): ActivationState {
    return this.#activation
  }

  setCandidates(candidates: readonly ImageCandidate[]): void {
    if (this.#destroyed)
      return
    const next = new Map(candidates.map(candidate => [candidate.id, candidate]))
    const activeId = this.#activation.activeId
    if (activeId !== null) {
      const previous = this.#candidates.get(activeId)
      const current = next.get(activeId)
      if (!previous || !current || candidateKey(previous) !== candidateKey(current))
        this.#deactivate(activeId)
    }
    this.#candidates = next
    if (this.#hoveredId !== null && !next.has(this.#hoveredId))
      this.#hoveredId = null
    if (!this.#settings.enabled && this.#candidates.size > 0) {
      this.#candidates = new Map()
      this.#deactivate()
    }
    const active = this.#activation.activeId === null
      ? null
      : this.#candidates.get(this.#activation.activeId) ?? null
    if (active)
      this.#deps.activator.layout(active)
    this.render()
  }

  toggle(id: string): void {
    if (this.#destroyed || !this.#settings.enabled)
      return
    const candidate = this.#candidates.get(id)
    if (!candidate)
      return
    const { status, activeId } = this.#activation
    if (activeId === id && (status === 'loading' || status === 'active')) {
      this.#deactivate(id)
      return
    }
    if (activeId !== null)
      this.#deactivate()
    this.#start(candidate)
  }

  setSettings(settings: ExtensionSettings): void {
    if (this.#destroyed)
      return
    const previous = this.#settings
    this.#settings = settings
    if (!settings.enabled) {
      this.#deactivate()
      this.#candidates = new Map()
      this.render()
      return
    }
    if (!effectSettingsEqual(previous, settings))
      this.#deactivate()
    this.render()
  }

  layout(): void {
    if (this.#destroyed)
      return
    const activeId = this.#activation.activeId
    if (activeId === null) {
      this.render()
      return
    }
    const active = this.#candidates.get(activeId)
    if (!active) {
      this.#deactivate(activeId)
      return
    }
    this.#deps.activator.layout(active)
    this.render()
  }

  refreshRects(): void {
    if (this.#destroyed)
      return
    let changed = false
    const next = new Map<string, ImageCandidate>()
    for (const [id, candidate] of this.#candidates) {
      const rect = readElementRect(candidate.rectSource ?? candidate.element)
      if (
        rect.left !== candidate.rect.left
        || rect.top !== candidate.rect.top
        || rect.width !== candidate.rect.width
        || rect.height !== candidate.rect.height
      ) {
        next.set(id, { ...candidate, rect })
        changed = true
      }
      else {
        next.set(id, candidate)
      }
    }
    if (changed)
      this.#candidates = next
    const activeId = this.#activation.activeId
    if (activeId !== null) {
      const active = this.#candidates.get(activeId)
      if (active)
        this.#deps.activator.layout(active)
    }
    this.render()
  }

  pointer(clientX: number, clientY: number): void {
    if (this.#destroyed)
      return
    const hovered = this.#candidateAt(clientX, clientY)
    if (hovered !== this.#hoveredId) {
      this.#hoveredId = hovered
      this.render()
    }
    if (this.#activation.status !== 'active')
      return
    const activeId = this.#activation.activeId
    if (activeId === null)
      return
    const candidate = this.#candidates.get(activeId)
    if (candidate)
      this.#deps.activator.pointer(candidate, clientX, clientY)
  }

  releasePointer(): void {
    if (this.#destroyed)
      return
    if (this.#hoveredId !== null) {
      this.#hoveredId = null
      this.render()
    }
    if (this.#activation.status !== 'active')
      return
    this.#deps.activator.releasePointer()
  }

  #candidateAt(clientX: number, clientY: number): string | null {
    for (const [id, candidate] of this.#candidates) {
      if (this.#pointOverCandidate(candidate, clientX, clientY))
        return id
    }
    return null
  }

  #pointOverCandidate(candidate: ImageCandidate, clientX: number, clientY: number): boolean {
    const { rect } = candidate
    const insideRect = clientX >= rect.left
      && clientX <= rect.right
      && clientY >= rect.top
      && clientY <= rect.bottom
    if (!insideRect)
      return false

    const doc = candidate.element.ownerDocument
    if (!candidate.element.isConnected || typeof doc.elementFromPoint !== 'function')
      return true

    const hit = doc.elementFromPoint(clientX, clientY)
    if (!hit)
      return false
    // Shadow DOM hit-testing reports our overlay host for its buttons. The
    // host spans the viewport, so treat it as the image under the pointer.
    if (hit.hasAttribute('data-img-parallax-overlay'))
      return true

    const target = candidate.rectSource ?? candidate.element
    if (hit === target || target.contains(hit) || hit.contains(target))
      return true

    const hitRect = hit.getBoundingClientRect()
    const hitInsideCandidate = hitRect.left >= rect.left - 4
      && hitRect.right <= rect.right + 4
      && hitRect.top >= rect.top - 4
      && hitRect.bottom <= rect.bottom + 4
    if (!hitInsideCandidate)
      return false

    if (hit.tagName === 'IMG' || hit.tagName === 'PICTURE' || hit.tagName === 'VIDEO')
      return true
    if (hit.tagName === 'A') {
      const href = hit.getAttribute('href') ?? ''
      const label = hit.getAttribute('aria-label')?.toLowerCase() ?? ''
      return hit.contains(candidate.element)
        || candidate.element.contains(hit)
        || /\/photos?\//.test(href)
        || label.includes('media')
    }

    const mediaParent = candidate.element.parentElement
    return mediaParent !== null && (mediaParent.contains(hit) || hit.contains(mediaParent))
  }

  handleRuntimeError(message: string): void {
    if (this.#destroyed || this.#activation.status !== 'active')
      return
    this.#deactivate()
    this.#deps.notify(message)
  }

  /**
   * The activator closed its own modal (close button, backdrop, Escape). Do not
   * call activator.hide() here: the modal is already gone, and a nested hide
   * would reject the activation twice.
   */
  dismissed(): void {
    if (this.#destroyed)
      return
    const { status, activeId } = this.#activation
    if (activeId === null || (status !== 'loading' && status !== 'active'))
      return
    this.#hoveredId = null
    this.#dispatch({ type: 'cancel', id: activeId })
  }

  destroy(): void {
    if (this.#destroyed)
      return
    this.#destroyed = true
    this.#deps.activator.destroy()
    this.#deps.overlay.destroy()
  }

  #start(candidate: ImageCandidate): void {
    const started = reduceActivation(this.#activation, { type: 'start', id: candidate.id })
    this.#activation = started
    this.render()
    const requestId = started.requestId
    void this.#run(candidate, requestId)
  }

  async #run(candidate: ImageCandidate, requestId: number): Promise<void> {
    try {
      await this.#deps.activator.show(candidate, this.#settings)
      this.#dispatch({ type: 'ready', id: candidate.id, requestId })
    }
    catch (error) {
      if (error instanceof ActivationCancelledError)
        return
      const message = formatActivationError(error)
      this.#dispatch({ type: 'fail', id: candidate.id, requestId, message })
      this.#deps.notify(message)
    }
  }

  #deactivate(expectedId?: string): void {
    const activeId = this.#activation.activeId
    if (activeId === null)
      return
    if (expectedId !== undefined && expectedId !== activeId)
      return
    this.#deps.activator.hide()
    this.#dispatch({ type: 'cancel', id: activeId })
  }

  #dispatch(event: ActivationEvent): void {
    const next = reduceActivation(this.#activation, event)
    if (next === this.#activation)
      return
    this.#activation = next
    this.render()
  }

  render(): void {
    if (this.#destroyed)
      return
    this.#deps.overlay.render(toOverlayItems(
      Array.from(this.#candidates.values()),
      this.#activation,
      this.#deps.getViewport(),
      this.#hoveredId,
    ))
  }
}
