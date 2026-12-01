import { browser, defineBackground } from '#imports'

export default defineBackground(() => {
  browser.action.onClicked.addListener(() => {
    void browser.runtime.openOptionsPage()
  })

  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install')
      void browser.runtime.openOptionsPage()
  })
})
