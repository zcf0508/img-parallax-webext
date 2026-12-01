import type { ExtensionSettings, ImageCandidate } from '../core/types'
import type { ParallaxCommand, ParallaxEvent } from '../core/messages'
import { isParallaxEvent } from '../core/messages'
import { originOf } from '../core/iframe-origin'
import { ActivationCancelledError, type ActivatorPort } from './content-session'
import { resolvePageImageUrl } from './image-source'
import type { SendIframeCommand } from './runtime-bridge'
import { createInstanceId, sendIframeCommand } from './runtime-bridge'

export interface IframeActivatorOptions {
  readonly timeoutMs?: number
  readonly handshakeTimeoutMs?: number
  readonly resolveImageUrl?: (src: string) => Promise<string>
  readonly onRuntimeError?: (message: string) => void
  readonly instanceId?: string
  readonly sendCommand?: SendIframeCommand
}

interface PendingActivation {
  readonly id: string
  readonly candidate: ImageCandidate
  readonly settings: ExtensionSettings
  readonly imageUrl: string
  readonly timeout: ReturnType<typeof setTimeout>
  readonly resolve: () => void
  readonly reject: (error: unknown) => void
  sent: boolean
}

const DEFAULT_TIMEOUT_MS = 120_000
const HANDSHAKE_TIMEOUT_MS = 8_000

