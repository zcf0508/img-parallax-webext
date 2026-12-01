import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActivatorPort, OverlayPort } from '../../src/content/content-session'
import { ContentSession, HIDE_GRACE_MS } from '../../src/content/content-session'
import type { HitResult } from '../../src/content/hit-test'
import type { ButtonPosition, ExtensionSettings, ImageCandidate, Rect } from '../../src/core/types'
import type { ImgCandidate } from '../helpers'
import { makeCandidate, makeRect, makeSettings, deferred, flushPromises } from '../helpers'

class FakeOverlay implements OverlayPort {
  button: ButtonPosition | null = null
  readonly setToast = vi.fn<(message: string | null) => void>()
  readonly destroy = vi.fn()

  render(button: ButtonPosition | null): void {
    this.button = button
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
  let hit: HitResult = { type: 'none' }
  const frames: Array<() => void> = []
  const overlay = new FakeOverlay()
  const activator = new FakeActivator()
  const notify = vi.fn<(message: string) => void>()
  const hitTest = vi.fn<(x: number, y: number, current: ExtensionSettings) => HitResult>(() => hit)
  const readAnchor = vi.fn<(candidate: ImageCandidate) => Rect | null>(candidate => candidate.rect)
  const session = new ContentSession({
    overlay,
    activator,
    getSettings: () => settings,
    getViewport: () => ({ width: 1200, height: 800 }),
    notify,
    hitTest,
    readAnchor,
    requestFrame(callback) {
      frames.push(callback)
    },
  })
  return {
    session,
    overlay,
    activator,
    notify,
    hitTest,
    readAnchor,
    frames,
    /** What the browser will report under the pointer from now on. */
    under(candidate: ImageCandidate | 'button' | null) {
      hit = candidate === null
        ? { type: 'none' }
        : candidate === 'button' ? { type: 'own' } : { type: 'image', candidate }
    },
    /** Move the pointer onto an image. */
    hover(candidate: ImageCandidate) {
      this.under(candidate)
      session.pointer(120, 120)
    },
    /** Move the pointer off every image. */
    leave() {
      this.under(null)
      session.pointer(10, 20)
    },
    runFrame() {
      for (const callback of frames.splice(0))
        callback()
    },
    setSettings(next: ExtensionSettings) {
      settings = next
      session.setSettings(next)
    },
  }
}

/** A candidate whose element is on the page and reports the candidate's rect. */
function placed(id: string, rect: Rect = makeRect()): ImgCandidate {
  const candidate = makeCandidate({ id, rect })
  document.body.append(candidate.element)
  vi.spyOn(candidate.element, 'getBoundingClientRect').mockReturnValue(rect as DOMRect)
  return candidate
}

// placeButton puts the button 8px inside the top-right corner of a 76px-wide button.
function cornerOf(rect: Rect): ButtonPosition {
  return { x: rect.right - 76 - 8, y: rect.top + 8 }
}

describe('ContentSession', () => {
  let harness: ReturnType<typeof setup>
  let first: ImgCandidate
  let second: ImgCandidate

  beforeEach(() => {
    vi.useFakeTimers()
    document.body.replaceChildren()
    first = placed('image-1')
    second = placed('image-2', makeRect({ left: 600, top: 400, width: 300, height: 200 }))
    harness = setup()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('button', () => {
    it('shows while the pointer is on an image and hides shortly after it leaves', () => {
      expect(harness.overlay.button).toBeNull()

      harness.hover(first)
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))
      expect(harness.hitTest).toHaveBeenLastCalledWith(120, 120, makeSettings())

      harness.leave()
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))
      vi.advanceTimersByTime(HIDE_GRACE_MS)
      expect(harness.overlay.button).toBeNull()
    })

    it('stays when the pointer reaches the button across something that covers the image', () => {
      harness.hover(first)
      harness.leave()
      vi.advanceTimersByTime(HIDE_GRACE_MS - 50)
      harness.under('button')
      harness.session.pointer(430, 115)

      vi.advanceTimersByTime(HIDE_GRACE_MS * 4)
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))

      harness.leave()
      vi.advanceTimersByTime(HIDE_GRACE_MS)
      expect(harness.overlay.button).toBeNull()
    })

    it('does not stay longer because the pointer keeps moving off the image', () => {
      harness.hover(first)
      harness.leave()
      vi.advanceTimersByTime(HIDE_GRACE_MS - 50)
      harness.session.pointer(12, 24)
      vi.advanceTimersByTime(50)
      expect(harness.overlay.button).toBeNull()
    })

