import type { ModelChoice } from './types'
import { isModelChoice } from './settings'

export interface ParallaxInitMessage {
  readonly type: 'parallax:init'
  readonly activationId: string
  readonly imageUrl: string
  readonly alt: string
  readonly objectFit: string
  readonly objectPosition: string
  readonly borderRadius: string
  readonly boxShadow: string
  readonly strength: number
  readonly smoothing: number
  readonly defocus: number
  readonly refocus: boolean
  readonly model: ModelChoice
  readonly cdnBaseUrl: string
  readonly useCdn: boolean
}

export interface ParallaxPointerMessage {
  readonly type: 'parallax:pointer'
  readonly activationId: string
  readonly x: number | null
  readonly y: number
}

export interface ParallaxDisposeMessage {
  readonly type: 'parallax:dispose'
  readonly activationId: string
}

export type ParallaxCommand = ParallaxInitMessage | ParallaxPointerMessage | ParallaxDisposeMessage

export interface ParallaxHelloMessage {
  readonly type: 'parallax:hello'
}

export interface ParallaxReadyMessage {
  readonly type: 'parallax:ready'
  readonly activationId: string
}

export interface ParallaxErrorMessage {
  readonly type: 'parallax:error'
  readonly activationId: string
  readonly message: string
}

export interface ParallaxStatusMessage {
  readonly type: 'parallax:status'
  readonly activationId: string
  readonly phase: 'fetching' | 'loading' | 'inferencing'
  readonly detail?: string
}

export type ParallaxEvent = ParallaxHelloMessage | ParallaxReadyMessage | ParallaxErrorMessage | ParallaxStatusMessage

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNonEmptyString(value: unknown): value is string {
  return isString(value) && value.length > 0
}

export function isParallaxCommand(value: unknown): value is ParallaxCommand {
  if (!isRecord(value) || !isString(value.type))
    return false
  switch (value.type) {
    case 'parallax:init':
      return isNonEmptyString(value.activationId)
        && isString(value.imageUrl)
        && isString(value.alt)
        && isString(value.objectFit)
        && isString(value.objectPosition)
        && isString(value.borderRadius)
        && isString(value.boxShadow)
        && isFiniteNumber(value.strength)
        && isFiniteNumber(value.smoothing)
        && isFiniteNumber(value.defocus)
        && typeof value.refocus === 'boolean'
        && isModelChoice(value.model)
        && isString(value.cdnBaseUrl)
        && typeof value.useCdn === 'boolean'
    case 'parallax:pointer':
      return isNonEmptyString(value.activationId)
        && (value.x === null || isFiniteNumber(value.x))
        && isFiniteNumber(value.y)
    case 'parallax:dispose':
      return isNonEmptyString(value.activationId)
    default:
      return false
  }
}

export function isParallaxEvent(value: unknown): value is ParallaxEvent {
  if (!isRecord(value) || !isString(value.type))
    return false
  switch (value.type) {
    case 'parallax:hello':
      return true
    case 'parallax:ready':
    case 'parallax:error':
      return isNonEmptyString(value.activationId)
        && (value.type === 'parallax:ready' || isString(value.message))
    case 'parallax:status':
      return isNonEmptyString(value.activationId)
        && (value.phase === 'fetching' || value.phase === 'loading' || value.phase === 'inferencing')
        && (value.detail === undefined || isString(value.detail))
    default:
      return false
  }
}
