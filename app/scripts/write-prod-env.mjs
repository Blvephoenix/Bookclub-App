#!/usr/bin/env node
// Writes .env.production.local from the Firebase project's own web app
// settings, so nobody has to copy values out of the console by hand.
// These values are public identifiers (they ship in every web page); real
// secrets live in Secret Manager and are never written here.
import { execSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const OPTIONAL = ['VITE_RECAPTCHA_SITE_KEY', 'VITE_GOOGLE_BOOKS_API_KEY', 'VITE_BOOKSHOP_AFFILIATE_ID', 'VITE_PRO_PRICE_LABEL', 'VITE_SAME_SITE_AUTH_HOSTS']

/** Accepts every shape `firebase apps:sdkconfig --json` has used. */
export function extractSdkConfig(output) {
  const parsed = typeof output === 'string' ? JSON.parse(output) : output
  const result = parsed?.result ?? parsed
  let config = result?.sdkConfig
  if (!config && typeof result?.fileContents === 'string') {
    const match = result.fileContents.match(/\{[\s\S]*\}/)
    if (match) config = JSON.parse(match[0])
  }
  if (!config && result?.apiKey) config = result
  if (!config?.apiKey || !config?.appId || !config?.projectId) {
    throw new Error('Could not read the web app settings from the Firebase CLI output.')
  }
  return config
}

export function envFileFor(config, env = {}) {
  const lines = [
    `VITE_FIREBASE_API_KEY=${config.apiKey}`,
    `VITE_FIREBASE_AUTH_DOMAIN=${config.authDomain ?? `${config.projectId}.firebaseapp.com`}`,
    `VITE_FIREBASE_PROJECT_ID=${config.projectId}`,
    `VITE_FIREBASE_APP_ID=${config.appId}`,
    'VITE_FIREBASE_USE_EMULATORS=false',
  ]
  for (const name of OPTIONAL) {
    const value = (env[name] ?? '').trim()
    if (value) lines.push(`${name}=${value}`)
  }
  return `${lines.join('\n')}\n`
}

function firebase(args) {
  const cli = process.env.FIREBASE_CLI_COMMAND || 'npx --yes firebase-tools@15.37.0'
  const output = execSync(`${cli} ${args} --json`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  return JSON.parse(output.slice(output.indexOf('{')))
}

function main() {
  const projectId = (process.env.PROJECT_ID ?? '').trim()
  if (!projectId || projectId.startsWith('demo-')) throw new Error('PROJECT_ID must be a real Firebase project.')
  const apps = firebase(`apps:list WEB --project ${projectId}`).result ?? []
  let appId = apps[0]?.appId
  if (!appId) {
    console.log('No web app registered yet; creating one named "LitSync".')
    appId = firebase(`apps:create WEB LitSync --project ${projectId}`).result?.appId
  }
  if (!appId) throw new Error('Could not find or create the Firebase web app.')
  const config = extractSdkConfig(firebase(`apps:sdkconfig WEB ${appId} --project ${projectId}`))
  writeFileSync('.env.production.local', envFileFor(config, process.env))
  console.log(`Wrote .env.production.local for ${config.projectId}.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main() } catch (error) { console.error(error.message); process.exit(1) }
}
