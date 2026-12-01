import { describe, expect, it } from 'vitest'
import { InitGuard } from '../../src/parallax/init-guard'

describe('InitGuard', () => {
  it('keeps only the newest preparation current', () => {
    const guard = new InitGuard()
    const first = guard.begin('first')
    const second = guard.begin('second')

    expect(guard.isCurrent(first, 'first')).toBe(false)
    expect(guard.settle(first, 'first')).toBe(false)
    expect(guard.isCurrent(second, 'second')).toBe(true)
    expect(guard.settle(second, 'second')).toBe(true)
  })

  it('cancels a pending preparation so a late result cannot mount', () => {
    const guard = new InitGuard()
    const token = guard.begin('image')

    guard.cancel('image')

    expect(guard.isCurrent(token, 'image')).toBe(false)
    expect(guard.settle(token, 'image')).toBe(false)
  })

  it('ignores a dispose for a different activation', () => {
    const guard = new InitGuard()
    const token = guard.begin('current')

    guard.cancel('other')

    expect(guard.isCurrent(token, 'current')).toBe(true)
    expect(guard.settle(token, 'current')).toBe(true)
  })

  it('does not settle the same preparation twice', () => {
    const guard = new InitGuard()
    const token = guard.begin('image')

    expect(guard.settle(token, 'image')).toBe(true)
    expect(guard.settle(token, 'image')).toBe(false)
  })
})
