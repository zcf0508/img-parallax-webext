import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActivatorPort, OverlayPort } from '../../src/content/content-session'
import { ContentSession } from '../../src/content/content-session'
import type { ExtensionSettings, ImageCandidate, OverlayItem } from '../../src/core/types'
import { makeCandidate, makeRect, makeSettings, deferred, flushPromises } from '../helpers'

class FakeOverlay implements OverlayPort {
  lastItems: readonly OverlayItem[] = []
  readonly setToast = vi.fn<(message: string | null) => void>()
  readonly destroy = vi.fn()

  render(items: readonly OverlayItem[]): void {
    this.lastItems = items
  }
}

interface ShowCall {
  readonly candidate: ImageCandidate
  readonly settings: ExtensionSettings
  readonly resolve: () => void
  readonly reject: (error?: unknown) => void
}

class FakeActivator implements ActivatorPort {
  readonly shows: ShowCall[] = []
  readonly hide = vi.fn()
  readonly layout = vi.fn()
  readonly pointer = vi.fn()
  readonly releasePointer = vi.fn()
  readonly destroy = vi.fn()

  show(candidate: ImageCandidate, settings: ExtensionSettings): Promise<void> {
    const pending = deferred<void>()
    this.shows.push({
      candidate,
      settings,
      resolve: pending.resolve,
      reject: pending.reject,
    })
    return pending.promise
  }
}

function setup(initial: ExtensionSettings = makeSettings()) {
  let settings = initial
  const overlay = new FakeOverlay()
  const activator = new FakeActivator()
  const notify = vi.fn<(message: string) => void>()
  const session = new ContentSession({
    overlay,
    activator,
    getSettings: () => settings,
    getViewport: () => ({ width: 1200, height: 800 }),
    notify,
  })
  return {
    session,
    overlay,
    activator,
    notify,
    setSettings(next: ExtensionSettings) {
      settings = next
      session.setSettings(next)
    },
  }
}

