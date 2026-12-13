import assert from 'node:assert/strict'
import { test } from 'node:test'
import { envFileFor, extractSdkConfig } from './write-prod-env.mjs'

const config = { apiKey: 'k', appId: '1:2:web:3', projectId: 'p', authDomain: 'p.firebaseapp.com' }

test('reads sdkConfig, fileContents and bare shapes', () => {
  assert.deepEqual(extractSdkConfig({ status: 'success', result: { sdkConfig: config } }), config)
  assert.deepEqual(extractSdkConfig(JSON.stringify({ result: { fileContents: `firebase.initializeApp(${JSON.stringify(config)});` } })), config)
  assert.deepEqual(extractSdkConfig({ result: config }), config)
  assert.throws(() => extractSdkConfig({ result: {} }))
})

test('writes only public values and skips empty optionals', () => {
  const file = envFileFor(config, { VITE_PRO_PRICE_LABEL: '$3 a month', VITE_RECAPTCHA_SITE_KEY: ' ' })
  assert.match(file, /VITE_FIREBASE_API_KEY=k\n/)
  assert.match(file, /VITE_FIREBASE_USE_EMULATORS=false\n/)
  assert.match(file, /VITE_PRO_PRICE_LABEL=\$3 a month\n/)
  assert.doesNotMatch(file, /RECAPTCHA/)
})
