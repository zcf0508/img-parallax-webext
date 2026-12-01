import { browser } from '#imports'
import type { IframeCommandMessage } from '../core/iframe-bridge'

export type SendIframeCommand = (message: IframeCommandMessage) => void

/**
 * Content script -> extension iframe. Runtime messaging reaches the packaged
 * extension page but not arbitrary web pages, so a page cannot drive the
 * privileged image fetch/inference endpoint by embedding parallax.html.
 */
export const sendIframeCommand: SendIframeCommand = (message) => {
  try {
    void Promise.resolve(browser.runtime.sendMessage(message)).catch(() => {
      // The iframe may not be ready yet; the activation timeout handles it.
    })
  }
  catch {
    // Chrome can throw synchronously when no receiver exists.
  }
}

export function createInstanceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()
  return `parallax-${Date.now()}-${Math.random().toString(36).slice(2)}`
}
