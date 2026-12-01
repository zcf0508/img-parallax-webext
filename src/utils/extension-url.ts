import { browser } from '#imports'

type RuntimePath = Parameters<typeof browser.runtime.getURL>[0]

/**
 * `browser.runtime.getURL` is typed against the files WXT knows at prepare
 * time. Vendor assets are synced into `public/` before the build, so they are
 * valid at runtime even though the generated type does not enumerate them.
 */
export function extensionUrl(path: string): string {
  return browser.runtime.getURL(path as RuntimePath)
}
