import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const port = 4187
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
  const popupPromise = page.waitForEvent('popup', { timeout: 30000 })
  await page.getByRole('button', { name: /continue with google/i }).click()
  const popup = await popupPromise
  await popup.waitForLoadState('domcontentloaded').catch(() => undefined)
  const addAccount = popup.getByRole('button', { name: /add new account/i })
  if (await addAccount.count()) await addAccount.click()
  await popup.locator('input').first().fill('emulator-books-owner@example.test')
  await popup.getByRole('button', { name: /sign in with google.com/i }).click()
  try {
    await page.getByRole('heading', { name: /your next chapter starts with a club/i }).waitFor({ timeout: 30000 })
  } catch {
    console.log('Auth main page text:', (await page.locator('body').innerText()).slice(0, 1500))
    console.log('Auth emulator popup state:', await popup.locator('body').innerText().catch(() => 'popup closed'))
    throw new Error('The browser did not return from Auth emulator sign-in to club onboarding.')
  }
  await page.getByRole('link', { name: /create a club/i }).click()
  await page.getByLabel('Club name').fill('Book Catalog Club')
  await page.getByRole('button', { name: 'Create private club' }).click()
  try {
    await page.getByRole('heading', { name: /welcome to book catalog club/i }).waitFor({ timeout: 30000 })
  } catch {
    console.log('Club creation page text:', (await page.locator('body').innerText()).slice(0, 2500))
    throw new Error('The browser did not reach the new club after creation.')
  }

  await page.getByRole('link', { name: 'Books we’ve read', exact: true }).click()
  await page.getByText('No books have been added to the club’s reading history yet.').waitFor()
  await page.getByRole('link', { name: /add a club read/i }).click()
  await page.getByRole('button', { name: /add a book manually/i }).click()
  await page.getByLabel('Title', { exact: true }).fill('The Synthetic Shelf')
  await page.getByLabel('Author(s)').fill('Ada Example, Ben Example')
  await page.getByLabel('Publication date or year').fill('2026')
  await page.getByLabel('ISBN-13').fill('9780306406157')
  await page.getByLabel('Month read').fill('2026-11')
  await page.getByLabel('Club notes').fill('A synthetic discussion note.')
  await page.getByRole('button', { name: 'Add to reading history' }).click()
  try {
    await page.getByRole('heading', { name: 'The Synthetic Shelf' }).first().waitFor({ timeout: 30000 })
  } catch {
    console.log('Reading entry page text:', (await page.locator('body').innerText()).slice(0, 2500))
    throw new Error('The reading-history entry was not saved.')
  }
  await page.getByText('Read Nov 2026').waitFor()
  await page.getByText('A synthetic discussion note.').waitFor()

  await page.getByRole('link', { name: 'Book ideas', exact: true }).click()
  await page.getByRole('link', { name: /suggest a book/i }).click()
  await page.getByLabel('Find a saved book').fill('synthetic shelf')
  await page.getByRole('button', { name: /The Synthetic Shelf/i }).click()
  await page.getByLabel('Why this book?').fill('Reuse the saved catalog record.')
  await page.getByRole('button', { name: 'Suggest this book' }).click()
  await page.waitForURL((url) => url.pathname === '/recommendations', { timeout: 30000 })
  await page.getByRole('heading', { name: 'The Synthetic Shelf' }).first().waitFor({ timeout: 30000 })
  await page.getByText('Suggested by').waitFor()

  await page.locator('.inline-status select').selectOption('shortlisted')
  await page.locator('.status-pill.status-shortlisted').waitFor()

  await page.getByRole('link', { name: 'Edit note' }).click()
  await page.getByLabel('Why this book?').fill('Updated recommendation note.')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.waitForURL((url) => url.pathname === '/recommendations', { timeout: 30000 })
  await page.getByText('Updated recommendation note.').waitFor({ timeout: 30000 })

  await page.getByRole('link', { name: 'Books we’ve read', exact: true }).click()
  await page.waitForURL((url) => url.pathname === '/books', { timeout: 15000 })
  try {
    await page.getByRole('link', { name: 'Correct details' }).first().click({ timeout: 15000 })
  } catch {
    console.log('Catalog page text:', (await page.locator('body').innerText()).slice(0, 3000))
    throw new Error('The catalog did not offer a book correction link.')
  }
  await page.getByLabel('Title', { exact: true }).fill('The Synthetic Shelf, Corrected')
  await page.getByRole('button', { name: 'Save book details' }).click()
  await page.getByRole('heading', { name: 'The Synthetic Shelf, Corrected' }).first().waitFor({ timeout: 30000 })

  await page.getByRole('link', { name: 'Book ideas', exact: true }).click()
  await page.getByRole('heading', { name: 'The Synthetic Shelf, Corrected' }).first().waitFor({ timeout: 30000 })
  console.log('Books UI check passed: manual catalog entry, reading history, catalog reuse, recommendation editing/status, and metadata correction.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
