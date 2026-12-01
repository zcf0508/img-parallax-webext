import type { ButtonPosition } from '../core/types'

/** Marks the overlay host so hit-testing can tell the extension's button from the page. */
export const OVERLAY_HOST_ATTRIBUTE = 'data-img-parallax-overlay'

export interface OverlayCallbacks {
  readonly onToggle: () => void
}

export interface OverlayController {
  /** Show the one button at a viewport position, or hide it with null. */
  render(button: ButtonPosition | null): void
  setToast(message: string | null): void
  destroy(): void
}

const STYLE = /* css */ `
  :host { all: initial; }
  .layer {
    position: fixed;
    inset: 0;
    pointer-events: none;
    contain: layout style;
  }
  .button {
    --x: 0px;
    --y: 0px;
    position: absolute;
    top: 0;
    left: 0;
    display: none;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px 0 8px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.82);
    color: #f8fafc;
    font: 600 12px/1 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    letter-spacing: 0.01em;
    cursor: pointer;
    pointer-events: auto;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.24);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    transform: translate3d(var(--x), var(--y), 0);
    transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
    will-change: transform;
  }
  .button[data-visible="true"] { display: inline-flex; }
  .button:hover {
    background: rgba(15, 23, 42, 0.96);
    border-color: rgba(255, 255, 255, 0.45);
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.32);
    transform: translate3d(var(--x), var(--y), 0) scale(1.03);
  }
  .button:focus-visible {
    outline: 2px solid #67e8f9;
    outline-offset: 2px;
  }
  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
  }
  .icon svg { width: 16px; height: 16px; display: block; }
  .toast {
    position: fixed;
    left: 50%;
    bottom: 24px;
    max-width: min(440px, calc(100vw - 32px));
    padding: 10px 14px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.94);
    color: #f8fafc;
    font: 500 12px/1.5 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.3);
    opacity: 0;
    transform: translate(-50%, 8px);
    transition: opacity 160ms ease, transform 160ms ease;
    pointer-events: none;
  }
  .toast[data-visible="true"] {
    opacity: 1;
    transform: translate(-50%, 0);
  }
  @media (prefers-reduced-motion: reduce) {
    .button, .toast { transition: none; }
  }
  @media print {
    .layer, .toast { display: none !important; }
  }
`

const ICON = `
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="7" width="13" height="11" rx="2.5" stroke="currentColor" stroke-width="1.7" opacity="0.55"/>
    <rect x="8" y="4" width="13" height="11" rx="2.5" fill="rgba(103, 232, 249, 0.18)" stroke="currentColor" stroke-width="1.7"/>
    <path d="M11.2 12.2 13.6 9l2.2 3.2 1.2-1.4 1.4 1.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
`

export function createOverlay(doc: Document, callbacks: OverlayCallbacks): OverlayController {
  const root = doc.documentElement ?? doc.body
  if (!root)
    throw new Error('Cannot create overlay without a document root')

  const host = doc.createElement('div')
  host.setAttribute(OVERLAY_HOST_ATTRIBUTE, '')
  host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;'
  const shadow = host.attachShadow({ mode: 'open' })
  const style = doc.createElement('style')
  style.textContent = STYLE
  const layer = doc.createElement('div')
  layer.className = 'layer'
  const toast = doc.createElement('div')
  toast.className = 'toast'
  toast.setAttribute('role', 'status')
  toast.setAttribute('aria-live', 'polite')
  shadow.append(style, layer, toast)
  root.append(host)

  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'button'
  button.dataset.visible = 'false'
  button.title = '开启视差'
  button.setAttribute('aria-label', '开启视差')
  const icon = doc.createElement('span')
  icon.className = 'icon'
  icon.innerHTML = ICON
  const label = doc.createElement('span')
  label.textContent = '视差'
  button.append(icon, label)
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    callbacks.onToggle()
  })
  button.addEventListener('pointerdown', (event) => {
    event.stopPropagation()
  })
  layer.append(button)

  let toastTimer: ReturnType<typeof setTimeout> | undefined

  return {
    render(position) {
      if (position === null) {
        button.dataset.visible = 'false'
        return
      }
      button.style.setProperty('--x', `${position.x}px`)
      button.style.setProperty('--y', `${position.y}px`)
      button.dataset.visible = 'true'
    },

    setToast(message) {
      if (toastTimer !== undefined) {
        clearTimeout(toastTimer)
        toastTimer = undefined
      }
      if (!message) {
        toast.dataset.visible = 'false'
        toast.textContent = ''
        return
      }
      toast.textContent = message
      toast.dataset.visible = 'true'
      toastTimer = setTimeout(() => {
        toast.dataset.visible = 'false'
      }, 6000)
    },

    destroy() {
      if (toastTimer !== undefined)
        clearTimeout(toastTimer)
      host.remove()
    },
  }
}
