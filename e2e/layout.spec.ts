import { expect, test, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { randomBytes } from 'node:crypto'

const sample = {
  ok: true, group: 'Saturday', mode: 'Test', revision: 0,
  events: [
    { id: 'party', title: 'Sample celebration', date: '2031-10-23', address: 'Example address ' + 'A'.repeat(105), venue: 'Sample venue',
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

for (const [width, height, scale] of [[360, 780, 1], [390, 844, 1], [768, 1024, 1], [1440, 1093, 1], [844, 390, 1],
  [320, 568, 1], [720, 450, 2]]) {
  test.describe(width + 'px at ' + scale * 100 + '%', () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' })
    test('subpath, assets, action, keyboard flip, long addresses and tap targets', async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', err => errors.push(err.message))
      await page.goto('./')
      await expect(page.getByLabel('Enter invitation code')).toBeVisible()
      await checkFit(page)
      const action = page.getByRole('button', { name: 'RSVP', exact: true })
      if (scale === 1) await expect(action).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('article')).toHaveCount(0)
      const horse = page.locator('.rider')
      await expect(horse).toHaveCount(1)
      if (width === 390 || width === 1440) await expect(horse).toBeInViewport({ratio: 1})
      const riderBox = (await horse.boundingBox())!
      const cardBox = (await page.locator('.card').boundingBox())!
      expect(riderBox.x + riderBox.width).toBeLessThan(cardBox.x)
      expect(riderBox.y).toBeGreaterThan(cardBox.y)
      if (width === 1440) {
        expect(Math.abs(riderBox.x + riderBox.width/2 - 865)).toBeLessThan(10)
        expect(Math.abs(riderBox.y + .98*riderBox.height - 850)).toBeLessThan(10)
        expect(Math.abs(cardBox.x + cardBox.width/2 - 1140)).toBeLessThan(10)
      }
      expect(await page.evaluate(() => [...document.images].every(image => image.naturalWidth > 0))).toBe(true)
      expect(await page.evaluate(() => [...document.fonts].every(face => face.status === 'loaded'))).toBe(true)
      for (const file of ['favicon.svg', 'preview.png', 'paper.svg', 'mounted-trojan-01.png', 'coliseum-paper-sunset.png']) {
        const response = await page.request.get(file)
        expect(response.headers()['content-type']).toContain('image/')
      }
      const flip = page.getByRole('button', { name: 'Flip card' })
      const front = page.locator('.face.front')
      const reverse = page.locator('.face.reverse')
      await expect(front).toBeVisible()
      await expect(reverse).toBeHidden()
      await flip.focus()
      await page.keyboard.press('Space')
      await expect(flip).toHaveAttribute('aria-pressed', 'true')
      await expect(front).toBeHidden()
      await expect(reverse).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Scouting report' })).toBeVisible()
      const flipped = (await horse.boundingBox())!
      expect(flipped.x).toEqual(riderBox.x)
      expect(flipped.width).toEqual(riderBox.width)
      await expect(reverse).toHaveCSS('transition-duration', '0s')
      await page.keyboard.press('Enter')
      await expect(flip).toHaveAttribute('aria-pressed', 'false')
      await expect(front).toBeVisible()
      await expect(reverse).toBeHidden()
      if (width === 390) await checkAxe(page)
      let attempts = 0
      await page.route('https://script.google.com/**', route => {
        attempts++
        return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: sample })
      })
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      await page.goto('./#invite=' + randomBytes(32).toString('base64url'))
      await expect(page).toHaveURL(/\/graduation-rsvp\/$/)
      await expect(page.getByRole('article')).toHaveCount(0)
      expect(attempts).toBe(0)
      const code = page.getByLabel('Enter invitation code')
      if (width === 390) {
        // Simulate the usable viewport shrinking as the software keyboard opens.
        await page.setViewportSize({width, height: 430})
        await code.focus()
        await expect(code).toBeInViewport({ratio: 1})
        await expect(action).toBeInViewport({ratio: 1})
        await expect(page.locator('.sunset-crop')).toBeInViewport({ratio: 1})
      }
      await code.fill(randomBytes(8).toString('hex'))
      await code.press('Enter')
      await expect(page.getByRole('article')).toBeVisible()
      await expect(page.locator('.landscape')).toHaveAttribute('data-phase','settled')
      expect(await page.evaluate(() => document.getAnimations().length)).toEqual(0)
      const view = page.getByRole('button', { name: 'View RSVP' })
      await expect(view).toBeFocused()
      await expect(view).toBeInViewport({ratio: 1})
      await page.keyboard.press('Enter')
      await expect(page.locator('#guest-name')).toBeFocused()
      await page.setViewportSize({width,height})
      await page.keyboard.press('Tab')
      await expect(page.locator('#guest-email')).toBeFocused()
      const yes = page.getByRole('radio', { name: 'Count me in' })
      await yes.focus()
      await expect(yes).not.toBeChecked()
      await page.keyboard.press('Space')
      await expect(yes).toBeChecked()
      await checkFit(page)
      if (width === 1440 || width === 390) await checkAxe(page)
      expect(errors).toEqual([])
    })
  })
}

test('missing banner, rider and card artwork cannot block code entry', async ({ page }) => {
  await page.route('**/{mortarboard.svg,coliseum-paper-sunset.png,mounted-trojan-01.png}', route => route.abort())
  await page.route('https://script.google.com/**', route => route.fulfill({ json: sample }))
  await page.goto('./')
  await expect(page.locator('.sunset-crop img')).toBeHidden()
  await page.getByLabel('Enter invitation code').fill(randomBytes(8).toString('hex'))
  await page.getByRole('button', { name: 'RSVP', exact: true }).click()
  await expect(page.locator('#rsvp')).toBeVisible()
})
