/**
 * dsh-power-saver — Foreground GPU & Battery Power Saver for DeepSeek Harness (DSH).
 *
 * Eliminates high GPU, Raster-Worker, and WindowServer power drain during active
 * foreground tasks by neutralizing or rate-limiting running-state animations
 * (20fps APNG mask, 32fps TextShimmer mask-image, 120Hz SessionPanelToggle border
 * glow, 120Hz StateDot layers, 40px backdrop-filter blur, macOS vibrancy,
 * DSH 0.4 turn-rail busy pulse, hero fish/canvas decoration, and other motion).
 *
 * Zero polling, zero MutationObservers, zero rAF loops; the client reconnect
 * timer exists only while its passive SSE stream is disconnected.
 * @module dsh-power-saver
 */

import { countActiveOptimizations } from './lib/config.js'
import { buildPowerSaverCss } from './lib/css.js'
import { serviceOf } from './lib/host.js'
import { createPowerSaverStore } from './lib/store.js'
import { registerWebRoutes } from './lib/web.js'
import { registerCommands } from './lib/command.js'

export const name = 'dsh-power-saver'
export const inject = []

/**
 * Attach a registration to an optional service for exactly as long as that
 * service lives. When the service is available now, the registration is tied
 * to the plugin's own lifetime; otherwise it is made inside `ctx.inject`, whose
 * fork is disposed (and re-run) whenever the service goes away (or comes back).
 * @returns disposer for the immediate registration (or a no-op).
 */
function withService(ctx, serviceName, register) {
  const service = serviceOf(ctx, serviceName)
  if (service) return register(ctx, service)
  if (typeof ctx.inject === 'function') {
    ctx.inject([serviceName], (innerCtx) => {
      const inner = serviceOf(innerCtx, serviceName)
      if (!inner) return
      const off = register(innerCtx, inner)
      if (typeof innerCtx.effect === 'function' && typeof off === 'function') innerCtx.effect(() => off)
    })
  }
  return () => {}
}

async function apply(ctx) {
  const store = createPowerSaverStore({ logger: ctx.logger })
  const initial = await store.load()

  const api = {
    getConfig: () => store.get(),
    updateConfig: patch => store.update(patch),
    setPreset: preset => store.setPreset(preset),
    getCss: () => buildPowerSaverCss(store.get()),
    subscribe: listener => store.subscribe(listener),
    configPath: store.filePath,
  }

  const provideService = typeof ctx.provide === 'function'
    ? ctx.provide('powerSaver', api)
    : undefined

  const offCommands = withService(ctx, 'commands', innerCtx => registerCommands(innerCtx, store))
  const offRoutes = withService(ctx, 'webServer', (_innerCtx, ws) => registerWebRoutes(ws, store))

  ctx.logger?.info?.(
    `dsh-power-saver ready: preset=${initial.preset} (${countActiveOptimizations(initial)} optimizations active)`,
  )

  ctx.effect?.(() => () => {
    offRoutes?.()
    offCommands?.()
    provideService?.()
  }, 'dsh-power-saver.cleanup')
}

apply.inject = inject

export default apply
