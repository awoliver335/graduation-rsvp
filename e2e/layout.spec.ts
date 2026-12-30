import { expect, test, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { randomBytes } from 'node:crypto'

const sample = {
  ok: true, household: 'A family with a long last name ' + 'Z'.repeat(135), hasNote: false, revision: 0,
  events: [
    { id: 'demo', seats: 4, title: 'Sample celebration', date: '2031-10-23', status: 'Pending',
      count: 0, address: 'Example address ' + 'A'.repeat(105), venue: 'Sample venue',
      directions: 'Sample directions', parking: 'Sample parking', access: 'Example access', closed: false },
  ],
}

async function checkFit(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await page.locator('button, input, textarea, select, main a').evaluateAll(els =>
    els.filter(el => el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().height < 43.9)
      .map(el => el.tagName + ' ' + el.textContent))).toEqual([])
}

async function checkAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([])
}

for (const [width, height, scale] of [[360, 780, 1], [390, 844, 1], [768, 1024, 1], [1440, 900, 1],
  [720, 450, 2]]) {
  test.describe(width + 'px at ' + scale * 100 + '%', () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' })
    test('subpath, assets, action, keyboard flip, long names and tap targets', async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', err => errors.push(err.message))
      await page.goto('./')
      await expect(page.getByLabel('Enter invitation code')).toBeVisible()
      await checkFit(page)
      const action = page.getByRole('button', { name: 'RSVP', exact: true })
      if (scale === 1) await expect(action).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('article')).toHaveCount(0)
      expect(await page.evaluate(() => [...document.images].every(image => image.naturalWidth > 0))).toBe(true)
      expect(await page.evaluate(() => [...document.fonts].every(face => face.status === 'loaded'))).toBe(true)
      for (const file of ['favicon.svg', 'preview.png', 'paper.svg']) {
        const response = await page.request.get(file)
        expect(response.headers()['content-type']).toContain('image/')
      }
      const flip = page.getByRole('button', { name: 'Flip card' })
      await flip.focus()
      await page.keyboard.press('Space')
      await expect(flip).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByRole('heading', { name: 'Scouting report' })).toBeVisible()
      await expect(page.locator('.card')).toHaveCSS('transition-duration', '0s')
      await page.keyboard.press('Enter')
      await expect(flip).toHaveAttribute('aria-pressed', 'false')
      if (width === 390) await checkAxe(page)
      await page.route('https://script.google.com/**', route =>
        route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: sample }))
      await page.goto('./#invite=' + randomBytes(32).toString('base64url'))
      await expect(page.getByRole('article')).toBeVisible()
      if (scale === 1) await expect(action).toBeInViewport({ ratio: 1 })
      await action.focus()
      await page.keyboard.press('Enter')
      const yes = page.getByRole('radio', { name: 'Count me in' })
      await expect(yes).toBeFocused()
      await expect(yes).not.toBeChecked()
      await page.keyboard.press('Space')
      await expect(yes).toBeChecked()
      await checkFit(page)
      if (width === 1440 || width === 390) await checkAxe(page)
      expect(errors).toEqual([])
    })
  })
}

test('a slow illustration never blocks the response controls', async ({ page }) => {
  await page.route('**/coliseum.svg', route => route.abort())
  await page.route('https://script.google.com/**', route => route.fulfill({ json: sample }))
  await page.goto('./#invite=' + randomBytes(32).toString('base64url'))
  await page.getByRole('button', { name: 'RSVP', exact: true }).click()
  await expect(page.getByRole('radio').first()).toBeFocused()
})
