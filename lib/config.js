/**
 * Configuration schema, presets, and normalization for dsh-power-saver.
 *
 * Option semantics. Enum options name the rendering mode that is applied:
 * `native` keeps DSH's own animation. Boolean options name an *optimization*
 * and `true` means "the optimization is ON", i.e. the original effect is removed:
 * - `backdropBlur: true`    → the 40px backdrop blur is DISABLED (menus become opaque)
 * - `sidebarVibrancy: true` → the translucent macOS sidebar is FLATTENED to an opaque fill
 * - `extraAnimations: true` → secondary infinite animations are STOPPED
 * - `freezeAllAnimations: true` → all remaining CSS motion, transitions and the DSH 0.4
 *   home whale canvas are STOPPED (catch-all for newly added animations; takes
 *   precedence over the low-fps modes when combined manually)
 * The key names are kept for compatibility with existing `power-saver.json` files.
 *
 * This file is the single source of truth: `lib/client.js` embeds a generated
 * copy of it (see `scripts/sync-client.mjs`, checked by the test suite).
 * @module dsh-power-saver/lib/config
 */

export const PRESET_NAMES = Object.freeze(['eco', 'ultra', 'off'])

export const WHALE_MODES = Object.freeze(['native', 'static'])
export const SHIMMER_MODES = Object.freeze(['native', 'low-fps', 'off'])
export const GLOW_MODES = Object.freeze(['native', 'off'])
export const STATE_DOT_MODES = Object.freeze(['native', 'low-fps', 'off'])

/** Built-in presets tuned from Apple Silicon / 120Hz ProMotion profiling. */
export const PRESETS = Object.freeze({
  eco: Object.freeze({
    runningWhale: 'static',
    textShimmer: 'off',
    sessionGlow: 'off',
    stateDot: 'low-fps',
    backdropBlur: true,
    sidebarVibrancy: false,
    extraAnimations: true,
    freezeAllAnimations: false,
  }),
  ultra: Object.freeze({
    runningWhale: 'static',
    textShimmer: 'off',
    sessionGlow: 'off',
    stateDot: 'off',
    backdropBlur: true,
    sidebarVibrancy: true,
    extraAnimations: true,
    freezeAllAnimations: true,
  }),
  off: Object.freeze({
    runningWhale: 'native',
    textShimmer: 'native',
    sessionGlow: 'native',
    stateDot: 'native',
    backdropBlur: false,
    sidebarVibrancy: false,
    extraAnimations: false,
    freezeAllAnimations: false,
  }),
})

export const DEFAULT_PRESET = 'eco'

export const OPTION_KEYS = Object.freeze([
  'runningWhale',
  'textShimmer',
  'sessionGlow',
  'stateDot',
  'backdropBlur',
  'sidebarVibrancy',
  'extraAnimations',
  'freezeAllAnimations',
])

function pickEnum(value, allowed, fallback) {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback
}

function pickBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

/**
 * Determine whether a normalized option set matches one of the built-in presets.
 * @param config - normalized option object.
 * @returns `'eco' | 'ultra' | 'off' | 'custom'`.
 */
export function detectPreset(config) {
  for (const name of PRESET_NAMES) {
    const preset = PRESETS[name]
    let matches = true
    for (const key of OPTION_KEYS) {
      if (config[key] !== preset[key]) {
        matches = false
        break
      }
    }
    if (matches) return name
  }
  return 'custom'
}

/**
 * Normalize raw/partial input into a complete validated config object.
 * @param raw - user or persisted config object.
 * @param base - fallback defaults (defaults to PRESETS.eco).
 * @returns complete normalized config with `preset` field.
 */
