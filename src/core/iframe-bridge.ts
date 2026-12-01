import type { ParallaxCommand } from './messages'
import { isParallaxCommand } from './messages'

export interface IframeCommandMessage {
  readonly type: 'img-parallax:iframe-command'
  readonly instanceId: string
  readonly command: ParallaxCommand
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isIframeCommandMessage(value: unknown): value is IframeCommandMessage {
  if (!isRecord(value))
    return false
  return value.type === 'img-parallax:iframe-command'
    && typeof value.instanceId === 'string'
    && value.instanceId.length > 0
    && isParallaxCommand(value.command)
}
