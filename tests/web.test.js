import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPowerSaverStore } from '../lib/store.js'
import { CONFIG_ROUTE, EVENTS_ROUTE, PRESET_ROUTE, registerWebRoutes } from '../lib/web.js'

function mockRes() {
  const res = new EventEmitter()
  const chunks = []
  res.status = 200
  res.headers = {}
  res.ended = false
  res.writeHead = (code, hdrs) => {
    res.status = code
    res.headers = hdrs
  }
  res.write = (chunk) => {
    chunks.push(String(chunk))
  }
  res.end = (chunk) => {
    if (chunk !== undefined) chunks.push(String(chunk))
    res.ended = true
  }
  Object.defineProperty(res, 'body', {
    get: () => chunks.join(''),
  })
  return res
}

function mockReq(method, body, headers = { 'content-type': 'application/json' }) {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body), 'utf8')])
  stream.method = method
  stream.headers = headers
  return stream
}

test('web routes serve config, enforce DSH 0.3 ownerOnly auth, and broadcast SSE updates', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-power-saver-web-'))
  try {
    const store = createPowerSaverStore({ filePath: join(dir, 'power-saver.json') })
    await store.load()

    const routes = new Map()
    const webServer = {
      register(route) {
        routes.set(route.path, route.handler)
        return () => routes.delete(route.path)
      },
    }

    const dispose = registerWebRoutes(webServer, store)
    const ownerPeer = { principal: { kind: 'owner' } }
    const guestPeer = { principal: { kind: 'guest' } }

    // Non-owner must receive 403
    const deniedRes = mockRes()
    await routes.get(CONFIG_ROUTE)(mockReq('GET'), deniedRes, guestPeer)
    assert.equal(deniedRes.status, 403)

    // Owner GET returns eco config
    const getRes = mockRes()
    await routes.get(CONFIG_ROUTE)(mockReq('GET'), getRes, ownerPeer)
    assert.equal(getRes.status, 200)
    const initial = JSON.parse(getRes.body)
    assert.equal(initial.config.preset, 'eco')
    assert.ok(initial.cssBytes > 0)

    // Open SSE stream
    const sseReq = new EventEmitter()
    sseReq.method = 'GET'
    const sseRes = mockRes()
    routes.get(EVENTS_ROUTE)(sseReq, sseRes, ownerPeer)
    assert.equal(sseRes.status, 200)
    assert.match(sseRes.body, /event: config/)

    // POST preset updates store and pushes SSE event
    const presetRes = mockRes()
    await routes.get(PRESET_ROUTE)(mockReq('POST', { preset: 'ultra' }), presetRes, ownerPeer)
    assert.equal(presetRes.status, 200)
    assert.equal(JSON.parse(presetRes.body).config.preset, 'ultra')
    assert.equal(JSON.parse(presetRes.body).config.freezeAllAnimations, true)
    assert.match(sseRes.body, /"preset":"ultra"/)

    // Invalid preset returns 400
    const badRes = mockRes()
    await routes.get(PRESET_ROUTE)(mockReq('POST', { preset: 'invalid' }), badRes, ownerPeer)
    assert.equal(badRes.status, 400)

    // A non-JSON post (form CSRF shape) is refused before the body is read
    const formRes = mockRes()
    await routes.get(PRESET_ROUTE)(mockReq('POST', { preset: 'off' }, { 'content-type': 'text/plain' }), formRes, ownerPeer)
    assert.equal(formRes.status, 415)
    assert.equal(store.get().preset, 'ultra')

    // Without a peer (pre-0.3 host) only loopback callers are accepted
    const remoteReq = Object.assign(mockReq('GET'), { socket: { remoteAddress: '192.168.1.20' } })
    const remoteRes = mockRes()
    await routes.get(CONFIG_ROUTE)(remoteReq, remoteRes, undefined)
    assert.equal(remoteRes.status, 403)
    const localReq = Object.assign(mockReq('GET'), { socket: { remoteAddress: '127.0.0.1' } })
    const localRes = mockRes()
    await routes.get(CONFIG_ROUTE)(localReq, localRes, undefined)
    assert.equal(localRes.status, 200)

    // Cleanup closes SSE streams and removes routes
    dispose()
    assert.equal(sseRes.ended, true)
    assert.equal(routes.size, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
