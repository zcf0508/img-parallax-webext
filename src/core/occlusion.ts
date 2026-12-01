import type { Rect } from './types'

/**
 * What an element draws over the things behind it:
 * - `none`: nothing, such as a transparent link or hit area.
 * - `translucent`: something see-through or of unknown coverage, such as a
 *   tint, a gradient, a badge image or a backdrop.
 * - `opaque`: a solid surface.
 */
export type Paint = 'none' | 'translucent' | 'opaque'

export interface PaintProbe {
  readonly visible: boolean
  /** `surface` for video, canvas and embedded documents; `graphic` for img and svg. */
  readonly media: 'surface' | 'graphic' | 'none'
  readonly opacity: number
  readonly backgroundColor: string
  readonly backgroundImage: string
  readonly backdropFilter: string
}

export interface Occluder {
  readonly rect: Rect
  readonly paint: Paint
  /** The element contains the image, so its own box is drawn behind the image. */
  readonly ancestor: boolean
}

/** How far an overlay may stick out of an image and still count as part of it. */
export const OVERLAY_SLACK = 8
const OPAQUE_ALPHA = 0.9

/** Alpha channel of a computed CSS color, such as `rgba(0, 0, 0, 0.4)`. */
export function colorAlpha(value: string): number {
  const color = value.trim().toLowerCase()
  if (!color || color === 'transparent')
    return 0
  const open = color.indexOf('(')
  const close = color.lastIndexOf(')')
  if (open < 0 || close < open)
    return 1
  const body = color.slice(open + 1, close)
  const slash = body.lastIndexOf('/')
  const legacy = body.split(',')
  const raw = slash >= 0
    ? body.slice(slash + 1)
    : legacy.length === 4 ? legacy[3] : undefined
  if (raw === undefined)
    return 1
  const text = raw.trim()
  const alpha = Number.parseFloat(text)
  if (!Number.isFinite(alpha))
    return 1
  return Math.min(1, Math.max(0, text.endsWith('%') ? alpha / 100 : alpha))
}

function isSet(value: string): boolean {
  return value !== '' && value !== 'none'
}

export function classifyPaint(probe: PaintProbe): Paint {
  if (!probe.visible)
    return 'none'
  const alpha = colorAlpha(probe.backgroundColor)
  const solid = probe.media === 'surface' || alpha >= OPAQUE_ALPHA
  if (solid)
    return Number.isFinite(probe.opacity) && probe.opacity < OPAQUE_ALPHA ? 'translucent' : 'opaque'
  const draws = alpha > 0
    || probe.media === 'graphic'
    || isSet(probe.backgroundImage)
    || isSet(probe.backdropFilter)
  return draws ? 'translucent' : 'none'
}

function staysWithin(inner: Rect, outer: Rect, slack: number): boolean {
  return inner.left >= outer.left - slack
    && inner.top >= outer.top - slack
    && inner.right <= outer.right + slack
    && inner.bottom <= outer.bottom + slack
}

/**
 * Decide whether an element stacked above an image hides it from the pointer.
 * A solid surface always does. Something see-through only does when it reaches
 * beyond the image, like a sticky header or a dialog backdrop; a tint, caption
 * or badge that stays inside the image is part of how the page shows it.
 */
export function blocksImage(image: Rect, occluder: Occluder): boolean {
  if (occluder.ancestor || occluder.paint === 'none')
    return false
  if (occluder.paint === 'opaque')
    return true
  return !staysWithin(occluder.rect, image, OVERLAY_SLACK)
}

export function isOccluded(image: Rect, above: readonly Occluder[]): boolean {
  return above.some(occluder => blocksImage(image, occluder))
}
