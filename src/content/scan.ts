import type { ExtensionSettings, ImageCandidate, Rect } from '../core/types'
import { evaluateImage } from '../core/eligibility'
import { isVisibleWithin } from '../core/visibility'

const ids = new WeakMap<HTMLImageElement, string>()
let nextId = 1

export function imageId(element: HTMLImageElement): string {
  const existing = ids.get(element)
  if (existing)
    return existing
  const id = `image-${nextId}`
  nextId += 1
  ids.set(element, id)
  return id
}

function readRect(element: Element): Rect {
  const rect = element.getBoundingClientRect()
  const width = Number.isFinite(rect.width) ? rect.width : 0
  const height = Number.isFinite(rect.height) ? rect.height : 0
  return {
    left: rect.left,
    top: rect.top,
    right: Number.isFinite(rect.right) ? rect.right : rect.left + width,
    bottom: Number.isFinite(rect.bottom) ? rect.bottom : rect.top + height,
    width,
    height,
  }
}

export function readImageRect(element: HTMLImageElement): Rect {
  return readRect(element)
}

function clipsOverflow(value: string | undefined): boolean {
  return value === 'hidden'
    || value === 'clip'
    || value === 'auto'
    || value === 'scroll'
}

/**
 * Images inside overflow-hidden carousels can still have a viewport-intersecting
 * bounding box while being completely clipped by an ancestor. Collect those
 * clipping boxes so the image is not offered a button it cannot be seen behind.
 */
function readClipRects(element: HTMLElement, view: Window | null): Rect[] {
  const clips: Rect[] = []
  let ancestor = element.parentElement
  while (ancestor) {
    try {
      const style = view?.getComputedStyle(ancestor)
      if (style) {
        const overflowX = style.overflowX || style.overflow
        const overflowY = style.overflowY || style.overflow
        if (
          clipsOverflow(overflowX)
          || clipsOverflow(overflowY)
          || style.contain?.includes('paint')
        ) {
          const clip = readRect(ancestor)
          // A zero-sized box (e.g. display: contents) cannot meaningfully clip.
          if (clip.width > 0 && clip.height > 0)
            clips.push(clip)
        }
      }
    }
    catch {
      // An exotic ancestor style must never disable scanning for the page.
    }
    ancestor = ancestor.parentElement
  }
  return clips
}

function hasBackgroundLayer(element: HTMLImageElement, view: Window | null): boolean {
  const parent = element.parentElement
  if (!parent)
    return false
  for (const node of [parent, ...Array.from(parent.children)]) {
    if (node === element)
      continue
    const style = view?.getComputedStyle(node)
    if (style?.backgroundImage && style.backgroundImage !== 'none')
      return true
  }
  return false
}

function isExtensionOwned(src: string): boolean {
  return src.startsWith('chrome-extension://')
    || src.startsWith('moz-extension://')
    || src.startsWith('safari-web-extension://')
}

export function collectImageCandidates(doc: Document, settings: ExtensionSettings): ImageCandidate[] {
  const candidates: ImageCandidate[] = []
  const view = doc.defaultView

  for (const element of Array.from(doc.querySelectorAll('img'))) {
    const rect = readImageRect(element)
    const style = view?.getComputedStyle(element)
    const src = element.currentSrc || element.src
    const opacity = style ? Number.parseFloat(style.opacity) : 1
    const clips = readClipRects(element, view)
    // X/Twitter renders the visible photo as a background-image layer and keeps
    // the semantic <img> at opacity:0 (css-9pa8cd). Treat that backing layer as
    // visible while still rejecting genuinely transparent images.
    const opacityVisible = !Number.isFinite(opacity) || opacity > 0 || hasBackgroundLayer(element, view)
    const visible = Boolean(style)
      && style?.display !== 'none'
      && style?.visibility !== 'hidden'
      && opacityVisible
      && rect.width > 0
      && rect.height > 0
      && isVisibleWithin(rect, clips)
    const decorative = element.getAttribute('role') === 'presentation'
      || element.getAttribute('aria-hidden') === 'true'

    const eligibility = evaluateImage({
      src,
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight,
      renderedWidth: rect.width,
      renderedHeight: rect.height,
      connected: element.isConnected,
      visible,
      decorative,
      extensionOwned: isExtensionOwned(src),
    }, settings)

    if (!eligibility.eligible)
      continue

    candidates.push({
      id: imageId(element),
      element,
      src,
      alt: element.alt || '',
      rect,
      objectFit: style?.objectFit || 'fill',
      objectPosition: style?.objectPosition || '50% 50%',
      borderRadius: style?.borderRadius || '0',
      boxShadow: style?.boxShadow && style.boxShadow !== 'none' ? style.boxShadow : '',
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight,
    })
  }

  return candidates
}
