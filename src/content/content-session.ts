import type { ActivationEvent } from '../core/activation'
import { INITIAL_ACTIVATION, reduceActivation } from '../core/activation'
import type { ActivationState, ButtonPosition, ExtensionSettings, ImageCandidate, Rect, Viewport } from '../core/types'
import { formatActivationError } from '../core/errors'
import { placeButton } from '../core/overlay-layout'
import { effectSettingsEqual } from '../core/settings'
import type { HitResult } from './hit-test'
import { readElementRect } from './hit-test'

export class ActivationCancelledError extends Error {
  constructor() {
    super('Activation cancelled')
    this.name = 'ActivationCancelledError'
  }
}

export interface OverlayPort {
  render(button: ButtonPosition | null): void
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
  /** What the browser reports under a viewport point. */
  readonly hitTest: (clientX: number, clientY: number, settings: ExtensionSettings) => HitResult
  /** The visible part of an image, where its button goes; null once the image is gone. */
  readonly readAnchor: (candidate: ImageCandidate) => Rect | null
  readonly requestFrame: (callback: () => void) => void
}

interface Hover {
  readonly candidate: ImageCandidate
  readonly anchor: Rect
}

interface Point {
  readonly x: number
  readonly y: number
}

/**
 * How long the button outlives the pointer leaving its image. The way from the
 * image to its button can cross something that covers the image, such as a
 * sticky header over its top edge, and the button must still be there on arrival.
 */
export const HIDE_GRACE_MS = 250

function sameRect(a: Rect, b: Rect): boolean {
  return a.left === b.left
    && a.top === b.top
    && a.width === b.width
    && a.height === b.height
}

function sameHover(a: Hover | null, b: Hover | null): boolean {
  if (a === null || b === null)
    return a === b
  return a.candidate.id === b.candidate.id && sameRect(a.anchor, b.anchor)
}

/**
 * Owns the single "parallax" button. The button belongs to whichever image is
 * under the pointer right now, and that is asked of the browser each time the
 * pointer or the page moves, never remembered from an earlier scan.
 */
export class ContentSession {
  readonly #deps: ContentSessionDeps
  #pointer: Point | null = null
  #hover: Hover | null = null
  #active: ImageCandidate | null = null
  #activation: ActivationState = INITIAL_ACTIVATION
  #settings: ExtensionSettings
  #followScheduled = false
  #hideTimer: ReturnType<typeof setTimeout> | null = null
  #destroyed = false

  constructor(deps: ContentSessionDeps) {
    this.#deps = deps
    this.#settings = deps.getSettings()
  }

  get activation(): ActivationState {
    return this.#activation
  }

