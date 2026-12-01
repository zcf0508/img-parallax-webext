import type { ExtensionSettings, ImageCandidate, Rect } from '../core/types'
import { evaluateImage } from '../core/eligibility'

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

export function readImageRect(element: HTMLImageElement): Rect {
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
    const visible = Boolean(style)
      && style?.display !== 'none'
      && style?.visibility !== 'hidden'
      && rect.width > 0
      && rect.height > 0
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