describe('ContentSession', () => {
  let harness: ReturnType<typeof setup>
  const first = makeCandidate({ id: 'image-1' })
  const second = makeCandidate({ id: 'image-2' })

  beforeEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
    harness = setup()
  })

  it('keeps idle buttons hidden until the image is hovered', () => {
    harness.session.setCandidates([first, second])
    expect(harness.overlay.lastItems).toHaveLength(2)
    expect(harness.overlay.lastItems[0]).toMatchObject({
      id: 'image-1',
      state: 'idle',
      message: null,
    })
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(false)

    harness.session.pointer(120, 120)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(true)

    harness.session.pointer(10, 20)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(false)
  })

  it('does not reveal a button when another element covers the image', () => {
    document.body.append(first.element)
    const covering = document.createElement('span')
    document.body.append(covering)
    harness.session.setCandidates([first])
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(covering)

    harness.session.pointer(120, 120)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(false)

    vi.mocked(document.elementFromPoint).mockReturnValue(first.element)
    harness.session.pointer(120, 120)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(true)

    const overlayHost = document.createElement('div')
    overlayHost.setAttribute('data-img-parallax-overlay', '')
    vi.mocked(document.elementFromPoint).mockReturnValue(overlayHost)
    harness.session.pointer(130, 130)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(true)

    const postLink = document.createElement('a')
    postLink.setAttribute('href', '/hashtag/photo')
    vi.spyOn(postLink, 'getBoundingClientRect').mockReturnValue(first.rect as DOMRect)
    vi.mocked(document.elementFromPoint).mockReturnValue(postLink)
    harness.session.pointer(140, 140)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(false)

    const mediaLink = document.createElement('a')
    mediaLink.setAttribute('href', '/user/status/1/photo/1')
    vi.spyOn(mediaLink, 'getBoundingClientRect').mockReturnValue(first.rect as DOMRect)
    vi.mocked(document.elementFromPoint).mockReturnValue(mediaLink)
    harness.session.pointer(150, 150)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(true)
  })

  it('hides image controls while the loading modal is open', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')

    expect(harness.overlay.lastItems[0]?.state).toBe('loading')
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(false)

    harness.activator.shows[0]?.resolve()
    await flushPromises()
    expect(harness.overlay.lastItems[0]?.state).toBe('active')
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(false)
  })

  it('activates an image and exposes the loading and active states', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')

    expect(harness.activator.shows).toHaveLength(1)
    expect(harness.activator.shows[0]?.candidate).toBe(first)
    expect(harness.session.activation).toMatchObject({ status: 'loading', activeId: 'image-1' })
    expect(harness.overlay.lastItems[0]?.state).toBe('loading')

    harness.activator.shows[0]?.resolve()
    await flushPromises()

    expect(harness.session.activation).toMatchObject({ status: 'active', activeId: 'image-1' })
    expect(harness.overlay.lastItems[0]?.state).toBe('active')
  })

  it('deactivates the active image and restores the idle button', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()

    harness.session.toggle('image-1')

    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.session.activation).toMatchObject({ status: 'idle', activeId: null })
    expect(harness.overlay.lastItems[0]?.state).toBe('idle')
  })

  it('switches to another image and ignores the previous stale ready event', async () => {
    harness.session.setCandidates([first, second])
    harness.session.toggle('image-1')
    harness.session.toggle('image-2')

    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.activator.shows).toHaveLength(2)
    expect(harness.session.activation).toMatchObject({ status: 'loading', activeId: 'image-2' })

    harness.activator.shows[0]?.resolve()
    await flushPromises()
    expect(harness.session.activation).toMatchObject({ status: 'loading', activeId: 'image-2' })

    harness.activator.shows[1]?.resolve()
    await flushPromises()
    expect(harness.session.activation).toMatchObject({ status: 'active', activeId: 'image-2' })
  })

  it('shows an actionable error and allows retrying', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.reject(new Error('Failed to fetch'))
    await flushPromises()

    expect(harness.session.activation).toMatchObject({ status: 'error', activeId: 'image-1' })
    expect(harness.overlay.lastItems[0]?.state).toBe('error')
    expect(harness.notify).toHaveBeenCalledWith('无法读取这张图片，可能受跨域、登录或防盗链限制。')

    harness.session.toggle('image-1')
    expect(harness.activator.shows).toHaveLength(2)
    harness.activator.shows[1]?.resolve()
    await flushPromises()
    expect(harness.session.activation.status).toBe('active')
  })

  it('cancels a loading image without reporting an error', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.session.toggle('image-1')

    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.session.activation.status).toBe('idle')
    expect(harness.notify).not.toHaveBeenCalled()
  })

  it('hides the active image when its candidate disappears', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()

    harness.session.setCandidates([])

    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.session.activation.status).toBe('idle')
    expect(harness.overlay.lastItems).toEqual([])
  })

  it('deactivates when the active image source changes', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()

    harness.session.setCandidates([{ ...first, src: 'https://example.com/other.jpg' }])

    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.session.activation.status).toBe('idle')
  })

  it('clears everything when the extension is disabled', async () => {
    harness.session.setCandidates([first, second])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()

    harness.setSettings(makeSettings({ enabled: false }))

    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.session.activation.status).toBe('idle')
    expect(harness.overlay.lastItems).toEqual([])
  })

  it('deactivates when an effect setting changes but keeps it for scan-only changes', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()

    harness.setSettings(makeSettings({ minImageWidth: 300 }))
    expect(harness.activator.hide).not.toHaveBeenCalled()
    expect(harness.session.activation.status).toBe('active')

    harness.setSettings(makeSettings({ minImageWidth: 300, strength: 0.08 }))
    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.session.activation.status).toBe('idle')
  })

  it('forwards pointer coordinates only while active and can release them', async () => {
    harness.session.setCandidates([first])
    harness.session.pointer(10, 20)
    expect(harness.activator.pointer).not.toHaveBeenCalled()

    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()

    harness.session.pointer(120, 220)
    expect(harness.activator.pointer).toHaveBeenCalledWith(first, 120, 220)
    harness.session.releasePointer()
    expect(harness.activator.releasePointer).toHaveBeenCalledTimes(1)
  })

  it('deactivates and notifies when the runtime fails after becoming active', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()

    harness.session.handleRuntimeError('GPU context lost')

    expect(harness.activator.hide).toHaveBeenCalledTimes(1)
    expect(harness.session.activation.status).toBe('idle')
    expect(harness.notify).toHaveBeenCalledWith('GPU context lost')
  })

  it('clears the active state when the activator dismisses its own modal', async () => {
    harness.session.setCandidates([first])
    harness.session.toggle('image-1')
    harness.activator.shows[0]?.resolve()
    await flushPromises()
    expect(harness.session.activation.status).toBe('active')

    harness.session.dismissed()

    expect(harness.session.activation.status).toBe('idle')
    expect(harness.activator.hide).not.toHaveBeenCalled()
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(false)

    harness.session.pointer(120, 120)
    expect(harness.overlay.lastItems[0]?.button.visible).toBe(true)
  })

  it('updates button positions without re-evaluating eligibility', async () => {
    harness.session.setCandidates([first])
    const element = first.element
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(makeRect({ left: 300, top: 200 }) as DOMRect)

    harness.session.refreshRects()

    expect(harness.overlay.lastItems[0]?.button.x).toBe(300 + 400 - 76 - 8)
    expect(harness.activator.layout).not.toHaveBeenCalled()
  })

  it('refreshes geometry from the background layer when the img itself is transparent', () => {
    const background = document.createElement('div')
    const candidate = makeCandidate({ rectSource: background })
    harness.session.setCandidates([candidate])
    vi.spyOn(background, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 300, top: 200 }) as DOMRect,
    )

    harness.session.refreshRects()

    expect(harness.overlay.lastItems[0]?.button.x).toBe(300 + 400 - 76 - 8)
  })
})
