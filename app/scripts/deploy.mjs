#!/usr/bin/env node
// Safe deploy wrapper. It never hardcodes a project and refuses emulator/demo
// projects so a real deployment can only happen after the owner explicitly
// supplies a production/staging project ID.
//
// Usage:
//   FIREBASE_PROJECT_ID=my-real-project node scripts/deploy.mjs hosting
//   FIREBASE_PROJECT_ID=my-real-project node scripts/deploy.mjs firestore
//   FIREBASE_PROJECT_ID=my-real-project node scripts/deploy.mjs functions
//   FIREBASE_PROJECT_ID=my-real-project node scripts/deploy.mjs all
//
// This script only prepares the command. It does not change any Firebase
// console settings, enable providers, or grant approvals.

import { spawnSync } from 'node:child_process'

const FIREBASE_TOOLS = ['--yes', 'firebase-tools@15.37.0']
const target = (process.argv[2] ?? '').trim()
const projectId = (process.env.FIREBASE_PROJECT_ID ?? '').trim()

const targets = {
  hosting: ['deploy', '--only', 'hosting'],
  firestore: ['deploy', '--only', 'firestore'],
  functions: ['deploy', '--only', 'functions'],
  all: ['deploy', '--only', 'hosting,firestore,functions'],
}

if (!targets[target]) {
  console.error('Choose a deploy target: hosting, firestore, functions, or all.')
  process.exit(1)
}

if (!projectId) {
  console.error('FIREBASE_PROJECT_ID is required. Refusing to use the emulator demo project.')
  console.error('Example: FIREBASE_PROJECT_ID=my-staging-project node scripts/deploy.mjs hosting')
  process.exit(1)
}

if (projectId === 'demo-book-club-local' || projectId.startsWith('demo-')) {
  console.error(`Refusing to deploy to emulator/demo project "${projectId}".`)
  process.exit(1)
}

console.log(`Preparing Firebase deploy for project "${projectId}" (${target}).`)
console.log('Reminder: the owner must have approved this project, its Auth/Google provider,')
console.log('billing/quotas, and hosting domain before this command is run.')

const result = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  [...FIREBASE_TOOLS, ...targets[target], '--project', projectId],
  { stdio: 'inherit' },
)

process.exit(result.status ?? 1)
