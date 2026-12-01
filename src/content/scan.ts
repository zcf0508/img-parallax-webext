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

export function readElementRect(element: Element): Rect {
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
 * bounding box while being completely clipped by an ancestor. Walk the ancestor
 * chain once for clipping boxes and hidden subtrees.
 */
function readAncestorVisibility(element: HTMLElement, view: Window | null): { clips: Rect[]; hidden: boolean } {
  const clips: Rect[] = []
  let hidden = false
  let ancestor = element.parentElement
  while (ancestor) {
    const style = view?.getComputedStyle(ancestor)
    if (style) {
      const opacity = Number.parseFloat(style.opacity)
      if (
        style.display === 'none'
        || style.visibility === 'hidden'
        || style.visibility === 'collapse'
        || style.contentVisibility === 'hidden'
        || (Number.isFinite(opacity) && opacity <= 0)
      ) {
        hidden = true
      }
      const overflowX = style.overflowX || style.overflow
      const overflowY = style.overflowY || style.overflow
      if (
        clipsOverflow(overflowX)
        || clipsOverflow(overflowY)
        || style.contain.includes('paint')
      ) {
        clips.push(readRect(ancestor))
      }
    }
    ancestor = ancestor.parentElement
  }
  return { clips, hidden }
}

function readBackgroundUrl(style: CSSStyleDeclaration | undefined): string | null {
  const value = style?.backgroundImage
  if (!value || value === 'none')
    return null
  const match = /url\((?:"|')?(.*?)(?:"|')?\)/i.exec(value)
  return match?.[1] ?? null
}

/**
 * X/Twitter paints the photo in a sibling background-image layer and leaves the
 * semantic <img> transparent. When the <img> itself has not loaded (natural
 * size 0), use that visible backing layer as the candidate source and geometry.
 */
function findBackgroundLayer(element: HTMLImageElement, view: Window | null): { url: string; rect: Rect; node: Element } | null {
  const parent = element.parentElement
  if (!parent)
    return null
  const imageRect = readImageRect(element)
  for (const node of [parent, ...Array.from(parent.children)]) {
    if (node === element)
      continue
    const style = view?.getComputedStyle(node)
    if (!style || style.display === 'none' || style.visibility === 'hidden')
      continue
    const opacity = Number.parseFloat(style.opacity)
    if (Number.isFinite(opacity) && opacity <= 0)
      continue
    const url = readBackgroundUrl(style)
    if (url) {
      const rect = readRect(node)
      const overlapsImage = imageRect.width <= 0
        || imageRect.height <= 0
        || (rect.left < imageRect.right
          && rect.right > imageRect.left
          && rect.top < imageRect.bottom
          && rect.bottom > imageRect.top)
      const imageArea = imageRect.width * imageRect.height
      const imageAspect = imageRect.width / Math.max(1, imageRect.height)
      const layerAspect = rect.width / Math.max(1, rect.height)
      const comparableSize = imageRect.width <= 0
        || (rect.width * rect.height <= imageArea * 1.6
          && Math.abs(layerAspect - imageAspect) <= Math.max(0.25, imageAspect * 0.35))
      if (rect.width > 0 && rect.height > 0 && overlapsImage && comparableSize)
        return { url, rect, node }
    }
  }
  return null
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
    const style = view?.getComputedStyle(element)
    const hasNoNaturalSize = element.naturalWidth < 64 || element.naturalHeight < 64
    const background = hasNoNaturalSize ? findBackgroundLayer(element, view) : null
    const imageSrc = element.currentSrc || element.src
    const useBackground = background !== null
    const rect = useBackground ? background.rect : readImageRect(element)
    const src = useBackground ? background.url : (imageSrc || '')
    const naturalWidth = useBackground ? Math.max(1, Math.round(rect.width)) : element.naturalWidth
    const naturalHeight = useBackground ? Math.max(1, Math.round(rect.height)) : element.naturalHeight
    const opacity = style ? Number.parseFloat(style.opacity) : 1
    const ancestry = readAncestorVisibility(element, view)
    const visible = Boolean(style)
      && style?.display !== 'none'
      && style?.visibility !== 'hidden'
      && (!Number.isFinite(opacity) || opacity > 0 || background !== null)
      && !ancestry.hidden
      && rect.width > 0
      && rect.height > 0
      && isVisibleWithin(rect, ancestry.clips)
    const decorative = element.getAttribute('role') === 'presentation'
      || element.getAttribute('aria-hidden') === 'true'

    const eligibility = evaluateImage({
      src,
      naturalWidth,
      naturalHeight,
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
      ...(useBackground ? { rectSource: background.node } : {}),
      src,
      alt: element.alt || '',
      rect,
      objectFit: style?.objectFit || 'fill',
      objectPosition: style?.objectPosition || '50% 50%',
      borderRadius: style?.borderRadius || '0',
      boxShadow: style?.boxShadow && style.boxShadow !== 'none' ? style.boxShadow : '',
      naturalWidth,
      naturalHeight,
    })
  }

  return candidates
}
