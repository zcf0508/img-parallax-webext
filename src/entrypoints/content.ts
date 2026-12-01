import { defineContentScript } from '#imports'
import type { ExtensionSettings } from '../core/types'
import { DEFAULT_SETTINGS } from '../core/settings'
import { loadSettings, watchSettings } from '../core/settings-store'
import { createOverlay } from '../content/overlay'
import { createIframeActivator } from '../content/iframe-activator'
import { ContentSession } from '../content/content-session'
import { findImageAt, readAnchorRect } from '../content/hit-test'
import { extensionUrl } from '../utils/extension-url'

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_idle',

  async main(ctx) {
    let settings: ExtensionSettings
    try {
      settings = await loadSettings()
    }
    catch {
      settings = DEFAULT_SETTINGS
    }

    let session: ContentSession | null = null

    const overlay = createOverlay(document, {
      onToggle() {
        session?.toggle()
      },
    })
    const activator = createIframeActivator(document, extensionUrl('/parallax.html'), {
      onRuntimeError(message) {
        session?.handleRuntimeError(message)
        overlay.setToast(message)
      },
      onDismiss() {
        session?.dismissed()
      },
    })
    session = new ContentSession({
      overlay,
      activator,
      getSettings: () => settings,
      getViewport: () => ({
        width: window.innerWidth,
        height: window.innerHeight,
      }),
      notify(message) {
        overlay.setToast(message)
      },
      hitTest: (clientX, clientY, current) => findImageAt(document, clientX, clientY, current),
      readAnchor: candidate => readAnchorRect(candidate.element),
      requestFrame(callback) {
        ctx.requestAnimationFrame(callback)
      },
    })

    function trackPointer(event: PointerEvent): void {
      session?.pointer(event.clientX, event.clientY)
    }

    function refresh(): void {
      session?.refresh()
    }

    function releasePointer(): void {
      session?.releasePointer()
    }

    const unwatch = watchSettings((next) => {
      settings = next
      session?.setSettings(next)
    })

    ctx.addEventListener(window, 'pointermove', trackPointer, { passive: true, capture: true })
    // The browser sends no pointermove when the page moves under a resting
    // pointer (scroll, new content), but it does send pointerover.
    ctx.addEventListener(window, 'pointerover', trackPointer, { passive: true, capture: true })
    ctx.addEventListener(window, 'scroll', refresh, { passive: true, capture: true })
    ctx.addEventListener(window, 'resize', refresh, { passive: true })
    ctx.addEventListener(document, 'load', (event) => {
      if (event.target instanceof HTMLImageElement)
        refresh()
    }, { capture: true })
    // A lifted finger or pen is no longer over anything; a mouse still is.
    ctx.addEventListener(window, 'pointerup', (event) => {
      if (event.pointerType !== 'mouse')
        releasePointer()
    }, { passive: true })
    ctx.addEventListener(window, 'pointercancel', releasePointer, { passive: true })
    ctx.addEventListener(window, 'blur', releasePointer)
    ctx.addEventListener(document, 'pointerleave', releasePointer, { passive: true })
    ctx.addEventListener(document, 'visibilitychange', () => {
      if (document.visibilityState !== 'visible')
        releasePointer()
    })

    ctx.onInvalidated(() => {
      unwatch()
      session?.destroy()
    })
  },
})
