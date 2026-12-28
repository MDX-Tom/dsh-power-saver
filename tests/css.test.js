import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { configFromPreset, normalizeConfig } from '../lib/config.js'
import { buildPowerSaverCss } from '../lib/css.js'

function loadClientModule(options = {}) {
  const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let loaded = null
  const styleTags = new Map()
  const elements = options.elements ?? new Map()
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
      getComputedStyle: options.getComputedStyle ?? (() => ({ getPropertyValue: () => '' })),
      addEventListener() {},
      removeEventListener() {},
    },
    document: {
      body: options.body === undefined ? { tagName: 'BODY' } : options.body,
      documentElement: {
        getAttribute: name => (name === 'data-platform' ? (options.platform ?? null) : null),
      },
      querySelectorAll: selector => elements.get(selector) ?? [],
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
  assert.match(css, /--dsw-menu-surface-fill:\s*rgb\(250, 251, 252\) !important/)
  assert.match(css, /--dsw-menu-surface-fill:\s*rgb\(42, 43, 48\) !important/)
  assert.doesNotMatch(css, /--dsh-sidebar-fullscreen-fill/)
  assert.doesNotMatch(css, /\.rt-live-dot/)
})

test('ultra preset freezes StateDot, flattens macOS vibrancy, and stops extra animations', () => {
  const css = buildPowerSaverCss(configFromPreset('ultra'))
  assert.match(css, /\[data-state="ongoing"\].*will-change:\s*auto !important/s)
  assert.match(css, /html\[data-platform="darwin"\] :has\(> \[data-shell-bottom\]\)/)
  assert.match(css, /--dsh-sidebar-fullscreen-fill:\s*var\(--dsw-specific-sidebar-fill\) !important/)
  assert.match(css, /\.timeline-progress:not\(\[data-segmented\]\)\[data-status="active"\] > span::after/)
  assert.match(css, /\[data-flow="true"\]::after/)
  assert.match(css, /\[data-sending\] svg/)
  assert.match(css, /\.rt-live-dot/)
})

test('low-fps TextShimmer throttles to 5fps steps(12, end)', () => {
  const css = buildPowerSaverCss(normalizeConfig({ preset: 'off', textShimmer: 'low-fps' }))
  assert.match(css, /animation-duration:\s*2\.4s !important/)
  assert.match(css, /animation-timing-function:\s*steps\(12, end\) !important/)
})

test('probePowerSaver verifies computed effects only when matching DOM elements reflect the applied CSS', () => {
  const style = map => ({ ...map, getPropertyValue: property => map[property] ?? '' })
  const animated = { tagName: 'SPAN', _computed: { display: 'none' } }
  const svg = { tagName: 'SVG', _computed: { display: 'inline' } }
  const whale = { tagName: 'SPAN', children: [animated, svg] }
  const decoration = { tagName: 'SPAN', _computed: { display: 'none' } }
  const glow = { tagName: 'SPAN', _computed: { display: 'none' } }
  const rotor = { tagName: 'SPAN', _computed: { animationTimingFunction: 'steps(12, end)' } }
  const elements = new Map([
    ['[data-chat-running] span[aria-hidden="true"]:has(> svg)', [whale]],
    ['[data-shimmer] > span[aria-hidden="true"][inert]', [decoration]],
    ['[data-session-panel-toggle] span[aria-hidden="true"] > span[data-active]', [glow]],
    ['[data-state="ongoing"][aria-hidden="true"] > span:has(> [data-side="left"]), [data-state="ongoing"][aria-hidden="true"] [data-side="left"] > span, [data-state="ongoing"][aria-hidden="true"] [data-side="right"] > span', [rotor]],
  ])
  const body = {
    tagName: 'BODY',
    _computed: {
      '--dsw-menu-backdrop-filter': 'none',
      '--dsw-mask-blur': 'none',
      '--dsw-menu-surface-fill': 'rgb(250, 251, 252)',
    },
  }
  const { exports } = loadClientModule({
    elements,
    body,
    getComputedStyle: element => style(element._computed ?? {}),
  })
  const result = exports.probePowerSaver(configFromPreset('eco'))
  assert.equal(result.configured, 5)
  assert.equal(result.verified, 5)
  assert.equal(result.unverified, 0)
  assert.equal(result.pending, 0)
  assert.match(exports.probeSummaryText(result), /已验证 5\/5/)

  decoration._computed.display = 'block'
  const broken = exports.probePowerSaver(configFromPreset('eco'))
  assert.equal(broken.verified, 4)
  assert.equal(broken.unverified, 1)
  assert.equal(broken.details.textShimmer.status, 'unverified')
})

