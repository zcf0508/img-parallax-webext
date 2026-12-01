import type { OverlayItem } from '../core/types'

export interface OverlayCallbacks {
  readonly onToggle: (id: string) => void
}

export interface OverlayController {
  render(items: readonly OverlayItem[]): void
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
    display: inline-flex;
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
  .button[data-state="active"] {
    background: rgba(8, 145, 178, 0.9);
    border-color: rgba(165, 243, 252, 0.55);
  }
  .button[data-state="error"] {
    background: rgba(127, 29, 29, 0.9);
    border-color: rgba(252, 165, 165, 0.55);
  }
  .button[data-state="loading"] {
    background: rgba(30, 41, 59, 0.9);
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
  .spinner {
    display: block;
    box-sizing: border-box;
    flex: 0 0 16px;
    width: 16px;
    height: 16px;
    aspect-ratio: 1;
    border: 2px solid rgba(255, 255, 255, 0.32);
    border-top-color: #f8fafc;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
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
    .spinner { animation-duration: 2.4s; }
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

interface ButtonState {
  readonly label: string
  readonly title: string
  readonly icon: 'layers' | 'spinner'
}

function stateFor(item: OverlayItem): ButtonState {
  switch (item.state) {
    case 'loading':
      return { label: '生成中', title: '取消加载', icon: 'spinner' }
    case 'active':
      return { label: '关闭', title: '关闭视差', icon: 'layers' }
    case 'error':
      return { label: '重试', title: item.message ?? '重试', icon: 'layers' }
    case 'idle':
      return { label: '视差', title: '开启视差', icon: 'layers' }
  }
}

export function createOverlay(doc: Document, callbacks: OverlayCallbacks): OverlayController {
  const root = doc.documentElement ?? doc.body
  if (!root)
    throw new Error('Cannot create overlay without a document root')

  const host = doc.createElement('div')
  host.setAttribute('data-img-parallax-overlay', '')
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

  const buttons = new Map<string, HTMLButtonElement>()
  let toastTimer: ReturnType<typeof setTimeout> | undefined

  function createButton(id: string): HTMLButtonElement {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'button'
    button.dataset.imageId = id
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      callbacks.onToggle(id)
    })
    button.addEventListener('pointerdown', (event) => {
      event.stopPropagation()
    })
    layer.append(button)
    buttons.set(id, button)
    return button
  }

  function updateButton(button: HTMLButtonElement, item: OverlayItem): void {
    const state = stateFor(item)
    const stateChanged = button.dataset.state !== item.state
    button.dataset.state = item.state
    button.style.setProperty('--x', `${item.button.x}px`)
    button.style.setProperty('--y', `${item.button.y}px`)
    button.style.display = item.button.visible ? 'inline-flex' : 'none'
    button.setAttribute('aria-pressed', item.state === 'active' ? 'true' : 'false')
    button.setAttribute('aria-label', state.title)
    button.setAttribute('aria-busy', item.state === 'loading' ? 'true' : 'false')
    button.title = state.title

    if (!stateChanged)
      return
    const icon = doc.createElement('span')
    icon.className = 'icon'
    if (state.icon === 'spinner') {
      const spinner = doc.createElement('span')
      spinner.className = 'spinner'
      icon.append(spinner)
    }
    else {
      icon.innerHTML = ICON
    }
    const label = doc.createElement('span')
    label.textContent = state.label
    button.replaceChildren(icon, label)
  }

  return {
    render(items) {
      const seen = new Set<string>()
      for (const item of items) {
        seen.add(item.id)
        const button = buttons.get(item.id) ?? createButton(item.id)
        updateButton(button, item)
      }
      for (const [id, button] of buttons) {
        if (!seen.has(id)) {
          button.remove()
          buttons.delete(id)
        }
      }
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
      buttons.clear()
      host.remove()
    },
  }
}
