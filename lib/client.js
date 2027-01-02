/**
 * Browser runtime & Settings → Plugins UI for dsh-power-saver.
 *
 * Design invariants:
 * - Zero `setInterval` polling, zero `MutationObserver`, zero `requestAnimationFrame`.
 * - Synchronous zero-flash style injection from localStorage cache (default: `eco`),
 *   followed by a single HTTP fetch + passive SSE subscription for live `/power` sync,
 *   with bounded exponential reconnect only while disconnected.
 * - All CSS selectors target stable semantic `data-*` attributes and theme tokens,
 *   never hashed CSS Module class names.
 * - Config normalization and CSS generation are an exact generated copy of
 *   `lib/config.js` + `lib/css.js` (see `scripts/sync-client.mjs`).
 * - Changes are applied optimistically and rolled back if the host rejects them.
 */
window.__ModuleLoader__.load({
  id: 'dsh-power-saver',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { useEffect, useState } = React

    const STYLE_ID = 'dsh-power-saver-style'
    const STORAGE_KEY = 'dsh-power-saver:config:v1'
    const CONFIG_ROUTE = '/power-saver/config'
    const PRESET_ROUTE = '/power-saver/preset'
    const EVENTS_ROUTE = '/power-saver/events'

    // @generated core:begin — do not edit; run `npm run sync:client`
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

    const PRESET_NAMES = Object.freeze(['eco', 'ultra', 'off'])

    const WHALE_MODES = Object.freeze(['native', 'static'])
    const SHIMMER_MODES = Object.freeze(['native', 'low-fps', 'off'])
    const GLOW_MODES = Object.freeze(['native', 'off'])
    const STATE_DOT_MODES = Object.freeze(['native', 'low-fps', 'off'])

    /** Built-in presets tuned from Apple Silicon / 120Hz ProMotion profiling. */
    const PRESETS = Object.freeze({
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

    const DEFAULT_PRESET = 'eco'

    const OPTION_KEYS = Object.freeze([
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
    function detectPreset(config) {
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
    function normalizeConfig(raw, base = PRESETS[DEFAULT_PRESET]) {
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
    function configFromPreset(name) {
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
    function mergeConfig(current, patch) {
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
    function countActiveOptimizations(config) {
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
    function nextValueForOption(key, currentValue) {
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

    /**
     * Deterministic, hash-independent CSS generator for DeepSeek Harness (DSH).
     *
     * Targets stable semantic `data-*` attributes and structural DOM relationships
     * rather than hashed CSS Module class names so rules survive DSH rebuilds and
     * minor upgrades without breaking.
     * @module dsh-power-saver/lib/css
     */


    /**
     * Generate the stylesheet text corresponding to a power-saver configuration.
     * Returns an empty string when all options are in native/off state.
     * @param rawConfig - partial or normalized configuration.
     * @returns CSS stylesheet string.
     */
    function buildPowerSaverCss(rawConfig) {
      const config = normalizeConfig(rawConfig)
      const blocks = []

      // 1. RunningWhaleTail: replace 20 FPS 60-frame APNG CSS mask with DSH's built-in static SVG fallback.
      // Eliminates per-50ms Blink paint invalidation, 8x raster-worker tile repaints, and zero-copy IOSurface churn.
      if (config.runningWhale === 'static') {
        blocks.push(
          '/* [1] RunningWhaleTail: disable 20fps APNG mask, show built-in static SVG fallback */\n'
          + '[data-chat-running] span[aria-hidden="true"]:has(> svg) > span:first-child {\n'
          + '  display: none !important;\n'
          + '  mask: none !important;\n'
          + '  -webkit-mask: none !important;\n'
          + '  will-change: auto !important;\n'
          + '}\n'
          + '[data-chat-running] span[aria-hidden="true"]:has(> svg) > svg {\n'
          + '  display: initial !important;\n'
          + '}',
        )
      }

      // 2. TextShimmer: disable or throttle 32 FPS dual-DOM mask-image sweep render passes.
      if (config.textShimmer === 'off') {
        blocks.push(
          '/* [2] TextShimmer: disable 32fps mask-image overlay */\n'
          + '[data-shimmer] > span[aria-hidden="true"][inert] {\n'
          + '  display: none !important;\n'
          + '}\n'
          + '[data-shimmer] > span[aria-hidden="true"][inert] * {\n'
          + '  animation: none !important;\n'
          + '}',
        )
      } else if (config.textShimmer === 'low-fps') {
        blocks.push(
          '/* [2] TextShimmer: throttle 32fps sweep down to 5fps */\n'
          + '[data-shimmer] > span[aria-hidden="true"][inert] > span,\n'
          + '[data-shimmer] > span[aria-hidden="true"][inert] > span > span {\n'
          + '  animation-duration: 2.4s !important;\n'
          + '  animation-timing-function: steps(12, end) !important;\n'
          + '}',
        )
      }

      // 3. SessionPanelToggle: hide the masked ring track running multi-bead 120Hz Web Animations.
      if (config.sessionGlow === 'off') {
        blocks.push(
          '/* [3] SessionPanelToggle: disable 120Hz multi-bead mask-exclude border glow */\n'
          + '[data-session-panel-toggle] span[aria-hidden="true"] > span[data-active] {\n'
          + '  display: none !important;\n'
          + '  mask: none !important;\n'
          + '  -webkit-mask: none !important;\n'
          + '  animation: none !important;\n'
          + '}',
        )
      }

      // 4. StateDot (OngoingLoader): throttle 3x 120Hz spinner layers to 8 FPS, or freeze completely.
      if (config.stateDot === 'off') {
        blocks.push(
          '/* [4] StateDot: freeze ongoing spinner and release promoted transform layers */\n'
          + '[data-state="ongoing"][aria-hidden="true"] > span:has(> [data-side="left"]),\n'
          + '[data-state="ongoing"][aria-hidden="true"] [data-side="left"] > span,\n'
          + '[data-state="ongoing"][aria-hidden="true"] [data-side="right"] > span {\n'
          + '  animation: none !important;\n'
          + '  will-change: auto !important;\n'
          + '}',
        )
      } else if (config.stateDot === 'low-fps') {
        blocks.push(
          '/* [4] StateDot: throttle 120Hz spinner to 8fps while preserving phase period */\n'
          + '[data-state="ongoing"][aria-hidden="true"] > span:has(> [data-side="left"]),\n'
          + '[data-state="ongoing"][aria-hidden="true"] [data-side="left"] > span,\n'
          + '[data-state="ongoing"][aria-hidden="true"] [data-side="right"] > span {\n'
          + '  animation-timing-function: steps(12, end) !important;\n'
          + '}',
        )
      }

      // 5. Backdrop Blur: override DSH's shared blur(40px) saturate(150%) theme tokens
      // and raise menu surface opacity so menus remain solid & legible without backdrop blur.
      if (config.backdropBlur) {
        blocks.push(
          '/* [5] Backdrop blur: disable 40px GPU Gaussian blur and make menu surfaces opaque */\n'
          + ':root,\n'
          + 'html body {\n'
          + '  --dsw-menu-backdrop-filter: none !important;\n'
          + '  --dsw-mask-blur: none !important;\n'
          + '  --dsw-menu-surface-fill: rgb(250, 251, 252) !important;\n'
          + '  --dsw-specific-menu: rgb(250, 251, 252) !important;\n'
          + '  --dsw-alias-menu-group-header-fill: rgb(250, 251, 252) !important;\n'
          + '}\n'
          + 'html body[data-ds-dark-theme] {\n'
          + '  --dsw-menu-surface-fill: rgb(42, 43, 48) !important;\n'
          + '  --dsw-specific-menu: rgb(42, 43, 48) !important;\n'
          + '  --dsw-alias-menu-group-header-fill: rgb(42, 43, 48) !important;\n'
          + '}\n'
          + '/* Also cover hard-coded blurs in newer DSH chrome and third-party panels. */\n'
          + 'html body *,\n'
          + 'html body *::before,\n'
          + 'html body *::after {\n'
          + '  -webkit-backdrop-filter: none !important;\n'
          + '  backdrop-filter: none !important;\n'
          + '}',
        )
      }

      // 6. macOS Sidebar Vibrancy: fill transparent window/sidebar backing with opaque theme surface.
      if (config.sidebarVibrancy) {
        blocks.push(
          '/* [6] macOS vibrancy: flatten translucent window/sidebar surface to opaque theme fill */\n'
          + 'html[data-platform="darwin"],\n'
          + 'html[data-platform="darwin"] body {\n'
          + '  background: var(--dsw-alias-bg-base) !important;\n'
          + '}\n'
          + 'html[data-platform="darwin"] body {\n'
          + '  --dsw-specific-sidebar-tint: var(--dsw-specific-sidebar-fill) !important;\n'
          + '  --dsw-specific-sidebar-wash-top: transparent !important;\n'
          + '  --dsw-specific-sidebar-wash-top-clear: transparent !important;\n'
          + '  --dsw-specific-sidebar-wash-bottom: transparent !important;\n'
          + '  --dsw-specific-sidebar-wash-bottom-clear: transparent !important;\n'
          + '  --dsw-specific-sidebar-glass-fill: var(--dsw-specific-sidebar-fill) !important;\n'
          + '  --dsw-specific-sidebar-glass-collapsed-fill: var(--dsw-specific-sidebar-fill) !important;\n'
          + '}\n'
          + 'html[data-platform="darwin"] :has(> [data-shell-bottom]) {\n'
          + '  background: var(--dsw-alias-bg-base) !important;\n'
          + '}\n'
          + 'html[data-platform="darwin"] :has(> [data-shell-bottom]):not([data-sidebar-drawer]) > div:first-of-type {\n'
          + '  --dsh-sidebar-fullscreen-fill: var(--dsw-specific-sidebar-fill) !important;\n'
          + '  background: var(--dsw-specific-sidebar-fill) !important;\n'
          + '  transition: none !important;\n'
          + '}\n'
          + 'html[data-platform="darwin"] [data-shell-bottom] {\n'
          + '  background: var(--dsw-alias-bg-base) !important;\n'
          + '}',
        )
      }

      // 7. Extra secondary infinite animations (progress flow, sending spinner, third-party box-shadow pulses).
      if (config.extraAnimations) {
        blocks.push(
          '/* [7] Extra animations: disable DSH 0.4 timeline progress flow, sending spinner and\n'
          + '   historical/third-party hooks (best effort) */\n'
          + '.timeline-progress:not([data-segmented])[data-status="active"] > span::after,\n'
          + '[data-status="active"]::after,\n'
          + '[data-flow="true"]::after,\n'
          + '[aria-busy="true"]::before,\n'
          + '[data-sending],\n'
          + '[data-sending] svg,\n'
          + '[data-sending] *,\n'
          + '.rt-live-dot,\n'
          + '.dshp-skel {\n'
          + '  animation: none !important;\n'
          + '}\n'
          + '/* DSH 0.4 home frame decoration starts a canvas rAF loop on click. */\n'
          + '[data-home-whale] {\n'
          + '  display: none !important;\n'
          + '}',
        )
      }

      // 8. Catch-all freeze for Ultra (and any custom config opting in).
      // DSH 0.4 added new foreground-only loops (turn rail busy mark, hero fish,
      // connection dots, input pending dot) and more may arrive in later builds.
      // Low-specificity :where rules stop every CSS animation/transition;
      // explicit overrides such as the busy-marker opacity below still apply.
      if (config.freezeAllAnimations) {
        blocks.push(
          '/* [8] Freeze all: catch-all for current/future CSS motion and 0.4 home canvas */\n'
          + '[data-home-whale] {\n'
          + '  display: none !important;\n'
          + '}\n'
          + ':where(html body *, html body *::before, html body *::after) {\n'
          + '  animation: none !important;\n'
          + '  transition: none !important;\n'
          + '  scroll-behavior: auto !important;\n'
          + '}\n'
          + '/* Keep a busy marker visible after its pulse animation is removed. */\n'
          + '[aria-busy="true"]::before {\n'
          + '  opacity: 1 !important;\n'
          + '}',
        )
      }

      return blocks.join('\n\n')
    }
    // @generated core:end

    /**
     * Probe the live page's DOM and computed styles for each enabled option.
     *
     * Configuration/SSE delivery cannot prove that a CSS rule matched anything
     * on the current page. This probe reports three separate layers:
     * - configured: the option is enabled in the saved config;
     * - verified: at least one matching element exists and its computed style
     *   reflects the optimization;
     * - pending-target / unverified / not-applicable: no matching element is
     *   mounted right now, an element exists but its computed style does not
     *   match, or the optimization does not apply to this platform/view.
     */
    function probePowerSaver(rawConfig, view) {
      const config = normalizeConfig(rawConfig)
      const doc = typeof document !== 'undefined' ? document : undefined
      const win = view ?? (typeof window !== 'undefined' ? window : undefined)
      const details = {}

      const query = (selector) => {
        if (!doc || typeof doc.querySelectorAll !== 'function') return []
        try {
          return Array.from(doc.querySelectorAll(selector))
        } catch {
          return []
        }
      }
      const computed = (element, property, pseudo) => {
        if (!element || !win || typeof win.getComputedStyle !== 'function') return ''
        let style
        try {
          style = win.getComputedStyle(element, pseudo ?? null)
        } catch {
          return ''
        }
        try {
          if (property.startsWith('--')) return String(style.getPropertyValue(property) ?? '')
          return String(style[property] ?? '')
        } catch {
          return ''
        }
      }
      const evaluate = (selector, predicate, pseudo) => {
        const elements = query(selector)
        if (elements.length === 0) return { configured: true, status: 'pending-target', hits: 0, passed: 0 }
        let passed = 0
        for (const element of elements) {
          if (predicate(element, pseudo)) passed += 1
        }
        return {
          configured: true,
          status: passed === elements.length ? 'verified' : 'unverified',
          hits: elements.length,
          passed,
        }
      }
      const native = { configured: false, status: 'native', hits: 0, passed: 0 }

      const probe = (key) => {
        if (key === 'runningWhale') {
          if (config.runningWhale !== 'static') return native
          return evaluate('[data-chat-running] span[aria-hidden="true"]:has(> svg)', (element) => {
            const children = Array.from(element.children ?? [])
            const animated = children.find(child => String(child.tagName ?? '').toLowerCase() === 'span')
            const svg = children.find(child => String(child.tagName ?? '').toLowerCase() === 'svg')
            return Boolean(animated && svg)
              && computed(animated, 'display') === 'none'
              && computed(svg, 'display') !== 'none'
          })
        }
        if (key === 'textShimmer') {
          if (config.textShimmer === 'native') return native
          if (config.textShimmer === 'off') {
            return evaluate('[data-shimmer] > span[aria-hidden="true"][inert]', element =>
              computed(element, 'display') === 'none')
          }
          return evaluate(
            '[data-shimmer] > span[aria-hidden="true"][inert] > span, '
            + '[data-shimmer] > span[aria-hidden="true"][inert] > span > span',
            (element) => {
              const duration = computed(element, 'animationDuration')
              const timing = computed(element, 'animationTimingFunction').replace(/\s+/g, '')
              return duration.includes('2.4s') && timing.includes('steps(12')
            },
          )
        }
        if (key === 'sessionGlow') {
          if (config.sessionGlow !== 'off') return native
          const result = evaluate(
            '[data-session-panel-toggle] span[aria-hidden="true"] > span[data-active]',
            element => computed(element, 'display') === 'none',
          )
          if (result.status !== 'verified' || typeof doc?.getAnimations !== 'function') return result
          let running = 0
          try {
            for (const animation of doc.getAnimations()) {
              const state = animation?.playState
              if (state !== 'running' && state !== 'pending') continue
              const target = animation?.effect?.target
              const glowTarget = target?.closest?.('[data-session-panel-toggle] span[aria-hidden="true"]')
              if (glowTarget != null) running += 1
            }
          } catch {}
          return {
            ...result,
            status: running === 0 ? 'verified' : 'unverified',
            hits: result.hits + running,
            passed: result.passed,
          }
        }
        if (key === 'stateDot') {
          if (config.stateDot === 'native') return native
          const selector = '[data-state="ongoing"][aria-hidden="true"] > span:has(> [data-side="left"]), '
            + '[data-state="ongoing"][aria-hidden="true"] [data-side="left"] > span, '
            + '[data-state="ongoing"][aria-hidden="true"] [data-side="right"] > span'
          if (config.stateDot === 'off') {
            return evaluate(selector, element => computed(element, 'animationName') === 'none')
          }
          return evaluate(selector, (element) => {
            const timing = computed(element, 'animationTimingFunction').replace(/\s+/g, '')
            return timing.includes('steps(12')
          })
        }
        if (key === 'backdropBlur') {
          if (!config.backdropBlur) return native
          if (!doc?.body || !win || typeof win.getComputedStyle !== 'function') {
            return { configured: true, status: 'pending-target', hits: 0, passed: 0 }
          }
          const filter = computed(doc.body, '--dsw-menu-backdrop-filter').trim()
          const mask = computed(doc.body, '--dsw-mask-blur').trim()
          const fill = computed(doc.body, '--dsw-menu-surface-fill').trim()
          const opaque = fill !== '' && !fill.includes('rgba(') && fill !== 'transparent'
          let unblurred = true
          for (const element of query('*')) {
            const value = computed(element, 'backdropFilter') || computed(element, 'webkitBackdropFilter')
            if (value !== '' && value !== 'none') {
              unblurred = false
              break
            }
          }
          const passed = filter === 'none' && mask === 'none' && opaque && unblurred
          return {
            configured: true,
            status: passed ? 'verified' : 'unverified',
            hits: 1,
            passed: passed ? 1 : 0,
          }
        }
        if (key === 'sidebarVibrancy') {
          if (!config.sidebarVibrancy) return native
          const platform = doc?.documentElement?.getAttribute?.('data-platform')
          if (platform !== 'darwin') {
            return { configured: true, status: 'not-applicable', hits: 0, passed: 0 }
          }
          const bottom = query('[data-shell-bottom]')[0]
          const frame = bottom?.parentElement
          if (!frame || frame.hasAttribute?.('data-sidebar-drawer')) {
            return { configured: true, status: 'pending-target', hits: 0, passed: 0 }
          }
          const sidebar = Array.from(frame.children ?? [])
            .find(child => String(child.tagName ?? '').toLowerCase() === 'div')
          if (!sidebar) return { configured: true, status: 'pending-target', hits: 0, passed: 0 }
          const backgroundImage = computed(sidebar, 'backgroundImage')
          const backgroundColor = computed(sidebar, 'backgroundColor')
          const frameColor = computed(frame, 'backgroundColor')
          const opaqueFrame = frameColor !== ''
            && frameColor !== 'transparent'
            && frameColor !== 'rgba(0, 0, 0, 0)'
          const passed = opaqueFrame && backgroundImage === 'none'
            && backgroundColor !== ''
            && backgroundColor !== 'transparent'
            && backgroundColor !== 'rgba(0, 0, 0, 0)'
          return { configured: true, status: passed ? 'verified' : 'unverified', hits: 1, passed: passed ? 1 : 0 }
        }
        if (key === 'extraAnimations') {
          if (!config.extraAnimations) return native
          const specs = [
            { selector: '.timeline-progress:not([data-segmented])[data-status="active"] > span', pseudo: '::after' },
            { selector: '[data-status="active"]', pseudo: '::after' },
            { selector: '[data-flow="true"]', pseudo: '::after' },
            { selector: '[aria-busy="true"]', pseudo: '::before' },
            { selector: '[data-sending] svg', pseudo: null },
            { selector: '.rt-live-dot', pseudo: null },
            { selector: '.dshp-skel', pseudo: null },
          ]
          let hits = 0
          let passed = 0
          for (const spec of specs) {
            for (const element of query(spec.selector)) {
              hits += 1
              if (computed(element, 'animationName', spec.pseudo) === 'none') passed += 1
            }
          }
          if (hits === 0) return { configured: true, status: 'pending-target', hits: 0, passed: 0 }
          return {
            configured: true,
            status: passed === hits ? 'verified' : 'unverified',
            hits,
            passed,
          }
        }
        if (key === 'freezeAllAnimations') {
          if (!config.freezeAllAnimations) return native
          if (!doc || typeof doc.getAnimations !== 'function') {
            return { configured: true, status: 'pending-target', hits: 0, passed: 0 }
          }
          let activeAnimations = 0
          let animations = []
          try {
            animations = doc.getAnimations()
          } catch {}
          for (const animation of animations ?? []) {
            const state = animation?.playState
            if (state !== 'running' && state !== 'pending') continue
            activeAnimations += 1
          }
          let visibleCanvas = 0
          for (const canvas of query('[data-home-whale]')) {
            if (computed(canvas, 'display') !== 'none') visibleCanvas += 1
          }
          const failures = activeAnimations + visibleCanvas
          return {
            configured: true,
            status: failures === 0 ? 'verified' : 'unverified',
            hits: Math.max(1, failures),
            passed: failures === 0 ? 1 : 0,
          }
        }
        return native
      }

      let configured = 0
      let verified = 0
      let pending = 0
      let unverified = 0
      let notApplicable = 0
      for (const key of OPTION_KEYS) {
        const result = probe(key)
        details[key] = result
        if (!result.configured) continue
        configured += 1
        if (result.status === 'verified') verified += 1
        else if (result.status === 'pending-target') pending += 1
        else if (result.status === 'not-applicable') notApplicable += 1
        else unverified += 1
      }
      return { configured, verified, pending, unverified, notApplicable, details }
    }

    function probeSummaryText(state) {
      if (!state) return '尚未验证当前页面；点击“重新验证”检查实际渲染效果。'
      if (state.configured === 0) return '当前为原生渲染，没有启用优化规则。'
      const parts = [`当前页面已验证 ${state.verified}/${state.configured} 项优化命中`]
      if (state.pending > 0) parts.push(`${state.pending} 项等待对应元素出现`)
      if (state.unverified > 0) parts.push(`${state.unverified} 项未命中`)
      if (state.notApplicable > 0) parts.push(`${state.notApplicable} 项不适用于当前平台或视图`)
      return parts.join('；')
    }

    function probeStatusLabel(result) {
      if (!result || result.configured !== true) return ''
      if (result.status === 'verified') return '已验证'
      if (result.status === 'pending-target') return '待对应元素出现'
      if (result.status === 'unverified') return '未命中'
      if (result.status === 'not-applicable') return '不适用'
      return ''
    }

    function readCachedConfig() {
      try {
        const raw = window.localStorage?.getItem(STORAGE_KEY)
        if (raw) return normalizeConfig(JSON.parse(raw))
      } catch {}
      return normalizeConfig(PRESETS.eco)
    }

    function writeCachedConfig(config) {
      try {
        window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(config))
      } catch {}
    }

    let currentConfig = readCachedConfig()
    let configVersion = 0
    let mutationSeq = 0
    const subscribers = new Set()

    function applyStyleToDom(config) {
      if (typeof document === 'undefined' || !document.head) return
      const cssText = buildPowerSaverCss(config)
      let tag = document.getElementById(STYLE_ID)
      if (!cssText) {
        if (tag) tag.remove()
        return
      }
      if (!tag) {
        tag = document.createElement('style')
        tag.id = STYLE_ID
        tag.setAttribute('data-dsh-power-saver', '1')
        document.head.appendChild(tag)
      }
      if (tag.textContent !== cssText) {
        tag.textContent = cssText
      }
    }

    function removeStyleFromDom() {
      if (typeof document === 'undefined') return
      const tag = document.getElementById(STYLE_ID)
      if (tag) tag.remove()
    }

    function setLocalConfig(nextRaw) {
      const next = normalizeConfig(nextRaw)
      currentConfig = next
      configVersion += 1
      writeCachedConfig(next)
      applyStyleToDom(next)
      for (const listener of subscribers) {
        try {
          listener(next)
        } catch {}
      }
      return next
    }

    let glowGuard = null
    const suppressedGlowAnimations = new Set()

    function isGlowTarget(target) {
      if (!target || typeof target.closest !== 'function') return false
      try {
        return target.closest('[data-session-panel-toggle] span[aria-hidden="true"]') !== null
      } catch {
        return false
      }
    }

    function trackSuppressedGlowAnimation(animation) {
      if (suppressedGlowAnimations.has(animation)) return
      suppressedGlowAnimations.add(animation)
      try {
        animation.addEventListener?.('cancel', () => {
          suppressedGlowAnimations.delete(animation)
        }, { once: true })
      } catch {}
    }

    function pauseGlowAnimation(animation) {
      if (!glowGuard) return
      try {
        glowGuard.nativePause.call(animation)
      } catch {}
      trackSuppressedGlowAnimation(animation)
    }

    /**
     * DSH 0.4's SessionPanelToggle glow controller creates infinite Web
     * Animations on bead spans even while the CSS-hidden track is display:none.
     * Those WAAPI entries remain "running" in document.getAnimations(). Guard
     * only animations created for that hidden track while sessionGlow is off;
     * every other Element.animate/Animation.play call passes straight through.
     */
    function installGlowGuard() {
      if (glowGuard || typeof Element !== 'function' || typeof Animation !== 'function') return
      const elementProto = Element.prototype
      const animationProto = Animation.prototype
      const nativeAnimate = elementProto.animate
      const nativePlay = animationProto.play
      const nativePause = animationProto.pause
      if (typeof nativeAnimate !== 'function'
        || typeof nativePlay !== 'function'
        || typeof nativePause !== 'function') return
      const guardedPlay = function (...args) {
        let target
        try {
          target = this.effect?.target
        } catch {}
        if (glowGuard && currentConfig.sessionGlow === 'off' && isGlowTarget(target)) {
          pauseGlowAnimation(this)
          return
        }
        return nativePlay.apply(this, args)
      }
      const guardedAnimate = function (...args) {
        const animation = nativeAnimate.apply(this, args)
        if (glowGuard && currentConfig.sessionGlow === 'off' && isGlowTarget(this)) {
          pauseGlowAnimation(animation)
        }
        return animation
      }
      glowGuard = {
        elementProto,
        animationProto,
        nativeAnimate,
        nativePlay,
        nativePause,
        guardedAnimate,
        guardedPlay,
      }
      elementProto.animate = guardedAnimate
      animationProto.play = guardedPlay
    }

    function resumeSuppressedGlow() {
      const guard = glowGuard
      if (!guard) return
      for (const animation of Array.from(suppressedGlowAnimations)) {
        suppressedGlowAnimations.delete(animation)
        try {
          if (animation.playState !== 'running') guard.nativePlay.call(animation)
        } catch {}
      }
    }

    function syncGlowMotionPolicy() {
      if (!glowGuard) return
      if (currentConfig.sessionGlow !== 'off') {
        resumeSuppressedGlow()
        return
      }
      let animations = []
      try {
        animations = typeof document?.getAnimations === 'function' ? document.getAnimations() : []
      } catch {}
      for (const animation of animations) {
        let target
        try {
          target = animation?.effect?.target
        } catch {}
        if (animation?.constructor?.name === 'Animation' && isGlowTarget(target)) {
          pauseGlowAnimation(animation)
        }
      }
    }

    function uninstallGlowGuard() {
      if (!glowGuard) return
      const guard = glowGuard
      resumeSuppressedGlow()
      try {
        if (guard.elementProto.animate === guard.guardedAnimate) {
          guard.elementProto.animate = guard.nativeAnimate
        }
        if (guard.animationProto.play === guard.guardedPlay) {
          guard.animationProto.play = guard.nativePlay
        }
      } catch {}
      glowGuard = null
    }

    async function fetchHostConfig() {
      const requestVersion = configVersion
      const response = await fetch(CONFIG_ROUTE, { headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
      const payload = await response.json()
      // A save or SSE update landed while this GET was in flight: its older
      // snapshot must never overwrite the newer local state.
      if (payload?.config && configVersion === requestVersion) setLocalConfig(payload.config)
      return payload
    }

    /**
     * Apply a change optimistically, then confirm it with the host. A failed
     * request rolls the style layer and the local cache back to the previous
     * configuration and re-reads the host's state, so the UI never keeps
     * showing a change the host did not persist.
     */
    async function commitToHost(optimisticRaw, route, body) {
      const mutation = ++mutationSeq
      const previous = currentConfig
      const optimistic = setLocalConfig(optimisticRaw)
      const optimisticVersion = configVersion
      try {
        const response = await fetch(route, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(body),
        })
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(payload?.error ?? `${response.status} ${response.statusText}`)
        if (payload?.config) {
          if (mutationSeq === mutation && configVersion === optimisticVersion) {
            return setLocalConfig(payload.config)
          }
          // A newer local/SSE change won; keep it instead of applying this
          // response's older snapshot.
          return currentConfig
        }
        return optimistic
      } catch (error) {
        if (mutationSeq === mutation && configVersion === optimisticVersion) {
          setLocalConfig(previous)
          void fetchHostConfig().catch(() => {})
        }
        throw error
      }
    }

    async function saveHostConfig(patch) {
      return await commitToHost({ ...currentConfig, ...patch }, CONFIG_ROUTE, patch)
    }

    async function saveHostPreset(preset) {
      return await commitToHost({ ...PRESETS[preset], preset }, PRESET_ROUTE, { preset })
    }

    const TEXT = {
      tab: '前台节能降耗',
      title: '前台节能降耗 (Power Saver)',
      intro: '针对 DeepSeek Harness 前台运行任务时的 GPU / 光栅化 / WindowServer 高耗电问题，精准抑制或降频运行态动画与高半径毛玻璃，无需改动 macOS 系统全局辅助功能设置，也不引入任何后台轮询。',
      presetSection: '一键档位',
      optionsSection: '分项精细控制',
      statusSummary: (count, total, preset) => `当前档位：${preset} · 已配置 ${count}/${total} 项样式规则（配置已保存，无需重启）`,
      presets: [
        {
          id: 'eco',
          title: '节能平衡 (Eco)',
          desc: '推荐：关 APNG 鲸鱼尾、关扫光、关 120Hz 跑马灯/隐藏 WAAPI、关 40px 模糊与 0.4 新增次要脉冲，加载圈降频 8fps，保留侧栏毛玻璃。',
        },
        {
          id: 'ultra',
          title: '极致续航 (Ultra)',
          desc: '全部运行态动画静止 + 全量 CSS 动画/过渡冻结 + 压平 macOS 侧栏与浮层模糊，并停用 0.4 首页鲸鱼 Canvas。',
        },
        {
          id: 'off',
          title: '原生默认 (Off)',
          desc: '完全撤回样式覆盖，恢复 DSH 原生渲染，方便实时对比活动监视器功耗。',
        },
      ],
      items: [
        {
          key: 'runningWhale',
          title: '运行中鲸鱼尾 APNG 遮罩',
          desc: '原生每 50ms（20fps）刷新一次 APNG CSS mask，持续唤醒 8 个光栅化线程并重建零拷贝 IOSurface。切回原生静态 SVG 可消除主线程重绘。',
          choices: [
            { value: 'static', label: '静态 SVG' },
            { value: 'native', label: '原生 20fps' },
          ],
        },
        {
          key: 'textShimmer',
          title: '运行态扫光文字 (TextShimmer)',
          desc: '原生用双份 DOM + linear-gradient mask 以 32fps 扫光，迫使 GPU 每秒做 32 次离屏遮罩合成。',
          choices: [
            { value: 'off', label: '关闭' },
            { value: 'low-fps', label: '5fps 低帧' },
            { value: 'native', label: '原生 32fps' },
          ],
        },
        {
          key: 'sessionGlow',
          title: '会话面板边框跑马灯',
          desc: '任务运行期间在 1px mask-exclude 环内用多颗径向渐变圆珠按 120Hz 绕圈，持续占用 Compositor 与 Metal。',
          choices: [
            { value: 'off', label: '关闭' },
            { value: 'native', label: '原生 120Hz' },
          ],
        },
        {
          key: 'stateDot',
          title: '运行加载圈 (StateDot)',
          desc: '每个运行中的侧栏会话与工具行含 3 层 120Hz 旋转动画。降频至 8fps 可保留动态反馈同时把帧率压低 15 倍。',
          choices: [
            { value: 'off', label: '全静态' },
            { value: 'low-fps', label: '8fps 降频' },
            { value: 'native', label: '原生 120Hz' },
          ],
        },
        {
          key: 'backdropBlur',
          title: '关闭 40px 浮层实时高斯模糊',
          desc: '将 --dsw-menu-backdrop-filter 置为 none，避免 TodoPanel / GoalBar / QueueDock 叠在流式对话上方时反复重算 40px 模糊。',
          boolean: true,
        },
        {
          key: 'sidebarVibrancy',
          title: '压平 macOS 侧栏透明毛玻璃',
          desc: '用当前主题不透明背景替代透明窗口层，降低 WindowServer 与 NSVisualEffectView 联带合成开销（视觉等同系统降低透明度）。',
          boolean: true,
        },
        {
          key: 'extraAnimations',
          title: '关闭次要进度流与插件脉冲动画',
          desc: '同步停用时间线进度流、0.4 轮次轨道忙碌脉冲（aria-busy）、发送中旋转、首页鲸鱼 Canvas 以及第三方插件中触发主线程重绘的无限脉冲；Eco 与 Ultra 默认开启。',
          boolean: true,
        },
        {
          key: 'freezeAllAnimations',
          title: '冻结其余全部动画与过渡（总开关）',
          desc: '兜底停用任何尚未列出的 CSS 动画与过渡，并隐藏 DSH 0.4 首页点击鲸鱼 Canvas，防止后续版本新增运行态动效再次唤醒 GPU；手动与其他低帧选项组合时以本开关为准。',
          boolean: true,
        },
      ],
      presetNames: {
        eco: '节能平衡 (eco)',
        ultra: '极致续航 (ultra)',
        off: '原生默认 (off)',
        custom: '自定义 (custom)',
      },
      saved: '配置已保存并应用到样式层。',
      verifyButton: '重新验证当前页面',
      failed: msg => `保存失败：${msg}`,
      slashTip: '提示：在任意对话框输入 /power eco、/power ultra、/power off 或 /power status 也可随时切换。',
    }

    const styles = {
      root: { padding: '4px 0 28px', color: 'var(--dsw-alias-label-primary)', fontSize: 13, lineHeight: 1.6 },
      title: { margin: '0 0 6px', fontSize: 14, fontWeight: 600 },
      intro: { margin: '0 0 14px', color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      banner: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        margin: '0 0 16px',
        padding: '8px 12px',
        background: 'var(--dsw-alias-bg-layer-2)',
        borderRadius: 8,
        fontSize: 12,
        color: 'var(--dsw-alias-label-secondary)',
      },
      sectionTitle: { margin: '14px 0 8px', fontSize: 12, fontWeight: 600, color: 'var(--dsw-alias-label-secondary)' },
      presetGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
        gap: 8,
        marginBottom: 14,
      },
      presetCard: {
        textAlign: 'left',
        font: 'inherit',
        cursor: 'pointer',
        padding: '10px 12px',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-label-primary)',
      },
      presetCardActive: {
        borderColor: 'var(--dsw-alias-brand-primary, #4c6ef5)',
        background: 'var(--dsw-alias-bg-layer-3)',
      },
      presetName: { fontWeight: 600, fontSize: 13, marginBottom: 4 },
      presetDesc: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.45 },
      row: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
        padding: '10px 0',
        borderTop: '0.5px solid var(--dsw-alias-border-l2)',
      },
      rowMain: { minWidth: 0, flex: 1 },
      rowTitle: { fontWeight: 500, fontSize: 13 },
      rowDesc: { fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', marginTop: 2, lineHeight: 1.45 },
      segGroup: {
        display: 'inline-flex',
        flex: 'none',
        gap: 4,
        padding: 2,
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '0.5px solid var(--dsw-alias-border-l2)',
      },
      segBtn: {
        font: 'inherit',
        fontSize: 11.5,
        cursor: 'pointer',
        padding: '4px 9px',
        borderRadius: 6,
        border: 'none',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
      },
      segBtnActive: {
        background: 'var(--dsw-alias-bg-layer-3)',
        color: 'var(--dsw-alias-label-primary)',
        fontWeight: 500,
      },
      toggleBtn: {
        flex: 'none',
        font: 'inherit',
        fontSize: 12,
        cursor: 'pointer',
        padding: '5px 12px',
        borderRadius: 8,
        border: '0.5px solid var(--dsw-alias-border-l4)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-secondary)',
      },
      toggleBtnOn: {
        background: 'var(--dsw-alias-bg-layer-3)',
        color: 'var(--dsw-alias-label-primary)',
        borderColor: 'var(--dsw-alias-brand-primary, #4c6ef5)',
        fontWeight: 500,
      },
      notice: { color: 'var(--dsw-alias-state-success-primary, #10b981)', fontSize: 12, margin: '8px 0 0' },
      error: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12, margin: '8px 0 0' },
      tip: { marginTop: 14, fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' },
    }

    function PowerSaverSettings() {
      const [config, setConfig] = useState(currentConfig)
      const [probeState, setProbeState] = useState(() => probePowerSaver(currentConfig))
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState(undefined)
      const [error, setError] = useState(undefined)

      useEffect(() => {
        const onUpdate = (next) => {
          setConfig(next)
          setProbeState(probePowerSaver(next))
        }
        const onFocus = () => setProbeState(probePowerSaver(currentConfig))
        subscribers.add(onUpdate)
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('focus', onFocus)
        }
        fetchHostConfig().catch(() => {})
        return () => {
          subscribers.delete(onUpdate)
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('focus', onFocus)
          }
        }
      }, [])

      const applyPreset = async (presetId) => {
        setBusy(true)
        setNotice(undefined)
        setError(undefined)
        try {
          await saveHostPreset(presetId)
          setNotice(TEXT.saved)
        } catch (cause) {
          setNotice(undefined)
          setError(cause?.message ?? String(cause))
        } finally {
          setBusy(false)
        }
      }

      const applyOption = async (key, value) => {
        setBusy(true)
        setNotice(undefined)
        setError(undefined)
        try {
          await saveHostConfig({ [key]: value })
          setNotice(TEXT.saved)
        } catch (cause) {
          setNotice(undefined)
          setError(cause?.message ?? String(cause))
        } finally {
          setBusy(false)
        }
      }

      const activeCount = countActiveOptimizations(config)

      return React.createElement(
        'div',
        { style: styles.root },
        React.createElement('h3', { style: styles.title }, TEXT.title),
        React.createElement('p', { style: styles.intro }, TEXT.intro),
        React.createElement(
          'div',
          { style: styles.banner },
          React.createElement(
            'span',
            null,
            TEXT.statusSummary(activeCount, OPTION_KEYS.length, TEXT.presetNames[config.preset] ?? config.preset),
          ),
        ),
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 12px' } },
          React.createElement(
            'span',
            { style: { flex: 1, fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' } },
            probeSummaryText(probeState),
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              style: { ...styles.toggleBtn, padding: '4px 10px' },
              onClick: () => setProbeState(probePowerSaver(currentConfig)),
            },
            TEXT.verifyButton,
          ),
        ),
        React.createElement('div', { style: styles.sectionTitle }, TEXT.presetSection),
        React.createElement(
          'div',
          { style: styles.presetGrid },
          TEXT.presets.map(preset => React.createElement(
            'button',
            {
              key: preset.id,
              type: 'button',
              disabled: busy,
              style: config.preset === preset.id
                ? { ...styles.presetCard, ...styles.presetCardActive }
                : styles.presetCard,
              onClick: () => { void applyPreset(preset.id) },
            },
            React.createElement('div', { style: styles.presetName }, preset.title),
            React.createElement('div', { style: styles.presetDesc }, preset.desc),
          )),
        ),
        notice ? React.createElement('p', { style: styles.notice }, notice) : null,
        error ? React.createElement('p', { style: styles.error }, TEXT.failed(error)) : null,
        React.createElement('div', { style: styles.sectionTitle }, TEXT.optionsSection),
        TEXT.items.map(item => React.createElement(
          'div',
          { key: item.key, style: styles.row },
          React.createElement(
            'div',
            { style: styles.rowMain },
            React.createElement(
              'div',
              { style: styles.rowTitle },
              item.title,
              probeStatusLabel(probeState?.details?.[item.key])
                ? React.createElement(
                    'span',
                    { style: { marginLeft: 8, fontSize: 11, fontWeight: 400, color: 'var(--dsw-alias-label-tertiary)' } },
                    `· ${probeStatusLabel(probeState.details[item.key])}`,
                  )
                : null,
            ),
            React.createElement('div', { style: styles.rowDesc }, item.desc),
          ),
          item.boolean
            ? React.createElement(
                'button',
                {
                  type: 'button',
                  disabled: busy,
                  style: config[item.key]
                    ? { ...styles.toggleBtn, ...styles.toggleBtnOn }
                    : styles.toggleBtn,
                  onClick: () => { void applyOption(item.key, !config[item.key]) },
                },
                config[item.key] ? '已启用' : '未启用',
              )
            : React.createElement(
                'div',
                { style: styles.segGroup },
                item.choices.map(choice => React.createElement(
                  'button',
                  {
                    key: choice.value,
                    type: 'button',
                    disabled: busy,
                    style: config[item.key] === choice.value
                      ? { ...styles.segBtn, ...styles.segBtnActive }
                      : styles.segBtn,
                    onClick: () => { void applyOption(item.key, choice.value) },
                  },
                  choice.label,
                )),
              ),
        )),
        React.createElement('p', { style: styles.tip }, TEXT.slashTip),
      )
    }

    /**
     * DSH 0.4 renders `plugins.row.config` twice: once as a one-line summary
     * fallback and once as the row's configuration page. Only the page renders
     * the controls; the summary stays empty because the bundle already carries
     * a localized description.
     */
    function PowerSaverPage(props) {
      if (props?.view === 'summary') return `配置节能档位并查看 ${OPTION_KEYS.length} 项渲染优化的页面验证状态`
      return React.createElement(PowerSaverSettings)
    }

    const inject = ['slots']

    const FEEDBACK_AUTO_DISMISS_MS = 12000
    const feedbackBySession = new Map()
    const feedbackTimers = new Map()
    const feedbackListeners = new Set()

    function emitFeedback(sessionId) {
      for (const listener of feedbackListeners) {
        try {
          listener(sessionId)
        } catch {}
      }
    }

    function clearFeedback(sessionId) {
      const timer = feedbackTimers.get(sessionId)
      if (timer !== undefined) {
        clearTimeout(timer)
        feedbackTimers.delete(sessionId)
      }
      if (feedbackBySession.delete(sessionId)) {
        emitFeedback(sessionId)
      }
    }

    function clearAllFeedback() {
      for (const timer of feedbackTimers.values()) {
        clearTimeout(timer)
      }
      feedbackTimers.clear()
      const ids = Array.from(feedbackBySession.keys())
      feedbackBySession.clear()
      for (const id of ids) emitFeedback(id)
    }

    function showFeedback(sessionId, entry) {
      if (!sessionId || !entry || !entry.text) return
      const prevTimer = feedbackTimers.get(sessionId)
      if (prevTimer !== undefined) clearTimeout(prevTimer)
      feedbackBySession.set(sessionId, {
        title: entry.title || '/power',
        kind: entry.kind === 'error' ? 'error' : 'success',
        text: String(entry.text),
      })
      emitFeedback(sessionId)
      if (typeof setTimeout === 'function') {
        const timer = setTimeout(() => {
          feedbackTimers.delete(sessionId)
          if (feedbackBySession.delete(sessionId)) emitFeedback(sessionId)
        }, entry.durationMs ?? FEEDBACK_AUTO_DISMISS_MS)
        feedbackTimers.set(sessionId, timer)
      }
    }

    function isBlankSession(ctx, sessionId) {
      try {
        const sessions = typeof ctx?.get === 'function' ? ctx.get('sessions', false) : ctx?.sessions
        const snap = sessions?.binding?.(sessionId)?.session?.getSnapshot?.()
        if (typeof snap?.blank === 'boolean') return snap.blank
        const summary = sessions?.list?.getSnapshot?.()?.byId?.[sessionId]
        if (typeof summary?.blank === 'boolean') return summary.blank
      } catch {}
      // Fallback for hosts whose session services expose no `blank` flag: the
      // Hero composer is on screen. When the DOM names the session it belongs
      // to, it must be this one; otherwise the page-level signal is used.
      try {
        if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
          const hero = document.querySelector('[data-phase="hero"]')
          if (hero === null) return false
          const owner = typeof hero.closest === 'function' ? hero.closest('[data-session-id]') : null
          const ownerId = owner?.getAttribute?.('data-session-id')
          return ownerId === undefined || ownerId === null || ownerId === sessionId
        }
      } catch {}
      return false
    }

    function formatClientStatus(config) {
      const activeCount = countActiveOptimizations(config)
      return [
        `🔋 前台节能降耗状态 (dsh-power-saver)`,
        `- 当前档位：${TEXT.presetNames[config.preset] ?? config.preset}（已配置 ${activeCount}/${OPTION_KEYS.length} 项优化）`,
        `- 鲸鱼尾 APNG 遮罩 (runningWhale)：${config.runningWhale === 'static' ? '✅ 静态 SVG' : '⚪ 原生 20fps'}`,
        `- 扫光文字 (textShimmer)：${config.textShimmer === 'off' ? '✅ 已关闭' : config.textShimmer === 'low-fps' ? '🟡 低帧 5fps' : '⚪ 原生 32fps'}`,
        `- 会话面板跑马灯 (sessionGlow)：${config.sessionGlow === 'off' ? '✅ 已关闭' : '⚪ 原生 120Hz'}`,
        `- 运行加载圈 (stateDot)：${config.stateDot === 'off' ? '✅ 全静态' : config.stateDot === 'low-fps' ? '🟡 降频 8fps' : '⚪ 原生 120Hz'}`,
        `- 40px 浮层模糊 (backdropBlur)：${config.backdropBlur ? '✅ 已关闭' : '⚪ 原生开启'}`,
        `- macOS 侧栏毛玻璃 (sidebarVibrancy)：${config.sidebarVibrancy ? '✅ 已压平' : '⚪ 保留原生'}`,
        `- 次要脉冲动画 (extraAnimations)：${config.extraAnimations ? '✅ 已关闭' : '⚪ 原生开启'}`,
        `- 全量动画冻结 (freezeAllAnimations)：${config.freezeAllAnimations ? '✅ 已冻结 CSS 动画/过渡与首页 Canvas' : '⚪ 未启用'}`,
      ].join('\n')
    }

    function optionStateText(key, value) {
      if (key === 'runningWhale') return value === 'static' ? '静态 SVG' : '原生 20fps'
      if (key === 'textShimmer') return value === 'off' ? '已关闭' : value === 'low-fps' ? '5fps 低帧' : '原生 32fps'
      if (key === 'sessionGlow') return value === 'off' ? '已关闭' : '原生 120Hz'
      if (key === 'stateDot') return value === 'off' ? '全静态' : value === 'low-fps' ? '8fps 降频' : '原生 120Hz'
      return value ? '已启用' : '未启用'
    }

    function buildPowerPopupOptions(config) {
      const presetGroup = { name: 'presets', label: '节能档位' }
      const toggleGroup = { name: 'toggles', label: '单项切换' }
      const infoGroup = { name: 'info', label: '状态' }
      const rows = TEXT.presets.map(preset => ({
        id: `preset:${preset.id}`,
        label: preset.title,
        detail: preset.desc,
        badge: config.preset === preset.id ? '当前' : undefined,
        active: config.preset === preset.id,
        group: presetGroup,
      }))
      rows.push({
        id: 'action:status',
        label: `查看当前 ${OPTION_KEYS.length} 项节能状态`,
        detail: `${TEXT.presetNames[config.preset] ?? config.preset} · 已配置 ${countActiveOptimizations(config)}/${OPTION_KEYS.length} 项`,
        group: infoGroup,
      })
      for (const item of TEXT.items) {
        const cur = config[item.key]
        const next = nextValueForOption(item.key, cur)
        rows.push({
          id: `toggle:${item.key}`,
          label: item.title,
          detail: `当前：${optionStateText(item.key, cur)} → 点击切换为：${optionStateText(item.key, next)}`,
          group: toggleGroup,
        })
      }
      return rows
    }

    const overlayStyles = {
      card: {
        position: 'absolute',
        bottom: 'calc(100% + 6px)',
        left: 0,
        right: 0,
        zIndex: 100,
        boxSizing: 'border-box',
        borderRadius: 10,
        padding: '10px 12px',
        background: 'var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base))',
        border: '0.5px solid var(--dsw-alias-border-l2)',
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: 12,
        lineHeight: 1.55,
      },
      header: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 6,
      },
      title: {
        fontWeight: 600,
        fontSize: 12,
        color: 'var(--dsw-alias-label-primary)',
      },
      titleError: {
        fontWeight: 600,
        fontSize: 12,
        color: 'var(--dsw-alias-state-error-primary)',
      },
      closeBtn: {
        font: 'inherit',
        fontSize: 11,
        cursor: 'pointer',
        padding: '2px 7px',
        borderRadius: 6,
        border: '0.5px solid var(--dsw-alias-border-l3)',
        background: 'var(--dsw-alias-bg-layer-3)',
        color: 'var(--dsw-alias-label-secondary)',
      },
      body: {
        margin: 0,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        fontFamily: 'var(--ds-font-family-code, ui-monospace, Menlo, monospace)',
        fontSize: 11.5,
        color: 'var(--dsw-alias-label-secondary)',
        maxHeight: 240,
        overflowY: 'auto',
      },
    }

    function PowerSaverFeedbackOverlay({ sessionId }) {
      const [entry, setEntry] = useState(() => feedbackBySession.get(sessionId) ?? null)

      useEffect(() => {
        setEntry(feedbackBySession.get(sessionId) ?? null)
        const onChange = (changedId) => {
          if (changedId === sessionId) {
            setEntry(feedbackBySession.get(sessionId) ?? null)
          }
        }
        feedbackListeners.add(onChange)
        return () => {
          feedbackListeners.delete(onChange)
        }
      }, [sessionId])

      if (!entry) return null

      return React.createElement(
        'div',
        { style: overlayStyles.card, role: 'status', 'data-dsh-power-saver-feedback': '1' },
        React.createElement(
          'div',
          { style: overlayStyles.header },
          React.createElement(
            'span',
            { style: entry.kind === 'error' ? overlayStyles.titleError : overlayStyles.title },
            entry.title,
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              style: overlayStyles.closeBtn,
              onClick: () => clearFeedback(sessionId),
            },
            '关闭',
          ),
        ),
        React.createElement('pre', { style: overlayStyles.body }, entry.text),
      )
    }

    function createPopupSpec() {
      return {
        kind: 'popupSelect',
        searchLabels: () => ({
          placeholder: '选择节能档位或切换单项优化…',
          empty: '暂无可用选项',
          noResults: '未找到匹配的节能选项',
        }),
        options: async () => {
          await fetchHostConfig().catch(() => {})
          return buildPowerPopupOptions(currentConfig)
        },
        onSelect: async (option, session) => {
          const sid = session?.sessionId
          if (!option || typeof option.id !== 'string') return
          try {
            await handleSelect(option, sid)
          } catch (cause) {
            showFeedback(sid, {
              title: '/power',
              kind: 'error',
              text: `❌ 切换失败，已恢复为原配置：${cause?.message ?? String(cause)}`,
            })
          }
        },
      }
    }

    async function handleSelect(option, sid) {
      if (option.id === 'action:status') {
        showFeedback(sid, { title: '/power status', text: formatClientStatus(currentConfig) })
        return
      }
      if (option.id.startsWith('preset:')) {
        const presetId = option.id.slice('preset:'.length)
        const next = await saveHostPreset(presetId)
        showFeedback(sid, {
          title: `/power ${presetId}`,
          text: `✅ 已切换至 ${TEXT.presetNames[next.preset] ?? next.preset}（已保存并更新样式层，无需重启）\n\n${formatClientStatus(next)}`,
        })
        return
      }
      if (option.id.startsWith('toggle:')) {
        const key = option.id.slice('toggle:'.length)
        const nextVal = nextValueForOption(key, currentConfig[key])
        const next = await saveHostConfig({ [key]: nextVal })
        showFeedback(sid, {
          title: `/power toggle ${key}`,
          text: `✅ 已将 ${key} 切换为 ${optionStateText(key, nextVal)}（当前档位：${TEXT.presetNames[next.preset] ?? next.preset}）`,
        })
      }
    }

    function apply(ctx) {
      applyStyleToDom(currentConfig)
      try {
        installGlowGuard()
        syncGlowMotionPolicy()
      } catch {}
      const glowPolicyListener = () => syncGlowMotionPolicy()
      subscribers.add(glowPolicyListener)
      void fetchHostConfig().catch(() => {})

      let source = null
      let retryTimer = null
      let disposed = false
      let eventErrors = 0
      let resyncAfterOpen = false

      const clearRetry = () => {
        if (retryTimer !== null && typeof clearTimeout === 'function') clearTimeout(retryTimer)
        retryTimer = null
      }

      const scheduleReconnect = () => {
        if (disposed || retryTimer !== null || typeof setTimeout !== 'function') return
        const exponent = Math.min(Math.max(eventErrors - 1, 0), 5)
        const delayMs = Math.min(30000, 1000 * (2 ** exponent))
        retryTimer = setTimeout(() => {
          retryTimer = null
          connectEvents()
        }, delayMs)
      }

      const connectEvents = () => {
        if (disposed || typeof EventSource !== 'function') return
        let current
        try {
          current = new EventSource(EVENTS_ROUTE)
          source = current
        } catch {
          eventErrors += 1
          resyncAfterOpen = true
          scheduleReconnect()
          return
        }
        current.addEventListener('open', () => {
          if (source !== current) return
          eventErrors = 0
          if (resyncAfterOpen) {
            resyncAfterOpen = false
            void fetchHostConfig().catch(() => {})
          }
        })
        current.addEventListener('error', () => {
          if (source !== current) return
          eventErrors += 1
          resyncAfterOpen = true
          try {
            current.close()
          } catch {}
          if (source === current) source = null
          scheduleReconnect()
        })
        current.addEventListener('config', (event) => {
          if (source !== current) return
          try {
            const payload = JSON.parse(event.data)
            if (payload?.config) setLocalConfig(payload.config)
          } catch {}
        })
      }

      connectEvents()

      const disposeSlot = ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
        name: 'plugins.row.config',
        key: 'dsh-power-saver#power-saver',
      }, PowerSaverPage))

      let disposeOverlay = null
      try {
        disposeOverlay = ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'power-saver-feedback',
          order: 25,
          inject: sessionId => ({ sessionId }),
        }, PowerSaverFeedbackOverlay))
      } catch {}

      const disposeDecorations = []
      const attachDecorations = (targetCtx, commandUi) => {
        if (!commandUi || typeof commandUi.decorate !== 'function') return
        const ui = createPopupSpec()
        for (const cmdName of ['power', 'eco']) {
          try {
            const registerOne = () => commandUi.decorate({
              name: cmdName,
              available: () => true,
              ui,
            })
            if (typeof targetCtx?.effect === 'function' && targetCtx !== ctx) {
              targetCtx.effect(registerOne)
            } else {
              const off = registerOne()
              if (typeof off === 'function') disposeDecorations.push(off)
            }
          } catch {}
        }
      }

      const directCommandUi = typeof ctx?.get === 'function' ? ctx.get('commandUi', false) : ctx?.commandUi
      if (directCommandUi) {
        attachDecorations(ctx, directCommandUi)
      } else if (typeof ctx?.inject === 'function') {
        ctx.inject(['commandUi'], (scope) => {
          const uiSvc = typeof scope?.get === 'function' ? scope.get('commandUi', false) : scope?.commandUi
          attachDecorations(scope, uiSvc)
        })
      }

      const offCommandExecuted = typeof ctx?.on === 'function'
        ? ctx.on('command/executed', (sessionId, cmdName, result) => {
            if (cmdName !== 'power' && cmdName !== 'eco') return
            if (!isBlankSession(ctx, sessionId)) return
            if (result?.text) {
              showFeedback(sessionId, {
                title: `/${cmdName}`,
                kind: result.kind,
                text: result.text,
              })
            }
          })
        : null

      ctx.effect?.(() => () => {
        disposed = true
        clearRetry()
        if (source) {
          try {
            source.close()
          } catch {}
          source = null
        }
        offCommandExecuted?.()
        for (const off of disposeDecorations.splice(0)) {
          try {
            off()
          } catch {}
        }
        disposeOverlay?.()
        disposeSlot?.()
        subscribers.delete(glowPolicyListener)
        uninstallGlowGuard()
        clearAllFeedback()
        removeStyleFromDom()
      })
    }

    exports.apply = apply
    exports.inject = inject
    exports.buildPowerSaverCss = buildPowerSaverCss
    exports.normalizeConfig = normalizeConfig
    exports.buildPowerPopupOptions = buildPowerPopupOptions
    exports.probePowerSaver = probePowerSaver
    exports.probeSummaryText = probeSummaryText
    return module.exports
  },
})
