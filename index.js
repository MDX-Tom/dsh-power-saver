/**
 * dsh-power-saver — Foreground GPU & Battery Power Saver for DeepSeek Harness (DSH).
 *
 * Eliminates high GPU, Raster-Worker, and WindowServer power drain during active
 * foreground tasks by neutralizing or rate-limiting running-state animations
 * (20fps APNG mask, 32fps TextShimmer mask-image, 120Hz SessionPanelToggle border
 * glow, 120Hz StateDot layers, 40px backdrop-filter blur, and macOS vibrancy).
 *
 * Zero polling, zero MutationObservers, zero background timers.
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

async function apply(ctx) {
  const store = createPowerSaverStore()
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

  let offCommands = registerCommands(ctx, store)
  if (!serviceOf(ctx, 'commands') && typeof ctx.inject === 'function') {
    ctx.inject(['commands'], (innerCtx) => {
      offCommands?.()
      offCommands = registerCommands(innerCtx, store)
    })
  }

  let offRoutes = undefined
  const setupWeb = (ws) => {
    if (ws && !offRoutes) {
      offRoutes = registerWebRoutes(ws, store)
    }
  }

  const initialWs = serviceOf(ctx, 'webServer')
  if (initialWs) {
    setupWeb(initialWs)
  } else if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (innerCtx) => {
      setupWeb(serviceOf(innerCtx, 'webServer'))
    })
  }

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
