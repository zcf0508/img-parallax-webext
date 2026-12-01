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
  readonly onDismiss?: () => void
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

const MODAL_STYLE = /* css */ `
  :host { all: initial; }
  .modal {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    padding: 24px;
    background: rgba(2, 6, 23, 0.64);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    pointer-events: auto;
  }
  .card {
    position: relative;
    box-sizing: border-box;
    max-width: 100%;
    max-height: 100%;
    overflow: hidden;
    border-radius: 14px;
    background: #0f172a;
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
  }
  iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
    background: transparent;
    color-scheme: normal;
    pointer-events: none;
  }
  .close {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-radius: 50%;
    background: rgba(15, 23, 42, 0.82);
    color: #f8fafc;
    font: 20px/1 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    cursor: pointer;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.24);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }
  .close:hover { background: rgba(15, 23, 42, 0.96); }
  .close:focus-visible { outline: 2px solid #67e8f9; outline-offset: 2px; }
  .loading {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: #0f172a;
    color: #e2e8f0;
    font: 500 13px/1.4 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    pointer-events: none;
  }
  .loading-spinner {
    box-sizing: border-box;
    width: 20px;
    height: 20px;
    flex: 0 0 20px;
    border: 2px solid rgba(255, 255, 255, 0.28);
    border-top-color: #67e8f9;
    border-radius: 50%;
    animation: modal-spin 0.8s linear infinite;
  }
  @keyframes modal-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    .loading-spinner { animation-duration: 2.4s; }
  }
`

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
  let host: HTMLElement | null = null
  let frame: HTMLElement | null = null
  let closeButton: HTMLButtonElement | null = null
  let loadingIndicator: HTMLElement | null = null
  let iframe: HTMLIFrameElement | null = null
  let iframeReady = false
  let pending: PendingActivation | null = null
  let activeId: string | null = null
  let activeCandidate: ImageCandidate | null = null
  let handshakeTimer: ReturnType<typeof setTimeout> | null = null
  let lastPointer: string | null = null
  let previouslyFocused: HTMLElement | null = null
  let sequence = 0
  let showToken = 0

  function ensureIframe(): HTMLIFrameElement {
    if (iframe && host?.isConnected)
      return iframe
    if (host) {
      doc.defaultView?.removeEventListener('keydown', onKeyDown)
      doc.defaultView?.removeEventListener('resize', onResize)
      host.remove()
    }
    host = null
    frame = null
    closeButton = null
    loadingIndicator = null
    iframe = null
    iframeReady = false

    const element = doc.createElement('iframe')
    element.src = `${iframeUrl}#instance=${encodeURIComponent(instanceId)}`
    element.title = 'Img Parallax preview'
    element.tabIndex = -1
    element.addEventListener('error', () => {
      if (pending)
        failPending(new Error('无法加载视差运行时页面。'))
    })

    const root = doc.documentElement ?? doc.body
    if (!root)
      throw new Error('Cannot create parallax modal without a document root')

    const shell = doc.createElement('div')
    shell.setAttribute('data-img-parallax-modal', '')
    shell.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483646; display: none; pointer-events: none;'
    const shadow = shell.attachShadow({ mode: 'open' })
    const style = doc.createElement('style')
    style.textContent = MODAL_STYLE
    const overlay = doc.createElement('div')
    overlay.className = 'modal'
    overlay.setAttribute('role', 'dialog')
    overlay.setAttribute('aria-modal', 'true')
    overlay.setAttribute('aria-label', '图片视差预览')
    const card = doc.createElement('div')
    card.className = 'card'
    const loading = doc.createElement('div')
    loading.className = 'loading'
    loading.setAttribute('role', 'status')
    loading.setAttribute('aria-live', 'polite')
    const loadingSpinner = doc.createElement('span')
    loadingSpinner.className = 'loading-spinner'
    const loadingLabel = doc.createElement('span')
    loadingLabel.textContent = '正在生成视差…'
    loading.append(loadingSpinner, loadingLabel)
    const close = doc.createElement('button')
    close.type = 'button'
    close.className = 'close'
    close.setAttribute('aria-label', '关闭视差')
    close.textContent = '×'
    close.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    })
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay)
        dismiss()
    })
    card.append(element, loading, close)
    overlay.append(card)
    shadow.append(style, overlay)
    root.append(shell)

    host = shell
    frame = card
    closeButton = close
    loadingIndicator = loading
    iframe = element
    doc.defaultView?.addEventListener('keydown', onKeyDown)
    doc.defaultView?.addEventListener('resize', onResize)
    return element
  }

  function sizeModal(candidate: ImageCandidate): void {
    const view = doc.defaultView
    const viewportWidth = view?.innerWidth ?? 1280
    const viewportHeight = view?.innerHeight ?? 720
    const aspect = candidate.naturalWidth > 0 && candidate.naturalHeight > 0
      ? candidate.naturalWidth / candidate.naturalHeight
      : candidate.rect.width / Math.max(1, candidate.rect.height)
    const maxWidth = Math.min(viewportWidth * 0.92, 1100)
    const maxHeight = viewportHeight * 0.86
    let width = maxWidth
    let height = width / Math.max(0.1, aspect)
    if (height > maxHeight) {
      height = maxHeight
      width = height * Math.max(0.1, aspect)
    }
    if (!frame)
      return
    frame.style.width = `${Math.max(1, Math.round(width))}px`
    frame.style.height = `${Math.max(1, Math.round(height))}px`
  }

  function onResize(): void {
    if (activeCandidate && activeId !== null)
      sizeModal(activeCandidate)
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && (activeId !== null || pending !== null)) {
      dismiss()
      return
    }
    if (event.key === 'Tab' && host !== null && host.style.display !== 'none') {
      event.preventDefault()
      closeButton?.focus()
    }
  }

  function post(message: ParallaxCommand): void {
    sendCommand({
      type: 'img-parallax:iframe-command',
      instanceId,
      command: message,
    })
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

  function hideModal(): void {
    if (host)
      host.style.display = 'none'
    if (iframe)
      iframe.style.display = 'none'
    if (loadingIndicator)
      loadingIndicator.style.display = 'none'
    restoreFocus()
  }

  function restoreFocus(): void {
    if (previouslyFocused?.isConnected)
      previouslyFocused.focus()
    previouslyFocused = null
  }

  function dismiss(): void {
    const hadActivation = activeId !== null || pending !== null
    hide()
    if (hadActivation)
      options.onDismiss?.()
  }

  function failPending(error: unknown): void {
    const id = pending?.id
    if (id)
      post({ type: 'parallax:dispose', activationId: id })
    if (pending)
      clearPending(error)
    clearHandshake()
    hideModal()
    activeId = null
    activeCandidate = null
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
      activeCandidate = current.candidate
      lastPointer = null
      sizeModal(current.candidate)
      if (iframe)
        iframe.style.display = 'block'
      if (host)
        host.style.display = 'block'
      if (loadingIndicator)
        loadingIndicator.style.display = 'none'
      previouslyFocused = previouslyFocused ?? (doc.activeElement instanceof HTMLElement ? doc.activeElement : null)
      closeButton?.focus()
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
    hideModal()
    activeId = null
    activeCandidate = null
    lastPointer = null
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

  function pointer(_candidate: ImageCandidate, clientX: number, clientY: number): void {
    if (!iframe || !host || activeId === null || host.style.display === 'none')
      return
    const rect = iframe.getBoundingClientRect()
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
    if (!iframe || !host || activeId === null || host.style.display === 'none')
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
      sizeModal(candidate)
      if (previouslyFocused === null)
        previouslyFocused = doc.activeElement instanceof HTMLElement ? doc.activeElement : null
      element.style.display = 'block'
      if (host)
        host.style.display = 'block'
      if (loadingIndicator)
        loadingIndicator.style.display = 'flex'
      closeButton?.focus()
      lastPointer = null
      const id = String(++sequence)
      let imageUrl: string
      try {
        imageUrl = await resolveImageUrl(candidate.src)
      }
      catch (error) {
        if (token !== showToken)
          throw new ActivationCancelledError()
        hideModal()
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
        const message = '视差运行时已被页面移除。'
        if (pending !== null)
          failPending(new Error(message))
        else {
          options.onRuntimeError?.(message)
          hide()
        }
        return
      }
      if (activeId === null && pending === null)
        return
      if (candidate)
        sizeModal(candidate)
    },

    pointer,
    releasePointer,

    destroy() {
      hide()
      clearHandshake()
      doc.defaultView?.removeEventListener('message', listener)
      doc.defaultView?.removeEventListener('keydown', onKeyDown)
      doc.defaultView?.removeEventListener('resize', onResize)
      host?.remove()
      host = null
      frame = null
      closeButton = null
      iframe = null
      iframeReady = false
    },
  }
}
