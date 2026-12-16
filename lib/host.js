/**
 * Cordis 4 / multi-version host compatibility helpers for DeepSeek Harness (DSH).
 *
 * DSH 0.3 (Cordis 4) removed `ctx.root` — reading it throws
 * `cannot get property "root" without inject` — so lookups go through
 * `ctx[Symbol.for('cordis.root')]` with safe fallbacks for older hosts and tests.
 * @module dsh-power-saver/lib/host
 */

const ROOT = Symbol.for('cordis.root')

function safe(fn) {
  try {
    return fn()
  } catch {
    return undefined
  }
}

/** Resolve the Cordis root context when available. */
export function rootOf(ctx) {
  return safe(() => ctx?.[ROOT])
}

/**
 * Look up a host service safely across Cordis 3, Cordis 4 (DSH 0.3), and plain test doubles.
 * @param ctx - Cordis context or test double.
 * @param name - service name.
 * @returns the service instance, or undefined if unavailable.
 */
export function serviceOf(ctx, name) {
  const root = rootOf(ctx)
  if (typeof root?.get === 'function') {
    const fromRoot = safe(() => root.get(name, false))
    if (fromRoot !== undefined) return fromRoot
  }
  if (typeof ctx?.get === 'function') {
    const local = safe(() => ctx.get(name, false))
    if (local !== undefined) return local
  }
  return safe(() => ctx?.[name])
}
