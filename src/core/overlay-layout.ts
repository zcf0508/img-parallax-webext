import type { ButtonPlacement, Rect, Viewport } from './types'

export const BUTTON_SIZE = { width: 76, height: 30 } as const
export const BUTTON_INSET = 8
const VIEWPORT_MARGIN = 4

function clamp(value: number, min: number, max: number): number {
  if (max < min)
    return min
  return Math.min(max, Math.max(min, value))
}

export function placeButton(
  rect: Rect,
  viewport: Viewport,
  size: { width: number; height: number } = BUTTON_SIZE,
): ButtonPlacement {
  const intersectsViewport = rect.right > 0
    && rect.bottom > 0
    && rect.left < viewport.width
    && rect.top < viewport.height
    && rect.width > 0
    && rect.height > 0

  if (!intersectsViewport)
    return { x: 0, y: 0, visible: false }

  const preferredX = rect.right - size.width - BUTTON_INSET
  const preferredY = rect.top + BUTTON_INSET
  const bottomSafeY = rect.bottom - size.height - BUTTON_INSET
  const y = preferredY + size.height > rect.bottom - BUTTON_INSET
    ? bottomSafeY
    : preferredY

  return {
    x: Math.round(clamp(preferredX, VIEWPORT_MARGIN, viewport.width - size.width - VIEWPORT_MARGIN)),
    y: Math.round(clamp(y, VIEWPORT_MARGIN, viewport.height - size.height - VIEWPORT_MARGIN)),
    visible: viewport.width >= size.width + VIEWPORT_MARGIN * 2
      && viewport.height >= size.height + VIEWPORT_MARGIN * 2,
  }
}
