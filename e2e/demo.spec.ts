import { expect, test as base, type Page } from '@playwright/test'
import { createTracker } from '../tests/backend-fixture.mjs'
import { demoServer } from '../tests/urls'
import { DEMO_CODES } from '../src/preview'
import { button, codeInput, saved } from './locators'

const demoURL = demoServer.url
const localOrigin = new URL(demoURL).origin
const ceremony = (page: Page) => page.getByRole('article', { name: /ceremony/i })
const dinner = (page: Page) => page.getByRole('article', { name: /dinner/i })
const party = (page: Page) => page.getByRole('article', { name: /party/i })

async function fillContact(page: Page) {
  const name = page.getByLabel('Full name', { exact: true })
  await expect(name).toBeFocused()
  await expect(name).toBeInViewport({ ratio: 1 })
  await name.fill('Sample Person')
  await page.getByLabel('Email address').fill('sample@example.com')
}

async function respond(page: Page) {
  await fillContact(page)
  await party(page).getByRole('radio', { name: 'Count me in' }).check()
  await button(page, 'Save RSVP').click()
}

base.use({ reducedMotion: 'reduce' })

// Even with a configured endpoint, the local adapter must stay entirely local.
const test = base.extend({
  page: async ({ page }, use) => {
    const external = new Set<string>()
    await page.context().route('**/*', route => {
      const { origin } = new URL(route.request().url())
      if (origin === localOrigin) return route.continue()
      external.add(origin)
      return route.abort()
    })
    await use(page)
    expect([...external]).toEqual([])
  },
})

test('only two sample buttons, each opening its own blank invitation', async ({ page }) => {
  await page.goto(demoURL)
  await expect(codeInput(page)).toBeVisible()
  await expect(page.locator('.samples button')).toHaveCount(2)
  await expect(button(page, 'Family sample')).toHaveAttribute('title', DEMO_CODES.Family)
  await expect(button(page, 'Friend sample')).toHaveAttribute('title', DEMO_CODES.Friend)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('link', { name: 'Try a sample invitation' }).click()
  await expect(button(page, 'Family sample')).toBeInViewport()
  await button(page, 'Family sample').click()
  await expect(page.locator('#guest-name')).toBeFocused()
  await expect(page.locator('#guest-name')).toBeInViewport({ ratio: 1 })
  await expect(page).toHaveURL(demoURL)
  const titles = page.getByRole('article').getByRole('heading', { level: 3 })
  await expect(titles).toHaveText(['Graduation Ceremony', 'Graduation Dinner', 'Graduation Party'])
  await page.getByLabel('Full name').fill('Sample Person')
  await button(page, 'Switch invitation').click()
  await expect(codeInput(page)).toHaveValue('')
  await button(page, 'Friend sample').click()
  await expect(titles).toHaveText(['Graduation Party'])
  await expect(page.getByLabel('Full name')).toHaveValue('')
})

test('Family can save and edit three independent answers, including separate companions', async ({ page }) => {
  await page.goto(demoURL)
  await button(page, 'Family sample').click()
  await fillContact(page)
  for (const event of [ceremony(page), dinner(page), party(page)]) {
    await event.getByRole('radio', { name: 'Count me in' }).check()
  }
  await ceremony(page).getByRole('spinbutton').fill('3')
  await dinner(page).getByRole('spinbutton').fill('2')
  await dinner(page).getByLabel('Companion’s full name').fill('Dinner Guest')
  await button(page, 'Save RSVP').click()
  await expect(saved(page)).toBeVisible()
  await expect(ceremony(page)).toContainText('Confirmed · 3 attending')
  await expect(dinner(page)).toContainText('Confirmed · 2 attending')
  await expect(party(page)).toContainText('Confirmed · 1 attending')

  await button(page, 'Edit my RSVP').click()
  await party(page).getByRole('spinbutton').fill('2')
  await expect(party(page).getByLabel('Companion’s full name')).toHaveValue('')
  await expect(dinner(page).getByLabel('Companion’s full name')).toHaveValue('Dinner Guest')
  await party(page).getByLabel('Companion’s full name').fill('Party Guest')
  await ceremony(page).getByRole('radio', { name: 'Can’t make it' }).check()
  await button(page, 'Save RSVP').click()
  await expect(saved(page)).toBeVisible()
  await expect(ceremony(page)).toContainText('Can’t make it · 0 attending')
  await expect(dinner(page)).toContainText('Confirmed · 2 attending')
  await expect(party(page)).toContainText('Confirmed · 2 attending')
  await expect(dinner(page)).toContainText('Dinner Guest')
  await expect(party(page)).toContainText('Party Guest')
  await button(page, 'Switch invitation').click()
  await button(page, 'Friend sample').click()
  await respond(page)
  await expect(page.getByRole('alert')).toContainText('contact Austin')
  await expect(saved(page)).toHaveCount(0)
})

test('Family sample can save Friday without replacing a prior Saturday decline', async ({ page }) => {
  await page.goto(demoURL)
  await button(page, 'Friend sample').click()
  await fillContact(page)
  await party(page).getByRole('radio', { name: 'Can’t make it' }).check()
  await button(page, 'Save RSVP').click()
  await expect(saved(page)).toBeVisible()
  await button(page, 'Switch invitation').click()
  await button(page, 'Family sample').click()
  await fillContact(page)
  await ceremony(page).getByRole('radio', { name: 'Count me in' }).check()
  await dinner(page).getByRole('radio', { name: 'Can’t make it' }).check()
  await party(page).getByRole('radio', { name: 'Count me in' }).check()
  await button(page, 'Save RSVP').click()
  await expect(saved(page)).toBeVisible()
  await expect(party(page)).toContainText('No change to Saturday')
  await expect(party(page)).not.toContainText(/Confirmed|attending/)
  await expect(ceremony(page)).toContainText('Confirmed · 1 attending')
  await button(page, 'Edit my RSVP').click()
  await expect(party(page).getByRole('radio')).toHaveCount(0)
  await dinner(page).getByRole('radio', { name: 'Count me in' }).check()
  await button(page, 'Save RSVP').click()
  await expect(dinner(page)).toContainText('Confirmed · 1 attending')
  await expect(party(page)).toContainText('No change to Saturday')
})

