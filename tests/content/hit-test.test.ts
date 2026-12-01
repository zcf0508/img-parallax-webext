import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findImageAt, imageId, readAnchorRect } from '../../src/content/hit-test'
import type { HitResult } from '../../src/content/hit-test'
import type { Rect } from '../../src/core/types'
import { makeRect, makeSettings } from '../helpers'

const PHOTO_URL = 'https://example.com/photo.jpg'
const VIEWPORT = makeRect({ left: 0, top: 0, width: 1200, height: 800 })

interface BoxOptions {
  readonly rect?: Rect
  readonly style?: string
  readonly parent?: Element
  readonly attributes?: Record<string, string>
  readonly text?: string
}

function box<K extends keyof HTMLElementTagNameMap>(tag: K, options: BoxOptions = {}): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (options.style)
    element.style.cssText = options.style
  for (const [name, value] of Object.entries(options.attributes ?? {}))
    element.setAttribute(name, value)
  if (options.text)
    element.textContent = options.text
  vi.spyOn(element as HTMLElement, 'getBoundingClientRect').mockReturnValue((options.rect ?? makeRect()) as DOMRect)
  ;(options.parent ?? document.body).append(element)
  return element
}

interface ImgOptions extends BoxOptions {
  readonly src?: string
  readonly alt?: string
  readonly naturalWidth?: number
  readonly naturalHeight?: number
  /** What the browser's checkVisibility() would say; false for opacity: 0 on it or an ancestor. */
  readonly rendered?: boolean
}

function img(options: ImgOptions = {}): HTMLImageElement {
  const element = box('img', options)
  element.src = options.src ?? PHOTO_URL
  element.alt = options.alt ?? 'A photo'
  Object.defineProperty(element, 'naturalWidth', { value: options.naturalWidth ?? 1200, configurable: true })
  Object.defineProperty(element, 'naturalHeight', { value: options.naturalHeight ?? 800, configurable: true })
  if (options.rendered === false)
    vi.spyOn(element, 'checkVisibility').mockReturnValue(false)
  return element
}

/** Make the browser's hit test report these elements, topmost first. */
function stackOn(root: Document | ShadowRoot, elements: Element[]): void {
  Object.defineProperty(root, 'elementsFromPoint', { value: () => elements, configurable: true })
}

function hit(): HitResult {
  return findImageAt(document, 300, 250, makeSettings())
}

function hitElement(): Element | null {
  const result = hit()
  return result.type === 'image' ? result.candidate.element : null
}

