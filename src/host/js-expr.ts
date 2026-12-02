/**
 * Structural check for the Loader's `!!js` expression marker, without
 * importing the vendored Loader into the Client face. A value the loader
 * parser produced for a `!!js` scalar carries the `__jsExpr` key with a
 * string body; anything else is literal.
 * @param value - parsed config or option value.
 * @returns whether the value is an unevaluated expression node.
 */
export function isJsExpr(value: unknown): value is { __jsExpr: string } {
  return typeof value === 'object' && value !== null && typeof (value as { __jsExpr?: unknown }).__jsExpr === 'string'
}
