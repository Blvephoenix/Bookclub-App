import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { invitePageHtml } from './scripts/invite-preview.mjs'

/** Writes join.html next to index.html, with the preview used for invitation links. */
function invitationPage(): Plugin {
  let outDir = 'dist'
  return {
    name: 'litsync-invitation-page',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir) },
    closeBundle() { writeFileSync(resolve(outDir, 'join.html'), invitePageHtml(readFileSync(resolve(outDir, 'index.html'), 'utf8'))) },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), invitationPage()],
  build: {
    rolldownOptions: {
      output: {
        // The Firebase SDK is the largest part of the signed-in shell. Split it
        // into per-product chunks so the browser can cache them independently
        // and no single chunk trips the default 500 kB warning.
        codeSplitting: {
          groups: [
            {
              name: 'firebase-auth',
              test: /[\\/]node_modules[\\/](?:@firebase[\\/]auth|firebase[\\/]auth)[\\/]/,
            },
            {
              name: 'firebase-firestore',
              test: /[\\/]node_modules[\\/](?:@firebase[\\/]firestore|firebase[\\/]firestore)[\\/]/,
            },
            {
              name: 'firebase-functions',
              test: /[\\/]node_modules[\\/](?:@firebase[\\/]functions|firebase[\\/]functions)[\\/]/,
            },
            {
              name: 'firebase-app',
              test: /[\\/]node_modules[\\/](?:@firebase[\\/]app|firebase[\\/]app)[\\/]/,
            },
            {
              name: 'firebase-support',
              test: /[\\/]node_modules[\\/]@firebase[\\/]/,
            },
          ],
        },
      },
    },
  },
})
