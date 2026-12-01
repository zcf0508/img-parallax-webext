import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOverlay } from '../../src/content/overlay'

function overlayButton(): HTMLButtonElement | null {
  const host = document.querySelector<HTMLElement>('[data-img-parallax-overlay]')
  return host?.shadowRoot?.querySelector<HTMLButtonElement>('button') ?? null
}

function toastFor(): HTMLElement | null {
  const host = document.querySelector<HTMLElement>('[data-img-parallax-overlay]')
  return host?.shadowRoot?.querySelector<HTMLElement>('.toast') ?? null
}

describe('createOverlay', () => {
  const onToggle = vi.fn<() => void>()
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

  it('keeps its single button hidden until it is given a position', () => {
    expect(overlayButton()).not.toBeNull()
    expect(overlayButton()?.dataset.visible).toBe('false')
  })

  it('shows the button at the given position', () => {
    overlay.render({ x: 100, y: 50 })
    const button = overlayButton()
    expect(button?.textContent).toContain('视差')
    expect(button?.getAttribute('aria-label')).toBe('开启视差')
    expect(button?.style.getPropertyValue('--x')).toBe('100px')
    expect(button?.style.getPropertyValue('--y')).toBe('50px')
    expect(button?.dataset.visible).toBe('true')
    expect(getComputedStyle(button as HTMLElement).display).toBe('inline-flex')
  })

  it('moves the same button instead of adding another one', () => {
    overlay.render({ x: 100, y: 50 })
    overlay.render({ x: 300, y: 220 })
    const host = document.querySelector<HTMLElement>('[data-img-parallax-overlay]')
    expect(host?.shadowRoot?.querySelectorAll('button')).toHaveLength(1)
    expect(overlayButton()?.style.getPropertyValue('--x')).toBe('300px')
    expect(overlayButton()?.style.getPropertyValue('--y')).toBe('220px')
  })

  it('hides the button when rendered with null', () => {
    overlay.render({ x: 100, y: 50 })
    overlay.render(null)
    expect(overlayButton()?.dataset.visible).toBe('false')
    expect(getComputedStyle(overlayButton() as HTMLElement).display).toBe('none')
  })

  it('calls onToggle and stops the click from reaching the page', () => {
    overlay.render({ x: 100, y: 50 })
    const pageClick = vi.fn()
    document.addEventListener('click', pageClick)
    overlayButton()?.click()
    document.removeEventListener('click', pageClick)
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(pageClick).not.toHaveBeenCalled()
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
