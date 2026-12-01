import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOverlay } from '../../src/content/overlay'
import type { OverlayItem } from '../../src/core/types'
import { makeRect } from '../helpers'

function item(overrides: Partial<OverlayItem> = {}): OverlayItem {
  return {
    id: 'image-1',
    rect: makeRect(),
    state: 'idle',
    message: null,
    button: { x: 100, y: 50, visible: true },
    ...overrides,
  }
}

function buttonFor(id: string): HTMLButtonElement | null {
  const host = document.querySelector<HTMLElement>('[data-img-parallax-overlay]')
  return host?.shadowRoot?.querySelector<HTMLButtonElement>(`button[data-image-id="${id}"]`) ?? null
}

function toastFor(): HTMLElement | null {
  const host = document.querySelector<HTMLElement>('[data-img-parallax-overlay]')
  return host?.shadowRoot?.querySelector<HTMLElement>('.toast') ?? null
}

describe('createOverlay', () => {
  const onToggle = vi.fn<(id: string) => void>()
  let overlay: ReturnType<typeof createOverlay>

  beforeEach(() => {
    document.body.replaceChildren()
    onToggle.mockClear()
    overlay = createOverlay(document, { onToggle })
  })

  afterEach(() => {
    overlay.destroy()
    vi.useRealTimers()
  })

  it('renders a button with position and accessible state', () => {
    overlay.render([item()])
    const button = buttonFor('image-1')
    expect(button).not.toBeNull()
    expect(button?.textContent).toContain('视差')
    expect(button?.getAttribute('aria-pressed')).toBe('false')
    expect(button?.style.getPropertyValue('--x')).toBe('100px')
    expect(button?.style.getPropertyValue('--y')).toBe('50px')
    expect(button?.style.display).toBe('inline-flex')
  })

  it('calls onToggle and stops the click from reaching the page', () => {
    overlay.render([item()])
    const button = buttonFor('image-1')
    const pageClick = vi.fn()
    document.addEventListener('click', pageClick)
    button?.click()
    document.removeEventListener('click', pageClick)
    expect(onToggle).toHaveBeenCalledWith('image-1')
    expect(pageClick).not.toHaveBeenCalled()
  })

  it('updates loading, active and error states', () => {
    overlay.render([item({ state: 'loading' })])
    expect(buttonFor('image-1')?.textContent).toContain('生成中')
    expect(buttonFor('image-1')?.getAttribute('aria-busy')).toBe('true')

    overlay.render([item({ state: 'active' })])
    expect(buttonFor('image-1')?.textContent).toContain('关闭')
    expect(buttonFor('image-1')?.getAttribute('aria-pressed')).toBe('true')

    overlay.render([item({ state: 'error', message: '跨域限制' })])
    expect(buttonFor('image-1')?.textContent).toContain('重试')
    expect(buttonFor('image-1')?.title).toBe('跨域限制')
  })

  it('renders a square, circular spinner while loading', () => {
    overlay.render([item({ state: 'loading' })])
    const spinner = buttonFor('image-1')?.querySelector<HTMLElement>('.spinner')
    expect(spinner).not.toBeNull()
    const style = getComputedStyle(spinner as HTMLElement)
    expect(style.display).toBe('block')
    expect(style.width).toBe('16px')
    expect(style.height).toBe('16px')
    expect(style.boxSizing).toBe('border-box')
    expect(style.borderRadius).toBe('50%')
  })

  it('removes buttons for images that are no longer present', () => {
    overlay.render([item()])
    overlay.render([])
    expect(buttonFor('image-1')).toBeNull()
  })

  it('shows a toast and hides it after the timeout', () => {
    vi.useFakeTimers()
    overlay.setToast('无法读取图片')
    expect(toastFor()?.textContent).toBe('无法读取图片')
    expect(toastFor()?.dataset.visible).toBe('true')
    vi.advanceTimersByTime(6000)
    expect(toastFor()?.dataset.visible).toBe('false')
  })

  it('clears the toast when set to null', () => {
    overlay.setToast('message')
    overlay.setToast(null)
    expect(toastFor()?.textContent).toBe('')
    expect(toastFor()?.dataset.visible).toBe('false')
  })

  it('removes the host on destroy', () => {
    overlay.destroy()
    expect(document.querySelector('[data-img-parallax-overlay]')).toBeNull()
  })
})
