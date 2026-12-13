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

  // Uses Playwright's own browser unless CHROME_PATH points at an installed Chrome/Chromium.
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    headless: true,
    args: ['--no-sandbox'],
  })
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

  // This script cannot reach the internet, so books are added with "Add it yourself"
  // rather than picked from the live web results.
  const openBooks = async () => {
    await page.locator('a[href="/books"]').first().click()
    await page.waitForURL((url) => url.pathname === '/books', { timeout: 15000 })
  }
  const openIdeas = async () => {
    await page.locator('a[href="/recommendations"]').first().click()
    await page.waitForURL((url) => url.pathname === '/recommendations', { timeout: 15000 })
  }

  await openBooks()
  await page.getByText(/No books have been added yet/).waitFor()
  await page.getByRole('link', { name: /add a book we’ve read/i }).first().click()
  await page.getByLabel('Find a book').fill('The Synthetic Shelf')
  await page.getByRole('button', { name: /add it yourself/i }).click()
  await page.getByLabel('Title', { exact: true }).fill('The Synthetic Shelf')
  await page.getByLabel('Author(s)').fill('Ada Example, Ben Example')
  await page.getByLabel('Year published').fill('2026')
  await page.getByLabel('ISBN-13').fill('9780306406157')
  await page.getByLabel('Month read').fill('2026-11')
  await page.getByLabel('Club notes').fill('A synthetic discussion note.')
  await page.getByRole('button', { name: 'Add to books we’ve read' }).click()
  try {
    await page.getByRole('link', { name: 'The Synthetic Shelf' }).first().waitFor({ timeout: 30000 })
  } catch {
    console.log('Reading entry page text:', (await page.locator('body').innerText()).slice(0, 2500))
    throw new Error('The book the club read was not saved.')
  }
  await page.getByText('Read Nov 2026').waitFor()
  await page.getByText('A synthetic discussion note.').waitFor()

  // Suggest the same book: it must be offered from "Already in your club", not saved twice.
  await openIdeas()
  await page.getByRole('link', { name: /suggest a book/i }).first().click()
  await page.getByLabel('Find a book').fill('synthetic shelf')
  await page.getByRole('heading', { name: 'Already in your club' }).waitFor()
  await page.getByRole('button', { name: /The Synthetic Shelf/i }).click()
  await page.getByLabel('Why this book?').fill('We already have this one saved.')
  await page.getByRole('button', { name: 'Suggest this book' }).click()
  await page.waitForURL((url) => url.pathname === '/recommendations', { timeout: 30000 })
  await page.getByRole('link', { name: 'The Synthetic Shelf' }).first().waitFor({ timeout: 30000 })
  await page.getByText('Suggested by').waitFor()

  await page.getByLabel(/Status of The Synthetic Shelf/).selectOption('shortlisted')
  await page.locator('.bk-status.status-shortlisted').waitFor()

  await page.getByRole('link', { name: /edit the note for/i }).click()
  await page.getByLabel('Why this book?').fill('Updated book idea note.')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.waitForURL((url) => url.pathname === '/recommendations', { timeout: 30000 })
  await page.getByText('Updated book idea note.').waitFor({ timeout: 30000 })

  // The book's own page: rate it, then correct its details.
  await page.getByRole('link', { name: 'The Synthetic Shelf' }).first().click()
  await page.getByRole('heading', { name: 'The Synthetic Shelf', level: 1 }).waitFor({ timeout: 15000 })
  await page.getByRole('radio', { name: '5 stars' }).click()
  await page.getByLabel(/Your thought in a sentence/).fill('A synthetic one-line review.')
  await page.getByRole('button', { name: 'Save my rating' }).click()
  await page.getByText('A synthetic one-line review.').waitFor({ timeout: 30000 })
  await page.getByRole('link', { name: 'Buy from Bookshop.org' }).waitFor()

  await page.getByRole('link', { name: 'Edit book details' }).click()
  await page.getByLabel('Title', { exact: true }).fill('The Synthetic Shelf, Corrected')
  await page.getByRole('button', { name: 'Save book details' }).click()
  await page.getByRole('heading', { name: 'The Synthetic Shelf, Corrected', level: 1 }).waitFor({ timeout: 30000 })

  // Current read (needs the updateClub function in the emulator).
  await page.getByRole('button', { name: 'Set as current read' }).click()
  await page.getByText('Currently reading').first().waitFor({ timeout: 30000 })
  await openBooks()
  await page.getByRole('heading', { name: 'The Synthetic Shelf, Corrected' }).waitFor({ timeout: 30000 })
  await page.getByRole('tab', { name: /All saved books/ }).click()
  await page.getByRole('link', { name: /Edit details of The Synthetic Shelf, Corrected/ }).waitFor()

  await openIdeas()
  await page.getByRole('link', { name: 'The Synthetic Shelf, Corrected' }).first().waitFor({ timeout: 30000 })
  await page.getByRole('heading', { name: /vote on our next read/i }).waitFor()
  console.log('Books UI check passed: adding a book by hand, books we’ve read, reusing a saved book, book ideas and status, ratings, editing details, and the current read.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
