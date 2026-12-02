import { describe, expect, it, vi } from 'vitest'
import type { ParallaxElementFactory, ParallaxElementPort, ParallaxRuntimeSink } from '../../src/parallax/runtime'
import { ParallaxRuntime } from '../../src/parallax/runtime'
import type { ParallaxInitMessage } from '../../src/core/messages'
import { deferred, flushPromises } from '../helpers'

class FakeElement implements ParallaxElementPort {
  readonly attributes = new Map<string, string>()
  readonly listeners = new Map<string, EventListener[]>()
  readonly pointerCalls: Array<{ x: number | null; y: number | undefined }> = []
  readonly style = {
    objectFit: '',
    objectPosition: '',
    width: '',
    height: '',
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value)
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name)
  }

  setPointer(x: number | null, y?: number): void {
    this.pointerCalls.push({ x, y })
  }

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? []
    listeners.push(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? []
    this.listeners.set(type, listeners.filter(item => item !== listener))
  }

  emit(type: string, event: Event = new Event(type)): void {
    for (const listener of this.listeners.get(type) ?? [])
      listener(event)
  }
}

class FakeFactory implements ParallaxElementFactory {
  readonly created: FakeElement[] = []
  readonly appended: FakeElement[] = []
  readonly removed: FakeElement[] = []

  create(): FakeElement {
    const element = new FakeElement()
    this.created.push(element)
    return element
  }

  append(element: ParallaxElementPort): void {
    this.appended.push(element as FakeElement)
  }

  remove(element: ParallaxElementPort): void {
    this.removed.push(element as FakeElement)
  }
}

function config(overrides: Partial<ParallaxInitMessage> = {}): ParallaxInitMessage {
  return {
    type: 'parallax:init',
    activationId: 'a',
    imageUrl: 'https://example.com/photo.jpg',
    alt: 'A photo',
    objectFit: 'cover',
    objectPosition: '50% 50%',
    borderRadius: '8px',
    boxShadow: '0 0 10px black',
    strength: 0.035,
    smoothing: 150,
    defocus: 0.4,
    refocus: true,
    model: 'fastdepth',
    cdnBaseUrl: 'https://cdn.jsdelivr.net/npm/img-auto-parallax-cdn@0.3.1/',
    useCdn: false,
    ...overrides,
  }
}

function setup(resolveSource: (url: string) => Promise<string> = async () => 'blob:test') {
  const factory = new FakeFactory()
  const ready = vi.fn<(id: string) => void>()
  const error = vi.fn<(id: string, message: string) => void>()
  const status = vi.fn<(id: string, phase: 'fetching' | 'loading' | 'inferencing', detail?: string) => void>()
  const sink: ParallaxRuntimeSink = { ready, error, status }
  const runtime = new ParallaxRuntime({ factory, resolveSource, sink })
  return { runtime, factory, ready, error, status }
}

