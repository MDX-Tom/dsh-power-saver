import test from 'node:test'
import assert from 'node:assert/strict'
import {
  configFromPreset,
  countActiveOptimizations,
  DEFAULT_PRESET,
  detectPreset,
  mergeConfig,
  normalizeConfig,
  PRESETS,
} from '../lib/config.js'

test('default preset is eco with expected options', () => {
  const cfg = normalizeConfig({})
  assert.equal(DEFAULT_PRESET, 'eco')
  assert.equal(cfg.preset, 'eco')
  assert.equal(cfg.runningWhale, 'static')
  assert.equal(cfg.textShimmer, 'off')
  assert.equal(cfg.sessionGlow, 'off')
  assert.equal(cfg.stateDot, 'low-fps')
  assert.equal(cfg.backdropBlur, true)
  assert.equal(cfg.sidebarVibrancy, false)
  assert.equal(cfg.extraAnimations, false)
  assert.equal(countActiveOptimizations(cfg), 5)
})

test('ultra and off presets normalize and count cleanly', () => {
  const ultra = configFromPreset('ultra')
  assert.equal(ultra.preset, 'ultra')
  assert.equal(ultra.stateDot, 'off')
  assert.equal(ultra.sidebarVibrancy, true)
  assert.equal(ultra.extraAnimations, true)
  assert.equal(countActiveOptimizations(ultra), 7)

  const off = configFromPreset('off')
  assert.equal(off.preset, 'off')
  assert.equal(countActiveOptimizations(off), 0)
})

test('mergeConfig switches preset when only preset is specified, or computes custom on field override', () => {
  const eco = configFromPreset('eco')
  const ultra = mergeConfig(eco, { preset: 'ultra' })
  assert.equal(ultra.preset, 'ultra')
  assert.equal(ultra.sidebarVibrancy, true)

  const custom = mergeConfig(eco, { sidebarVibrancy: true })
  assert.equal(custom.preset, 'custom')
  assert.equal(custom.sidebarVibrancy, true)
  assert.equal(custom.stateDot, 'low-fps')

  const backToEco = mergeConfig(custom, { sidebarVibrancy: false })
  assert.equal(backToEco.preset, 'eco')
  assert.equal(detectPreset(backToEco), 'eco')
})

test('normalizeConfig ignores invalid enum/boolean values safely', () => {
  const cfg = normalizeConfig({
    runningWhale: 'bogus',
    textShimmer: 123,
    backdropBlur: 'yes',
  }, PRESETS.eco)
  assert.equal(cfg.runningWhale, 'static')
  assert.equal(cfg.textShimmer, 'off')
  assert.equal(cfg.backdropBlur, true)
})

test('configFromPreset rejects unknown preset names', () => {
  assert.throws(() => configFromPreset('turbo'), /Unknown preset/)
})
