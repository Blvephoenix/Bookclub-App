#!/usr/bin/env node
// Adds the site's own web addresses to Firebase Authentication's list of
// authorized domains, keeping everything already on the list.
const projectId = (process.env.PROJECT_ID ?? '').trim()
const token = (process.env.ACCESS_TOKEN ?? '').trim()
const wanted = (process.env.AUTH_DOMAINS ?? '').split(/[\s,]+/).filter(Boolean)
if (!projectId || !token || wanted.length === 0) { console.error('    Missing project, token or domains.'); process.exit(1) }

const base = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`
const headers = { Authorization: `Bearer ${token}`, 'X-Goog-User-Project': projectId, 'Content-Type': 'application/json' }

const current = await fetch(base, { headers })
if (!current.ok) { console.error(`    Could not read the sign-in settings (${current.status}).`); process.exit(1) }
const existing = (await current.json()).authorizedDomains ?? []
const missing = wanted.filter((domain) => !existing.includes(domain))
if (missing.length === 0) { console.log('    Already allowed.'); process.exit(0) }

const update = await fetch(`${base}?updateMask=authorizedDomains`, {
  method: 'PATCH', headers, body: JSON.stringify({ authorizedDomains: [...existing, ...missing] }),
})
if (!update.ok) { console.error(`    Could not update the sign-in settings (${update.status}).`); process.exit(1) }
console.log(`    Added: ${missing.join(', ')}`)
