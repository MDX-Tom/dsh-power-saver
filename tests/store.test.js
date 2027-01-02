import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPowerSaverStore } from '../lib/store.js'

test('store loads default eco config when file does not exist and persists updates atomically', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-power-saver-'))
  try {
    const filePath = join(dir, 'power-saver.json')
    const store = createPowerSaverStore({ filePath })
    const initial = await store.load()
    assert.equal(initial.preset, 'eco')

    const seen = []
    const unsub = store.subscribe(next => seen.push(next))
    await store.setPreset('ultra')
    assert.equal(seen.length, 1)
    assert.equal(seen[0].preset, 'ultra')

    const saved = JSON.parse(await readFile(filePath, 'utf8'))
    assert.equal(saved.preset, 'ultra')
    assert.equal(saved.sidebarVibrancy, true)
    assert.equal(saved.freezeAllAnimations, true)

    await store.update({ sidebarVibrancy: false })
    assert.equal(store.get().preset, 'custom')
    unsub()

    // Reload from disk in a fresh store instance
    const reloaded = createPowerSaverStore({ filePath })
    const loaded = await reloaded.load()
    assert.equal(loaded.preset, 'custom')
    assert.equal(loaded.sidebarVibrancy, false)
    assert.equal(loaded.stateDot, 'off')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('store falls back cleanly to eco preset on malformed JSON', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-power-saver-corrupt-'))
  try {
    const filePath = join(dir, 'power-saver.json')
    await writeFile(filePath, '{not valid json', 'utf8')
    const store = createPowerSaverStore({ filePath })
    const loaded = await store.load()
    assert.equal(loaded.preset, 'eco')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