describe('findImageAt', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  afterEach(() => {
    Reflect.deleteProperty(document, 'elementsFromPoint')
  })

  it('finds the image under the pointer with its layout metadata', () => {
    const photo = img({ style: 'object-fit:cover;object-position:20% 30%;border-radius:8px' })
    stackOn(document, [photo, document.body, document.documentElement])

    const result = hit()

    expect(result).toMatchObject({
      type: 'image',
      candidate: {
        id: imageId(photo),
        element: photo,
        src: PHOTO_URL,
        alt: 'A photo',
        rect: makeRect(),
        naturalWidth: 1200,
        naturalHeight: 800,
        objectFit: 'cover',
        objectPosition: '20% 30%',
        borderRadius: '8px',
      },
    })
  })

  it('finds nothing when no image is under the pointer', () => {
    const text = box('p', { text: 'post text' })
    stackOn(document, [text, document.body, document.documentElement])
    expect(hit()).toEqual({ type: 'none' })
  })

  it('finds nothing when the browser has no elementsFromPoint', () => {
    img()
    expect(hit()).toEqual({ type: 'none' })
  })

  it('keeps ids stable across hit tests', () => {
    const photo = img()
    stackOn(document, [photo])
    const a = hit()
    const b = hit()
    expect(a.type === 'image' && b.type === 'image' && a.candidate.id === b.candidate.id).toBe(true)
  })

  it('reports the extension button when the pointer is on it', () => {
    const photo = img()
    const host = box('div', { rect: VIEWPORT, attributes: { 'data-img-parallax-overlay': '' } })
    stackOn(document, [host, photo, document.body])
    expect(hit()).toEqual({ type: 'own' })
  })

  describe('eligibility', () => {
    it('skips small, unloaded, decorative, extension and invisible images', () => {
      const candidates = [
        img({ rect: makeRect({ width: 100, height: 100 }) }),
        img({ naturalWidth: 0, naturalHeight: 0 }),
        img({ attributes: { 'aria-hidden': 'true' } }),
        img({ src: 'chrome-extension://abc/icon.png' }),
        img({ rendered: false }),
      ]
      for (const candidate of candidates) {
        stackOn(document, [candidate, document.body])
        expect(hitElement()).toBeNull()
      }
    })

    it('honours custom size thresholds', () => {
      const photo = img({ rect: makeRect({ width: 200, height: 150 }) })
      stackOn(document, [photo])
      expect(findImageAt(document, 0, 0, makeSettings({ minImageWidth: 300 }))).toEqual({ type: 'none' })
      expect(findImageAt(document, 0, 0, makeSettings({ minImageWidth: 200, minImageHeight: 150 })).type).toBe('image')
    })

    it('looks past a small image to the photo beneath it', () => {
      const photo = img()
      const avatar = img({ rect: makeRect({ left: 120, top: 120, width: 48, height: 48 }) })
      stackOn(document, [avatar, photo, document.body])
      expect(hitElement()).toBe(photo)
    })

    it('picks the visible slide of a fade carousel, not the transparent ones stacked above it', () => {
      const wrap = box('div')
      const slideA = box('div', { parent: wrap })
      const slideB = box('div', { parent: wrap })
      const slideC = box('div', { parent: wrap })
      const shown = img({ parent: slideA })
      const fadedB = img({ parent: slideB, rendered: false })
      const fadedC = img({ parent: slideC, rendered: false })
      stackOn(document, [fadedC, slideC, fadedB, slideB, shown, slideA, wrap, document.body])
      expect(hitElement()).toBe(shown)
    })
  })

  describe('covers above the image', () => {
    it('finds an image beneath a transparent cover or link', () => {
      const wrap = box('div')
      const photo = img({ parent: wrap })
      const cover = box('a', { parent: wrap, rect: VIEWPORT, attributes: { href: '/post/1' } })
      stackOn(document, [cover, photo, wrap, document.body])
      expect(hitElement()).toBe(photo)
    })

    it('finds an image beneath a tint or gradient that stays inside it', () => {
      const wrap = box('div')
      const photo = img({ parent: wrap })
      const tint = box('div', { parent: wrap, style: 'background-color: rgba(0, 0, 0, 0.4)' })
      const caption = box('div', {
        parent: wrap,
        rect: makeRect({ top: 320, height: 80 }),
        style: 'background-image: linear-gradient(rgba(0, 0, 0, 0), rgb(0, 0, 0))',
      })
      stackOn(document, [caption, tint, photo, wrap, document.body])
      expect(hitElement()).toBe(photo)
    })

    it('ignores an image beneath a solid bar', () => {
      const photo = img()
      const bar = box('div', {
        rect: makeRect({ left: 0, top: 80, width: 1200, height: 60 }),
        style: 'background-color: rgb(34, 34, 51)',
      })
      stackOn(document, [bar, photo, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('ignores an image beneath a dialog backdrop that reaches beyond it', () => {
      const photo = img()
      const backdrop = box('div', { rect: VIEWPORT, style: 'background-color: rgba(0, 0, 0, 0.6)' })
      stackOn(document, [backdrop, photo, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('ignores an image beneath a video', () => {
      const wrap = box('div')
      const poster = img({ parent: wrap })
      const video = box('video', { parent: wrap })
      stackOn(document, [video, poster, wrap, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('is not blocked by an ancestor the browser reports above the image', () => {
      // A card's ::after overlay is reported as the card itself, above its own image.
      const card = box('div', {
        rect: makeRect({ left: 80, top: 80, width: 440, height: 500 }),
        style: 'background-color: rgb(255, 255, 255)',
      })
      const photo = img({ parent: card })
      stackOn(document, [card, photo, card, document.body])
      expect(hitElement()).toBe(photo)
    })

    it('does not look for a second image once the topmost one is covered', () => {
      const below = img()
      const above = img()
      const bar = box('div', { rect: VIEWPORT, style: 'background-color: rgb(0, 0, 0)' })
      stackOn(document, [bar, above, below, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })
  })

  describe('background photos', () => {
    function xPost() {
      // The structure X uses: the photo is painted on a layer, and the <img>
      // with the same URL sits transparent behind the whole page.
      const article = box('article', { rect: makeRect({ left: 80, top: 20, width: 600, height: 500 }) })
      const text = box('p', { parent: article, text: 'post text', rect: makeRect({ left: 80, top: 20, width: 600, height: 60 }) })
      const link = box('a', { parent: article, attributes: { href: '/user/status/1/photo/1' } })
      const photo = box('div', { parent: link })
      const layer = box('div', { parent: photo, style: `background-image: url("${PHOTO_URL}")` })
      const semantic = img({ parent: photo, alt: 'Image', rendered: false, naturalWidth: 2048, naturalHeight: 1365 })
      return { article, text, link, photo, layer, semantic }
    }

    it('finds a photo painted on a layer above a transparent img, as on X', () => {
      const { article, link, photo, layer, semantic } = xPost()
      stackOn(document, [layer, photo, link, article, document.body, semantic, document.documentElement])

      const result = hit()

      expect(result).toMatchObject({
        type: 'image',
        candidate: {
          element: layer,
          src: PHOTO_URL,
          alt: 'Image',
          rect: makeRect(),
          naturalWidth: 2048,
          naturalHeight: 1365,
        },
      })
    })

    it('finds nothing on the rest of the post', () => {
      const { article, text } = xPost()
      stackOn(document, [text, article, document.body, document.documentElement])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('uses the layer size when no img shares the background URL', () => {
      const layer = box('div', {
        rect: makeRect({ width: 320, height: 180 }),
        style: `background-image: url("${PHOTO_URL}"); background-size: contain`,
      })
      stackOn(document, [layer, document.body])
      expect(hit()).toMatchObject({
        type: 'image',
        candidate: { element: layer, naturalWidth: 320, naturalHeight: 180, objectFit: 'contain', alt: '' },
      })
    })

    it('does not treat a section with content and a background as a photo', () => {
      const hero = box('section', { rect: VIEWPORT, style: `background-image: url("${PHOTO_URL}")` })
      const title = box('h1', { parent: hero, text: 'Welcome' })
      stackOn(document, [title, hero, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('ignores gradients and small background sprites', () => {
      const gradient = box('div', { style: 'background-image: linear-gradient(red, blue)' })
      const sprite = box('div', {
        rect: makeRect({ width: 24, height: 24 }),
        style: 'background-image: url("https://example.com/sprite.png")',
      })
      stackOn(document, [sprite, gradient, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })
  })

  describe('images with pointer-events: none', () => {
    it('finds one inside the element the browser reports instead', () => {
      const wrap = box('div')
      const photo = img({ parent: wrap, style: 'pointer-events: none' })
      stackOn(document, [wrap, document.body, document.documentElement])
      expect(hitElement()).toBe(photo)
    })

    it('ignores one the pointer is not on', () => {
      const wrap = box('div', { rect: VIEWPORT })
      img({ parent: wrap, style: 'pointer-events: none', rect: makeRect({ left: 600, top: 400 }) })
      stackOn(document, [wrap, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('ignores one a carousel has clipped away at the pointer', () => {
      const carousel = box('div', {
        rect: makeRect({ left: 100, top: 100, width: 150, height: 300 }),
        style: 'overflow: hidden',
      })
      img({ parent: carousel, style: 'pointer-events: none' })
      stackOn(document, [document.body, document.documentElement])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('ignores one when something else is on top at the pointer', () => {
      const wrap = box('div')
      img({ parent: wrap, style: 'pointer-events: none' })
      const menu = box('div', { style: 'background-color: rgb(255, 255, 255)' })
      stackOn(document, [menu, wrap, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })

    it('does not pick up an ordinary image the hit test left out', () => {
      // The browser leaves out images that are clipped or covered; trust it.
      const wrap = box('div')
      img({ parent: wrap })
      stackOn(document, [wrap, document.body])
      expect(hit()).toEqual({ type: 'none' })
    })
  })

  it('finds an image inside an open shadow root', () => {
    const host = box('div')
    const shadow = host.attachShadow({ mode: 'open' })
    const inner = document.createElement('div')
    const photo = img({ parent: inner })
    shadow.append(inner)
    stackOn(document, [host, document.body, document.documentElement])
    // A shadow root reports its own elements and then the ones outside it.
    stackOn(shadow, [photo, inner, host, document.body, document.documentElement])

    expect(hitElement()).toBe(photo)
  })
})

describe('readAnchorRect', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('returns the whole image when nothing clips it', () => {
    const photo = img()
    expect(readAnchorRect(photo)).toEqual(makeRect())
  })

  it('returns the part a scrolling ancestor leaves visible', () => {
    const carousel = box('div', {
      rect: makeRect({ left: 100, top: 100, width: 250, height: 300 }),
      style: 'overflow: hidden',
    })
    const photo = img({ parent: carousel })
    expect(readAnchorRect(photo)).toEqual(makeRect({ left: 100, top: 100, width: 250, height: 300 }))
  })

  it('falls back to the whole image when the clip estimate leaves nothing', () => {
    const collapsed = box('div', {
      rect: makeRect({ left: 0, top: 0, width: 50, height: 50 }),
      style: 'overflow: hidden',
    })
    const photo = img({ parent: collapsed })
    expect(readAnchorRect(photo)).toEqual(makeRect())
  })

  it('returns null for an image that left the page or collapsed', () => {
    const removed = img()
    removed.remove()
    expect(readAnchorRect(removed)).toBeNull()

    const collapsed = img({ rect: makeRect({ width: 0, height: 0 }) })
    expect(readAnchorRect(collapsed)).toBeNull()
  })
})
