/**
 * Persistent configuration store for dsh-power-saver.
 *
 * Saves normalized JSON atomically to `~/.dsh/power-saver.json` (or the path
 * specified by `DSH_POWER_SAVER_CONFIG`) and notifies in-process subscribers
 * without any background polling timers.
 * @module dsh-power-saver/lib/store
 */

import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { configFromPreset, DEFAULT_PRESET, mergeConfig, normalizeConfig } from './config.js'

/** Resolve the default persistence path on disk. */
export function defaultConfigPath() {
  const override = process.env.DSH_POWER_SAVER_CONFIG
  if (typeof override === 'string' && override.trim() !== '') {
    return override.trim()
  }
  return join(homedir(), '.dsh', 'power-saver.json')
}

/**
 * Create a lightweight config store backed by a single JSON file.
 * @param options - optional `{ filePath }` override (useful for unit tests).
 * @returns store handle with `load`, `get`, `update`, `setPreset`, `subscribe`, and `filePath`.
 */
export function createPowerSaverStore(options = {}) {
  const filePath = options.filePath ?? defaultConfigPath()
  let current = configFromPreset(DEFAULT_PRESET)
  const listeners = new Set()

  const emit = (next) => {
    for (const listener of listeners) {
      try {
        listener(next)
      } catch {}
    }
  }

  const persist = async (next) => {
    await mkdir(dirname(filePath), { recursive: true })
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
    const payload = `${JSON.stringify(next, null, 2)}\n`
    await writeFile(tmpPath, payload, 'utf8')
    await rename(tmpPath, filePath)
  }

  return {
    filePath,

    /** Load persisted config from disk if present; silently keeps defaults on first run. */
    async load() {
      try {
        const raw = await readFile(filePath, 'utf8')
        const parsed = JSON.parse(raw)
        current = normalizeConfig(parsed)
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          current = configFromPreset(DEFAULT_PRESET)
        }
      }
      return current
    },

    /** Return the current normalized configuration snapshot. */
    get() {
      return { ...current }
    },

    /** Merge a partial update, persist atomically, and notify subscribers. */
    async update(patch) {
      const next = mergeConfig(current, patch)
      current = next
      await persist(next)
      emit({ ...current })
      return { ...current }
    },

    /** Apply one of `eco` | `ultra` | `off`, persist atomically, and notify subscribers. */
    async setPreset(name) {
      const next = configFromPreset(name)
      current = next
      await persist(next)
      emit({ ...current })
      return { ...current }
    },

    /** Subscribe to configuration changes; returns an unsubscribe disposer. */
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
