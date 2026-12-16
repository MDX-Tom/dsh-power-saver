import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { configFromPreset, normalizeConfig } from '../lib/config.js'
import { buildPowerSaverCss } from '../lib/css.js'

function loadClientModule() {
  const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let loaded = null
  const styleTags = new Map()
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(entry) {
          loaded = entry
        },
      },
      localStorage: {
        getItem: () => null,
        setItem: () => {},
      },
    },
    document: {
      head: {
        appendChild(el) {
          styleTags.set(el.id, el)
        },
      },
      getElementById(id) {
        return styleTags.get(id) ?? null
      },
      createElement(tag) {
        return {
          tagName: tag.toUpperCase(),
          id: '',
          textContent: '',
          attrs: {},
          setAttribute(k, v) { this.attrs[k] = v },
          remove() { styleTags.delete(this.id) },
        }
      },
    },
    fetch: () => Promise.resolve({ ok: false, status: 404, statusText: 'Not Found' }),
    console,
    Object,
    JSON,
    Set,
    Array,
    String,
    Boolean,
    Promise,
    Error,
  }
  vm.runInNewContext(code, sandbox)
  assert.ok(loaded, 'client.js must call window.__ModuleLoader__.load')
  assert.equal(loaded.id, 'dsh-power-saver')
  const exports = loaded.factory((id) => {
    if (id === 'react') {
      return {
        useEffect() {},
        useState(init) { return [typeof init === 'function' ? init() : init, () => {}] },
        createElement: (...args) => ({ args }),
      }
    }
    throw new Error(`unexpected require(${id})`)
  })
  return { exports, styleTags, code }
}

test('off preset produces empty CSS string', () => {
  assert.equal(buildPowerSaverCss(configFromPreset('off')), '')
})

test('eco preset targets APNG mask, TextShimmer, SessionPanelToggle, low-fps StateDot, and 40px blur', () => {
  const css = buildPowerSaverCss(configFromPreset('eco'))
  assert.match(css, /\[data-chat-running\].*:has\(> svg\)/)
  assert.match(css, /\[data-shimmer\] > span\[aria-hidden="true"\]\[inert\]/)
  assert.match(css, /\[data-session-panel-toggle\].*\[data-active\]/)
  assert.match(css, /\[data-state="ongoing"\].*steps\(12, end\)/s)
  assert.match(css, /--dsw-menu-backdrop-filter:\s*none !important/)
  assert.doesNotMatch(css, /--dsh-sidebar-fullscreen-fill/)
  assert.doesNotMatch(css, /\.rt-live-dot/)
})

test('ultra preset freezes StateDot, flattens macOS vibrancy, and stops extra animations', () => {
  const css = buildPowerSaverCss(configFromPreset('ultra'))
  assert.match(css, /\[data-state="ongoing"\].*will-change:\s*auto !important/s)
  assert.match(css, /html\[data-platform="darwin"\] :has\(> \[data-shell-bottom\]\)/)
  assert.match(css, /--dsh-sidebar-fullscreen-fill:\s*var\(--dsw-specific-sidebar-fill\) !important/)
  assert.match(css, /\.rt-live-dot/)
})

test('low-fps TextShimmer throttles to 5fps steps(12, end)', () => {
  const css = buildPowerSaverCss(normalizeConfig({ preset: 'off', textShimmer: 'low-fps' }))
  assert.match(css, /animation-duration:\s*2\.4s !important/)
  assert.match(css, /animation-timing-function:\s*steps\(12, end\) !important/)
})

test('client.js generates byte-for-byte identical CSS to lib/css.js and uses zero timers/observers', () => {
  const { exports, styleTags, code } = loadClientModule()
  const codeNoComments = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  assert.doesNotMatch(codeNoComments, /\bsetInterval\b/, 'client.js must not poll with setInterval')
  assert.doesNotMatch(codeNoComments, /\bMutationObserver\b/, 'client.js must not attach MutationObserver')
  assert.doesNotMatch(codeNoComments, /\brequestAnimationFrame\b/, 'client.js must not run rAF loops')

  const cases = [
    configFromPreset('eco'),
    configFromPreset('ultra'),
    configFromPreset('off'),
    normalizeConfig({ textShimmer: 'low-fps', stateDot: 'native', sidebarVibrancy: true }),
    normalizeConfig({ runningWhale: 'native', extraAnimations: true, backdropBlur: false }),
  ]
  for (const cfg of cases) {
    assert.equal(exports.buildPowerSaverCss(cfg), buildPowerSaverCss(cfg))
  }

  let cleanup = null
  let registered = null
  exports.apply({
    slots: {
      inject(_name, fn) { return fn() },
      register(meta, component) {
        registered = { meta, component }
        return () => { registered = null }
      },
    },
    effect(fn) {
      cleanup = fn()
    },
  })

  assert.equal(registered?.meta?.id, 'power-saver')
  assert.ok(styleTags.has('dsh-power-saver-style'), 'style tag must be injected on apply')
  assert.equal(styleTags.get('dsh-power-saver-style').textContent, buildPowerSaverCss(configFromPreset('eco')))

  cleanup?.()
  assert.equal(styleTags.has('dsh-power-saver-style'), false, 'style tag must be removed on cleanup')
  assert.equal(registered, null, 'settings slot must be disposed on cleanup')
})
