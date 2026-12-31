import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { scriptRoute } from '../tests/urls'
import { button, codeInput } from './locators'

const reply = { ok: true, group: 'Saturday', mode: 'Test', revision: 0,
  events: [{ id: 'party', title: 'Sample event', closed: false }] }

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2027-05-14T06:59:30Z') })
  await page.clock.pauseAt(new Date('2027-05-14T06:59:58Z'))
  await page.goto('./')
  await expect(codeInput(page)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

async function openWithValidLookup(page: Page) {
  await page.route(scriptRoute, route => route.fulfill({ json: reply }))
  await freeze(page)
}

async function submitCode(page: Page, value = randomBytes(6).toString('hex')) {
  await codeInput(page).fill(value)
  await codeInput(page).press('Enter')
}

test('only a verified lookup starts the automatic throw and unlocks replay', async ({page}) => {
  let requests = 0
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  await page.route(scriptRoute, async route => {
    requests++
    if (requests === 1) return route.abort()
    if (requests === 2) return route.fulfill({json:{ok:false,error:'invalid'}})
    await gate
    return route.fulfill({json: requests === 3 ? reply : {ok:false,error:'busy'}})
  })
  await freeze(page)
  const svg = page.locator('.landscape')
  const replay = button(page,'Replay torch lighting')
  const flame = page.locator('[data-fx=fire]')
  const arm = page.locator('[data-fx=wrist]')
  // React renders the artwork before the scene effect sets the resting pose.
  await expect(arm).toHaveAttribute('transform', /^rotate\(/)
  const resting = await arm.getAttribute('transform')
  const initialRider = await page.locator('.rider').boundingBox()
  const typed = randomBytes(6).toString('hex')
  await submitCode(page, typed)
  await expect(page.getByRole('alert')).toContainText('try again')
  await expect(codeInput(page)).toHaveValue(typed)
  await expect(svg).toHaveAttribute('data-lit','false')
  await expect(replay).toHaveCount(0)
  await codeInput(page).press('Enter')
  await expect(page.getByRole('alert')).toContainText('didn’t work')
  await page.clock.runFor(1700)
  await expect(svg).toHaveAttribute('data-lit','false')
  await expect(page.locator('article')).toHaveCount(0)
  await codeInput(page).press('Enter')
  await expect(button(page,'RSVP')).toBeDisabled()
  await expect(page.locator('#hint')).toHaveText('Checking your code…')
  await codeInput(page).press('Enter')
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
  await expect(svg).toHaveAttribute('data-phase','windup')
  await page.clock.runFor(405)
  expect(await arm.getAttribute('transform')).not.toBe(resting)
  expect(await page.locator('.rider').boundingBox()).toEqual(initialRider)
  await expect(flame).toHaveAttribute('opacity','0')
  await page.clock.runFor(200)
  await expect(svg).toHaveAttribute('data-phase','flight')
  await expect(flame).toHaveAttribute('opacity','0')
  await page.clock.runFor(495)
  await expect(svg).toHaveAttribute('data-phase','ignition')
  await expect(replay).toHaveCount(0)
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
      const fire = el.getBoundingClientRect()
      const labels = document.querySelectorAll('.masthead > span, .count-label svg, .weekend-date, .countdown time, .countdown button, .countdown strong')
      return {
        error: Math.hypot(tip.e - expectedX, tip.f - expectedY),
        clear: fire.top > 0 && [...labels].every(node => {
          const box = node.getBoundingClientRect()
          return box.left >= fire.right || box.right <= fire.left || box.top >= fire.bottom || box.bottom <= fire.top
        }),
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
  await expect(replay).toBeVisible()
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
  await expect(replay).toHaveCount(0)
  await expect(codeInput(page)).toHaveValue('')
  await expect(svg).toHaveAttribute('data-lit','false')
})

async function anchors(page: Page) {
  return page.locator('.panorama').evaluate(el => {
    function point(selector: string) {
      const {e:x, f:y} = el.querySelector<SVGGraphicsElement>(selector)!.getScreenCTM()!
      return {x, y}
    }
    return { tip: point('[data-fx=tip]'), ember: point('[data-fx=comet]'), rim: point('#burner') }
  })
}

for (const [width, height] of [[2240,1196],[1440,1093],[390,844],[320,568]]) {
  test(`articulated arm, release and impact at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height})
    await openWithValidLookup(page)
    const banner = page.locator('.landscape')
    const trail = page.locator('[data-fx=trail]')
    const start = await anchors(page)
    const horse = await page.locator('.rider').boundingBox()
    const joints = page.locator('[data-fx=shoulder], [data-fx=elbow], [data-fx=wrist]')
    const angles = () => joints.evaluateAll(parts => parts.map(el => el.getAttribute('transform')))
    const resting = await angles()
    await submitCode(page)
    await expect(banner).toHaveAttribute('data-phase','windup')
    await page.clock.runFor(245)
    const drawn = await anchors(page)
    expect(drawn.tip.x - start.tip.x).toBeGreaterThan(horse!.width * .2)
    expect(await angles()).toHaveLength(3)
    for (const [i,angle] of (await angles()).entries()) expect(angle).not.toEqual(resting[i])
    await expect(trail).toHaveAttribute('opacity','0')
    await page.clock.runFor(250)
    const swing = await anchors(page)
    await expect(banner).toHaveAttribute('data-phase','swing')
    expect(swing.tip.x).toBeLessThan(drawn.tip.x)
    expect(swing.tip.y).toBeLessThan(drawn.tip.y)
    await expect(banner).toHaveAttribute('data-lit','false')
    await page.clock.runFor(21)
    await expect(banner).toHaveAttribute('data-phase','flight')
    await expect(trail).toHaveAttribute('opacity','1')
    const fired = await anchors(page)
    // The first paint after 500ms includes up to one frame of motion.
    expect(Math.hypot(fired.ember.x-fired.tip.x, fired.ember.y-fired.tip.y)).toBeLessThan(14)
    expect(fired.ember.x).toBeGreaterThan(start.tip.x + horse!.width * .07)
    // A flight can pass beside or above the numbers. Check the visible flame
    // core against each glyph group, excluding the glow and decorative margins.
    const clock = await page.getByRole('timer').locator('b, span').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().toJSON()))
    const core = page.locator('[data-fx=comet] > path:last-child')
    let previous = fired.ember
    for (const interval of [0,50,50,60,60,70,70,100,72]) {
      await page.clock.runFor(interval)
      const {ember,rim} = await anchors(page)
      if (interval > 0) {
        expect(ember.x).toBeLessThan(previous.x)
        expect(ember.y).toBeLessThan(fired.ember.y)
      }
      expect(ember.x).toBeGreaterThanOrEqual(rim.x - .5)
      const fire = (await core.boundingBox())!
      expect(clock.filter(box => box.bottom > fire.y && box.top < fire.y + fire.height &&
        box.right > fire.x && box.left < fire.x + fire.width)).toEqual([])
      await expect(banner).toHaveAttribute('data-lit','false')
      previous = ember
    }
    expect(Math.hypot(previous.x-fired.rim.x, previous.y-fired.rim.y)).toBeLessThan(10)
    await page.clock.runFor(32)
    await expect(banner).toHaveAttribute('data-phase','ignition')
    await expect(banner).toHaveAttribute('data-lit','true')
    await expect(trail).toHaveAttribute('opacity','0')
    await page.clock.runFor(500)
    await expect(banner).toHaveAttribute('data-phase','settled')
    expect(await angles()).toEqual(resting)
    expect(await page.locator('.rider').boundingBox()).toEqual(horse)
  })
}

test('the first unlock waits three seconds after the flame settles before scrolling', async ({page}) => {
  await openWithValidLookup(page)
  const banner = page.locator('.landscape')
  const name = page.locator('#guest-name')
  await submitCode(page)
  await expect(banner).toHaveAttribute('data-phase','windup')
  await page.clock.runFor(1200)
  await expect(banner).toHaveAttribute('data-lit','true')
  await expect(button(page,'View RSVP')).toBeFocused()
  await page.clock.runFor(400)
  await expect(banner).toHaveAttribute('data-phase','settled')
  await page.clock.runFor(2850)
  await expect(button(page,'View RSVP')).toBeFocused()
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.clock.runFor(300)
  const midway = await page.evaluate(() => scrollY)
  expect(midway).toBeGreaterThan(0)
  await page.clock.runFor(500)
  await expect(name).toBeFocused()
  await expect(name).toBeInViewport({ratio: 1})
  await expect(page.locator('#reply-title')).toBeInViewport()
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(midway)
})

test('Replay cancels the automatic scroll without resetting the invitation or stacking throws', async ({page}) => {
  let lookups = 0
  await page.route(scriptRoute, route => {
    lookups++
    return route.fulfill({json:reply})
  })
  await freeze(page)
  const scene = page.locator('.landscape')
  const replay = button(page,'Replay torch lighting')
  await submitCode(page)
  await expect(scene).toHaveAttribute('data-phase','windup')
  await page.clock.runFor(1600)
  await expect(replay).toBeVisible()
  const target = (await replay.boundingBox())!
  expect(target.height).toBeGreaterThanOrEqual(44)
  await replay.press('Enter')
  await expect(replay).toBeDisabled()
  await page.clock.runFor(550)
  await expect(scene).toHaveAttribute('data-phase','flight')
  await replay.press('Space')
  await expect(scene).toHaveAttribute('data-phase','flight')
  await page.clock.runFor(4600)
  await expect(replay).toBeEnabled()
  await expect(replay).toBeFocused()
  await expect(scene).toHaveAttribute('data-lit','true')
  expect(await page.evaluate(() => scrollY)).toBe(0)
  const name = page.locator('#guest-name')
  await name.fill('Sample Guest')
  await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}))
  await replay.evaluate(b => (b as HTMLButtonElement).click())
  await expect(scene).toHaveAttribute('data-phase','windup')
  await page.clock.runFor(5300)
  await expect(name).toHaveValue('Sample Guest')
  await expect(scene).toHaveAttribute('data-phase','settled')
  expect(await page.evaluate(() => scrollY)).toBe(0)
  expect(lookups).toBe(1)
})

test('the torch does not interrupt a guest who navigates or resets during the throw', async ({page}) => {
  await openWithValidLookup(page)
  const banner = page.locator('.landscape')
  await submitCode(page)
  await expect(banner).toHaveAttribute('data-phase','windup')
  await page.keyboard.press('Tab')
  await page.clock.runFor(5300)
  await expect(button(page,'Flip card')).toBeFocused()
  await button(page,'Enter another code').evaluate(el => (el as HTMLButtonElement).click())
  await submitCode(page)
  await expect(banner).toHaveAttribute('data-phase','windup')
  await page.clock.runFor(1600)
  await expect(banner).toHaveAttribute('data-phase','settled')
  await button(page,'Enter another code').evaluate(el => (el as HTMLButtonElement).click())
  await page.clock.runFor(3800)
  await expect(codeInput(page)).toBeFocused()
  await expect(banner).toHaveAttribute('data-lit','false')
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('manual scrolling interrupts the transition without taking focus', async ({page}) => {
  await openWithValidLookup(page)
  await submitCode(page)
  await expect(page.locator('.landscape')).toHaveAttribute('data-phase','windup')
  await page.clock.runFor(4750)
  const offset = await page.evaluate(() => {
    document.dispatchEvent(new WheelEvent('wheel', {deltaY: -100}))
    return scrollY
  })
  expect(offset).toBeGreaterThan(0)
  await page.clock.runFor(1000)
  expect(await page.evaluate(() => scrollY)).toBe(offset)
  await expect(page.locator('#guest-name')).not.toBeFocused()
})

test('a rotation during flight settles immediately and a reset cancels the next flight', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await openWithValidLookup(page)
  const banner = page.locator('.landscape')
  for (let i = 0; i < 2; i++) {
    await submitCode(page)
    await expect(banner).toHaveAttribute('data-phase','windup')
    await page.clock.runFor(720)
    await expect(banner).toHaveAttribute('data-phase','flight')
    if (i === 0) {
      await page.setViewportSize({width:844,height:390})
      await page.clock.runFor(50)
      await expect(banner).toHaveAttribute('data-phase','settled')
      await expect(page.locator('[data-fx=trail]')).toHaveAttribute('opacity','0')
    }
    await button(page,'Enter another code').evaluate(b => (b as HTMLButtonElement).click())
    await page.clock.runFor(2000)
    await expect(banner).toHaveAttribute('data-phase','idle')
    await expect(banner).toHaveAttribute('data-lit','false')
    await expect(page.locator('[data-fx=trail]')).toHaveAttribute('opacity','0')
  }
})

test('leaving the banner or enabling reduced motion settles the throw without replay', async ({page, isMobile}) => {
  await page.setViewportSize({width:390,height:844})
  await openWithValidLookup(page)
  const svg = page.locator('.landscape')
  const scene = page.locator('.panorama')
  const loops = () => scene.evaluate(el => el.getAnimations({subtree:true})
    .filter(a => a.effect?.getTiming().iterations === Infinity)
    .map(a => (a as CSSAnimation).animationName))
  await expect.poll(loops).toEqual(expect.arrayContaining([
    'billow', 'curl', 'sway', 'rustle', 'sunshine', 'tail-swish', 'cape-lift', 'plume-nod',
    'horse-nod', 'pat-mane',
  ]))
  expect(await loops()).not.toContain('flicker')
  await codeInput(page).fill(randomBytes(6).toString('hex'))
  if (isMobile) await button(page,'RSVP').tap()
  else await codeInput(page).press('Enter')
  await expect(svg).toHaveAttribute('data-phase','windup')
  await page.clock.runFor(165)
  await button(page,'View RSVP').evaluate(b => (b as HTMLButtonElement).click())
  await expect(page.locator('#guest-name')).toBeFocused()
  await expect(svg).toHaveAttribute('data-phase','settled')
  await expect.poll(loops).toEqual([])
  await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}))
  await page.clock.runFor(100)
  await expect(svg).toHaveAttribute('data-phase','settled')
  await expect.poll(loops).toEqual(expect.arrayContaining(['billow', 'flicker', 'radiate']))
  await button(page,'Enter another code').evaluate(b => (b as HTMLButtonElement).click())
  await expect(svg).toHaveAttribute('data-lit','false')
  await submitCode(page)
  await expect(svg).toHaveAttribute('data-phase','windup')
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect(svg).toHaveAttribute('data-phase','settled')
  await expect(svg).toHaveAttribute('data-lit','true')
  await expect(button(page,'Replay torch lighting')).toBeHidden()
  await expect.poll(loops).toEqual([])
  await page.emulateMedia({reducedMotion:'no-preference'})
  await expect(svg).toHaveAttribute('data-phase','settled')
})

test('the clock keeps ticking while the numbers are visible below the date', async ({page}) => {
  await page.setViewportSize({ width: 390, height: 568 })
  await freeze(page)
  const timer = page.getByRole('timer')
  await page.evaluate(() => {
    const top = document.querySelector('.panorama')!.getBoundingClientRect().top
    window.scrollBy({top, behavior: 'instant'})
  })
  await expect(page.locator('.count-label .weekend-date')).not.toBeInViewport()
  await expect(timer).toBeInViewport()
  await page.clock.runFor(1000)
  await expect(timer.locator('b').last()).toHaveText('01')
})

for (const timezoneId of ['America/Los_Angeles','Asia/Tokyo']) {
  test.describe(timezoneId, () => {
    test.use({timezoneId, reducedMotion:'reduce',viewport:{width:390,height:844}})
    test('the date stays fixed and the ribbon switches at each Pacific midnight', async ({page}) => {
      await openWithValidLookup(page)
      const timer = page.getByRole('timer')
      await expect(timer).toHaveAttribute('aria-live','off')
      await expect(timer.locator('b')).toHaveText(['00','00','00','02'])
      await button(page,'Hide countdown').evaluate(b => (b as HTMLButtonElement).click())
      await expect(timer).toHaveCount(0)
      const dates = page.locator('.count-label time')
      await expect(dates).toHaveText(['May 14', '15, 2027'])
      await expect(dates.first()).toHaveAttribute('datetime', '2027-05-14')
      await expect(dates.last()).toHaveAttribute('datetime', '2027-05-15')
      await page.clock.runFor(1000)
      await button(page,'Show countdown').evaluate(b => (b as HTMLButtonElement).click())
      await expect(timer.locator('b')).toHaveText(['00','00','00','01'])
      await page.clock.runFor(1000)
      const graduationDay = page.getByText('It’s graduation day! Fight On!')
      await expect(graduationDay).toBeVisible()
      await page.clock.fastForward(86_399_000)
      await expect(graduationDay).toBeVisible()
      await page.clock.runFor(1000)
      await expect(page.getByText('Class of 2027 · Fight On!')).toBeVisible()
      await submitCode(page)
      await expect(page.locator('article')).toBeVisible()
    })
  })
}
