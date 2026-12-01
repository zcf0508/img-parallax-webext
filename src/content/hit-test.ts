import type { ExtensionSettings, ImageCandidate, Rect } from '../core/types'
import { evaluateImage } from '../core/eligibility'
import type { Occluder } from '../core/occlusion'
import { classifyPaint, isOccluded } from '../core/occlusion'
import { clipRect } from '../core/visibility'
import { OVERLAY_HOST_ATTRIBUTE } from './overlay'

export type HitResult =
  /** The pointer is on the extension's own button. */
  | { readonly type: 'own' }
  | { readonly type: 'none' }
  | { readonly type: 'image'; readonly candidate: ImageCandidate }

const ids = new WeakMap<Element, string>()
let nextId = 1

export function imageId(element: Element): string {
  const existing = ids.get(element)
  if (existing)
    return existing
  const id = `image-${nextId}`
  nextId += 1
  ids.set(element, id)
  return id
}

export function readElementRect(element: Element): Rect {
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

/**
 * Every element under a viewport point, topmost first, as the browser's own
 * hit test reports them. That already leaves out anything clipped, hidden or
 * scrolled away, and includes images that sit beneath transparent covers.
 * Open shadow roots are searched too.
 */
function elementsAt(root: Document | ShadowRoot, x: number, y: number): Element[] {
  if (typeof root.elementsFromPoint !== 'function')
    return []
  const stack: Element[] = []
  for (const element of root.elementsFromPoint(x, y)) {
    // A shadow root also reports the elements outside it; the outer walk owns those.
    if (element.getRootNode() !== root)
      continue
    const shadow = element.shadowRoot
    if (shadow && !element.hasAttribute(OVERLAY_HOST_ATTRIBUTE))
      stack.push(...elementsAt(shadow, x, y))
    stack.push(element)
  }
  return stack
}

/** False for `display: none`, `visibility: hidden` and `opacity: 0`, on the element or an ancestor. */
function isRendered(element: Element): boolean {
  if (typeof element.checkVisibility !== 'function')
    return true
  return element.checkVisibility({
    checkOpacity: true,
    checkVisibilityCSS: true,
    opacityProperty: true,
    visibilityProperty: true,
  })
}

function isImg(element: Element): element is HTMLImageElement {
  return element.tagName === 'IMG'
}

function isExtensionOwned(src: string): boolean {
  return src.startsWith('chrome-extension://')
    || src.startsWith('moz-extension://')
    || src.startsWith('safari-web-extension://')
}

function readBackgroundUrl(style: CSSStyleDeclaration): string | null {
  const value = style.backgroundImage
  if (!value || value === 'none')
    return null
  const match = /url\((?:"|')?(.*?)(?:"|')?\)/i.exec(value)
  return match?.[1] || null
}

function readImgCandidate(
  img: HTMLImageElement,
  view: Window | null,
  settings: ExtensionSettings,
): ImageCandidate | null {
  const rect = readElementRect(img)
  const src = img.currentSrc || img.src || ''
  const eligibility = evaluateImage({
    src,
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
    renderedWidth: rect.width,
    renderedHeight: rect.height,
    connected: img.isConnected,
    visible: isRendered(img),
    decorative: img.getAttribute('role') === 'presentation'
      || img.getAttribute('aria-hidden') === 'true',
    extensionOwned: isExtensionOwned(src),
  }, settings)
  if (!eligibility.eligible)
    return null
  const style = view?.getComputedStyle(img)
  return {
    id: imageId(img),
    element: img,
    src,
    alt: img.alt || '',
    rect,
    objectFit: style?.objectFit || 'fill',
    objectPosition: style?.objectPosition || '50% 50%',
    borderRadius: style?.borderRadius || '0',
    boxShadow: style?.boxShadow && style.boxShadow !== 'none' ? style.boxShadow : '',
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
  }
}

/**
 * A photo painted as a CSS background. Only empty elements count, so a section
 * with a decorative background and content inside it is not a photo.
 */
function readBackgroundCandidate(
  element: Element,
  stack: readonly Element[],
  view: Window | null,
  settings: ExtensionSettings,
): ImageCandidate | null {
  if (element.childElementCount > 0 || element.textContent?.trim())
    return null
  const style = view?.getComputedStyle(element)
  const src = style ? readBackgroundUrl(style) : null
  if (!style || !src)
    return null
  const rect = readElementRect(element)
  // X paints the photo on a layer and keeps a transparent <img> with the same
  // URL behind it. That <img> knows the photo's real size and alt text.
  const twin = stack.find((other): other is HTMLImageElement =>
    isImg(other) && (other.currentSrc || other.src) === src && other.naturalWidth > 0 && other.naturalHeight > 0)
  const naturalWidth = twin?.naturalWidth ?? Math.max(1, Math.round(rect.width))
  const naturalHeight = twin?.naturalHeight ?? Math.max(1, Math.round(rect.height))
  const eligibility = evaluateImage({
    src,
    naturalWidth,
    naturalHeight,
    renderedWidth: rect.width,
    renderedHeight: rect.height,
    connected: element.isConnected,
    visible: isRendered(element),
    decorative: false,
    extensionOwned: isExtensionOwned(src),
  }, settings)
  if (!eligibility.eligible)
    return null
  return {
    id: imageId(element),
    element,
    src,
    alt: twin?.alt || element.getAttribute('aria-label') || '',
    rect,
    objectFit: style.backgroundSize === 'contain' ? 'contain' : 'cover',
    objectPosition: style.backgroundPosition || '50% 50%',
    borderRadius: style.borderRadius || '0',
    boxShadow: style.boxShadow && style.boxShadow !== 'none' ? style.boxShadow : '',
    naturalWidth,
    naturalHeight,
  }
}

const SURFACE_TAGS = new Set(['VIDEO', 'CANVAS', 'IFRAME', 'EMBED', 'OBJECT'])
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

function mediaKind(element: Element): 'surface' | 'graphic' | 'none' {
  if (SURFACE_TAGS.has(element.tagName))
    return 'surface'
  if (isImg(element) || element.namespaceURI === SVG_NAMESPACE)
    return 'graphic'
  return 'none'
}

function describeOccluder(element: Element, image: Element, view: Window | null): Occluder {
  const rect = readElementRect(element)
  if (element.contains(image))
    return { rect, paint: 'none', ancestor: true }
  const style = view?.getComputedStyle(element)
  return {
    rect,
    ancestor: false,
    paint: classifyPaint({
      visible: isRendered(element),
      media: mediaKind(element),
      opacity: style ? Number.parseFloat(style.opacity) : 1,
      backgroundColor: style?.backgroundColor ?? '',
      backgroundImage: style?.backgroundImage ?? '',
      backdropFilter: style?.backdropFilter ?? '',
    }),
  }
}

/** Above this many images under one element, the search below is skipped to keep pointer moves cheap. */
const UNHITTABLE_SEARCH_LIMIT = 200

/**
 * An image with `pointer-events: none` never shows up in a hit test: the
 * browser reports the ancestor that takes its events instead. When that
 * ancestor is the topmost thing under the pointer, nothing that takes events
 * covers the image, so look inside it for such an image at the point.
 */
function findUnhittableImage(
  top: Element,
  x: number,
  y: number,
  view: Window | null,
  settings: ExtensionSettings,
): ImageCandidate | null {
  const images = top.querySelectorAll('img')
  if (images.length > UNHITTABLE_SEARCH_LIMIT)
    return null
  let found: ImageCandidate | null = null
  for (const image of Array.from(images)) {
    const visible = readVisibleRect(image)
    if (!visible || x < visible.left || x > visible.right || y < visible.top || y > visible.bottom)
      continue
    if (view?.getComputedStyle(image).pointerEvents !== 'none')
      continue
    // Later in the document is painted later, so the last match is on top.
    found = readImgCandidate(image, view, settings) ?? found
  }
  return found
}

/**
 * Find the image the pointer is on: the topmost eligible image in the hit-test
 * stack, unless something drawn above it hides it at that point.
 */
export function findImageAt(doc: Document, x: number, y: number, settings: ExtensionSettings): HitResult {
  const stack = elementsAt(doc, x, y)
  if (stack[0]?.hasAttribute(OVERLAY_HOST_ATTRIBUTE))
    return { type: 'own' }

  const view = doc.defaultView
  const above: Element[] = []
  for (const element of stack) {
    const candidate = isImg(element)
      ? readImgCandidate(element, view, settings)
      : readBackgroundCandidate(element, stack, view, settings)
    if (!candidate) {
      above.push(element)
      continue
    }
    const occluders = above.map(other => describeOccluder(other, element, view))
    return isOccluded(candidate.rect, occluders)
      ? { type: 'none' }
      : { type: 'image', candidate }
  }
  const top = stack[0]
  const unhittable = top ? findUnhittableImage(top, x, y, view, settings) : null
  return unhittable ? { type: 'image', candidate: unhittable } : { type: 'none' }
}

function clipsOverflow(value: string): boolean {
  return value === 'hidden'
    || value === 'clip'
    || value === 'auto'
    || value === 'scroll'
}

/** The part of an element its scrolling and clipping ancestors leave visible, or null when they leave none. */
function readVisibleRect(element: Element): Rect | null {
  const rect = readElementRect(element)
  if (rect.width <= 0 || rect.height <= 0)
    return null
  const view = element.ownerDocument.defaultView
  const clips: Rect[] = []
  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const style = view?.getComputedStyle(ancestor)
    if (!style)
      continue
    if (
      clipsOverflow(style.overflowX || style.overflow)
      || clipsOverflow(style.overflowY || style.overflow)
      || (style.contain ?? '').includes('paint')
    ) {
      clips.push(readElementRect(ancestor))
    }
  }
  return clipRect(rect, clips)
}

/**
 * Where an image's button can sit and stay reachable: the visible part of the
 * image. Null once the image has left the page or collapsed.
 */
export function readAnchorRect(element: Element): Rect | null {
  if (!element.isConnected)
    return null
  const rect = readElementRect(element)
  if (rect.width <= 0 || rect.height <= 0)
    return null
  // The pointer is on the image, so some of it is visible. When the estimate
  // says otherwise (an ancestor the image escapes by positioning), use the box.
  return readVisibleRect(element) ?? rect
}
