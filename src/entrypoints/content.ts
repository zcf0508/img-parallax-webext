import { defineContentScript } from '#imports'
import type { ExtensionSettings } from '../core/types'
import { DEFAULT_SETTINGS, scanSettingsEqual } from '../core/settings'
import { loadSettings, watchSettings } from '../core/settings-store'
import { createOverlay } from '../content/overlay'
import { createIframeActivator } from '../content/iframe-activator'
import { ContentSession } from '../content/content-session'
import { collectImageCandidates } from '../content/scan'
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
    let scanFrame: number | null = null
    let rectFrame: number | null = null
    let mutationTimer: number | null = null
    const watchedImages = new WeakSet<HTMLImageElement>()

    const overlay = createOverlay(document, {
      onToggle(id) {
        session?.toggle(id)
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
    })

    function scan(): void {
      if (!ctx.isValid || !session)
        return
      if (!settings.enabled) {
        session.setCandidates([])
        return
      }
      session.setCandidates(collectImageCandidates(document, settings))
      watchPendingImages()
    }

    function watchPendingImages(): void {
      for (const img of Array.from(document.querySelectorAll('img'))) {
        if (watchedImages.has(img))
          continue
        watchedImages.add(img)
        if (img.complete && img.naturalWidth > 0)
          continue
        ctx.addEventListener(img, 'load', scheduleScan, { once: true })
        ctx.addEventListener(img, 'error', scheduleScan, { once: true })
        if (img.complete)
          scheduleScan()
      }
    }

    function scheduleScan(): void {
      if (scanFrame !== null || !ctx.isValid)
        return
      scanFrame = ctx.requestAnimationFrame(() => {
        scanFrame = null
        scan()
      })
    }

    function scheduleRects(): void {
      if (rectFrame !== null || !ctx.isValid)
        return
      rectFrame = ctx.requestAnimationFrame(() => {
        rectFrame = null
        session?.refreshRects()
      })
    }

    function scheduleScanSoon(): void {
      if (mutationTimer !== null)
        return
      mutationTimer = ctx.setTimeout(() => {
        mutationTimer = null
        scheduleScan()
      }, 120)
    }

    const observer = new MutationObserver(() => scheduleScanSoon())
    if (document.documentElement) {
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'srcset', 'sizes', 'style', 'class', 'hidden', 'width', 'height', 'role', 'aria-hidden'],
      })
    }

    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => scheduleScan())
    if (resizeObserver && document.documentElement)
      resizeObserver.observe(document.documentElement)

    const unwatch = watchSettings((next) => {
      const previous = settings
      settings = next
      session?.setSettings(next)
      if (!next.enabled) {
        session?.setCandidates([])
        return
      }
      if (!previous.enabled || !scanSettingsEqual(previous, next))
        scheduleScan()
      else
        scheduleRects()
    })

    ctx.addEventListener(window, 'scroll', () => {
      scheduleRects()
      // X and other virtualized timelines reveal new images while scrolling
      // without always emitting a useful mutation. Rescan (throttled) so those
      // images enter the candidate set too.
      scheduleScanSoon()
      session?.releasePointer()
    }, { passive: true, capture: true })
    ctx.addEventListener(window, 'resize', scheduleScan, { passive: true })
    ctx.addEventListener(window, 'load', scheduleScan, { once: true, passive: true })
    ctx.addEventListener(window, 'pointermove', (event) => {
      session?.pointer(event.clientX, event.clientY)
    }, { passive: true, capture: true })
    ctx.addEventListener(window, 'pointerup', () => {
      session?.releasePointer()
    }, { passive: true })
    ctx.addEventListener(window, 'pointercancel', () => {
      session?.releasePointer()
    }, { passive: true })
    ctx.addEventListener(window, 'blur', () => {
      session?.releasePointer()
    })
    ctx.addEventListener(document, 'pointerleave', () => {
      session?.releasePointer()
    }, { passive: true })
    ctx.addEventListener(document, 'load', (event) => {
      if (event.target instanceof HTMLImageElement)
        scheduleScan()
    }, { capture: true })
    ctx.addEventListener(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible')
        scheduleScan()
      else
        session?.releasePointer()
    })

    ctx.onInvalidated(() => {
      unwatch()
      observer.disconnect()
      resizeObserver?.disconnect()
      if (mutationTimer !== null)
        clearTimeout(mutationTimer)
      if (scanFrame !== null)
        cancelAnimationFrame(scanFrame)
      if (rectFrame !== null)
        cancelAnimationFrame(rectFrame)
      session?.destroy()
    })

    scan()
    // Images on virtualized pages can finish decoding after document_idle and
    // without a DOM mutation. Give them a few bounded retries.
    ctx.setTimeout(scheduleScan, 500)
    ctx.setTimeout(scheduleScan, 1_500)
    ctx.setTimeout(scheduleScan, 3_000)
    ctx.setTimeout(scheduleScan, 6_000)
  },
})
