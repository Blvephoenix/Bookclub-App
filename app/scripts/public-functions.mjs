#!/usr/bin/env node
// Lists the functions a browser (or Stripe, or a mail app) calls directly, one
// per line, as Cloud Run names them. Functions on a timer are left out, so they
// can stay private. Reads the compiled functions, so nothing needs updating by
// hand when one is added.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Only used by local tests; there is no reason to reach it from the internet. */
const KEEP_PRIVATE = new Set(['emulatorHealthCheck'])

export function publicFunctionNames(exported) {
  return Object.entries(exported)
    .filter(([name, fn]) => !KEEP_PRIVATE.has(name) && (fn?.__endpoint?.callableTrigger || fn?.__endpoint?.httpsTrigger))
    .map(([name]) => name.toLowerCase())
    .sort()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.env.GCLOUD_PROJECT ??= process.env.PROJECT_ID ?? 'demo-book-club-local'
  const names = publicFunctionNames(createRequire(import.meta.url)(resolve('functions/lib/index.js')))
  if (names.length === 0) { console.error('No functions found. Build them first.'); process.exit(1) }
  console.log(names.join('\n'))
}
