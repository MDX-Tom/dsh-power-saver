/**
 * Persistent configuration store for dsh-power-saver.
 *
 * Saves normalized JSON atomically to `~/.dsh/power-saver.json` (or the path
 * specified by `DSH_POWER_SAVER_CONFIG`) and notifies in-process subscribers
 * without any background polling timers.
 *
 * Consistency rules:
 * - Writes are serialized: concurrent `update` / `setPreset` calls apply one
 *   after another, each on top of the previous result.
 * - The new state is committed in memory (and announced) only after it has
 *   been written to disk; a failed write leaves memory, disk and subscribers
 *   on the previous state and rejects the call.
 * - A corrupt config file is moved aside to `<file>.corrupt-<timestamp>` and
 *   reported through the logger instead of being silently discarded.
 * @module dsh-power-saver/lib/store
 */

import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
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
 * @param options - optional `{ filePath, logger }` (filePath is useful for unit tests).
 * @returns store handle with `load`, `get`, `update`, `setPreset`, `subscribe`, and `filePath`.
 */
export function createPowerSaverStore(options = {}) {
  const filePath = options.filePath ?? defaultConfigPath()
  const logger = options.logger
  let current = configFromPreset(DEFAULT_PRESET)
  const listeners = new Set()
  /** Serialization tail for writes. */
  let tail = Promise.resolve()

  const emit = (next) => {
    for (const listener of listeners) {
      try {
        listener({ ...next })
      } catch {}
    }
  }

  const persist = async (next) => {
    await mkdir(dirname(filePath), { recursive: true })
    const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`
    const payload = `${JSON.stringify(next, null, 2)}\n`
    try {
      await writeFile(tmpPath, payload, 'utf8')
      await rename(tmpPath, filePath)
    } catch (error) {
      await rm(tmpPath, { force: true }).catch(() => {})
      throw error
    }
  }

  /** Queue one state transition: compute from the latest state, persist, then commit. */
  const transition = (compute) => {
    const run = async () => {
      const next = compute(current)
      await persist(next)
      current = next
      emit(current)
      return { ...current }
    }
    const result = tail.then(run, run)
    tail = result.then(() => {}, () => {})
    return result
  }

  return {
    filePath,

    /** Load persisted config from disk if present; keeps defaults on first run. */
    async load() {
      let raw
      try {
        raw = await readFile(filePath, 'utf8')
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          logger?.warn?.(`dsh-power-saver: cannot read ${filePath} (${error?.message ?? error}); using the ${DEFAULT_PRESET} preset`)
        }
        current = configFromPreset(DEFAULT_PRESET)
        return { ...current }
      }
      try {
        current = normalizeConfig(JSON.parse(raw))
      } catch (error) {
        current = configFromPreset(DEFAULT_PRESET)
        const backup = `${filePath}.corrupt-${Date.now()}`
        const moved = await rename(filePath, backup).then(() => true, () => false)
        logger?.warn?.(
          `dsh-power-saver: ${filePath} is not valid JSON (${error?.message ?? error}); `
          + (moved ? `moved it to ${backup} and ` : '')
          + `using the ${DEFAULT_PRESET} preset`,
        )
      }
      return { ...current }
    },

    /** Return the current normalized configuration snapshot. */
    get() {
      return { ...current }
    },

    /** Merge a partial update, persist atomically, and notify subscribers. */
    update(patch) {
      return transition(base => mergeConfig(base, patch))
    },

    /** Apply one of `eco` | `ultra` | `off`, persist atomically, and notify subscribers. */
    setPreset(name) {
      // Validate up front so an unknown preset rejects without queueing.
      try {
        configFromPreset(name)
      } catch (error) {
        return Promise.reject(error)
      }
      return transition(() => configFromPreset(name))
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
