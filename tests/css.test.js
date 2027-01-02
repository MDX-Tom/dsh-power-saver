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
      getAnimations: options.getAnimations === undefined ? undefined : () => options.getAnimations(),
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
  if (options.EventSource) sandbox.EventSource = options.EventSource
  if (options.setTimeout) sandbox.setTimeout = options.setTimeout
  if (options.clearTimeout) sandbox.clearTimeout = options.clearTimeout
  if (options.Element) sandbox.Element = options.Element
  if (options.Animation) sandbox.Animation = options.Animation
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
  assert.match(css, /\.rt-live-dot/)
  assert.match(css, /\[aria-busy="true"\]::before/)
  assert.doesNotMatch(css, /\[8\] Freeze all/)
})

test('ultra preset freezes StateDot, flattens macOS vibrancy, and stops extra animations', () => {
  const css = buildPowerSaverCss(configFromPreset('ultra'))
  assert.match(css, /\[data-state="ongoing"\].*will-change:\s*auto !important/s)
  assert.match(css, /html\[data-platform="darwin"\] :has\(> \[data-shell-bottom\]\)/)
  assert.match(css, /--dsh-sidebar-fullscreen-fill:\s*var\(--dsw-specific-sidebar-fill\) !important/)
  assert.match(css, /\.timeline-progress:not\(\[data-segmented\]\)\[data-status="active"\] > span::after/)
  assert.match(css, /\[data-flow="true"\]::after/)
  assert.match(css, /\[aria-busy="true"\]::before/)
  assert.match(css, /\[data-sending\] svg/)
  assert.match(css, /\[data-sending\] \*/)
  assert.match(css, /\.rt-live-dot/)
  assert.match(css, /\[data-home-whale\]/)
  assert.match(css, /:where\(html body \*, html body \*::before, html body \*::after\)/)
  assert.match(css, /animation:\s*none !important/)
  assert.match(css, /transition:\s*none !important/)
  assert.match(css, /--dsw-specific-sidebar-tint:\s*var\(--dsw-specific-sidebar-fill\) !important/)
  assert.match(css, /backdrop-filter:\s*none !important/)
})