describe('ParallaxRuntime', () => {
  it('resolves the source, mounts an element and applies options', async () => {
    const harness = setup()
    await harness.runtime.init(config())

    expect(harness.status.mock.calls.map(call => call[1])).toEqual(['fetching', 'loading'])
    expect(harness.factory.created).toHaveLength(1)
    const element = harness.factory.created[0]
    expect(element).toBeDefined()
    expect(element?.attributes.get('trigger')).toBe('manual')
    expect(element?.attributes.get('idle')).toBe('none')
    // The model is configured on the vendor module (it may be a CDN spec object),
    // so the runtime must not pin a preset name as an attribute.
    expect(element?.attributes.has('model')).toBe(false)
    expect(element?.attributes.get('strength')).toBe('0.035')
    expect(element?.attributes.get('smoothing')).toBe('150')
    expect(element?.attributes.get('focus-blur-on')).toBe('always')
    expect(element?.attributes.get('focus-blur')).toBe('0')
    expect(element?.attributes.has('defocus')).toBe(false)
    expect(element?.attributes.has('refocus')).toBe(false)
    expect(element?.attributes.get('alt')).toBe('A photo')
    expect(element?.attributes.get('src')).toBe('blob:test')
    expect(element?.style).toEqual({
      objectFit: 'cover',
      objectPosition: '50% 50%',
      width: '100%',
      height: '100%',
    })
    expect(harness.factory.appended).toEqual([element])
    expect(harness.runtime.currentActivationId).toBe('a')
  })

  it('forwards ready, error and pointer events only for the current activation', async () => {
    const harness = setup()
    await harness.runtime.init(config())
    const element = harness.factory.created[0]
    element?.emit('parallax-ready')
    expect(harness.ready).toHaveBeenCalledWith('a')

    element?.emit('parallax-error', new CustomEvent('parallax-error', {
      detail: { state: 'error', error: new Error('boom') },
    }))
    expect(harness.error).toHaveBeenCalledWith('a', 'boom')

    harness.runtime.setPointer('a', 0.5, -0.5)
    harness.runtime.setPointer('b', 1, 1)
    expect(element?.pointerCalls).toEqual([{ x: 0.5, y: -0.5 }])
  })

  it('gates focus blur on the pointer when refocus is enabled', async () => {
    const harness = setup()
    await harness.runtime.init(config({ defocus: 0.4, refocus: true }))
    const element = harness.factory.created[0]
    expect(element?.attributes.get('focus-blur')).toBe('0')

    harness.runtime.setPointer('a', 0.5, -0.5)
    expect(element?.attributes.get('focus-blur')).toBe('0.4')

    harness.runtime.setPointer('a', 0.25, 0.25)
    expect(element?.attributes.get('focus-blur')).toBe('0.4')

    harness.runtime.setPointer('a', null)
    expect(element?.attributes.get('focus-blur')).toBe('0')

    harness.runtime.setPointer('b', 0.5, 0.5)
    expect(element?.attributes.get('focus-blur')).toBe('0')
  })

  it('keeps focus blur on when refocus is disabled', async () => {
    const harness = setup()
    await harness.runtime.init(config({ defocus: 0.4, refocus: false }))
    const element = harness.factory.created[0]
    expect(element?.attributes.get('focus-blur')).toBe('0.4')

    harness.runtime.setPointer('a', 0.5, -0.5)
    harness.runtime.setPointer('a', null)
    expect(element?.attributes.get('focus-blur')).toBe('0.4')
  })

  it('reports image load errors', async () => {
    const harness = setup()
    await harness.runtime.init(config())
    harness.factory.created[0]?.emit('error')
    expect(harness.error).toHaveBeenCalledWith('a', 'error')
  })

  it('removes the element when disposed', async () => {
    const harness = setup()
    await harness.runtime.init(config())
    const element = harness.factory.created[0]
    harness.runtime.dispose('b')
    expect(harness.factory.removed).toHaveLength(0)
    harness.runtime.dispose('a')
    expect(harness.factory.removed).toEqual([element])
    expect(harness.runtime.currentActivationId).toBeNull()
  })

  it('does not mount a stale activation when a newer init starts', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const harness = setup((url) => {
      if (url.endsWith('first.jpg'))
        return first.promise
      return second.promise
    })

    const firstInit = harness.runtime.init(config({ activationId: 'first', imageUrl: 'https://example.com/first.jpg' }))
    const secondInit = harness.runtime.init(config({ activationId: 'second', imageUrl: 'https://example.com/second.jpg' }))

    first.resolve('blob:first')
    await firstInit
    expect(harness.factory.created).toHaveLength(0)

    second.resolve('blob:second')
    await secondInit
    expect(harness.factory.created).toHaveLength(1)
    expect(harness.runtime.currentActivationId).toBe('second')
  })

  it('reports a source failure without mounting', async () => {
    const harness = setup(async () => {
      throw new Error('fetch failed')
    })
    await harness.runtime.init(config())
    expect(harness.factory.created).toHaveLength(0)
    expect(harness.error).toHaveBeenCalledWith('a', 'fetch failed')
    expect(harness.runtime.currentActivationId).toBeNull()
  })

  it('does not emit a late source failure after a newer init', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const harness = setup(url => url.endsWith('first.jpg') ? first.promise : second.promise)
    const firstInit = harness.runtime.init(config({ activationId: 'first', imageUrl: 'https://example.com/first.jpg' }))
    const secondInit = harness.runtime.init(config({ activationId: 'second', imageUrl: 'https://example.com/second.jpg' }))
    first.reject(new Error('old failure'))
    await firstInit
    expect(harness.error).not.toHaveBeenCalled()
    second.resolve('blob:second')
    await secondInit
    expect(harness.factory.created).toHaveLength(1)
    await flushPromises()
  })
})
