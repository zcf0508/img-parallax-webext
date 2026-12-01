/**
 * Tracks the single activation whose model is currently being prepared.
 *
 * Preparing a model can take seconds, and the user may cancel or switch
 * images while it runs. A token alone is not enough: a dispose command must
 * invalidate the pending preparation so a stale init cannot mount afterwards.
 */
export class InitGuard {
  #token = 0
  #pendingId: string | null = null

  begin(activationId: string): number {
    this.#pendingId = activationId
    return ++this.#token
  }

  isCurrent(token: number, activationId: string): boolean {
    return token === this.#token && this.#pendingId === activationId
  }

  settle(token: number, activationId: string): boolean {
    if (!this.isCurrent(token, activationId))
      return false
    this.#pendingId = null
    return true
  }

  cancel(activationId: string): void {
    if (this.#pendingId !== activationId)
      return
    this.#pendingId = null
    this.#token += 1
  }
}
