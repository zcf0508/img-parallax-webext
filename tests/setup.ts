import { beforeAll } from 'vitest'

beforeAll(() => {
  const happyWindow = window as unknown as {
    happyDOM?: { settings?: { disableIframePageLoading?: boolean; enableIframePageLoading?: boolean } }
  }
  if (happyWindow.happyDOM?.settings)
    happyWindow.happyDOM.settings.disableIframePageLoading = false
  if (happyWindow.happyDOM?.settings)
    happyWindow.happyDOM.settings.enableIframePageLoading = true
})
