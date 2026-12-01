import { beforeEach, describe, expect, it, vi } from 'vitest'
import { collectImageCandidates, imageId } from '../../src/content/scan'
import { makeRect, makeSettings } from '../helpers'

function addImage(options: {
  src?: string
  alt?: string
  naturalWidth?: number
  naturalHeight?: number
  rect?: ReturnType<typeof makeRect>
  style?: string
  attributes?: Record<string, string>
  parent?: HTMLElement
} = {}): HTMLImageElement {
  const img = document.createElement('img')
  img.src = options.src ?? 'https://example.com/photo.jpg'
  img.alt = options.alt ?? 'A photo'
  Object.defineProperty(img, 'naturalWidth', { value: options.naturalWidth ?? 1200, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: options.naturalHeight ?? 800, configurable: true })
  if (options.style)
    img.style.cssText = options.style
  for (const [name, value] of Object.entries(options.attributes ?? {}))
    img.setAttribute(name, value)
  vi.spyOn(img, 'getBoundingClientRect').mockReturnValue((options.rect ?? makeRect()) as DOMRect)
  const parent = options.parent ?? document.body
  parent.append(img)
  return img
}

describe('collectImageCandidates', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('collects a large, loaded image with layout metadata', () => {
    const img = addImage({
      style: 'display:block;object-fit:cover;object-position:20% 30%;border-radius:8px',
    })
    const candidates = collectImageCandidates(document, makeSettings())
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      element: img,
      src: img.src,
      alt: 'A photo',
      naturalWidth: 1200,
      naturalHeight: 800,
      objectFit: 'cover',
      objectPosition: '20% 30%',
      borderRadius: '8px',
    })
    expect(candidates[0]?.id).toBe(imageId(img))
  })

  it('skips hidden, small, low-resolution, decorative and extension images', () => {
    addImage({ style: 'display:none' })
    addImage({ style: 'opacity:0' })
    addImage({ rect: makeRect({ width: 100, height: 100 }) })
    addImage({ naturalWidth: 32, naturalHeight: 32 })
    addImage({ attributes: { 'aria-hidden': 'true' } })
    addImage({ src: 'chrome-extension://abc/icon.png' })

    expect(collectImageCandidates(document, makeSettings())).toEqual([])
  })

  it('uses a visible background layer when the semantic img has not loaded', () => {
    const photo = document.createElement('div')
    const background = document.createElement('div')
    const backgroundUrl = 'https://pbs.twimg.com/media/example?format=png&name=900x900'
    background.style.backgroundImage = `url("${backgroundUrl}")`
    const rect = makeRect({ left: 180, top: 445, width: 412, height: 350 })
    vi.spyOn(background, 'getBoundingClientRect').mockReturnValue(rect as DOMRect)
    photo.append(background)
    document.body.append(photo)

    const img = addImage({
      parent: photo,
      style: 'opacity:0',
      naturalWidth: 0,
      naturalHeight: 0,
      rect,
    })

    const candidates = collectImageCandidates(document, makeSettings())
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      element: img,
      rectSource: background,
      src: backgroundUrl,
      naturalWidth: 412,
      naturalHeight: 350,
      rect,
    })
  })

  it('ignores a background layer much larger than the image', () => {
    const container = document.createElement('div')
    container.style.backgroundImage = 'url("https://example.com/texture.png")'
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 0, top: 0, width: 1200, height: 900 }) as DOMRect,
    )
    document.body.append(container)

    addImage({
      parent: container,
      naturalWidth: 0,
      naturalHeight: 0,
      rect: makeRect({ left: 100, top: 100, width: 400, height: 300 }),
    })

    expect(collectImageCandidates(document, makeSettings())).toEqual([])
  })

  it('skips images fully clipped by an overflow-hidden carousel', () => {
    const carousel = document.createElement('div')
    carousel.style.overflow = 'hidden'
    vi.spyOn(carousel, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 0, top: 0, width: 400, height: 300 }) as DOMRect,
    )
    document.body.append(carousel)

    addImage({
      parent: carousel,
      rect: makeRect({ left: 500, top: 0, width: 400, height: 300 }),
    })

    expect(collectImageCandidates(document, makeSettings())).toEqual([])
  })

  it('keeps an image that is visible inside an overflow-hidden container', () => {
    const carousel = document.createElement('div')
    carousel.style.overflow = 'hidden'
    vi.spyOn(carousel, 'getBoundingClientRect').mockReturnValue(
      makeRect({ left: 0, top: 0, width: 400, height: 300 }) as DOMRect,
    )
    document.body.append(carousel)

    addImage({
      parent: carousel,
      rect: makeRect({ left: 0, top: 0, width: 400, height: 300 }),
    })

    expect(collectImageCandidates(document, makeSettings())).toHaveLength(1)
  })

  it('keeps ids stable across repeated scans', () => {
    addImage()
    const first = collectImageCandidates(document, makeSettings())[0]?.id
    const second = collectImageCandidates(document, makeSettings())[0]?.id
    expect(first).toBeDefined()
    expect(second).toBe(first)
  })

  it('honours custom size thresholds', () => {
    addImage({ rect: makeRect({ width: 200, height: 150 }) })
    expect(collectImageCandidates(document, makeSettings({ minImageWidth: 300 }))).toEqual([])
    expect(collectImageCandidates(document, makeSettings({ minImageWidth: 200, minImageHeight: 150 }))).toHaveLength(1)
  })
})
