import { expect, test, type Locator, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type jsQR from 'jsqr'

const baseUrl = 'https://awoliver335.github.io/graduation-rsvp/'
const dialog = readFileSync('google-apps-script/Print.html', 'utf8')
const decoder = createRequire(import.meta.url).resolve('jsqr')
const household = (name: string, code: string) => ({
  name, code, token: randomBytes(32).toString('base64url'),
})

// Emulate Apps Script's escaped HTML attribute and the Sheets dialog's clipboard restrictions.
async function openDialog(page: Page, households: ReturnType<typeof household>[]) {
  const data = JSON.stringify({ baseUrl, households })
    .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
  await page.setContent(dialog.replace('<?= JSON.stringify(printData) ?>', () => data))
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
    window.print = () => window.dispatchEvent(new Event('beforeprint'))
  })
  await page.addScriptTag({ path: decoder })
}

// Read actual pixels from a print-media screenshot, independently of the SVG encoder.
async function scan(label: Locator) {
  const png = (await label.locator('svg').screenshot()).toString('base64')
  return label.evaluate(async (_, png) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const { width, height } = image
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const { data } = ctx.getImageData(0, 0, width, height)
    const decode: typeof jsQR = Reflect.get(window, 'jsQR')
    return decode(data, width, height)?.data
  }, png)
}

test.use({ viewport: { width: 850, height: 680 }, deviceScaleFactor: 2 })

test('personal label opens its household in a fresh guest browser', async ({ page, context }) => {
  const guest = household('Avery & Co.', 'TEST-ABCD-EFGH-JKLM')
  const other = household('Other family', 'TEST-WXYZ-ABCD-EFGH')
  await openDialog(page, [guest, other])
  await expect(page.getByRole('button', { name: 'Print labels' })).toBeDisabled()
  await page.getByRole('checkbox', { name: /Avery/ }).check()
  await page.getByRole('button', { name: /Copy link for Avery/ }).click()
  const copied = await page.locator('#source').inputValue()
  await page.getByRole('button', { name: 'Print labels' }).click()
  await page.emulateMedia({ media: 'print' })
  const label = page.locator('#sheet .ticket')
  await expect(label).toHaveCount(1)
  await expect(label).toContainText(guest.code)
  const scanned = await scan(label)
  expect(scanned === baseUrl + '#invite=' + guest.token && scanned === copied).toBe(true)

  // Substitute only the deployed origin for the local Pages build. No live network request.
  const browser = await context.newPage()
  await browser.route('https://script.google.com/**', async route => {
    const request = route.request()
    const body = new URLSearchParams(request.postData() || '')
    const valid = request.method() === 'POST' && body.get('credential') === guest.token
      && body.get('action') === 'lookup' && !new URL(request.url()).search
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: valid ? {
        ok: true, household: guest.name, revision: 0, hasNote: false,
        events: [{ id: 'test', title: 'Sample event', seats: 1, closed: false, status: 'Pending', count: 0 }],
      } : { ok: false, error: 'invalid' },
    })
  })
  const { pathname, hash } = new URL(scanned!)
  await browser.goto(pathname + hash)
  await expect(browser.getByText(guest.name, { exact: false }).first()).toBeVisible()
})

test('generic labels share a site QR and retain distinct codes across filtered selections', async ({ page }) => {
  const guests = [
    household('First <b> & "friends"', 'TEST-ABCD-EFGH-JKLM'),
    household('Second ' + 'L'.repeat(170), 'TEST-ABCD-EFGH-WXYZ'),
    household('Third', 'TEST-ABCD-EFGH-RSTU'),
  ]
  await openDialog(page, guests)
  await expect(page.locator('#roster b')).toHaveCount(0)
  await page.getByRole('checkbox', { name: /First/ }).check()
  await page.getByRole('searchbox').fill('Second')
  await page.getByRole('checkbox', { name: /Select all/ }).check()
  await expect(page.getByText('2 selected')).toBeVisible()
  await page.getByRole('radio', { name: /Generic/ }).check()
  await page.getByRole('button', { name: 'Print labels' }).click()
  await page.emulateMedia({ media: 'print' })
  const labels = page.locator('#sheet .ticket')
  await expect(labels).toHaveCount(2)
  await expect(page.locator('.controls')).toBeHidden()
  for (const [i, label] of (await labels.all()).entries()) {
    await expect(label).toContainText(guests[i].name)
    await expect(label).toContainText(guests[i].code)
    await expect(label).toContainText('Scan to RSVP for your household.')
    expect(await scan(label)).toBe(baseUrl)
  }
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
})