test('probePowerSaver reports pending targets, platform non-applicability and mismatches honestly', () => {
  const style = map => ({ ...map, getPropertyValue: property => map[property] ?? '' })
  const flow = { tagName: 'DIV' }
  const sending = { tagName: 'SVG' }
  const elements = new Map([
    ['[data-flow="true"]', [flow]],
    ['[data-sending] svg', [sending]],
  ])
  const { exports } = loadClientModule({
    elements,
    body: null,
    platform: 'linux',
    getComputedStyle: (element, pseudo) => {
      if (element === flow) return style(pseudo === '::after' ? { animationName: 'none' } : {})
      if (element === sending) return style({ animationName: 'spin' })
      return style({})
    },
  })
  const result = exports.probePowerSaver(configFromPreset('ultra'))
  assert.equal(result.configured, 7)
  assert.equal(result.verified, 0)
  assert.equal(result.pending, 5)
  assert.equal(result.notApplicable, 1)
  assert.equal(result.unverified, 1)
  assert.equal(result.details.runningWhale.status, 'pending-target')
  assert.equal(result.details.sidebarVibrancy.status, 'not-applicable')
  assert.equal(result.details.extraAnimations.status, 'unverified')
  const summary = exports.probeSummaryText(result)
  assert.match(summary, /等待对应元素出现/)
  assert.match(summary, /不适用于当前平台或视图/)
  assert.match(summary, /未命中/)
})

test('PowerSaver settings page renders configured/verified wording instead of claiming all rules are effective', () => {
  const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let loaded = null
  const styleTags = new Map()
  const sandbox = {
    window: {
      __ModuleLoader__: { load(entry) { loaded = entry } },
      localStorage: { getItem: () => null, setItem: () => {} },
      getComputedStyle: () => ({ getPropertyValue: () => '' }),
      addEventListener() {},
      removeEventListener() {},
    },
    document: {
      body: { tagName: 'BODY' },
      documentElement: { getAttribute: () => null },
      querySelectorAll: () => [],
      head: { appendChild(el) { styleTags.set(el.id, el) } },
      getElementById: id => styleTags.get(id) ?? null,
      createElement: () => ({ id: '', textContent: '', setAttribute() {}, remove() { styleTags.delete(this.id) } }),
    },
    fetch: async () => ({ ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) }),
    console, Object, JSON, Set, Map, Array, String, Boolean, Promise, Error,
  }
  vm.runInNewContext(code, sandbox)
  const React = {
    useState(init) { return [typeof init === 'function' ? init() : init, () => {}] },
    useEffect(fn) { fn() },
    createElement(type, props, ...children) {
      if (typeof type === 'function') return type(props)
      return { type, props, children }
    },
  }
  const exports = loaded.factory(id => {
    if (id === 'react') return React
    throw new Error(`unexpected require(${id})`)
  })
  const registered = new Map()
  exports.apply({
    slots: {
      inject: (_name, fn) => fn(),
      register(meta, component) {
        const key = meta.id ?? meta.key
        registered.set(key, component)
        return () => registered.delete(key)
      },
    },
    effect() {},
  })
  const page = registered.get('dsh-power-saver#power-saver')
  assert.ok(page)
  const tree = page({ view: 'page' })
  const text = JSON.stringify(tree)
  assert.match(text, /已配置 5\/7 项样式规则/)
  assert.match(text, /重新验证当前页面/)
  assert.match(text, /当前页面已验证 0\/5 项优化命中/)
  assert.doesNotMatch(text, /已生效 5\/7/)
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
  const registered = new Map()
  exports.apply({
    slots: {
      inject(_name, fn) { return fn() },
      register(meta, component) {
        const key = meta.id ?? meta.key
        registered.set(key, { meta, component })
        return () => { registered.delete(key) }
      },
    },
    effect(fn) {
      cleanup = fn()
    },
  })

  assert.equal(registered.get('dsh-power-saver#power-saver')?.meta.name, 'plugins.row.config')
  assert.equal(registered.get('dsh-power-saver#power-saver')?.meta.order, undefined)
  const rowConfig = registered.get('dsh-power-saver#power-saver')
  assert.equal(typeof rowConfig.component({ view: 'summary' }), 'string')
  assert.ok(rowConfig.component({ view: 'page' }))
  assert.ok(registered.has('power-saver-feedback'))
  assert.ok(styleTags.has('dsh-power-saver-style'), 'style tag must be injected on apply')
  assert.equal(styleTags.get('dsh-power-saver-style').textContent, buildPowerSaverCss(configFromPreset('eco')))

  cleanup?.()
  assert.equal(styleTags.has('dsh-power-saver-style'), false, 'style tag must be removed on cleanup')
  assert.equal(registered.size, 0, 'all slots must be disposed on cleanup')
})

