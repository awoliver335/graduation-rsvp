import { expect, test, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { randomBytes } from 'node:crypto'
import { scriptRoute } from '../tests/urls'
import { button, codeInput } from './locators'

const sample = {
  ok: true, group: 'Saturday', mode: 'Test', revision: 0,
  events: [
    { id: 'party', title: 'Sample celebration', date: '2031-10-23', address: 'Example address ' + 'A'.repeat(105), venue: 'Sample venue',
      directions: 'Sample directions', parking: 'Sample parking', access: 'Example access', closed: false,
      arrival: 'Meet at the welcome desk.\nAsk for the group.', details: 'Example event details.',
      galleryUrl: 'https://example.com/venue', infoUrl: 'https://example.com/information' },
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

async function checkScene(page: Page) {
  const rider = page.locator('.rider')
  await expect(rider).toHaveCount(1)
  await expect(rider).toHaveCSS('pointer-events', 'none')
  const horse = (await rider.boundingBox())!
  const panel = (await page.locator('.entry').boundingBox())!
  const seam = (await page.locator('.panorama').boundingBox())!
  const width = page.viewportSize()!.width
  const timer = page.getByRole('timer')
  const clock = (await timer.boundingBox())!
  const image = (await page.locator('.sunset-crop').boundingBox())!
  expect(Math.abs(clock.x + clock.width / 2 - width / 2)).toBeLessThanOrEqual(1)
  // Keep the ribbon over the arches, leaving the top of the tower exposed.
  const level = (clock.y + clock.height / 2 - image.y) / image.height
  expect(level).toBeGreaterThan(.59)
  expect(level).toBeLessThan(.64)
  expect(clock.x).toBeGreaterThanOrEqual(image.x)
  expect(clock.x + clock.width).toBeLessThanOrEqual(image.x + image.width)
  expect(clock.y).toBeGreaterThanOrEqual(image.y)
  const overhang = await timer.evaluate(el => {
    const inset = getComputedStyle(el, '::before').bottom
    return -parseFloat(inset) * (inset.endsWith('%') ? el.getBoundingClientRect().height / 100 : 1)
  })
  expect(clock.y + clock.height + overhang).toBeLessThanOrEqual(Math.min(image.y + image.height, panel.y))
  // Ignore the clear upper-left corner of the print, above the mane and left of the blade.
  const covered = await timer.locator('b, span').evaluateAll((els, rider) =>
    els.filter(el => {
      const box = el.getBoundingClientRect()
      const left = rider.x + (box.bottom < rider.y + .24 * rider.height ? .21 * rider.width : 0)
      return box.bottom > rider.y && box.top < rider.y + rider.height &&
        box.right > left && box.left < rider.x + rider.width
    }).map(el => el.textContent), horse)
  expect(covered).toEqual([])
  expect(panel.x + panel.width / 2).toBeCloseTo(width / 2, 0)
  expect(panel.width).toBeLessThanOrEqual(592)
  // The entire red stub remains a single tap target after code entry.
  const stub = (await page.locator('.entry-row .primary').boundingBox())!
  const label = (await page.locator('.entry-row input, .entry-row strong').boundingBox())!
  expect(stub.x).toBeGreaterThan(label.x + label.width)
  expect(stub.x + stub.width).toBeCloseTo(panel.x + panel.width, 0)
  expect(stub.y).toBeCloseTo(panel.y, 0)
  expect(stub.height).toBeCloseTo(panel.height, 0)
  expect(horse.width).toBeCloseTo(horse.height, 0)
  expect(horse.x).toBeGreaterThan(width / 2)
  expect(horse.x + horse.width).toBeLessThanOrEqual(width)
  const above = (seam.y + seam.height - horse.y) / horse.height
  expect(above).toBeGreaterThan(.38)
  expect(above).toBeLessThan(.72)
  const bottom = horse.y + horse.height
  expect(bottom).toBeLessThan((await page.locator('.card').boundingBox())!.y)
  const gap = horse.x - panel.x - panel.width
  if (gap < 0) {
    // On narrow screens the controls must reflow below the hooves.
    expect(bottom).toBeLessThan((await page.locator('.entry-row').boundingBox())!.y)
  }
  if (width === 1440) {
    // Original Paper Sunset rider and unrotated collectible sizes.
    expect(horse.width).toBeCloseTo(232.25, 0)
    expect(await page.locator('.card').evaluate(el => el.clientWidth)).toBeLessThanOrEqual(275)
    expect(gap).toBeGreaterThanOrEqual(16)
    expect(gap).toBeLessThanOrEqual(24)
  }
  // WebKit and Chromium can differ by a fraction of a layout pixel after scrolling.
  return { x: horse.x, y: (horse.y - seam.y).toFixed(2), width: horse.width }
}

for (const [width, height, scale] of [[360, 780, 1], [390, 844, 1], [768, 1024, 1], [1024, 768, 1], [1440, 1093, 1], [844, 390, 1],
  [320, 568, 1], [375, 667, 1], [720, 450, 2], [1280, 720, 1], [1905, 903, 1], [2240, 1196, 1]]) {
  test.describe(width + 'px at ' + scale * 100 + '%', () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' })
    test('header, rider, subpath, keyboard flip, long addresses and tap targets', async ({ page, isMobile }) => {
      const errors: string[] = []
      page.on('pageerror', err => errors.push(err.message))
      await page.clock.setFixedTime(new Date('2027-01-14T11:29:30Z'))
      await page.goto('./')
      await expect(codeInput(page)).toBeVisible()
      await checkFit(page)
      if (height >= 667) {
        for (const el of ['.announcement', '.letter', '.signature', '.card', '.flip']) {
          await expect(page.locator(el)).toBeInViewport({ratio: .9999})
        }
      }
      const action = button(page, 'RSVP')
      if (scale === 1) await expect(action).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('article')).toHaveCount(0)
      const header = page.locator('.masthead .countdown')
      await expect(page.locator('.countdown')).toHaveCount(1)
      const timer = header.getByRole('timer', { name: 'Countdown to graduation' })
      await expect(timer).toBeVisible()
      const date = header.locator('.weekend-date')
      const range = 'May 14–15, 2027'
      await expect(date).toHaveText(width > 1000 ? 'Graduation Weekend · ' + range : range, { useInnerText: true })
      const toggle = header.getByRole('button', { name: 'Hide countdown' })
      await expect(toggle).toHaveAttribute('aria-pressed', 'false')
      const originalHeight = (await page.locator('.masthead').boundingBox())!.height
      if (isMobile) await toggle.tap()
      else await toggle.click()
      await expect(header.getByRole('timer')).toBeHidden()
      await expect(date.locator('time[datetime="2027-05-14"]')).toBeVisible()
      await expect(date.locator('time[datetime="2027-05-15"]')).toBeVisible()
      const show = header.getByRole('button', { name: 'Show countdown' })
      await expect(show).toHaveAttribute('aria-pressed', 'true')
      await expect(show).toBeInViewport({ ratio: .9999 })
      expect((await page.locator('.masthead').boundingBox())!.height).toBe(originalHeight)
      expect((await date.boundingBox())!.height).toBeLessThan(25)
      await checkFit(page)
      await show.press('Enter')
      await expect(timer).toBeVisible()
      await expect(page.locator('.rider')).toBeInViewport({ratio: .99999})
      const idle = await checkScene(page)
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
      expect(await checkScene(page)).toEqual(idle)
      await expect(reverse).toHaveCSS('transition-duration', '0s')
      await page.keyboard.press('Enter')
      await expect(flip).toHaveAttribute('aria-pressed', 'false')
      await expect(front).toBeVisible()
      await expect(reverse).toBeHidden()
      if (width === 390) await checkAxe(page)
      let attempts = 0
      await page.route(scriptRoute, route => {
        attempts++
        return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: sample })
      })
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      await page.goto('./#invite=' + randomBytes(32).toString('base64url'))
      await expect(page).toHaveURL(/\/graduation-rsvp\/$/)
      await expect(page.getByRole('article')).toHaveCount(0)
      expect(attempts).toBe(0)
      const code = codeInput(page)
      if (width === 390) {
        // Simulate the usable viewport shrinking as the software keyboard opens.
        await page.setViewportSize({width, height: 430})
        await code.focus()
        await expect(code).toBeInViewport({ratio: 1})
        await expect(action).toBeInViewport({ratio: 1})
        await expect(page.locator('.sunset-crop')).toBeInViewport({ratio: 1})
      }
      const locked = await checkScene(page)
      await code.fill(randomBytes(8).toString('hex'))
      await code.press('Enter')
      await expect(page.getByRole('article')).toBeVisible()
      await expect(page.locator('.landscape')).toHaveAttribute('data-phase','settled')
      await expect(page.locator('#guest-name')).toBeFocused()
      await expect(page.locator('#guest-name')).toBeInViewport({ ratio: 1 })
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      expect(await checkScene(page)).toEqual(locked)
      const fire = (await page.locator('[data-fx=fire]').boundingBox())!
      expect(fire.y).toBeGreaterThan(0)
      const overlap = await header.locator('.count-label svg, .weekend-date, time, [role=timer], button').evaluateAll((els, flame) =>
        els.filter(el => {
          const box = el.getBoundingClientRect()
          return box.bottom > flame.y && box.top < flame.y + flame.height &&
            box.right > flame.x && box.left < flame.x + flame.width
        }).map(el => el.tagName), fire)
      expect(overlap).toEqual([])
      expect(await page.evaluate(() => document.getAnimations().length)).toEqual(0)
      const view = page.getByRole('button', { name: 'View RSVP' })
      await view.focus()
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
      const details = button(page, 'View details for Sample celebration')
      if (isMobile) await details.tap()
      else await details.press('Enter')
      const guide = page.getByRole('dialog', { name: 'Sample celebration' })
      await expect(guide).toBeVisible()
      await expect(guide).toContainText('Sample parking')
      await expect(guide.getByRole('link', { name: 'View venue photos' })).toHaveAttribute('href', sample.events[0].galleryUrl)
      await checkFit(page)
      expect(await guide.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      if (width === 1440 || width === 390) await checkAxe(page)
      await button(page, 'Close details').click()
      await expect(guide).toBeHidden()
      await expect(details).toBeFocused()
      await expect(yes).toBeChecked()
      expect(errors).toEqual([])
    })
  })
}

test('missing banner, rider and card artwork cannot block code entry', async ({ page }) => {
  await page.route('**/{mortarboard.svg,coliseum-paper-sunset.png,mounted-trojan-01.png}', route => route.abort())
  await page.route(scriptRoute, route => route.fulfill({ json: sample }))
  await page.goto('./')
  await expect(page.locator('.sunset-crop img')).toBeHidden()
  await expect(page.locator('.rider')).toBeHidden()
  await expect(page.locator('.flight')).toBeHidden()
  await codeInput(page).fill(randomBytes(8).toString('hex'))
  await button(page, 'RSVP').click()
  await expect(page.locator('#rsvp')).toBeVisible()
})