test('manual entry handles pasted variants, ignores legacy links and rejects group labels', async ({ page }) => {
  await page.goto(demoURL + '#invite=ignored')
  await expect(codeInput(page)).toHaveValue('')
  await expect(page).toHaveURL(demoURL)
  await codeInput(page).fill('Family')
  await codeInput(page).press('Enter')
  await expect(page.getByRole('alert')).toContainText('Choose a sample')
  await expect(page.locator('#rsvp')).toHaveCount(0)
  await expect(button(page, 'Continue to RSVP')).toHaveCount(0)

  for (const [group, code] of Object.entries(DEMO_CODES)) {
    await codeInput(page).fill('  ' + code.toLowerCase().replace('-', ' – ') + '  ')
    await codeInput(page).press('Enter')
    await expect(page.locator('#rsvp')).toBeVisible()
    await expect(ceremony(page)).toHaveCount(group === 'Family' ? 1 : 0)
    await expect(dinner(page)).toHaveCount(group === 'Family' ? 1 : 0)
    await expect(party(page)).toHaveCount(1)
    await button(page, 'Enter another code').click()
    await expect(codeInput(page)).toHaveValue('')
  }
})

test('edits only with the original session, duplicate refusal and reset without touching other storage', async ({ page }) => {
  await page.goto(demoURL)
  await page.evaluate(() => sessionStorage.setItem('unrelated', 'keep'))
  await button(page, 'Friend sample').click()
  await respond(page)
  await expect(saved(page)).toBeVisible()
  await expect(party(page)).toContainText('Confirmed · 1 attending')
  await button(page, 'Edit my RSVP').click()
  await button(page, 'Add one guest').click()
  await page.getByLabel('Companion’s full name').fill('Another Sample')
  await button(page, 'Save RSVP').click()
  await expect(party(page)).toContainText('Confirmed · 2 attending')

  await button(page, 'Switch invitation').click()
  await button(page, 'Friend sample').click()
  await expect(page.getByLabel('Email address')).toHaveValue('')
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  await respond(page)
  await expect(page.getByRole('alert')).toContainText('contact Austin')
  await expect(saved(page)).toHaveCount(0)
  await button(page, 'Reset demo').click()
  await button(page, 'Friend sample').click()
  await respond(page)
  await expect(saved(page)).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('unrelated'))).toBe('keep')
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('sample@example.com')
})

test('the sample tracker works with tab storage blocked and starts fresh on reload', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Storage disabled', 'SecurityError') },
    })
  })
  await page.goto(demoURL)
  for (let n = 0; n < 2; n++) {
    await button(page, 'Friend sample').click()
    await respond(page)
    await expect(saved(page)).toBeVisible()
    if (!n) await page.reload()
  }
})

base('Sheet mode requires explicit opt-in, rejects fake hosts, isolates samples and disconnects on reload', async ({ page }) => {
  const tracker = createTracker()
  const code = tracker.codes.Saturday
  const endpoint = 'https://script.google.com/macros/s/fake-owner-deployment/exec'
  const seen: string[] = []
  await page.route('**/*', async route => {
    const request = route.request()
    if (new URL(request.url()).origin === localOrigin) return route.continue()
    expect(request.url() === endpoint).toBe(true)
    expect(request.method()).toBe('POST')
    const fields = Object.fromEntries(new URLSearchParams(request.postData() || ''))
    expect(fields.credential === code).toBe(true)
    seen.push(fields.action)
    await route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: tracker.post(fields) })
  })
  await page.goto(demoURL)
  await codeInput(page).fill(code)
  await button(page, 'RSVP').click()
  await expect(page.getByRole('alert')).toContainText('Google Sheet mode')
  await page.getByText('Use Google Sheet codes').click()
  const url = page.getByLabel('Apps Script web app URL')
  await url.fill('https://script.google.com.example.org/macros/s/fake/exec')
  await button(page, 'Use my Google Sheet').click()
  await expect(page.getByText(/ending in \/exec/)).toBeVisible()
  await url.fill(endpoint)
  await button(page, 'Use my Google Sheet').click()
  await expect(codeInput(page)).toHaveValue('')
  await expect(button(page, 'Family sample')).toHaveCount(0)
  await expect(button(page, 'Friend sample')).toHaveCount(0)
  await expect(button(page, 'Back to demo')).toBeVisible()
  expect(seen).toEqual([])
  await codeInput(page).fill(code)
  await button(page, 'RSVP').click()
  await expect(party(page)).toBeVisible()
  await expect(button(page, 'Reset demo')).toHaveCount(0)
  await respond(page)
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await expect(button(page, 'Friend sample')).toBeVisible()
  await button(page, 'Friend sample').click()
  await respond(page)
  await expect(saved(page)).toBeVisible()
  expect(seen).toEqual(['lookup', 'save'])
  expect((tracker.data as Record<string, unknown[][]>).RSVPs).toHaveLength(2)
})
