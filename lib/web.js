/**
 * HTTP routes and zero-polling Server-Sent Events (SSE) push channel
 * backing the Settings → Plugins GUI and instant `/power` command sync.
 * @module dsh-power-saver/lib/web
 */

import { countActiveOptimizations, PRESET_NAMES } from './config.js'
import { buildPowerSaverCss } from './css.js'

export const CONFIG_ROUTE = '/power-saver/config'
export const PRESET_ROUTE = '/power-saver/preset'
export const EVENTS_ROUTE = '/power-saver/events'

const MAX_BODY_BYTES = 4096

function json(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
  })
  res.end(payload)
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function buildPayload(store) {
  const config = store.get()
  return {
    config,
    activeCount: countActiveOptimizations(config),
    cssBytes: Buffer.byteLength(buildPowerSaverCss(config), 'utf8'),
    configPath: store.filePath,
  }
}

/**
 * Register owner-only HTTP endpoints on the DSH webServer service.
 * @param webServer - DSH webServer instance.
 * @param store - power-saver config store.
 * @returns disposer unregistering routes and closing any open SSE streams.
 */
export function registerWebRoutes(webServer, store) {
  if (!webServer || typeof webServer.register !== 'function') {
    return () => {}
  }

  const sseClients = new Set()
  const disposers = []

  // DSH 0.3 passes the authenticated peer as a third argument and expects
  // owner-only routes to enforce it; older hosts invoke handlers with (req, res).
  const ownerOnly = peer => peer === undefined || peer?.principal?.kind === 'owner'
  const forbid = res => json(res, 403, { error: 'owner access required' })

  const broadcast = (payload) => {
    const frame = `event: config\ndata: ${JSON.stringify(payload)}\n\n`
    for (const res of sseClients) {
      try {
        res.write(frame)
      } catch {
        sseClients.delete(res)
      }
    }
  }

  const unsubStore = store.subscribe(() => {
    broadcast(buildPayload(store))
  })

  const handleConfig = async (req, res, peer) => {
    if (!ownerOnly(peer)) {
      forbid(res)
      return
    }
    if (req.method === 'GET' || req.method === undefined) {
      json(res, 200, buildPayload(store))
      return
    }
    if (req.method !== 'POST') {
      json(res, 405, { error: 'use GET or POST' })
      return
    }
    try {
      const body = await readJsonBody(req)
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        json(res, 400, { error: 'body must be a JSON object' })
        return
      }
      await store.update(body)
      json(res, 200, buildPayload(store))
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) })
    }
  }

  const handlePreset = async (req, res, peer) => {
    if (!ownerOnly(peer)) {
      forbid(res)
      return
    }
    if (req.method !== 'POST') {
      json(res, 405, { error: 'use POST' })
      return
    }
    try {
      const body = await readJsonBody(req)
      const preset = body?.preset
      if (typeof preset !== 'string' || !PRESET_NAMES.includes(preset)) {
        json(res, 400, { error: `preset must be one of: ${PRESET_NAMES.join(', ')}` })
        return
      }
      await store.setPreset(preset)
      json(res, 200, buildPayload(store))
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) })
    }
  }

  const handleEvents = (req, res, peer) => {
    if (!ownerOnly(peer)) {
      forbid(res)
      return
    }
    if (req.method && req.method !== 'GET') {
      json(res, 405, { error: 'use GET' })
      return
    }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'connection': 'keep-alive',
    })
    res.write(`event: config\ndata: ${JSON.stringify(buildPayload(store))}\n\n`)
    sseClients.add(res)
    const cleanup = () => {
      sseClients.delete(res)
    }
    req.on?.('close', cleanup)
    res.on?.('close', cleanup)
  }

  disposers.push(webServer.register({ kind: 'exact', path: CONFIG_ROUTE, handler: handleConfig }))
  disposers.push(webServer.register({ kind: 'exact', path: PRESET_ROUTE, handler: handlePreset }))
  disposers.push(webServer.register({ kind: 'exact', path: EVENTS_ROUTE, handler: handleEvents }))

  return () => {
    unsubStore()
    for (const res of sseClients) {
      try {
        res.end()
      } catch {}
    }
    sseClients.clear()
    for (const dispose of disposers) dispose?.()
  }
}
