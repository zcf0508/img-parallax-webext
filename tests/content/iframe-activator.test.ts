import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActivationCancelledError } from '../../src/content/content-session'
import type { IframeActivatorOptions } from '../../src/content/iframe-activator'
import { createIframeActivator } from '../../src/content/iframe-activator'
import type { IframeCommandMessage } from '../../src/core/iframe-bridge'
import type { ParallaxInitMessage } from '../../src/core/messages'
import { deferred, makeCandidate, makeRect, makeSettings } from '../helpers'

const IFRAME_URL = 'about:blank'
const ORIGIN = 'about://'

interface FakeWindow {
  readonly marker: 'iframe-window'
}

function getHost(): HTMLElement {
  const host = document.querySelector<HTMLElement>('[data-img-parallax-modal]')
  if (!host)
    throw new Error('modal host not found')
  return host
}

function getIframe(): HTMLIFrameElement {
  const iframe = getHost().shadowRoot?.querySelector<HTMLIFrameElement>('iframe')
  if (!iframe)
    throw new Error('iframe not found')
  return iframe
}

function getCard(): HTMLElement {
  const card = getHost().shadowRoot?.querySelector<HTMLElement>('.card')
  if (!card)
    throw new Error('modal card not found')
  return card
}

function getCloseButton(): HTMLButtonElement {
  const button = getHost().shadowRoot?.querySelector<HTMLButtonElement>('.close')
  if (!button)
    throw new Error('close button not found')
  return button
}

function getBackdrop(): HTMLElement {
  const backdrop = getHost().shadowRoot?.querySelector<HTMLElement>('.modal')
  if (!backdrop)
    throw new Error('modal backdrop not found')
  return backdrop
}

function getLoading(): HTMLElement {
  const loading = getHost().shadowRoot?.querySelector<HTMLElement>('.loading')
  if (!loading)
    throw new Error('loading indicator not found')
  return loading
}

function attachWindow(iframe: HTMLIFrameElement): FakeWindow {
  const fakeWindow: FakeWindow = { marker: 'iframe-window' }
  Object.defineProperty(iframe, 'contentWindow', {
    value: fakeWindow,
    configurable: true,
  })
  return fakeWindow
}

function sendMessage(source: FakeWindow, data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', {
    data,
    origin: ORIGIN,
    source: source as unknown as MessageEventSource,
  }))
}

function initCommand(sent: readonly IframeCommandMessage[]): ParallaxInitMessage {
  const message = sent.find(item => item.command.type === 'parallax:init')
  if (!message || message.command.type !== 'parallax:init')
    throw new Error('init was not sent')
  return message.command
}

function disposeCommand(sent: readonly IframeCommandMessage[]): IframeCommandMessage | undefined {
  return sent.find(item => item.command.type === 'parallax:dispose')
}