test('backdropBlur override also strips hard-coded backdrop filters on all elements', () => {
  const css = buildPowerSaverCss(configFromPreset('eco'))
  assert.match(css, /html body \*::before,\s*html body \*::after \{\s*-webkit-backdrop-filter: none !important;\s*backdrop-filter: none !important;/s)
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
  const busy = { tagName: 'BUTTON', _computed: { animationName: 'none' } }
  const elements = new Map([
    ['[data-chat-running] span[aria-hidden="true"]:has(> svg)', [whale]],
    ['[data-shimmer] > span[aria-hidden="true"][inert]', [decoration]],
    ['[data-session-panel-toggle] span[aria-hidden="true"] > span[data-active]', [glow]],
    ['[data-state="ongoing"][aria-hidden="true"] > span:has(> [data-side="left"]), [data-state="ongoing"][aria-hidden="true"] [data-side="left"] > span, [data-state="ongoing"][aria-hidden="true"] [data-side="right"] > span', [rotor]],
    ['[aria-busy="true"]', [busy]],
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
  assert.equal(result.configured, 6)
  assert.equal(result.verified, 6)
  assert.equal(result.unverified, 0)
  assert.equal(result.pending, 0)
  assert.match(exports.probeSummaryText(result), /已验证 6\/6/)

  decoration._computed.display = 'block'
  const broken = exports.probePowerSaver(configFromPreset('eco'))
  assert.equal(broken.verified, 5)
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
  assert.equal(result.configured, 8)
  assert.equal(result.verified, 0)
  assert.equal(result.pending, 6)
  assert.equal(result.notApplicable, 1)
  assert.equal(result.unverified, 1)
  assert.equal(result.details.runningWhale.status, 'pending-target')
  assert.equal(result.details.sidebarVibrancy.status, 'not-applicable')
  assert.equal(result.details.extraAnimations.status, 'unverified')
  assert.equal(result.details.freezeAllAnimations.status, 'pending-target')
  const summary = exports.probeSummaryText(result)
  assert.match(summary, /等待对应元素出现/)
  assert.match(summary, /不适用于当前平台或视图/)
  assert.match(summary, /未命中/)
})

test('probePowerSaver freeze-all verifies no visible running animations or home canvas', () => {
  const style = map => ({ ...map, getPropertyValue: property => map[property] ?? '' })
  const hiddenTarget = { getClientRects: () => [] }
  const visibleTarget = { getClientRects: () => [{}] }
  const canvas = { tagName: 'CANVAS', _computed: { display: 'none' } }
  const elements = new Map([
    ['[data-home-whale]', [canvas]],
  ])
  let animations = [
    { playState: 'paused', effect: { target: hiddenTarget } },
    { playState: 'finished', effect: { target: visibleTarget } },
  ]
  const { exports } = loadClientModule({
    elements,
    getAnimations: () => animations,
    getComputedStyle: element => style(element?._computed ?? {}),
  })
  const frozen = exports.probePowerSaver(configFromPreset('ultra'))
  assert.equal(frozen.details.freezeAllAnimations.status, 'verified')
  assert.equal(frozen.details.freezeAllAnimations.passed, 1)

  animations = [
    { playState: 'running', effect: { target: hiddenTarget } },
    { playState: 'running', effect: { target: visibleTarget } },
  ]
  const leaked = exports.probePowerSaver(configFromPreset('ultra'))
  assert.equal(leaked.details.freezeAllAnimations.status, 'unverified')
  assert.equal(leaked.details.freezeAllAnimations.passed, 0)

  animations = []
  canvas._computed.display = 'block'
  const canvasLeak = exports.probePowerSaver(configFromPreset('ultra'))
  assert.equal(canvasLeak.details.freezeAllAnimations.status, 'unverified')
})

test('sessionGlow probe rejects hidden running WAAPI beads and accepts paused ones', () => {
  const style = map => ({ ...map, getPropertyValue: property => map[property] ?? '' })
  const glow = { tagName: 'SPAN', _computed: { display: 'none' } }
  const selector = '[data-session-panel-toggle] span[aria-hidden="true"] > span[data-active]'
  const elements = new Map([[selector, [glow]]])
  const target = { closest: query => (query.includes('span[aria-hidden="true"]') ? {} : null) }
  let animations = [{ playState: 'running', effect: { target } }]
  const { exports } = loadClientModule({
    elements,
    getAnimations: () => animations,
    getComputedStyle: element => style(element?._computed ?? {}),
  })
  const config = normalizeConfig({ preset: 'off', sessionGlow: 'off' })
  assert.equal(exports.probePowerSaver(config).details.sessionGlow.status, 'unverified')
  animations = [{ playState: 'paused', effect: { target } }]
  assert.equal(exports.probePowerSaver(config).details.sessionGlow.status, 'verified')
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
  assert.match(text, /已配置 6\/8 项样式规则/)
  assert.match(text, /重新验证当前页面/)
  assert.match(text, /当前页面已验证 0\/6 项优化命中/)
  assert.doesNotMatch(text, /已生效 6\/8/)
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

test('client SSE reconnects with bounded backoff after more than three errors and cleans up', () => {
  class FakeEventSource {
    static instances = []
    constructor(url) {
      this.url = url
      this.listeners = new Map()
      this.closed = false
      FakeEventSource.instances.push(this)
    }

    addEventListener(type, listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, [])
      this.listeners.get(type).push(listener)
    }

    emit(type, event) {
      for (const listener of this.listeners.get(type) ?? []) listener(event)
    }

    close() {
      this.closed = true
    }
  }
  const scheduled = []
  const delays = []
  const { exports } = loadClientModule({
    EventSource: FakeEventSource,
    setTimeout: (fn, delay) => {
      scheduled.push(fn)
      delays.push(delay)
      return scheduled.length
    },
    clearTimeout: () => {},
  })
  let cleanup
  exports.apply({
    slots: { inject: (_name, fn) => fn(), register: () => () => {} },
    get: () => undefined,
    on: () => () => {},
    effect: (fn) => { cleanup = fn() },
  })
  assert.equal(FakeEventSource.instances.length, 1)
  for (let i = 0; i < 4; i += 1) {
    const current = FakeEventSource.instances.at(-1)
    current.emit('error')
    assert.equal(current.closed, true)
    scheduled.shift()()
    assert.equal(FakeEventSource.instances.length, i + 2, 'must keep reconnecting past the old 3-error limit')
  }
  assert.deepEqual(delays.slice(0, 4), [1000, 2000, 4000, 8000])

  FakeEventSource.instances.at(-1).emit('open')
  FakeEventSource.instances.at(-1).emit('error')
  assert.equal(delays.at(-1), 1000, 'a successful open resets the backoff')

  cleanup()
  assert.equal(FakeEventSource.instances.at(-1).closed, true)
  const count = FakeEventSource.instances.length
  scheduled.shift()?.()
  assert.equal(FakeEventSource.instances.length, count, 'a timer firing after cleanup must not reconnect')
})

test('glow guard pauses hidden session-panel WAAPI beads and restores native animate on cleanup', () => {
  class Animation {
    constructor(target) {
      this.effect = { target }
      this.playState = 'idle'
      this.listeners = new Map()
    }

    play() {
      this.playState = 'running'
    }

    pause() {
      this.playState = 'paused'
    }

    addEventListener(type, listener) {
      this.listeners.set(type, listener)
    }

    cancel() {
      this.playState = 'idle'
      this.listeners.get('cancel')?.()
    }
  }
  class Element {}
  Element.prototype.closest = function (selector) {
    return this._glow && selector.includes('span[aria-hidden="true"]') ? {} : null
  }
  Element.prototype.animate = function () {
    const animation = new Animation(this)
    animation.play()
    return animation
  }
  const ordinaryAnimate = Element.prototype.animate
  const { exports } = loadClientModule({ Element, Animation })
  let cleanup
  exports.apply({
    slots: { inject: () => () => {}, register: () => () => {} },
    get: () => undefined,
    on: () => () => {},
    effect: (fn) => { cleanup = fn() },
  })
  const glowElement = new Element()
  glowElement._glow = true
  const ordinaryElement = new Element()
  const glowAnimation = glowElement.animate()
  assert.equal(glowAnimation.playState, 'paused')
  const ordinaryAnimation = ordinaryElement.animate()
  assert.equal(ordinaryAnimation.playState, 'running')
  glowAnimation.play()
  assert.equal(glowAnimation.playState, 'paused', 'controller play() must not resume suppressed glow')

  cleanup()
  assert.equal(Element.prototype.animate, ordinaryAnimate)
  assert.equal(glowElement.animate().playState, 'running')
})
