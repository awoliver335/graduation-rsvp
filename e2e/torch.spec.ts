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
}

test('only a verified lookup lights the cauldron, exactly at contact and once per invitation', async ({page}) => {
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
  const pilot = page.locator('[data-fx=pilot]')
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
  await expect(svg).toHaveAttribute('data-phase','idle')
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
  await expect(page.locator('#torchbearer')).toBeInViewport({ratio: 1})
  await page.clock.runFor(400)
  await expect(svg).toHaveAttribute('data-phase','approach')
  const raised = await pilot.getAttribute('transform')
  await page.clock.runFor(400)
  await expect(flame).toHaveAttribute('opacity','0')
  expect(await pilot.getAttribute('transform')).not.toBe(raised)
  await page.clock.runFor(50)
  await expect(svg).toHaveAttribute('data-phase','ignition')
  await expect(flame).toHaveAttribute('opacity','1')
  // Compare rendered screen pixels on the shared rim, independent of crop/scale.
  const gap = await pilot.evaluate(element => {
    const tip = (element as SVGGraphicsElement).getScreenCTM()!
    const bowl = document.querySelector<SVGGraphicsElement>('#cauldron > g')!.getScreenCTM()!
    const rim = new DOMPoint(-53, 0).matrixTransform(bowl)
    return Math.hypot(tip.e-rim.x,tip.f-rim.y)
  })
  expect(gap).toBeLessThan(1)
  await page.clock.runFor(700)
  await expect(svg).toHaveAttribute('data-phase','settled')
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

test('motion can be paused, goes dormant offscreen and respects a preference change', async ({page, isMobile}) => {
  await page.goto('./')
  const pause = button(page,'Pause motion')
  if (isMobile) await pause.tap()
  else await pause.click()
  await expect(page.locator('.panorama')).toHaveAttribute('data-static','true')
  expect(await page.locator('.landscape').evaluate(svg => svg.getAnimations({subtree:true}).length)).toBe(0)
  await button(page,'Resume motion').click()
  await page.setViewportSize({width:390,height:540})
  await page.evaluate(() => window.scrollTo({top:document.body.scrollHeight,behavior:'instant'}))
  await expect(page.locator('.panorama')).toHaveAttribute('data-visible','false')
  await expect(page.locator('.sway').first()).toHaveCSS('animation-play-state','paused')
  await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}))
  await expect(page.locator('.sway').first()).toHaveCSS('animation-play-state','running')
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect(pause).toHaveCount(0)
  await expect(page.locator('.panorama')).toHaveAttribute('data-static','true')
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
      await button(page,'Countdown').evaluate(b => (b as HTMLButtonElement).click())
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
