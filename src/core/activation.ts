import type { ActivationState } from './types'

export const INITIAL_ACTIVATION: ActivationState = {
  status: 'idle',
  activeId: null,
  requestId: 0,
  message: null,
}

export type ActivationEvent =
  | { readonly type: 'start'; readonly id: string }
  | { readonly type: 'ready'; readonly id: string; readonly requestId: number }
  | { readonly type: 'fail'; readonly id: string; readonly requestId: number; readonly message: string }
  | { readonly type: 'cancel'; readonly id?: string }
  | { readonly type: 'reset' }

function isCurrent(state: ActivationState, id: string, requestId: number): boolean {
  return state.activeId === id
    && state.requestId === requestId
    && state.status === 'loading'
}

export function reduceActivation(state: ActivationState, event: ActivationEvent): ActivationState {
  switch (event.type) {
    case 'start':
      return {
        status: 'loading',
        activeId: event.id,
        requestId: state.requestId + 1,
        message: null,
      }
    case 'ready':
      if (!isCurrent(state, event.id, event.requestId))
        return state
      return { ...state, status: 'active', message: null }
    case 'fail':
      if (!isCurrent(state, event.id, event.requestId))
        return state
      return { ...state, status: 'error', message: event.message }
    case 'cancel':
      if (event.id !== undefined && state.activeId !== event.id)
        return state
      return {
        status: 'idle',
        activeId: null,
        requestId: state.requestId + 1,
        message: null,
      }
    case 'reset':
      return {
        ...INITIAL_ACTIVATION,
        requestId: state.requestId + 1,
      }
  }
}
