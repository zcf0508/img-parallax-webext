import { describe, expect, it } from 'vitest'
import { isIframeCommandMessage } from '../../src/core/iframe-bridge'

const command = {
  type: 'parallax:pointer',
  activationId: 'activation-1',
  x: 0.5,
  y: -0.5,
} as const

describe('isIframeCommandMessage', () => {
  it('accepts a command addressed to an iframe instance', () => {
    expect(isIframeCommandMessage({
      type: 'img-parallax:iframe-command',
      instanceId: 'instance-1',
      command,
    })).toBe(true)
  })

  it('rejects missing instances, wrong types and malformed commands', () => {
    expect(isIframeCommandMessage(null)).toBe(false)
    expect(isIframeCommandMessage({ type: 'img-parallax:iframe-command', command })).toBe(false)
    expect(isIframeCommandMessage({
      type: 'img-parallax:iframe-command',
      instanceId: '',
      command,
    })).toBe(false)
    expect(isIframeCommandMessage({
      type: 'other',
      instanceId: 'instance-1',
      command,
    })).toBe(false)
    expect(isIframeCommandMessage({
      type: 'img-parallax:iframe-command',
      instanceId: 'instance-1',
      command: { type: 'parallax:pointer', activationId: 'a', x: '0.5', y: 0 },
    })).toBe(false)
  })
})
