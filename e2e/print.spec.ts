import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { QRCode } from 'jsqr'

const baseUrl = 'https://awoliver335.github.io/graduation-rsvp/'
const dialog = readFileSync('google-apps-script/Print.html', 'utf8')
const decoder = createRequire(import.meta.url).resolve('jsqr')

// Reproduce Apps Script's escaped template attribute and RPC surface locally.
// Assertions concern payload shape only. Never persist real invitation data.
async function openDialog(page: Page, host: object) {
  const data = JSON.stringify(host).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
  await page.setContent(dialog.replace('<?= JSON.stringify(hostData) ?>', () => data))
  await page.evaluate(() => {
    const calls: object[] = []
    Reflect.set(window, 'calls', calls)
    const run = {
      withFailureHandler(failure: () => void) {
        return { withSuccessHandler: (success: (reply: object) => void) => ({
          hostUpdate: (request: object) => {
            calls.push(request)
            if (Reflect.get(window, 'fail')) failure()
            else success({ ok: true, message: 'Changes saved.' })
          },
        }) }
      },
    }
    Reflect.set(window, 'google', { script: { run } })
    window.print = () => window.dispatchEvent(new Event('beforeprint'))
  })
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
    const decode: (pixels: Uint8ClampedArray, width: number, height: number) => QRCode | null = Reflect.get(window, 'jsQR')
    return decode(data, width, height)?.data
  }, png)
}

test.use({ viewport: { width: 670, height: 680 }, deviceScaleFactor: 2 })

test('single universal print label has a blank code line and no private data', async ({ page }) => {
  await openDialog(page, { mode: 'print', baseUrl, record: { name: 'Private name' } })
  await page.addScriptTag({ path: decoder })
  await page.getByRole('button', { name: 'Print site QR' }).click()
  await page.emulateMedia({ media: 'print' })
  const ticket = page.locator('#ticket')
  await expect(ticket).toBeVisible()
  await expect(page.locator('svg')).toHaveCount(1)
  await expect(ticket.locator('.blank')).toHaveText('Invitation code')
  await expect(ticket).not.toContainText('Private name')
  await expect(page.locator('input, form')).toHaveCount(0)
  await expect(page.locator('button:visible')).toHaveCount(0)
  expect(await scan(ticket)).toBe(baseUrl)
  expect(await page.evaluate(() => Reflect.get(window, 'calls').length)).toBe(0)
})

test('manage codes masks generated values, rejects equivalent codes and requires confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await openDialog(page, { mode: 'codes', fridaySet: false, saturdaySet: false })
  const friday = page.locator('#friday')
  const saturday = page.locator('#saturday')
  const confirm = page.getByRole('checkbox')
  const save = page.getByRole('button', { name: 'Save invitation codes' })
  await page.getByRole('button', { name: 'Generate Friday code' }).click()
  await expect(friday).toHaveAttribute('type', 'password')
  const generated = await friday.inputValue()
  expect(/^([A-HJ-NP-Z2-9]{4}-){2}[A-HJ-NP-Z2-9]{4}$/.test(generated)).toBe(true)
  await page.getByRole('button', { name: 'Show Friday code' }).click()
  await expect(friday).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Hide Friday code' }).click()
  await saturday.fill(generated.toLowerCase().replaceAll('-', ' ‑ '))
  await confirm.check()
  await save.click()
  await expect(page.getByRole('status')).toContainText('distinct')
  await saturday.fill('Saturday')
  await confirm.check()
  await save.click()
  await expect(page.getByRole('status')).toContainText('day names')
  await confirm.check()
  await page.getByRole('button', { name: 'Generate Saturday code' }).click()
  await expect(confirm).not.toBeChecked()
  await save.click()
  expect(await page.evaluate(() => Reflect.get(window, 'calls').length)).toBe(0)
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  await confirm.check()
  await save.click()
  await expect(page.getByRole('status')).toContainText('Changes saved')
  await expect(page.locator('input')).toHaveCount(0)
  expect(await page.evaluate(() => {
    const [request] = Reflect.get(window, 'calls')
    return request.action === 'codes' && request.confirmed && request.friday !== request.saturday
  })).toBe(true)
})

test('rotating a single code preserves the other and handles unconfirmed saves', async ({ page }) => {
  await openDialog(page, { mode: 'codes', fridaySet: true, saturdaySet: true })
  await expect(page.locator('#friday')).toHaveValue('')
  await expect(page.locator('#saturday')).toHaveValue('')
  await page.evaluate(() => Reflect.set(window, 'fail', true))
  await page.getByRole('button', { name: 'Generate Saturday code' }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Save invitation codes' }).click()
  await expect(page.getByRole('status')).toContainText('Couldn’t confirm')
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  expect(await page.evaluate(() => {
    const [request] = Reflect.get(window, 'calls')
    return request.action === 'codes' && request.friday === '' && request.saturday.length > 0
  })).toBe(true)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('form')).toBeHidden()
})

test('owner corrections bind the selected ID and revision and clear hidden companions', async ({ page }) => {
  const record = {
    id: 'sample-record', group: 'Friday', revision: 3,
    name: 'Test <img> Guest', email: 'sample@example.org', note: 'Test note',
    answers: [
      { id: 'ceremony', status: 'Closed', count: 0, companion: '' },
      { id: 'dinner', status: 'Yes', count: 2, companion: 'Test Companion' },
    ],
  }
  await openDialog(page, { mode: 'correct', test: true, record })
  await expect(page.locator('#record-info')).toContainText('Test · Friday')
  await expect(page.locator('#record-info img')).toHaveCount(0)
  await expect(page.locator('#answers fieldset')).toHaveCount(2)
  const ceremony = page.getByRole('group', { name: 'Ceremony' })
  const dinner = page.getByRole('group', { name: 'Dinner' })
  await ceremony.getByRole('combobox').selectOption('Yes')
  await ceremony.getByRole('spinbutton').fill('3')
  await dinner.getByRole('spinbutton').fill('3')
  expect(await dinner.locator('input[type=number]').evaluate(el => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true)
  await dinner.getByRole('spinbutton').fill('2')
  const companion = dinner.getByLabel('Companion’s full name')
  await expect(companion).toHaveValue('')
  await companion.fill('New Companion')
  await dinner.getByRole('combobox').selectOption('No')
  await expect(companion).toBeHidden()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Save correction' }).click()
  await expect(page.getByRole('status')).toContainText('Changes saved')
  expect(await page.evaluate(() => Reflect.get(window, 'calls'))).toEqual([{
    action: 'correct', confirmed: true, ...record,
    answers: [{ id: 'ceremony', status: 'Yes', count: 3, companion: '' },
      { id: 'dinner', status: 'No', count: 0, companion: '' }],
  }])
})
