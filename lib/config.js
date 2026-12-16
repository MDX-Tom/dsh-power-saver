/**
 * Configuration schema, presets, and normalization for dsh-power-saver.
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
    extraAnimations: false,
  }),
  ultra: Object.freeze({
    runningWhale: 'static',
    textShimmer: 'off',
    sessionGlow: 'off',
    stateDot: 'off',
    backdropBlur: true,
    sidebarVibrancy: true,
    extraAnimations: true,
  }),
  off: Object.freeze({
    runningWhale: 'native',
    textShimmer: 'native',
    sessionGlow: 'native',
    stateDot: 'native',
    backdropBlur: false,
    sidebarVibrancy: false,
    extraAnimations: false,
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
  return active
}
