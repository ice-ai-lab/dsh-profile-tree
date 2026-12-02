/**
 * Local error class replacing the workspace `dsh-error` base: same coded-error
 * contract (`code` is machine-routable), zero workspace dependencies.
 * @module @dsh-profile-tree/error
 */

/** Framework-style error with a stable machine-readable code. */
export class ProfileTreeError extends Error {
  /** Stable machine-routable failure class; route on this, never on the message. */
  readonly code: string

  /**
   * @param message - human-readable description.
   * @param code - stable machine-readable failure class.
   * @param options - standard error options (cause chaining).
   */
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, options)
    this.code = code
    this.name = new.target.name
  }
}