test('client.js decorates /power & /eco with popupSelect and renders Hero feedback on blank sessions', async () => {
  const { exports } = loadClientModule()
  const decorations = new Map()
  const slots = new Map()
  const listeners = new Map()
  let cleanup = null

  const ctx = {
    slots: {
      inject(_name, fn) { return fn() },
      register(meta, component) {
        const key = meta.id ?? meta.key
        slots.set(key, { meta, component })
        return () => { slots.delete(key) }
      },
    },
    get(name) {
      if (name === 'commandUi') {
        return {
          decorate(def) {
            decorations.set(def.name, def)
            return () => decorations.delete(def.name)
          },
        }
      }
      if (name === 'sessions') {
        return {
          binding(id) {
            return {
              session: {
                getSnapshot: () => ({ blank: id === 'blank-sess' }),
              },
            }
          },
        }
      }
      return undefined
    },
    on(event, fn) {
      listeners.set(event, fn)
      return () => listeners.delete(event)
    },
    effect(fn) {
      cleanup = fn()
    },
  }

  exports.apply(ctx)

  assert.ok(decorations.has('power'), '/power must be decorated with popupSelect')
  assert.ok(decorations.has('eco'), '/eco must be decorated with popupSelect')
  assert.equal(decorations.get('power').ui.kind, 'popupSelect')
  assert.ok(slots.has('power-saver-feedback'), 'conversation.input.overlay feedback slot must be registered')

  const opts = await decorations.get('power').ui.options({ sessionId: 'blank-sess' })
  assert.ok(opts.some(o => o.id === 'preset:eco' && o.active === true))
  assert.ok(opts.some(o => o.id === 'preset:ultra'))
  assert.ok(opts.some(o => o.id === 'toggle:runningWhale'))

  const Overlay = slots.get('power-saver-feedback').component
  // Active (non-blank) session should NOT duplicate CommandStatusRow in overlay
  listeners.get('command/executed')('active-sess', 'power', { kind: 'success', text: 'active output' })
  assert.equal(Overlay({ sessionId: 'active-sess' }), null)

  // Blank (new conversation) session MUST render feedback card in overlay
  listeners.get('command/executed')('blank-sess', 'power', { kind: 'success', text: 'blank status text' })
  const rendered = Overlay({ sessionId: 'blank-sess' })
  assert.ok(rendered !== null, 'blank session must render Hero feedback overlay')

  cleanup?.()
  assert.equal(decorations.size, 0)
  assert.equal(slots.size, 0)
})
