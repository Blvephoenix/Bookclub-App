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

  // Uses Playwright's own browser unless CHROME_PATH points at a Chrome/Chromium install.
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    headless: true,
    args: ['--no-sandbox'],
  })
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

  // In-app confirmation dialogs (useConfirm). Falls back to the native dialog handler above.
  async function confirmWith(label) {
    await page.getByRole('dialog').getByRole('button', { name: label }).click({ timeout: 4000 }).catch(() => undefined)
  }

  // --- Plan a gathering -----------------------------------------------------
  await page.getByRole('link', { name: /^(events|gatherings)$/i }).first().click()
  await page.getByRole('heading', { name: 'Gatherings', exact: true }).waitFor({ timeout: 15000 })
  await page.getByRole('link', { name: /plan a gathering/i }).first().click()
  await page.getByLabel('Name of the gathering').fill('Synthetic discussion night')
  await page.getByLabel('Starts').fill('2027-01-16T15:00')
  await page.getByLabel(/^Ends/).fill('2027-01-16T16:30')
  await page.getByText(/Time zone:/).waitFor()
  await page.getByLabel(/^Venue/).fill('Synthetic reading room')
  await page.getByLabel(/^Address or directions/).fill('Private synthetic location')
  await page.getByLabel(/^What to bring/).fill('A synthetic snack to share')
  await page.getByLabel(/^Anything else to know/).fill('Synthetic event note')

  // Host: the only member is suggested and preselected; "No host yet" is offered.
  const hostSelect = page.getByLabel('Host')
  await page.getByText(/^Suggested: /).waitFor({ timeout: 15000 })
  const hostOptions = await hostSelect.locator('option').allInnerTexts()
  if (!hostOptions.includes('No host yet')) throw new Error('The Host list is missing the "No host yet" choice.')
  if (!(await hostSelect.inputValue())) throw new Error('The suggested host was not preselected on a new gathering.')
  await page.getByLabel(/^Book we’re discussing/).waitFor()

  await page.getByRole('button', { name: 'Save gathering' }).click()
  await page.getByRole('heading', { name: 'Synthetic discussion night' }).waitFor({ timeout: 30000 })
  await page.getByText('Private synthetic location').waitFor()
  await page.getByText('A synthetic snack to share').waitFor()
  await page.getByText(/^Hosted by /).first().waitFor()

  // --- Add to calendar ------------------------------------------------------
  const googleLink = page.getByRole('link', { name: /google calendar/i })
  const googleHref = (await googleLink.getAttribute('href')) ?? ''
  if (!googleHref.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE') || !googleHref.includes('dates=')) {
    throw new Error(`Unexpected Google Calendar link: ${googleHref}`)
  }
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 })
  await page.getByRole('button', { name: 'Add to calendar' }).click()
  const download = await downloadPromise
  if (download.suggestedFilename() !== 'Synthetic discussion night.ics') {
    throw new Error(`Unexpected calendar file name: ${download.suggestedFilename()}`)
  }

  // --- Reply (RSVP) and bring-a-dish -----------------------------------------
  const going = page.getByRole('button', { name: 'Going', exact: true })
  const maybe = page.getByRole('button', { name: 'Maybe', exact: true })
  const cannot = page.getByRole('button', { name: 'Can’t make it', exact: true })
  await going.click()
  await page.getByText('Your reply is saved: Going.').waitFor({ timeout: 15000 })
  if ((await going.getAttribute('aria-pressed')) !== 'true') throw new Error('"Going" was not marked as the chosen reply.')
  await page.getByText('1 going', { exact: true }).waitFor()
  await page.getByLabel(/I’m bringing/).fill('Synthetic lemon bars')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText(/— Synthetic lemon bars/).first().waitFor({ timeout: 15000 })
  await maybe.click()
  await page.getByText('1 maybe', { exact: true }).waitFor({ timeout: 15000 })
  await page.getByText(/— Synthetic lemon bars/).first().waitFor()
  await cannot.click()
  await page.getByText('1 can’t make it', { exact: true }).waitFor({ timeout: 15000 })
  if (await page.getByText(/— Synthetic lemon bars/).count()) throw new Error('The dish stayed listed after replying "Can’t make it".')
  await going.click()
  await page.getByText('1 going', { exact: true }).waitFor({ timeout: 15000 })

  // The list shows the going count and the member's own reply.
  await page.getByRole('link', { name: /all gatherings/i }).click()
  const card = page.getByRole('listitem').filter({ hasText: 'Synthetic discussion night' }).first()
  await card.getByText('1 going').waitFor({ timeout: 15000 })
  await card.getByText('You’re going').waitFor()
  await card.getByText(/^Hosted by /).waitFor()
  await card.getByRole('link', { name: 'Synthetic discussion night' }).click()
  await page.getByRole('heading', { name: 'Synthetic discussion night' }).waitFor()

  // --- Edit: rename, clear the address, remove the host -----------------------
  await page.getByRole('link', { name: 'Edit gathering' }).click()
  await page.getByLabel('Name of the gathering').fill('Updated synthetic discussion')
  await page.getByLabel(/^Address or directions/).fill('')
  await page.getByLabel('Host').selectOption({ label: 'No host yet' })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('heading', { name: 'Updated synthetic discussion' }).waitFor({ timeout: 30000 })
  if (await page.getByText('Private synthetic location', { exact: true }).count()) {
    throw new Error('Cleared event address remained visible after update.')
  }
  if (await page.getByText(/^Hosted by /).count()) throw new Error('The host remained after choosing "No host yet".')
  await page.getByText('1 going', { exact: true }).waitFor()

  // --- Cancel, restore, delete -------------------------------------------------
  await page.getByRole('button', { name: 'Cancel gathering' }).click()
  await confirmWith('Yes, cancel it')
  await page.getByText('This gathering has been cancelled.').waitFor({ timeout: 15000 })
  if (await page.getByRole('button', { name: 'Going', exact: true }).count()) throw new Error('Reply buttons are still shown on a cancelled gathering.')
  await page.getByRole('button', { name: 'Restore gathering' }).click()
  await page.getByRole('button', { name: 'Going', exact: true }).waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmWith('Delete for good')
  await page.getByRole('heading', { name: 'Gatherings', exact: true }).waitFor({ timeout: 15000 })
  await page.getByText('No gatherings planned yet.').waitFor()
  console.log('Event UI check passed: plan (host suggestion, what to bring), add to calendar, RSVP + bring-a-dish, edit (clear address/host), cancel/restore/delete.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
