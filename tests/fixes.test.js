import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { createPowerSaverStore } from '../lib/store.js'
import { configFromPreset } from '../lib/config.js'
import { syncClient } from '../scripts/sync-client.mjs'
import { registerCommands } from '../lib/command.js'
import apply from '../index.js'

async function stage(prefix) {
  return await mkdtemp(join(tmpdir(), prefix))
}

test('lib/client.js embeds an up-to-date copy of lib/config.js and lib/css.js', () => {
  assert.equal(syncClient({ check: true }).upToDate, true, 'run `npm run sync:client`')
})

test('concurrent store updates are serialized and none is lost', async () => {
  const dir = await stage('dsh-power-saver-concurrent-')
  try {
    const filePath = join(dir, 'power-saver.json')
    const store = createPowerSaverStore({ filePath })
    await store.load()
    await Promise.all([
      store.update({ textShimmer: 'native' }),
      store.update({ sessionGlow: 'native' }),
      store.update({ stateDot: 'off' }),
    ])
    const saved = JSON.parse(await readFile(filePath, 'utf8'))
    assert.equal(saved.textShimmer, 'native')
    assert.equal(saved.sessionGlow, 'native')
    assert.equal(saved.stateDot, 'off')
    assert.deepEqual(saved, store.get())
    const leftovers = (await readdir(dir)).filter(name => name.endsWith('.tmp'))
    assert.deepEqual(leftovers, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a failed write keeps memory, disk and subscribers on the previous state', { skip: process.getuid?.() === 0 }, async () => {
  const dir = await stage('dsh-power-saver-readonly-')
  const locked = join(dir, 'locked')
  try {
    await mkdir(locked)
    const filePath = join(locked, 'power-saver.json')
    const store = createPowerSaverStore({ filePath })
    await store.load()
    const seen = []
    store.subscribe(next => seen.push(next))
    await chmod(locked, 0o500)
    await assert.rejects(() => store.setPreset('ultra'))
    assert.equal(store.get().preset, 'eco')
    assert.equal(seen.length, 0)
  } finally {
    await chmod(locked, 0o700).catch(() => {})
    await rm(dir, { recursive: true, force: true })
  }
})

test('a corrupt config file is moved aside and reported', async () => {
  const dir = await stage('dsh-power-saver-corrupt2-')
  try {
    const filePath = join(dir, 'power-saver.json')
    await writeFile(filePath, '{not json', 'utf8')
    const warnings = []
    const store = createPowerSaverStore({ filePath, logger: { warn: message => warnings.push(message) } })
    assert.equal((await store.load()).preset, 'eco')
    assert.equal(warnings.length, 1)
    const backups = (await readdir(dir)).filter(name => name.startsWith('power-saver.json.corrupt-'))
    assert.equal(backups.length, 1)
    assert.equal(await readFile(join(dir, backups[0]), 'utf8'), '{not json')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('/eco is a documented alias of /power and a failed save is reported as an error', async () => {
  const registered = new Map()
  const ctx = { commands: { register(def) { registered.set(def.name, def); return () => registered.delete(def.name) } } }
  const store = {
    filePath: '/tmp/x.json',
    get: () => ({ runningWhale: 'static', textShimmer: 'off', sessionGlow: 'off', stateDot: 'low-fps', backdropBlur: true, sidebarVibrancy: false, extraAnimations: false, preset: 'eco' }),
    setPreset: async () => { throw new Error('EACCES') },
    update: async () => { throw new Error('EACCES') },
  }
  registerCommands(ctx, store)
  assert.equal(registered.get('eco').input.hint, registered.get('power').input.hint)
  const res = await registered.get('power').handler({ rawInput: 'ultra' })
  assert.equal(res.kind, 'error')
  assert.match(res.text, /EACCES/)
})

test('web routes are re-registered when the webServer service comes back', async () => {
  const dir = await stage('dsh-power-saver-lifecycle-')
  const previous = process.env.DSH_POWER_SAVER_CONFIG
  process.env.DSH_POWER_SAVER_CONFIG = join(dir, 'power-saver.json')
  try {
    const routes = new Map()
    const ws = { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } }
    let injected
    const ctx = {
      inject(deps, fn) { if (deps[0] === 'webServer') injected = fn },
      effect() {},
      logger: { info() {}, warn() {} },
    }
    await apply(ctx)
    assert.equal(routes.size, 0)
    const forkEffects = []
    const fork = () => ({ webServer: ws, effect(fn) { forkEffects.push(fn()) } })
    injected(fork())
    assert.equal(routes.size, 3)
    for (const dispose of forkEffects.splice(0)) dispose()
    assert.equal(routes.size, 0, 'routes go away with the service')
    injected(fork())
    assert.equal(routes.size, 3, 'routes come back with the service')
  } finally {
    if (previous === undefined) delete process.env.DSH_POWER_SAVER_CONFIG
    else process.env.DSH_POWER_SAVER_CONFIG = previous
    await rm(dir, { recursive: true, force: true })
  }
})

test('client rolls the style layer back when the host rejects a change', async () => {
  const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let loaded = null
  const styleTags = new Map()
  const storage = new Map()
  const sandbox = {
    window: {
      __ModuleLoader__: { load(entry) { loaded = entry } },
      localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    },
    document: {
      head: { appendChild(el) { styleTags.set(el.id, el) } },
      getElementById: id => styleTags.get(id) ?? null,
      createElement: () => ({ id: '', textContent: '', setAttribute() {}, remove() { styleTags.delete(this.id) } }),
    },
    fetch: async (_url, opts) => (opts?.method === 'POST'
      ? { ok: false, status: 500, statusText: 'boom', json: async () => ({ error: 'disk full' }) }
      : { ok: false, status: 503, statusText: 'unavailable', json: async () => ({}) }),
    console, Object, JSON, Set, Map, Array, String, Boolean, Promise, Error,
  }
  vm.runInNewContext(code, sandbox)
  const exports = loaded.factory(() => ({
    useEffect() {},
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
    createElement: (...args) => ({ args }),
  }))
  const decorations = new Map()
  const slots = new Map()
  exports.apply({
    slots: {
      inject: (_n, fn) => fn(),
      register: (meta, c) => {
        const key = meta.id ?? meta.key
        slots.set(key, c)
        return () => slots.delete(key)
      },
    },
    get: name => (name === 'commandUi' ? { decorate(def) { decorations.set(def.name, def); return () => {} } } : undefined),
    on: () => () => {},
    effect() {},
  })
  const before = styleTags.get('dsh-power-saver-style').textContent
  await decorations.get('power').ui.onSelect({ id: 'preset:off' }, { sessionId: 's1' })
  assert.equal(styleTags.get('dsh-power-saver-style')?.textContent, before, 'style restored after the failed save')
  const cached = JSON.parse(storage.get('dsh-power-saver:config:v1'))
  assert.equal(cached.preset, 'eco')
})

test('an older in-flight GET cannot overwrite a newer preset save', async () => {
  const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let loaded = null
  const styleTags = new Map()
  const storage = new Map()
  let resolveGet
  const pendingGet = new Promise(resolve => { resolveGet = resolve })
  const sandbox = {
    window: {
      __ModuleLoader__: { load(entry) { loaded = entry } },
      localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    },
    document: {
      head: { appendChild(el) { styleTags.set(el.id, el) } },
      getElementById: id => styleTags.get(id) ?? null,
      createElement: () => ({ id: '', textContent: '', setAttribute() {}, remove() { styleTags.delete(this.id) } }),
    },
    fetch: async (_url, opts) => {
      if (opts?.method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ config: configFromPreset('off') }) }
      }
      return await pendingGet
    },
    console, Object, JSON, Set, Map, Array, String, Boolean, Promise, Error,
  }
  vm.runInNewContext(code, sandbox)
  const exports = loaded.factory(() => ({
    useEffect() {},
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
    createElement: (...args) => ({ args }),
  }))
  const decorations = new Map()
  exports.apply({
    slots: { inject: (_n, fn) => fn(), register: () => () => {} },
    get: name => (name === 'commandUi' ? {
      decorate(def) { decorations.set(def.name, def); return () => {} },
    } : undefined),
    effect() {},
  })
  const decoration = decorations.get('power')
  assert.ok(decoration)
  await Promise.resolve()
  await decoration.ui.onSelect({ id: 'preset:off' }, { sessionId: 's1' })
  assert.equal(JSON.parse(storage.get('dsh-power-saver:config:v1')).preset, 'off')
  assert.equal(styleTags.has('dsh-power-saver-style'), false)

  resolveGet({ ok: true, status: 200, json: async () => ({ config: configFromPreset('eco') }) })
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(JSON.parse(storage.get('dsh-power-saver:config:v1')).preset, 'off',
    'stale GET must not replace the newer saved preset')
  assert.equal(styleTags.has('dsh-power-saver-style'), false)
})