export function createIframeActivator(
  doc: Document,
  iframeUrl: string,
  options: IframeActivatorOptions = {},
): ActivatorPort {
  const extensionOrigin = originOf(iframeUrl)
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const handshakeTimeoutMs = options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS
  const resolveImageUrl = options.resolveImageUrl ?? resolvePageImageUrl
  const instanceId = options.instanceId ?? createInstanceId()
  const sendCommand = options.sendCommand ?? sendIframeCommand
  let iframe: HTMLIFrameElement | null = null
  let iframeReady = false
  let pending: PendingActivation | null = null
  let activeId: string | null = null
  let activeElement: HTMLImageElement | null = null
  let savedOpacity = ''
  let hidden = false
  let handshakeTimer: ReturnType<typeof setTimeout> | null = null
  let lastPointer: string | null = null
  let sequence = 0
  let showToken = 0

  function ensureIframe(): HTMLIFrameElement {
    if (iframe) {
      if (iframe.isConnected)
        return iframe
      iframe.remove()
      iframe = null
      iframeReady = false
    }
    const element = doc.createElement('iframe')
    element.src = `${iframeUrl}#instance=${encodeURIComponent(instanceId)}`
    element.title = 'Img Parallax preview'
    element.tabIndex = -1
    element.setAttribute('aria-hidden', 'true')
    element.style.cssText = [
      'position: fixed',
      'left: 0',
      'top: 0',
      'width: 0',
      'height: 0',
      'display: none',
      'border: 0',
      'margin: 0',
      'padding: 0',
      'background: transparent',
      'pointer-events: none',
      'z-index: 2147483646',
      'color-scheme: normal',
    ].join('; ')
    element.addEventListener('error', () => {
      if (pending)
        failPending(new Error('无法加载视差运行时页面。'))
    })
    const root = doc.documentElement ?? doc.body
    if (!root)
      throw new Error('Cannot create parallax iframe without a document root')
    root.append(element)
    iframe = element
    return element
  }

  function post(message: ParallaxCommand): void {
    sendCommand({
      type: 'img-parallax:iframe-command',
      instanceId,
      command: message,
    })
  }

  function position(candidate: ImageCandidate): void {
    const element = iframe
    if (!element)
      return
    const rect = candidate.element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) {
      element.style.display = 'none'
      return
    }
    element.style.display = 'block'
    element.style.left = `${rect.left}px`
    element.style.top = `${rect.top}px`
    element.style.width = `${rect.width}px`
    element.style.height = `${rect.height}px`
    element.style.borderRadius = candidate.borderRadius
    element.style.boxShadow = candidate.boxShadow
  }

  function hideOriginal(): void {
    if (!activeElement || hidden)
      return
    savedOpacity = activeElement.style.opacity
    activeElement.style.opacity = '0'
    activeElement.setAttribute('data-img-parallax-active', 'true')
    hidden = true
  }

  function restoreOriginal(): void {
    if (!activeElement)
      return
    if (hidden) {
      activeElement.style.opacity = savedOpacity
      activeElement.removeAttribute('data-img-parallax-active')
    }
    activeElement = null
    savedOpacity = ''
    hidden = false
  }

  function clearHandshake(): void {
    if (handshakeTimer !== null) {
      clearTimeout(handshakeTimer)
      handshakeTimer = null
    }
  }

  function clearPending(error: unknown): void {
    if (!pending)
      return
    const current = pending
    pending = null
    clearHandshake()
    clearTimeout(current.timeout)
    current.reject(error)
  }

  function failPending(error: unknown): void {
    const id = pending?.id
    if (id)
      post({ type: 'parallax:dispose', activationId: id })
    if (pending)
      clearPending(error)
    clearHandshake()
    if (iframe)
      iframe.style.display = 'none'
    restoreOriginal()
    activeId = null
    lastPointer = null
  }

  function sendInit(current: PendingActivation): void {
    if (current.sent)
      return
    current.sent = true
    post({
      type: 'parallax:init',
      activationId: current.id,
      imageUrl: current.imageUrl,
      alt: current.candidate.alt,
      objectFit: current.candidate.objectFit,
      objectPosition: current.candidate.objectPosition,
      borderRadius: current.candidate.borderRadius,
      boxShadow: current.candidate.boxShadow,
      strength: current.settings.strength,
      smoothing: current.settings.smoothing,
      defocus: current.settings.defocus,
      refocus: current.settings.refocus,
      model: current.settings.model,
      cdnBaseUrl: current.settings.cdnBaseUrl,
      useCdn: current.settings.useCdn,
    })
  }

  function onMessage(event: MessageEvent): void {
    if (!iframe || event.source !== iframe.contentWindow)
      return
    if (event.origin !== extensionOrigin && event.origin !== 'null')
      return
    if (!isParallaxEvent(event.data))
      return
    const message: ParallaxEvent = event.data
    if (message.type === 'parallax:hello') {
      iframeReady = true
      clearHandshake()
      if (pending)
        sendInit(pending)
      return
    }
    if (message.type === 'parallax:ready') {
      if (!pending || pending.id !== message.activationId)
        return
      const current = pending
      pending = null
      clearHandshake()
      clearTimeout(current.timeout)
      activeId = current.id
      lastPointer = null
      iframe.style.display = 'block'
      hideOriginal()
      current.resolve()
      return
    }
    if (message.type === 'parallax:error') {
      if (pending && pending.id === message.activationId) {
        failPending(new Error(message.message))
        return
      }
      if (activeId === message.activationId) {
        options.onRuntimeError?.(message.message)
        hide()
      }
      return
    }
    if (message.type === 'parallax:status' && pending && pending.id === message.activationId) {
      // Status is intentionally not surfaced through the activator; the button
      // already shows a loading state. Keeping the event typed avoids an
      // unhandled message branch.
    }
  }

  function hide(): void {
    showToken += 1
    const disposeId = activeId ?? pending?.id ?? null
    if (iframe && disposeId !== null)
      post({ type: 'parallax:dispose', activationId: disposeId })
    if (pending)
      clearPending(new ActivationCancelledError())
    clearHandshake()
    if (iframe)
      iframe.style.display = 'none'
    activeId = null
    lastPointer = null
    restoreOriginal()
  }

  function sendPointer(x: number | null, y: number): void {
    if (activeId === null)
      return
    const key = x === null ? 'null' : `${x}:${y}`
    if (key === lastPointer)
      return
    lastPointer = key
    post({ type: 'parallax:pointer', activationId: activeId, x, y })
  }

  function pointer(candidate: ImageCandidate, clientX: number, clientY: number): void {
    if (iframe && !iframe.isConnected && (activeId !== null || pending !== null)) {
      options.onRuntimeError?.('视差运行时已被页面移除。')
      hide()
      return
    }
    if (!iframe || activeId === null || iframe.style.display === 'none')
      return
    const rect = candidate.element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) {
      sendPointer(null, 0)
      return
    }
    const u = (clientX - rect.left) / rect.width
    const v = (clientY - rect.top) / rect.height
    const inside = u >= 0 && u <= 1 && v >= 0 && v <= 1
    sendPointer(inside ? u * 2 - 1 : null, inside ? v * 2 - 1 : 0)
  }

  function releasePointer(): void {
    if (iframe && !iframe.isConnected && (activeId !== null || pending !== null)) {
      options.onRuntimeError?.('视差运行时已被页面移除。')
      hide()
      return
    }
    if (!iframe || activeId === null || iframe.style.display === 'none')
      return
    sendPointer(null, 0)
  }

  const listener = (event: MessageEvent): void => onMessage(event)
  doc.defaultView?.addEventListener('message', listener)

  return {
    async show(candidate, settings) {
      hide()
      const token = ++showToken
      const element = ensureIframe()
      element.style.display = 'block'
      position(candidate)
      activeElement = candidate.element
      hidden = false
      lastPointer = null
      const id = String(++sequence)
      let imageUrl: string
      try {
        imageUrl = await resolveImageUrl(candidate.src)
      }
      catch (error) {
        if (token !== showToken)
          throw new ActivationCancelledError()
        element.style.display = 'none'
        restoreOriginal()
        throw error
      }
      if (token !== showToken)
        throw new ActivationCancelledError()
      const ready = new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          failPending(new Error('加载超时，请重试。'))
        }, timeoutMs)
        pending = {
          id,
          candidate,
          settings,
          imageUrl,
          timeout,
          resolve,
          reject,
          sent: false,
        }
      })
      if (iframeReady && pending) {
        sendInit(pending)
      }
      else {
        handshakeTimer = setTimeout(() => {
          failPending(new Error('无法加载视差运行时页面。'))
        }, handshakeTimeoutMs)
      }
      return ready
    },

    hide,

    layout(candidate) {
      if (!iframe)
        return
      if (!iframe.isConnected && (activeId !== null || pending !== null)) {
        options.onRuntimeError?.('视差运行时已被页面移除。')
        hide()
        return
      }
      if (activeId === null && pending === null)
        return
      if (candidate)
        position(candidate)
    },

    pointer,
    releasePointer,

    destroy() {
      hide()
      clearHandshake()
      doc.defaultView?.removeEventListener('message', listener)
      iframe?.remove()
      iframe = null
      iframeReady = false
    },
  }
}