export function normalizeConfig(raw, base = PRESETS[DEFAULT_PRESET]) {
  const input = raw && typeof raw === 'object' ? raw : {}
  // Untouched 0.2.x eco configs explicitly stored extraAnimations:false.
  // Migrate them to the new eco defaults so DSH 0.4 secondary pulses and the
  // home canvas are also stopped for existing users.
  if (input.preset === 'eco'
    && input.freezeAllAnimations === undefined
    && input.runningWhale === 'static'
    && input.textShimmer === 'off'
    && input.sessionGlow === 'off'
    && input.stateDot === 'low-fps'
    && input.backdropBlur === true
    && input.sidebarVibrancy === false
    && input.extraAnimations === false) {
    return configFromPreset('eco')
  }
  const presetSeed = typeof input.preset === 'string' && PRESET_NAMES.includes(input.preset)
    ? PRESETS[input.preset]
    : base

  const normalized = {
    runningWhale: pickEnum(input.runningWhale, WHALE_MODES, presetSeed.runningWhale),
    textShimmer: pickEnum(input.textShimmer, SHIMMER_MODES, presetSeed.textShimmer),
    sessionGlow: pickEnum(input.sessionGlow, GLOW_MODES, presetSeed.sessionGlow),
    stateDot: pickEnum(input.stateDot, STATE_DOT_MODES, presetSeed.stateDot),
    backdropBlur: pickBool(input.backdropBlur, presetSeed.backdropBlur),
    sidebarVibrancy: pickBool(input.sidebarVibrancy, presetSeed.sidebarVibrancy),
    extraAnimations: pickBool(input.extraAnimations, presetSeed.extraAnimations),
    freezeAllAnimations: pickBool(input.freezeAllAnimations, presetSeed.freezeAllAnimations),
  }
  return {
    ...normalized,
    preset: detectPreset(normalized),
  }
}

/**
 * Build a complete config from a named preset (`eco` | `ultra` | `off`).
 * @param name - preset identifier.
 * @returns normalized config object.
 */
export function configFromPreset(name) {
  if (typeof name !== 'string' || !PRESET_NAMES.includes(name)) {
    throw new Error(`Unknown preset "${name}". Expected one of: ${PRESET_NAMES.join(', ')}`)
  }
  return normalizeConfig({ ...PRESETS[name], preset: name })
}

/**
 * Merge a partial patch onto an existing config, recomputing `preset`.
 * If `patch.preset` is provided alone (without overriding individual fields),
 * the named preset is applied cleanly.
 * @param current - current normalized config.
 * @param patch - partial update payload.
 * @returns next normalized config.
 */
export function mergeConfig(current, patch) {
  const base = normalizeConfig(current)
  if (!patch || typeof patch !== 'object') return base

  const hasExplicitField = OPTION_KEYS.some(key => Object.prototype.hasOwnProperty.call(patch, key))
  if (typeof patch.preset === 'string' && PRESET_NAMES.includes(patch.preset) && !hasExplicitField) {
    return configFromPreset(patch.preset)
  }

  return normalizeConfig(patch, base)
}

/**
 * Count how many power-saving optimizations are currently active.
 * @param config - normalized config.
 * @returns integer in `[0, OPTION_KEYS.length]`.
 */
export function countActiveOptimizations(config) {
  const normalized = normalizeConfig(config)
  let active = 0
  if (normalized.runningWhale !== 'native') active += 1
  if (normalized.textShimmer !== 'native') active += 1
  if (normalized.sessionGlow !== 'native') active += 1
  if (normalized.stateDot !== 'native') active += 1
  if (normalized.backdropBlur) active += 1
  if (normalized.sidebarVibrancy) active += 1
  if (normalized.extraAnimations) active += 1
  if (normalized.freezeAllAnimations) active += 1
  return active
}

/**
 * The value one `toggle` step moves an option to.
 * Enum options cycle through their modes; boolean options flip.
 * @param key - option key.
 * @param currentValue - the option's current value.
 * @returns the next value.
 */
export function nextValueForOption(key, currentValue) {
  switch (key) {
    case 'runningWhale':
      return currentValue === 'native' ? 'static' : 'native'
    case 'textShimmer':
      return currentValue === 'off' ? 'low-fps' : currentValue === 'low-fps' ? 'native' : 'off'
    case 'sessionGlow':
      return currentValue === 'native' ? 'off' : 'native'
    case 'stateDot':
      return currentValue === 'low-fps' ? 'off' : currentValue === 'off' ? 'native' : 'low-fps'
    default:
      return !currentValue
  }
}