    it('stays when the pointer comes back to the image in time', () => {
      harness.hover(first)
      harness.leave()
      vi.advanceTimersByTime(HIDE_GRACE_MS - 50)
      harness.hover(first)
      vi.advanceTimersByTime(HIDE_GRACE_MS * 4)
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))
    })

    it('moves to another image at once when the pointer does', () => {
      harness.hover(first)
      harness.leave()
      harness.hover(second)
      expect(harness.overlay.button).toEqual(cornerOf(second.rect))

      vi.advanceTimersByTime(HIDE_GRACE_MS * 4)
      expect(harness.overlay.button).toEqual(cornerOf(second.rect))
    })

    it('sits in the visible part of a partly clipped image', () => {
      const visible = makeRect({ left: 100, top: 100, width: 200, height: 300 })
      harness.readAnchor.mockReturnValue(visible)
      harness.hover(first)
      expect(harness.overlay.button).toEqual(cornerOf(visible))
    })

    it('keeps its image while the pointer is on the button itself', () => {
      harness.hover(first)
      harness.under('button')
      harness.session.pointer(430, 115)
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))

      harness.session.toggle()
      expect(harness.activator.shows[0]?.candidate.id).toBe('image-1')
    })

    it('stays hidden when the pointer is on the button but no image was hovered', () => {
      harness.under('button')
      harness.session.pointer(430, 115)
      expect(harness.overlay.button).toBeNull()
    })

    it('finds the image under a resting pointer after the page scrolls', () => {
      harness.hover(first)
      harness.under(second)
      harness.session.refresh()
      expect(harness.hitTest).toHaveBeenLastCalledWith(120, 120, makeSettings())
      expect(harness.overlay.button).toEqual(cornerOf(second.rect))
    })

    it('does not hit-test on a scroll before the pointer has been seen', () => {
      harness.under(first)
      harness.session.refresh()
      expect(harness.hitTest).not.toHaveBeenCalled()
      expect(harness.overlay.button).toBeNull()
    })

    it('hides and forgets the pointer when it leaves the page', () => {
      harness.hover(first)
      harness.session.releasePointer()
      expect(harness.overlay.button).toBeNull()

      harness.hitTest.mockClear()
      harness.session.refresh()
      expect(harness.hitTest).not.toHaveBeenCalled()
      expect(harness.overlay.button).toBeNull()
    })

    it('hides when the extension is disabled and returns when re-enabled', () => {
      harness.hover(first)
      harness.setSettings(makeSettings({ enabled: false }))
      expect(harness.overlay.button).toBeNull()

      harness.setSettings(makeSettings())
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))
    })
  })

  describe('following a hovered image', () => {
    it('checks once per frame and leaves a still image alone', () => {
      harness.hover(first)
      expect(harness.frames).toHaveLength(1)
      harness.hitTest.mockClear()

      harness.runFrame()

      expect(harness.hitTest).not.toHaveBeenCalled()
      expect(harness.frames).toHaveLength(1)
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))
    })

    it('moves the button with an image that moves without a pointer event', () => {
      harness.hover(first)
      const moved = makeRect({ left: 300, top: 200 })
      vi.spyOn(first.element, 'getBoundingClientRect').mockReturnValue(moved as DOMRect)
      harness.under({ ...first, rect: moved })

      harness.runFrame()

      expect(harness.overlay.button).toEqual(cornerOf(moved))
      expect(harness.frames).toHaveLength(1)
    })

    it('moves the button with its image while the pointer rests on the button', () => {
      harness.hover(first)
      harness.under('button')
      harness.session.pointer(430, 115)
      const moved = makeRect({ left: 100, top: 60 })
      vi.spyOn(first.element, 'getBoundingClientRect').mockReturnValue(moved as DOMRect)

      harness.runFrame()

      expect(harness.readAnchor).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'image-1', rect: moved }))
      expect(harness.overlay.button).toEqual(cornerOf(moved))
    })

    it('drops the button shortly after the image slides away from under the pointer', () => {
      harness.hover(first)
      const moved = makeRect({ left: 700 })
      vi.spyOn(first.element, 'getBoundingClientRect').mockReturnValue(moved as DOMRect)
      harness.under(null)

      harness.runFrame()
      expect(harness.overlay.button).toEqual(cornerOf(moved))

      vi.advanceTimersByTime(HIDE_GRACE_MS)
      expect(harness.overlay.button).toBeNull()
      harness.runFrame()
      expect(harness.frames).toHaveLength(0)
    })

    it('drops the button when the image is removed from the page', () => {
      harness.hover(first)
      first.element.remove()
      harness.under('button')
      harness.readAnchor.mockReturnValue(null)

      harness.runFrame()

      expect(harness.overlay.button).toBeNull()
    })

    it('does not run while nothing is hovered', () => {
      harness.leave()
      expect(harness.frames).toHaveLength(0)
    })
  })

  describe('activation', () => {
    it('does nothing when no image is hovered', () => {
      harness.session.toggle()
      expect(harness.activator.shows).toHaveLength(0)
      expect(harness.session.activation.status).toBe('idle')
    })

    it('opens the modal for the hovered image and goes through loading to active', async () => {
      harness.hover(first)
      harness.session.toggle()

      expect(harness.activator.shows).toHaveLength(1)
      expect(harness.activator.shows[0]?.candidate).toBe(first)
      expect(harness.session.activation).toMatchObject({ status: 'loading', activeId: 'image-1' })

      harness.activator.shows[0]?.resolve()
      await flushPromises()

      expect(harness.session.activation).toMatchObject({ status: 'active', activeId: 'image-1' })
    })

    it('hides the button and stops hit-testing while the modal is open', async () => {
      harness.hover(first)
      harness.session.toggle()
      expect(harness.overlay.button).toBeNull()

      harness.hitTest.mockClear()
      harness.session.pointer(500, 300)
      harness.session.refresh()
      harness.runFrame()
      expect(harness.hitTest).not.toHaveBeenCalled()
      expect(harness.frames).toHaveLength(0)

      harness.activator.shows[0]?.resolve()
      await flushPromises()
      expect(harness.overlay.button).toBeNull()
    })

    it('ignores a second toggle while the modal is open', () => {
      harness.hover(first)
      harness.session.toggle()
      harness.session.toggle()
      expect(harness.activator.shows).toHaveLength(1)
      expect(harness.activator.hide).not.toHaveBeenCalled()
    })

    it('keeps the modal open when its source image leaves the page', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.activator.shows[0]?.resolve()
      await flushPromises()

      first.element.remove()
      harness.session.refresh()

      expect(harness.activator.hide).not.toHaveBeenCalled()
      expect(harness.session.activation.status).toBe('active')
    })

    it('lets the activator check its modal when the page changes while it is open', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.activator.shows[0]?.resolve()
      await flushPromises()

      harness.session.refresh()

      expect(harness.activator.layout).toHaveBeenCalledWith(first)
    })

    it('finds what the pointer is on once the activator dismisses its modal', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.activator.shows[0]?.resolve()
      await flushPromises()
      harness.session.pointer(500, 300)
      harness.under(second)

      harness.session.dismissed()

      expect(harness.session.activation.status).toBe('idle')
      expect(harness.activator.hide).not.toHaveBeenCalled()
      expect(harness.hitTest).toHaveBeenLastCalledWith(500, 300, makeSettings())
      expect(harness.overlay.button).toEqual(cornerOf(second.rect))
    })

    it('leaves the button hidden after a dismissal away from any image', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.under(null)

      harness.session.dismissed()

      expect(harness.session.activation.status).toBe('idle')
      expect(harness.notify).not.toHaveBeenCalled()
      expect(harness.overlay.button).toBeNull()
    })

    it('ignores a stale ready event from an image the user moved on from', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.session.dismissed()
      harness.hover(second)
      harness.session.toggle()

      expect(harness.activator.shows).toHaveLength(2)
      expect(harness.session.activation).toMatchObject({ status: 'loading', activeId: 'image-2' })

      harness.activator.shows[0]?.resolve()
      await flushPromises()
      expect(harness.session.activation).toMatchObject({ status: 'loading', activeId: 'image-2' })

      harness.activator.shows[1]?.resolve()
      await flushPromises()
      expect(harness.session.activation).toMatchObject({ status: 'active', activeId: 'image-2' })
    })

    it('reports a failure, brings the button back and allows retrying', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.activator.shows[0]?.reject(new Error('Failed to fetch'))
      await flushPromises()

      expect(harness.session.activation).toMatchObject({ status: 'error', activeId: 'image-1' })
      expect(harness.notify).toHaveBeenCalledWith('无法读取这张图片，可能受跨域、登录或防盗链限制。')
      expect(harness.overlay.button).toEqual(cornerOf(first.rect))

      harness.session.toggle()
      expect(harness.activator.shows).toHaveLength(2)
      harness.activator.shows[1]?.resolve()
      await flushPromises()
      expect(harness.session.activation.status).toBe('active')
    })

    it('does not keep a button on the failed image once the pointer has left it', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.under(null)
      harness.activator.shows[0]?.reject(new Error('Failed to fetch'))
      await flushPromises()

      expect(harness.session.activation.status).toBe('error')
      expect(harness.overlay.button).toBeNull()
    })

    it('closes the modal when the extension is disabled', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.activator.shows[0]?.resolve()
      await flushPromises()

      harness.setSettings(makeSettings({ enabled: false }))

      expect(harness.activator.hide).toHaveBeenCalledTimes(1)
      expect(harness.session.activation.status).toBe('idle')
      expect(harness.overlay.button).toBeNull()
    })

    it('closes the modal when an effect setting changes but not for a size threshold', async () => {
      harness.hover(first)
      harness.session.toggle()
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
      harness.session.pointer(10, 20)
      expect(harness.activator.pointer).not.toHaveBeenCalled()

      harness.hover(first)
      harness.session.toggle()
      harness.session.pointer(50, 60)
      expect(harness.activator.pointer).not.toHaveBeenCalled()

      harness.activator.shows[0]?.resolve()
      await flushPromises()

      harness.session.pointer(120, 220)
      expect(harness.activator.pointer).toHaveBeenCalledWith(first, 120, 220)
      harness.session.releasePointer()
      expect(harness.activator.releasePointer).toHaveBeenCalledTimes(1)
    })

    it('deactivates and notifies when the runtime fails after becoming active', async () => {
      harness.hover(first)
      harness.session.toggle()
      harness.activator.shows[0]?.resolve()
      await flushPromises()

      harness.session.handleRuntimeError('GPU context lost')

      expect(harness.activator.hide).toHaveBeenCalledTimes(1)
      expect(harness.session.activation.status).toBe('idle')
      expect(harness.notify).toHaveBeenCalledWith('GPU context lost')
    })
  })
})
