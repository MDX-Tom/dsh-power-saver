import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import apply from '../index.js'
import { createPowerSaverStore } from '../lib/store.js'
import { registerCommands } from '../lib/command.js'

test('/power slash command inspects status, switches presets, and toggles options', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-power-saver-cmd-'))
  try {
    const store = createPowerSaverStore({ filePath: join(dir, 'power-saver.json') })
    await store.load()

    const registered = new Map()
    const ctx = {
      get(name) {
        if (name === 'commands') {
          return {
            register(def) {
              registered.set(def.name, def)
              return () => registered.delete(def.name)
            },
          }
        }
        return undefined
      },
    }

    const dispose = registerCommands(ctx, store)
    assert.ok(registered.has('power'))
    assert.ok(registered.has('eco'))

    const handler = registered.get('power').handler
    const statusRes = await handler({ rawInput: '' })
    assert.equal(statusRes.kind, 'success')
    assert.match(statusRes.text, /节能平衡 \(eco\)/)
    assert.doesNotMatch(statusRes.text, /\*\*/, 'command output should be plain text without raw Markdown **')

    const ultraRes = await handler({ rawInput: 'ultra' })
    assert.equal(ultraRes.kind, 'success')
    assert.equal(store.get().preset, 'ultra')
    assert.equal(store.get().freezeAllAnimations, true)
    assert.match(ultraRes.text, /全量动画冻结/)

    const freezeRes = await handler({ rawInput: 'toggle freeze' })
    assert.equal(freezeRes.kind, 'success')
    assert.equal(store.get().freezeAllAnimations, false)
    assert.equal(store.get().preset, 'custom')

    const toggleRes = await handler({ rawInput: 'toggle vibrancy' })
    assert.equal(toggleRes.kind, 'success')
    assert.equal(store.get().sidebarVibrancy, false)
    assert.equal(store.get().preset, 'custom')

    const badRes = await handler({ rawInput: 'unknown-cmd' })
    assert.equal(badRes.kind, 'error')

    dispose()
    assert.equal(registered.size, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('index.js boots cleanly under Cordis 4 strict ctx.root getter', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-power-saver-cordis4-'))
  const prevEnv = process.env.DSH_POWER_SAVER_CONFIG
  process.env.DSH_POWER_SAVER_CONFIG = join(dir, 'power-saver.json')
  try {
    const ROOT = Symbol.for('cordis.root')
    const services = new Map()
    const routes = new Map()
    const cmds = new Map()
    services.set('webServer', {
      register(r) { routes.set(r.path, r); return () => routes.delete(r.path) },
    })
    services.set('commands', {
      register(c) { cmds.set(c.name, c); return () => cmds.delete(c.name) },
    })
    const rootCtx = { get(name) { return services.get(name) } }
    let provided = null
    let disposer = null
    const ctx = {
      [ROOT]: rootCtx,
      get root() {
        throw new Error('cannot get property "root" without inject')
      },
      provide(name, val) {
        provided = { name, val }
        return () => { provided = null }
      },
      effect(fn) {
        disposer = fn()
      },
      logger: { info() {} },
    }

    await apply(ctx)
    assert.equal(provided?.name, 'powerSaver')
    assert.equal(provided?.val?.getConfig().preset, 'eco')
    assert.equal(routes.size, 3)
    assert.equal(cmds.size, 2)

    disposer?.()
    assert.equal(provided, null)
    assert.equal(routes.size, 0)
    assert.equal(cmds.size, 0)
  } finally {
    if (prevEnv === undefined) delete process.env.DSH_POWER_SAVER_CONFIG
    else process.env.DSH_POWER_SAVER_CONFIG = prevEnv
    await rm(dir, { recursive: true, force: true })
  }
})
