import type { Rect } from './types'

/**
 * Intersect two viewport-space rectangles. Returns null when the rectangles
 * do not overlap.
 */
export function intersectRect(a: Rect, b: Rect): Rect | null {
  const left = Math.max(a.left, b.left)
  const top = Math.max(a.top, b.top)
  const right = Math.min(a.right, b.right)
  const bottom = Math.min(a.bottom, b.bottom)
  if (right <= left || bottom <= top)
    return null
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  }
}

/**
 * The part of `rect` left after every clipping ancestor has cut it, or null
 * when nothing is left.
 */
export function clipRect(rect: Rect, clips: readonly Rect[]): Rect | null {
  let visible: Rect | null = rect
  for (const clip of clips) {
    visible = intersectRect(visible, clip)
    if (visible === null)
      return null
  }
  return visible
}