  /** The button was clicked: open the modal for the hovered image. */
  toggle(): void {
    if (this.#destroyed || !this.#settings.enabled || this.#modalOpen())
      return
    const candidate = this.#hover?.candidate
    if (!candidate)
      return
    if (this.#activation.activeId !== null)
      this.#deactivate()
    this.#start(candidate)
  }

  setSettings(settings: ExtensionSettings): void {
    if (this.#destroyed)
      return
    const previous = this.#settings
    this.#settings = settings
    if (!settings.enabled || !effectSettingsEqual(previous, settings))
      this.#deactivate()
    this.refresh()
  }

  pointer(clientX: number, clientY: number): void {
    if (this.#destroyed)
      return
    this.#pointer = { x: clientX, y: clientY }
    if (this.#modalOpen()) {
      if (this.#activation.status === 'active' && this.#active)
        this.#deps.activator.pointer(this.#active, clientX, clientY)
      return
    }
    this.#resolveHover()
  }

  /**
   * The page moved under a pointer that may not have: a scroll, a resize or an
   * image that finished loading. Ask again what is under it.
   */
  refresh(): void {
    if (this.#destroyed)
      return
    if (this.#modalOpen()) {
      this.#deps.activator.layout(this.#active)
      return
    }
    this.#resolveHover()
  }

  /** The pointer left the page, so nothing is hovered. */
  releasePointer(): void {
    if (this.#destroyed)
      return
    this.#pointer = null
    if (this.#activation.status === 'active')
      this.#deps.activator.releasePointer()
    this.#cancelHide()
    this.#setHover(null)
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
    this.#dispatch({ type: 'cancel', id: activeId })
  }

  destroy(): void {
    if (this.#destroyed)
      return
    this.#destroyed = true
    this.#cancelHide()
    this.#deps.activator.destroy()
    this.#deps.overlay.destroy()
  }

  /** The modal owns all interaction while it is open, so the button stays out of its way. */
  #modalOpen(): boolean {
    return this.#activation.status === 'loading' || this.#activation.status === 'active'
  }

  #resolveHover(): void {
    const pointer = this.#pointer
    if (pointer === null || !this.#settings.enabled) {
      this.#cancelHide()
      this.#setHover(null)
      return
    }
    const hit = this.#deps.hitTest(pointer.x, pointer.y, this.#settings)
    if (hit.type === 'image') {
      this.#cancelHide()
      this.#setHover(this.#locate(hit.candidate))
      return
    }
    // On the button, or just off the image: the button keeps the image it was
    // shown for. Off the image, only for a moment.
    const held = this.#hover
      ? this.#locate({ ...this.#hover.candidate, rect: readElementRect(this.#hover.candidate.element) })
      : null
    if (hit.type === 'own' || held === null)
      this.#cancelHide()
    else
      this.#scheduleHide()
    this.#setHover(held)
  }

  #locate(candidate: ImageCandidate): Hover | null {
    const anchor = this.#deps.readAnchor(candidate)
    return anchor ? { candidate, anchor } : null
  }

  #scheduleHide(): void {
    if (this.#hideTimer !== null)
      return
    this.#hideTimer = setTimeout(() => {
      this.#hideTimer = null
      this.#setHover(null)
    }, HIDE_GRACE_MS)
  }

  #cancelHide(): void {
    if (this.#hideTimer === null)
      return
    clearTimeout(this.#hideTimer)
    this.#hideTimer = null
  }

  #setHover(next: Hover | null): void {
    const previous = this.#hover
    this.#hover = next
    if (next !== null)
      this.#scheduleFollow()
    if (!sameHover(previous, next))
      this.render()
  }

  /**
   * While a button is showing, check each frame that its image is still where
   * it was. Scrolling, animations and layout shifts move images without any
   * pointer event; when that happens, hit-test again.
   */
  #scheduleFollow(): void {
    if (this.#followScheduled)
      return
    this.#followScheduled = true
    this.#deps.requestFrame(() => {
      this.#followScheduled = false
      const hover = this.#hover
      if (this.#destroyed || hover === null || this.#modalOpen())
        return
      const { element, rect } = hover.candidate
      if (element.isConnected && sameRect(readElementRect(element), rect))
        this.#scheduleFollow()
      else
        this.#resolveHover()
    })
  }

  #start(candidate: ImageCandidate): void {
    const started = reduceActivation(this.#activation, { type: 'start', id: candidate.id })
    this.#activation = started
    this.#active = candidate
    this.#cancelHide()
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

  #deactivate(): void {
    const activeId = this.#activation.activeId
    if (activeId === null)
      return
    this.#deps.activator.hide()
    this.#dispatch({ type: 'cancel', id: activeId })
  }

  #dispatch(event: ActivationEvent): void {
    const next = reduceActivation(this.#activation, event)
    if (next === this.#activation)
      return
    const wasOpen = this.#modalOpen()
    this.#activation = next
    if (this.#modalOpen()) {
      this.render()
      return
    }
    this.#active = null
    // The modal covered the page; find out afresh what the pointer is on now.
    if (wasOpen) {
      this.#hover = null
      this.#resolveHover()
    }
    this.render()
  }

  render(): void {
    if (this.#destroyed)
      return
    this.#deps.overlay.render(this.#button())
  }

  #button(): ButtonPosition | null {
    if (this.#hover === null || this.#modalOpen())
      return null
    const placement = placeButton(this.#hover.anchor, this.#deps.getViewport())
    return placement.visible ? { x: placement.x, y: placement.y } : null
  }
}
