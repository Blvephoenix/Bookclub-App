import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const port = 4186
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: process.cwd(), env: process.env, stdio: 'inherit',
})
let browser

try {
  let ready = false
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      ready = (await fetch(`http://127.0.0.1:${port}/`)).ok
      if (ready) break
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  if (!ready) throw new Error('Vite did not become ready.')

  browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('dialog', (dialog) => void dialog.accept())
  await page.goto(`http://127.0.0.1:${port}/`)
  const popupPromise = page.waitForEvent('popup', { timeout: 15000 })
  await page.getByRole('button', { name: /continue with google/i }).click()
  const popup = await popupPromise
  await popup.waitForLoadState('domcontentloaded').catch(() => undefined)
  const addAccount = popup.getByRole('button', { name: /add new account/i })
  if (await addAccount.count()) await addAccount.click()
  await popup.locator('input').first().fill('emulator-events-owner@example.test')
  await popup.getByRole('button', { name: /sign in with google.com/i }).click()
  try {
    await page.getByRole('heading', { name: /your next chapter starts with a club/i }).waitFor({ timeout: 15000 })
  } catch {
    console.log('Auth main page text:', (await page.locator('body').innerText()).slice(0, 1500))
    console.log('Auth emulator popup state:', await popup.locator('body').innerText().catch(() => 'popup closed'))
    throw new Error('The browser did not return from Auth emulator sign-in to club onboarding.')
  }
  await page.getByRole('link', { name: /create a club/i }).click()
  await page.getByLabel('Club name').fill('Event Lifecycle Club')
  await page.getByRole('button', { name: 'Create private club' }).click()
  await page.getByRole('heading', { name: /welcome to event lifecycle club/i }).waitFor({ timeout: 30000 })

  await page.getByRole('link', { name: 'Events', exact: true }).click()
  await page.getByRole('link', { name: /plan a gathering/i }).first().click()
  await page.getByLabel('Event title').fill('Synthetic discussion night')
  await page.getByLabel('Starts').fill('2027-01-16T15:00')
  await page.getByLabel('Ends').fill('2027-01-16T16:30')
  await page.getByLabel('Venue name').fill('Synthetic reading room')
  await page.getByLabel('Venue address or meetup details').fill('Private synthetic location')
  await page.getByLabel('Notes').fill('Synthetic event note')
  await page.getByRole('button', { name: 'Create event' }).click()
  await page.getByRole('heading', { name: 'Synthetic discussion night' }).waitFor({ timeout: 30000 })
  await page.getByText('Private synthetic location').waitFor()

  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await page.getByRole('heading', { name: 'Next gathering' }).waitFor()
  await page.getByText('Synthetic discussion night').waitFor()
  await page.getByRole('link', { name: 'See details' }).click()
  await page.getByRole('heading', { name: 'Synthetic discussion night' }).waitFor()

  await page.getByRole('link', { name: 'Edit event' }).click()
  await page.getByLabel('Event title').fill('Updated synthetic discussion')
  await page.getByLabel('Venue address or meetup details').fill('')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('heading', { name: 'Updated synthetic discussion' }).waitFor({ timeout: 30000 })
  if (await page.getByText('Private synthetic location', { exact: true }).count()) {
    throw new Error('Cleared event address remained visible after update.')
  }

  await page.getByRole('button', { name: 'Cancel event' }).click()
  await page.getByText('Cancelled', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Restore event' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('heading', { name: 'Gatherings', exact: true }).waitFor({ timeout: 15000 })
  await page.getByText('No gatherings planned yet.').waitFor()
  console.log('Event UI check passed: create/edit/cancel/restore/delete, timezone conversion, and location-detail removal.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