describe('createIframeActivator', () => {
  let activator: ReturnType<typeof createIframeActivator> | null = null
  let sent: IframeCommandMessage[] = []

  function makeActivator(overrides: Partial<IframeActivatorOptions> = {}) {
    return createIframeActivator(document, IFRAME_URL, {
      timeoutMs: 10_000,
      handshakeTimeoutMs: 10_000,
      instanceId: 'test-instance',
      sendCommand: (message) => {
        sent.push(message)
      },
      ...overrides,
    })
  }

  beforeEach(() => {
    document.body.replaceChildren()
    sent = []
  })

  afterEach(() => {
    activator?.destroy()
    activator = null
    vi.useRealTimers()
  })

  it('shows a loading modal immediately, sends init and reveals the runtime on ready', async () => {
    const source = deferred<string>()
    const candidate = makeCandidate()
    const local = makeActivator({ resolveImageUrl: () => source.promise })
    activator = local

    const shown = local.show(candidate, makeSettings())
    const iframe = getIframe()
    const host = getHost()
    const fakeWindow = attachWindow(iframe)
    expect(iframe.src).toContain('#instance=test-instance')
    expect(host.style.display).toBe('block')
    expect(iframe.style.display).toBe('block')
    expect(getLoading().style.display).toBe('flex')
    expect(parseInt(getCard().style.width, 10)).toBeGreaterThan(0)

    sendMessage(fakeWindow, { type: 'parallax:hello' })
    source.resolve('https://example.com/photo.jpg')
    await Promise.resolve()
    await Promise.resolve()

    const command = initCommand(sent)
    expect(command).toMatchObject({
      type: 'parallax:init',
      imageUrl: 'https://example.com/photo.jpg',
      objectFit: 'cover',
      strength: 0.03,
      defocus: 0.4,
      refocus: true,
    })
    expect(sent[0]?.instanceId).toBe('test-instance')

    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown
    expect(host.style.display).toBe('block')
    expect(getLoading().style.display).toBe('none')
    expect(parseInt(getCard().style.width, 10)).toBeGreaterThan(0)
    expect(parseInt(getCard().style.height, 10)).toBeGreaterThan(0)
    expect(candidate.element.style.opacity).toBe('')
  })

  it('closes the modal and disposes the activation', async () => {
    const candidate = makeCandidate()
    candidate.element.style.opacity = '0.8'
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg' })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown

    local.hide()

    expect(candidate.element.style.opacity).toBe('0.8')
    expect(getHost().style.display).toBe('none')
    expect(getIframe().style.display).toBe('none')
    expect(disposeCommand(sent)?.command).toMatchObject({
      type: 'parallax:dispose',
      activationId: command.activationId,
    })
  })

  it('closes the modal from its close button', async () => {
    const candidate = makeCandidate()
    const onDismiss = vi.fn()
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg', onDismiss })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown

    getCloseButton().click()

    expect(getHost().style.display).toBe('none')
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(disposeCommand(sent)?.command).toMatchObject({
      type: 'parallax:dispose',
      activationId: command.activationId,
    })
  })

  it('closes the modal with Escape', async () => {
    const candidate = makeCandidate()
    const onDismiss = vi.fn()
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg', onDismiss })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(getHost().style.display).toBe('none')
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(disposeCommand(sent)?.command).toMatchObject({
      type: 'parallax:dispose',
      activationId: command.activationId,
    })
  })

  it('closes the modal when the backdrop is clicked but not the card', async () => {
    const candidate = makeCandidate()
    const onDismiss = vi.fn()
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg', onDismiss })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown

    getCard().click()
    expect(getHost().style.display).toBe('block')

    getBackdrop().click()
    expect(getHost().style.display).toBe('none')
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(disposeCommand(sent)?.command).toMatchObject({
      type: 'parallax:dispose',
      activationId: command.activationId,
    })
  })

  it('disposes a pending activation when the user cancels during loading', async () => {
    const source = deferred<string>()
    const candidate = makeCandidate()
    const local = makeActivator({ resolveImageUrl: () => source.promise })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    source.resolve('https://example.com/photo.jpg')
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)

    local.hide()
    await expect(shown).rejects.toBeInstanceOf(ActivationCancelledError)
    expect(disposeCommand(sent)?.command).toMatchObject({
      type: 'parallax:dispose',
      activationId: command.activationId,
    })
  })

  it('notifies the session when Escape dismisses a pending activation', async () => {
    const source = deferred<string>()
    const candidate = makeCandidate()
    const onDismiss = vi.fn()
    const local = makeActivator({ resolveImageUrl: () => source.promise, onDismiss })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    source.resolve('https://example.com/photo.jpg')
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    await expect(shown).rejects.toBeInstanceOf(ActivationCancelledError)
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(disposeCommand(sent)?.command).toMatchObject({
      type: 'parallax:dispose',
      activationId: command.activationId,
    })
  })

  it('rejects and closes the modal when the runtime reports an error', async () => {
    const candidate = makeCandidate()
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg' })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:error', activationId: command.activationId, message: 'boom' })

    await expect(shown).rejects.toThrow('boom')
    expect(getHost().style.display).toBe('none')
    expect(getIframe().style.display).toBe('none')
    expect(candidate.element.style.opacity).toBe('')
  })

  it('cancels a pending show if hidden while the page image is being resolved', async () => {
    const source = deferred<string>()
    const candidate = makeCandidate()
    const local = makeActivator({ resolveImageUrl: () => source.promise })
    activator = local
    const shown = local.show(candidate, makeSettings())
    local.hide()
    source.resolve('https://example.com/photo.jpg')
    await expect(shown).rejects.toBeInstanceOf(ActivationCancelledError)
    expect(candidate.element.style.opacity).toBe('')
  })

  it('times out if the runtime never becomes ready', async () => {
    vi.useFakeTimers()
    const candidate = makeCandidate()
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg' })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    vi.advanceTimersByTime(10_001)
    await expect(shown).rejects.toThrow('加载超时')
    expect(candidate.element.style.opacity).toBe('')
  })

  it('fails with a handshake error if the iframe never says hello', async () => {
    vi.useFakeTimers()
    const candidate = makeCandidate()
    const local = makeActivator({
      handshakeTimeoutMs: 1_000,
      resolveImageUrl: async () => 'https://example.com/photo.jpg',
    })
    activator = local
    const shown = local.show(candidate, makeSettings())
    await Promise.resolve()
    await Promise.resolve()
    vi.advanceTimersByTime(1_001)
    await expect(shown).rejects.toThrow('无法加载视差运行时页面')
  })

  it('forwards pointer coordinates relative to the modal and avoids duplicate releases', async () => {
    const candidate = makeCandidate()
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg' })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown

    vi.spyOn(getIframe(), 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 20, top: 30, width: 800, height: 600 }) as DOMRect,
    )
    local.pointer(candidate, 220, 180)
    local.pointer(candidate, 0, 0)
    local.releasePointer()
    local.releasePointer()

    const pointers = sent
      .map(item => item.command)
      .filter(item => item.type === 'parallax:pointer')
    expect(pointers).toEqual([
      { type: 'parallax:pointer', activationId: command.activationId, x: -0.5, y: -0.5 },
      { type: 'parallax:pointer', activationId: command.activationId, x: null, y: 0 },
    ])
  })

  it('sizes the modal from the image aspect ratio and keeps it while active', async () => {
    const candidate = makeCandidate()
    const local = makeActivator({ resolveImageUrl: async () => 'https://example.com/photo.jpg' })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown

    const card = getCard()
    const aspect = candidate.naturalWidth / candidate.naturalHeight
    let expectedWidth = Math.min(window.innerWidth * 0.92, 1100)
    let expectedHeight = expectedWidth / aspect
    if (expectedHeight > window.innerHeight * 0.86) {
      expectedHeight = window.innerHeight * 0.86
      expectedWidth = expectedHeight * aspect
    }
    expect(card.style.width).toBe(`${Math.max(1, Math.round(expectedWidth))}px`)
    expect(card.style.height).toBe(`${Math.max(1, Math.round(expectedHeight))}px`)

    local.layout(candidate)
    expect(card.style.width).toBe(`${Math.max(1, Math.round(expectedWidth))}px`)
  })

  it('reports runtime errors that happen after ready and hides', async () => {
    const candidate = makeCandidate()
    const onRuntimeError = vi.fn()
    const local = makeActivator({
      resolveImageUrl: async () => 'https://example.com/photo.jpg',
      onRuntimeError,
    })
    activator = local
    const shown = local.show(candidate, makeSettings())
    const fakeWindow = attachWindow(getIframe())
    sendMessage(fakeWindow, { type: 'parallax:hello' })
    await Promise.resolve()
    await Promise.resolve()
    const command = initCommand(sent)
    sendMessage(fakeWindow, { type: 'parallax:ready', activationId: command.activationId })
    await shown

    sendMessage(fakeWindow, { type: 'parallax:error', activationId: command.activationId, message: 'lost' })
    expect(onRuntimeError).toHaveBeenCalledWith('lost')
    expect(getHost().style.display).toBe('none')
    expect(getIframe().style.display).toBe('none')
    expect(candidate.element.style.opacity).toBe('')
  })
})
