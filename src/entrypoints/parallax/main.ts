import { browser } from '#imports'
import type { ParallaxCommand, ParallaxEvent, ParallaxInitMessage } from '../../core/messages'
import { isIframeCommandMessage } from '../../core/iframe-bridge'
import type { VendorModule } from '../../parallax/vendor'
import { loadVendorModule } from '../../parallax/vendor'
import { createBlobSourceResolver } from '../../parallax/source-resolver'
import { createDomElementFactory } from '../../parallax/dom'
import { ParallaxRuntime } from '../../parallax/runtime'
import { prepareVendorModel } from '../../parallax/model-source'
import { InitGuard } from '../../parallax/init-guard'
import { DEFAULT_SETTINGS } from '../../core/settings'
import { errorMessage } from '../../core/errors'
import './style.css'

function readInstanceId(): string | null {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash
  if (!hash)
    return null
  return new URLSearchParams(hash).get('instance')
}

const instanceId = readInstanceId()

const sourceResolver = createBlobSourceResolver({
  fetch: (input, init) => fetch(input, init),
  createObjectUrl: blob => URL.createObjectURL(blob),
  revokeObjectUrl: url => URL.revokeObjectURL(url),
})

let vendor: VendorModule | null = null
let runtime: ParallaxRuntime | null = null
let fatal: string | null = null
const initGuard = new InitGuard()

function post(message: ParallaxEvent): void {
  window.parent.postMessage(message, '*')
}

function postError(activationId: string, error: unknown): void {
  post({ type: 'parallax:error', activationId, message: errorMessage(error) })
}

async function boot(): Promise<void> {
  try {
    vendor = await loadVendorModule()
    vendor.configure({ model: DEFAULT_SETTINGS.model })
    vendor.defineImgAutoParallax()
    runtime = new ParallaxRuntime({
      factory: createDomElementFactory(document),
      resolveSource: sourceResolver.resolve,
      sink: {
        ready(activationId) {
          post({ type: 'parallax:ready', activationId })
        },
        error(activationId, message) {
          post({ type: 'parallax:error', activationId, message })
        },
        status(activationId, phase, detail) {
          post(detail === undefined
            ? { type: 'parallax:status', activationId, phase }
            : { type: 'parallax:status', activationId, phase, detail })
        },
      },
    })
  }
  catch (error) {
    fatal = errorMessage(error)
  }
  post({ type: 'parallax:hello' })
}

async function handleInit(command: ParallaxInitMessage): Promise<void> {
  if (!vendor || !runtime) {
    postError(command.activationId, fatal ?? '视差运行时未加载。')
    return
  }
  const token = initGuard.begin(command.activationId)
  try {
    const prepared = await prepareVendorModel(vendor, {
      model: command.model,
      cdnBaseUrl: command.cdnBaseUrl,
      useCdn: command.useCdn,
    })
    if (!initGuard.settle(token, command.activationId))
      return
    vendor.configure({ model: prepared.option })
    void runtime.init(command).catch(error => postError(command.activationId, error))
  }
  catch (error) {
    if (initGuard.settle(token, command.activationId))
      postError(command.activationId, error)
  }
}

function handleCommand(command: ParallaxCommand): void {
  switch (command.type) {
    case 'parallax:init':
      void handleInit(command)
      break
    case 'parallax:pointer':
      runtime?.setPointer(command.activationId, command.x, command.y)
      break
    case 'parallax:dispose':
      initGuard.cancel(command.activationId)
      runtime?.dispose(command.activationId)
      break
  }
}

browser.runtime.onMessage.addListener((message: unknown) => {
  if (!instanceId)
    return
  if (!isIframeCommandMessage(message))
    return
  if (message.instanceId !== instanceId)
    return
  handleCommand(message.command)
})

window.addEventListener('pagehide', () => {
  runtime?.destroy()
  sourceResolver.dispose()
})

void boot()
