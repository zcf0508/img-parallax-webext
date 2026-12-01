import { describe, expect, it } from 'vitest'
import { INITIAL_ACTIVATION, reduceActivation } from '../../src/core/activation'

describe('activation reducer', () => {
  it('starts in idle', () => {
    expect(INITIAL_ACTIVATION).toEqual({
      status: 'idle',
      activeId: null,
      requestId: 0,
      message: null,
    })
  })

  it('moves idle -> loading -> active for a matching request', () => {
    const loading = reduceActivation(INITIAL_ACTIVATION, { type: 'start', id: 'a' })
    expect(loading).toMatchObject({ status: 'loading', activeId: 'a', requestId: 1 })
    const active = reduceActivation(loading, { type: 'ready', id: 'a', requestId: 1 })
    expect(active).toMatchObject({ status: 'active', activeId: 'a', requestId: 1 })
  })

  it('ignores ready events from stale requests or another image', () => {
    const loading = reduceActivation(INITIAL_ACTIVATION, { type: 'start', id: 'a' })
    expect(reduceActivation(loading, { type: 'ready', id: 'a', requestId: 0 })).toBe(loading)
    expect(reduceActivation(loading, { type: 'ready', id: 'b', requestId: 1 })).toBe(loading)
  })

  it('records a failure only for the current request', () => {
    const loading = reduceActivation(INITIAL_ACTIVATION, { type: 'start', id: 'a' })
    const failed = reduceActivation(loading, { type: 'fail', id: 'a', requestId: 1, message: 'nope' })
    expect(failed).toMatchObject({ status: 'error', activeId: 'a', message: 'nope' })
    expect(reduceActivation(loading, { type: 'fail', id: 'a', requestId: 0, message: 'old' })).toBe(loading)
  })

  it('increments the request id when cancelling so late results are ignored', () => {
    const loading = reduceActivation(INITIAL_ACTIVATION, { type: 'start', id: 'a' })
    const cancelled = reduceActivation(loading, { type: 'cancel', id: 'a' })
    expect(cancelled).toMatchObject({ status: 'idle', activeId: null, requestId: 2 })
    expect(reduceActivation(cancelled, { type: 'ready', id: 'a', requestId: 1 })).toBe(cancelled)
  })

  it('does not cancel a different image', () => {
    const loading = reduceActivation(INITIAL_ACTIVATION, { type: 'start', id: 'a' })
    expect(reduceActivation(loading, { type: 'cancel', id: 'b' })).toBe(loading)
  })

  it('restarts a loading image with a new request id', () => {
    const first = reduceActivation(INITIAL_ACTIVATION, { type: 'start', id: 'a' })
    const second = reduceActivation(first, { type: 'start', id: 'a' })
    expect(second.requestId).toBe(2)
    expect(reduceActivation(second, { type: 'ready', id: 'a', requestId: 1 })).toBe(second)
  })

  it('resets to idle with a fresh request id', () => {
    const loading = reduceActivation(INITIAL_ACTIVATION, { type: 'start', id: 'a' })
    expect(reduceActivation(loading, { type: 'reset' })).toMatchObject({
      status: 'idle',
      activeId: null,
      requestId: 2,
    })
  })
})
