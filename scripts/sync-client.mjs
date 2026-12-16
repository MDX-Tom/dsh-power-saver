#!/usr/bin/env node
/**
 * Embed the browser copy of `lib/config.js` + `lib/css.js` into `lib/client.js`.
 *
 * The client bundle is loaded by DSH's browser module loader, which only
 * provides `react`, so it cannot import the host modules. Instead this script
 * copies their source between the `@generated core` markers in client.js.
 *
 *   node scripts/sync-client.mjs          # rewrite lib/client.js
 *   node scripts/sync-client.mjs --check  # exit 1 when client.js is stale
 *
 * The test suite runs the check, so a change to config.js or css.js that is not
 * synced into client.js fails CI instead of silently drifting.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const lib = name => fileURLToPath(new URL(`../lib/${name}`, import.meta.url))

export const BEGIN_MARKER = '// @generated core:begin — do not edit; run `npm run sync:client`'
export const END_MARKER = '// @generated core:end'
const INDENT = '    '

function moduleBody(file) {
  return readFileSync(lib(file), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/^import [^\n]*\n/gm, '')
    .replace(/^export /gm, '')
    .trim()
}

/** The generated block, markers included, indented for the client factory. */
export function renderCoreBlock() {
  const body = [moduleBody('config.js'), moduleBody('css.js')].join('\n\n')
  const indented = body
    .split('\n')
    .map(line => (line === '' ? '' : INDENT + line))
    .join('\n')
  return `${INDENT}${BEGIN_MARKER}\n${indented}\n${INDENT}${END_MARKER}`
}

/**
 * Replace the generated block in client.js.
 * @param options - `{ check }` only compares.
 * @returns `{ upToDate, changed }`.
 */
export function syncClient({ check = false } = {}) {
  const file = lib('client.js')
  const source = readFileSync(file, 'utf8')
  const start = source.indexOf(`${INDENT}${BEGIN_MARKER}`)
  const endMarkerAt = source.indexOf(`${INDENT}${END_MARKER}`)
  if (start < 0 || endMarkerAt < 0 || endMarkerAt < start) {
    throw new Error('lib/client.js has no @generated core markers')
  }
  const end = endMarkerAt + `${INDENT}${END_MARKER}`.length
  const next = source.slice(0, start) + renderCoreBlock() + source.slice(end)
  const upToDate = next === source
  if (!check && !upToDate) writeFileSync(file, next)
  return { upToDate, changed: !check && !upToDate }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check')
  const { upToDate, changed } = syncClient({ check })
  if (check && !upToDate) {
    console.error('lib/client.js is out of date with lib/config.js / lib/css.js — run `npm run sync:client`.')
    process.exit(1)
  }
  console.log(changed ? 'lib/client.js updated.' : 'lib/client.js is up to date.')
}
