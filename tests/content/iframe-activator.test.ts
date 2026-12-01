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

function getIframe(): HTMLIFrameElement {
  const iframe = document.querySelector('iframe')
  if (!iframe)
    throw new Error('iframe not found')
  return iframe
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

  it('creates a fixed iframe, sends init over runtime messaging and hides the original on ready', async () => {
    const source = deferred<string>()
    const candidate = makeCandidate()
    vi.spyOn(candidate.element, 'getBoundingClientRect').mockReturnValue(makeRect({ left: 20, top: 30 }) as DOMRect)
    const local = makeActivator({ resolveImageUrl: () => source.promise })
    activator = local

    const shown = local.show(candidate, makeSettings())
    const iframe = getIframe()
    const fakeWindow = attachWindow(iframe)
    expect(iframe.src).toContain('#instance=test-instance')
    expect(iframe.style.position).toBe('fixed')
    expect(iframe.style.display).toBe('block')
    expect(iframe.style.pointerEvents).toBe('none')
    expect(iframe.style.left).toBe('20px')
    expect(iframe.style.top).toBe('30px')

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
    expect(candidate.element.style.opacity).toBe('0')
    expect(candidate.element.getAttribute('data-img-parallax-active')).toBe('true')
  })

  it('restores the original image and disposes the activation when hidden', async () => {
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
    expect(candidate.element.hasAttribute('data-img-parallax-active')).toBe(false)
    expect(getIframe().style.display).toBe('none')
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

  it('rejects and restores the original when the runtime reports an error', async () => {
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
    expect(candidate.element.style.opacity).toBe('')
    expect(getIframe().style.display).toBe('none')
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

  it('forwards normalized pointer coordinates and avoids duplicate releases', async () => {
    const candidate = makeCandidate()
    vi.spyOn(candidate.element, 'getBoundingClientRect').mockReturnValue(makeRect({ left: 20, top: 30 }) as DOMRect)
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

    local.pointer(candidate, 220, 180)
    local.pointer(candidate, 0, 0)
    local.releasePointer()
    local.releasePointer()

    const pointers = sent
      .map(item => item.command)
      .filter(item => item.type === 'parallax:pointer')
    expect(pointers).toEqual([
      { type: 'parallax:pointer', activationId: command.activationId, x: 0, y: 0 },
      { type: 'parallax:pointer', activationId: command.activationId, x: null, y: 0 },
    ])
  })

  it('updates the iframe rectangle when the page scrolls', async () => {
    const candidate = makeCandidate()
    const rect = vi.spyOn(candidate.element, 'getBoundingClientRect').mockReturnValue(makeRect({ left: 20, top: 30 }) as DOMRect)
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

    rect.mockReturnValue(makeRect({ left: 50, top: 80 }) as DOMRect)
    local.layout(candidate)
    expect(getIframe().style.left).toBe('50px')
    expect(getIframe().style.top).toBe('80px')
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
    expect(getIframe().style.display).toBe('none')
    expect(candidate.element.style.opacity).toBe('')
  })
})
