#!/usr/bin/env node
// Reads the output of a stopped `firebase deploy` and exits 0 only when every
// function that failed was deployed fine but refused public access by the
// organization's policy, which deploy-prod.sh then handles another way. Any
// other failure exits 1, so a broken deploy never looks like a working one.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function onlyBlockedByOrg(output) {
  // eslint-disable-next-line no-control-regex
  const lines = output.replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/)
  const refused = new Set(lines.flatMap((line) => /Failed to set the IAM Policy on the Service \S+\/services\/([\w-]+)/.exec(line)?.[1] ?? []))
  const failed = []
  let listing = false
  for (const line of lines) {
    if (/Functions deploy had errors with the following functions:/.test(line)) { listing = true; continue }
    if (!listing) continue
    const name = /^(?:\S+Z)?\s+(\w+)\([\w-]+\)\s*$/.exec(line)?.[1]
    if (name) failed.push(name.toLowerCase())
    else listing = false
  }
  return failed.length > 0 && failed.every((name) => refused.has(name))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(onlyBlockedByOrg(readFileSync(process.argv[2], 'utf8')) ? 0 : 1)
}
