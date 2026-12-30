import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'

const reply = { ok: true, group: 'Saturday', mode: 'Test', revision: 0,
  events: [{ id: 'party', title: 'Sample event', closed: false }] }
const code = (page: Page) => page.getByLabel('Enter invitation code')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2027-05-14T23:29:30Z') })
  await page.clock.pauseAt(new Date('2027-05-14T23:29:58Z'))
  await page.goto('./')
  await expect(code(page)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

test('only a verified lookup starts the salute and lights the burner once per invitation', async ({page}) => {
  let requests = 0
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  await page.route('https://script.google.com/**', async route => {
    requests++
    if (requests === 1) return route.abort()
    if (requests === 2) return route.fulfill({json:{ok:false,error:'invalid'}})
    await gate
    return route.fulfill({json: requests === 3 ? reply : {ok:false,error:'busy'}})
  })
  await freeze(page)
  const svg = page.locator('.landscape')
  const flame = page.locator('[data-fx=fire]')
  const arm = page.locator('[data-fx=salute]')
  const resting = await arm.getAttribute('transform')
  const initialRider = await page.locator('.rider').boundingBox()
  const typed = randomBytes(6).toString('hex')
  await code(page).fill(typed)
  await code(page).press('Enter')
  await expect(page.getByRole('alert')).toContainText('try again')
  await expect(code(page)).toHaveValue(typed)
  await expect(svg).toHaveAttribute('data-lit','false')
  await code(page).press('Enter')
  await expect(page.getByRole('alert')).toContainText('didn’t work')
  await page.clock.runFor(1700)
  await expect(svg).toHaveAttribute('data-lit','false')
  await expect(page.locator('article')).toHaveCount(0)
  await code(page).press('Enter')
  await expect(button(page,'RSVP')).toBeDisabled()
  await expect(page.locator('#hint')).toHaveText('Checking your code…')
  await code(page).press('Enter')
  await page.clock.runFor(1800)
  await expect(svg).toHaveAttribute('data-phase','checking')
  expect(requests).toBe(3)
  await svg.evaluate(el => {
    el.dataset.transitions = ''
    new MutationObserver(() => {
      el.dataset.transitions += ',' + el.dataset.lit
    }).observe(el,{attributes:true, attributeFilter:['data-lit']})
  })
  resume()
  await expect(page.locator('.entry [role=status]')).toHaveText('Invitation unlocked.')
  await expect(page.locator('article')).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expect(svg).toHaveAttribute('data-phase','salute')
  await page.clock.runFor(405)
  expect(await arm.getAttribute('transform')).not.toBe(resting)
  expect(await page.locator('.rider').boundingBox()).toEqual(initialRider)
  await expect(flame).toHaveAttribute('opacity','0')
  await page.clock.runFor(100)
  await expect(svg).toHaveAttribute('data-phase','ignition')
  await expect(flame).toHaveAttribute('opacity','1')
  // Rotate during ignition. Compare the rendered origin of the flame to
  // the actual source pixel on the centred and cropped panorama.
  for (const [width,height] of [[390,844],[844,390],[320,568],[768,1024],[1440,1093]]) {
    await page.setViewportSize({width,height})
    await page.clock.runFor(45)
    const position = await flame.evaluate(el => {
      const art = document.querySelector('.sunset-crop img')!.getBoundingClientRect()
      const expectedX = art.left + 836 * art.width / 1672
      const expectedY = art.top + 8 * art.height / 312
      const tip = (el as SVGGraphicsElement).getScreenCTM()!
      const label = document.querySelector('.masthead > span')!.getBoundingClientRect()
      const fire = el.getBoundingClientRect()
      return {
        error: Math.hypot(tip.e - expectedX, tip.f - expectedY),
        clear: fire.top > 0 && (fire.left > label.right || fire.top > label.bottom),
        scroll: scrollY, overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    expect(position.error).toBeLessThan(.5)
    expect(position.clear).toBe(true)
    expect(position.scroll).toBe(0)
    expect(position.overflow).toBe(false)
  }
  await page.clock.runFor(905)
  await expect(svg).toHaveAttribute('data-phase','settled')
  expect(await arm.getAttribute('transform')).toBe(resting)
  await button(page,'Flip card').evaluate(b => (b as HTMLButtonElement).click())
  await page.clock.runFor(1300)
  await page.locator('#guest-name').fill('Sample Guest')
  await page.locator('#guest-email').fill('sample@example.org')
  await page.getByRole('radio').first().evaluate(input => (input as HTMLInputElement).click())
  await button(page,'Save RSVP').evaluate(b => (b as HTMLButtonElement).click())
  await expect(page.getByRole('alert')).toContainText('busy')
  await expect(page.getByText('RSVP saved')).toHaveCount(0)
  await expect(page.locator('#guest-name')).toHaveValue('Sample Guest')
  await expect(svg).toHaveAttribute('data-transitions',',true')
  await button(page,'Enter another code').evaluate(b => (b as HTMLButtonElement).click())
  await expect(svg).toHaveAttribute('data-phase','idle')
  await expect(code(page)).toHaveValue('')
  await expect(svg).toHaveAttribute('data-lit','false')
})

test('leaving the banner or enabling reduced motion settles the salute without replay', async ({page, isMobile}) => {
  await page.setViewportSize({width:390,height:844})
  await page.route('https://script.google.com/**', route => route.fulfill({json:reply}))
  await freeze(page)
  const svg = page.locator('.landscape')
  await code(page).fill(randomBytes(6).toString('hex'))
  if (isMobile) await button(page,'RSVP').tap()
  else await code(page).press('Enter')
  await expect(svg).toHaveAttribute('data-phase','salute')
  await page.clock.runFor(165)
  await button(page,'View RSVP').evaluate(b => (b as HTMLButtonElement).click())
  await expect(page.locator('#guest-name')).toBeFocused()
  await expect(svg).toHaveAttribute('data-phase','settled')
  await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}))
  await page.clock.runFor(100)
  await expect(svg).toHaveAttribute('data-phase','settled')
  await button(page,'Enter another code').evaluate(b => (b as HTMLButtonElement).click())
  await expect(svg).toHaveAttribute('data-lit','false')
  await code(page).fill(randomBytes(6).toString('hex'))
  await code(page).press('Enter')
  await expect(svg).toHaveAttribute('data-phase','salute')
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect(svg).toHaveAttribute('data-phase','settled')
  await expect(svg).toHaveAttribute('data-lit','true')
  await page.emulateMedia({reducedMotion:'no-preference'})
  await expect(svg).toHaveAttribute('data-phase','settled')
})

for (const timezoneId of ['America/Los_Angeles','Asia/Tokyo']) {
  test.describe(timezoneId, () => {
    test.use({timezoneId, reducedMotion:'reduce',viewport:{width:390,height:844}})
    test('static date, live seconds, graduation and finish remain on Pacific time', async ({page}) => {
      await page.route('https://script.google.com/**', route => route.fulfill({json:reply}))
      await freeze(page)
      const timer = page.getByRole('timer')
      await expect(timer).toHaveAttribute('aria-live','off')
      await expect(timer.locator('b')).toHaveText(['00','00','00','02'])
      await button(page,'Date only').evaluate(b => (b as HTMLButtonElement).click())
      await expect(timer).toHaveCount(0)
      await expect(page.locator('time')).toHaveText('May 14, 2027 · 4:30 PM PT')
      await page.clock.runFor(1000)
      await button(page,'Show countdown').evaluate(b => (b as HTMLButtonElement).click())
      await expect(timer.locator('b')).toHaveText(['00','00','00','01'])
      await page.clock.runFor(1000)
      await expect(page.getByText('It’s graduation time! Fight On!')).toBeVisible()
      await page.clock.fastForward(7200000)
      await expect(page.getByText('Class of 2027 · Fight On!')).toBeVisible()
      await code(page).fill(randomBytes(6).toString('hex'))
      await code(page).press('Enter')
      await expect(page.locator('article')).toBeVisible()
    })
  })
}
