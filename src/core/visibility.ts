import type { Rect } from './types'

/**
 * Intersect two viewport-space rectangles. Returns null when the rectangles
 * do not overlap, which is what hidden carousel slides and clipped images do.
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

export function isVisibleWithin(rect: Rect, clips: readonly Rect[]): boolean {
  return clips.every(clip => intersectRect(rect, clip) !== null)
}
