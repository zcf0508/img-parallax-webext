import type { ExtensionSettings, ImageCandidate, Rect } from '../src/core/types'
import { DEFAULT_SETTINGS } from '../src/core/settings'

export function makeSettings(overrides: Partial<ExtensionSettings> = {}): ExtensionSettings {
  return { ...DEFAULT_SETTINGS, ...overrides }
}

export function makeRect(overrides: Partial<Rect> = {}): Rect {
  const left = overrides.left ?? 100
  const top = overrides.top ?? 100
  const width = overrides.width ?? 400
  const height = overrides.height ?? 300
  return {
    left,
    top,
    width,
    height,
    right: overrides.right ?? left + width,
    bottom: overrides.bottom ?? top + height,
    ...overrides,
  }
}

export type ImgCandidate = ImageCandidate & { readonly element: HTMLImageElement }

export function makeCandidate(overrides: Partial<ImgCandidate> = {}): ImgCandidate {
  const element = overrides.element ?? document.createElement('img')
  element.src = 'https://example.com/photo.jpg'
  return {
    id: 'image-1',
    element,
    src: 'https://example.com/photo.jpg',
    alt: 'A photo',
    rect: makeRect(),
    objectFit: 'cover',
    objectPosition: '50% 50%',
    borderRadius: '0px',
    boxShadow: '',
    naturalWidth: 1200,
    naturalHeight: 800,
    ...overrides,
  }
}

export interface Deferred<T> {
  readonly promise: Promise<T>
  readonly resolve: (value: T) => void
  readonly reject: (reason?: unknown) => void
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}
