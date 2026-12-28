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

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'request body is too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    throw new HttpError(400, `invalid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

/**
 * Owner check shared by every route.
 *
 * DSH 0.3 passes the authenticated peer as a third argument and expects
 * owner-only routes to enforce it. Older hosts call handlers with (req, res)
 * only; there the request must at least come from the loopback interface.
 */
export function isOwnerRequest(req, peer) {
  if (peer !== undefined) return peer?.principal?.kind === 'owner'
  const address = req?.socket?.remoteAddress
  return address === undefined || LOOPBACK.has(address)
}

/**
 * Whether a state-changing request carries a JSON content type. Browsers
 * cannot send that cross-origin without a CORS preflight, which closes the
 * classic form-post CSRF route.
 */
export function isJsonRequest(req) {
  const type = req?.headers?.['content-type']
  return typeof type === 'string' && type.toLowerCase().startsWith('application/json')
}

function sendError(res, error) {
  const status = error instanceof HttpError ? error.status : 500
  json(res, status, { error: error instanceof Error ? error.message : String(error) })
}

function buildPayload(store) {
  const config = store.get()
  const activeCount = countActiveOptimizations(config)
  return {
    config,
    activeCount,
    configuredCount: activeCount,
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

  const forbid = res => json(res, 403, { error: 'owner access required' })
  const unsupportedType = res => json(res, 415, { error: 'content-type must be application/json' })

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
    if (!isOwnerRequest(req, peer)) {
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
    if (!isJsonRequest(req)) {
      unsupportedType(res)
      return
    }
    try {
      const body = await readJsonBody(req)
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new HttpError(400, 'body must be a JSON object')
      }
      await store.update(body)
      json(res, 200, buildPayload(store))
    } catch (error) {
      sendError(res, error)
    }
  }

  const handlePreset = async (req, res, peer) => {
    if (!isOwnerRequest(req, peer)) {
      forbid(res)
      return
    }
    if (req.method !== 'POST') {
      json(res, 405, { error: 'use POST' })
      return
    }
    if (!isJsonRequest(req)) {
      unsupportedType(res)
      return
    }
    try {
      const body = await readJsonBody(req)
      const preset = body?.preset
      if (typeof preset !== 'string' || !PRESET_NAMES.includes(preset)) {
        throw new HttpError(400, `preset must be one of: ${PRESET_NAMES.join(', ')}`)
      }
      await store.setPreset(preset)
      json(res, 200, buildPayload(store))
    } catch (error) {
      sendError(res, error)
    }
  }

  const handleEvents = (req, res, peer) => {
    if (!isOwnerRequest(req, peer)) {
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
    res.write('retry: 5000\n\n')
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
    for (const dispose of disposers.splice(0)) dispose?.()
  }
}
