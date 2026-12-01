import type { ParallaxElementFactory, ParallaxElementPort } from './runtime'

export function createDomElementFactory(doc: Document): ParallaxElementFactory {
  return {
    create() {
      return doc.createElement('img-auto-parallax') as unknown as ParallaxElementPort
    },
    append(element) {
      const body = doc.body
      if (!body)
        throw new Error('Cannot mount parallax element without a body')
      body.append(element as unknown as Node)
    },
    remove(element) {
      const node = element as unknown as Element
      node.remove()
    },
  }
}
