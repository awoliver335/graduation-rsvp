import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createTracker } from '../tests/backend-fixture.mjs'
import { scriptRoute, testEndpoint } from '../tests/urls'
import { button, codeInput, saved, ticket } from './locators'

const guest = readFileSync('google-apps-script/Guest.html', 'utf8')
const landscape = (page: Page) => page.locator('svg.landscape')

test.use({ viewport: { width: 390, height: 844 } })

// Simulate an unreadable Pages lookup and the Apps Script callback API. Both the
// fallback POST and subsequent RPCs run Code.gs against the same disposable Sheet.
async function offerBackup(page: Page, group: 'Friday' | 'Saturday') {
  expect(guest).not.toMatch(/mounted-trojan|coliseum-paper-sunset|data:image\/png|<script[^>]*src=/i)
  const tracker = createTracker()
  const code = tracker.codes[group]
  const calls: string[] = []
  const saves: string[] = []
  let resumeLookup!: () => void
  const lookup = new Promise<void>(resolve => { resumeLookup = resolve })
  await page.exposeFunction('simulateScript', async (fields: Record<string, string>) => {
    calls.push('rpc-' + fields.action)
    if (fields.action === 'lookup') await lookup
    // Web app callers have no bound Sheet UI and may be signed out.
    tracker.state.active = false
    tracker.state.user = ''
    const result = tracker.context.guestRequest(fields)
    if (fields.action === 'save') {
      saves.push(fields.payload)
      if (saves.length === 1) return null // Commit first, then lose the acknowledgment.
    }
    return result
  })
  await page.addInitScript(() => {
    if (location.hostname !== 'script.google.com') return
    const run = {
      withSuccessHandler(success: (value: unknown) => void) {
        return { withFailureHandler: (failure: () => void) => ({
          guestRequest: async (fields: object) => {
            const reply = await Reflect.get(window, 'simulateScript')(fields)
            if (reply) success(reply)
            else failure()
          },
        }) }
      },
    }
    Reflect.set(window, 'google', { script: { run } })
  })
  await page.route(scriptRoute, async route => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    expect(request.url() === testEndpoint).toBe(true)
    const body = new URLSearchParams(request.postData() || '')
    const action = body.get('action')!
    calls.push(action)
    if (action === 'lookup') {
      expect([...body.keys()].sort()).toEqual(['action', 'credential'])
      expect(body.get('credential') === code).toBe(true)
      return route.fulfill({ contentType: 'text/html', body: '<h1>Sign in</h1>', headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    expect(request.postData() === 'action=open').toBe(true)
    expect(request.isNavigationRequest()).toBe(true)
    const shell = tracker.post(Object.fromEntries(body))
    expect(shell.name).toBe('Guest')
    expect(shell).not.toHaveProperty('credential')
    expect(guest.includes('<?= credential ?>')).toBe(false)
    const html = guest.replace('<?= baseUrl ?>', shell.baseUrl)
      .replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1">')
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
  })
  await page.goto('./')
  await codeInput(page).fill(code)
  await button(page, 'RSVP').click()
  await expect(button(page, 'Continue to RSVP')).toBeVisible()
  await expect(landscape(page)).toHaveAttribute('data-lit', 'false')
  expect(calls).toEqual(['lookup'])
  return { tracker, calls, saves, code, resumeLookup }
}

async function openBlankBackup(page: Page, calls: string[]) {
  await expect(page.locator('.backup [name="credential"]')).toHaveCount(0)
  await button(page, 'Continue to RSVP').click()
  await expect(page).toHaveURL(testEndpoint)
  expect(page.context().pages()).toHaveLength(1)
  await expect(codeInput(page)).toHaveValue('')
  await expect(button(page, 'RSVP')).toBeEnabled()
  await expect(page.locator('[data-key], #rsvp')).toHaveCount(0)
  await expect(landscape(page)).toHaveAttribute('data-phase', 'idle')
  expect(calls).toEqual(['lookup', 'open'])
}

test('Google backup opens without credentials, lights only after re-entry and retries only the unconfirmed RPC', async ({ page }) => {
  const { tracker, calls, saves, resumeLookup, code } = await offerBackup(page, 'Friday')
  await openBlankBackup(page, calls)
  await expect(page.locator('.count-label time')).toHaveText('May 14, 2027')
  await expect(page.locator('.receipt-stamp')).toHaveCount(0)
  await codeInput(page).fill(code)
  await button(page, 'Show code').click()
  await expect(codeInput(page)).toHaveAttribute('type', 'text')
  await button(page, 'Hide code').click()
  await expect(codeInput(page)).toHaveAttribute('type', 'password')
  expect(calls).toEqual(['lookup', 'open'])
  await button(page, 'RSVP').click()
  await expect(page.locator('#hint')).toHaveText('Checking your code…')
  await expect(landscape(page)).toHaveAttribute('data-lit', 'false')
  await landscape(page).evaluate(svg => {
    const phases: string[] = []
    new MutationObserver(() => {
      const phase = svg.getAttribute('data-phase')!
      if (phases.at(-1) !== phase) phases.push(phase)
    }).observe(svg, { attributes: true, attributeFilter: ['data-phase'] })
    Reflect.set(svg, 'phases', phases)
  })
  resumeLookup()
  await expect(landscape(page)).toHaveAttribute('data-phase', 'settled')
  await expect(landscape(page)).toHaveAttribute('data-lit', 'true')
  expect(calls).toEqual(['lookup', 'open', 'rpc-lookup'])
  await button(page, 'View RSVP').click()
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect(page.getByLabel(/Dietary or accessibility/)).toHaveCount(0)
  await page.getByLabel('Full name', { exact: true }).fill('Test Guest')
  await page.getByLabel('Email address').fill('test@example.com')
  await ticket(page, 'Ceremony').getByRole('radio', { name: 'Can’t make it' }).check()
  const dinner = ticket(page, 'Dinner')
  const party = ticket(page, 'Party')
  await dinner.getByRole('radio', { name: 'Count me in' }).check()
  await party.getByRole('radio', { name: 'Count me in' }).check()
  await party.getByRole('spinbutton').fill('2')
  await party.getByLabel('Companion’s full name').fill('Party Companion')
  await button(page, 'View details for Party').click()
  await expect(page.getByRole('dialog')).toContainText('Party')
  await button(page, 'Back to RSVP').click()
  await expect(party.getByLabel('Companion’s full name')).toHaveValue('Party Companion')
  await dinner.getByRole('spinbutton').fill('3')
  await button(page, 'Save RSVP').click()
  await expect(dinner).toContainText('Choose a count of 2 or fewer.')
  expect(saves).toHaveLength(0)
  await dinner.getByRole('spinbutton').fill('2')
  await dinner.getByLabel('Companion’s full name').fill('Test Companion')
  await button(page, 'Save RSVP').click()
  await expect(page.getByRole('alert')).toContainText('couldn’t confirm')
  await expect(saved(page)).toHaveCount(0)
  await expect(page.locator('.receipt-stamp')).toHaveCount(0)
  await expect(button(page, 'Continue to RSVP')).toHaveCount(0)
  await expect(page.getByLabel('Email address')).toBeDisabled()
  expect(tracker.state.writes).toHaveLength(1)
  await button(page, 'Retry same RSVP').click()
  await expect(saved(page)).toBeVisible()
  await expect(page.locator('.receipt-stamp')).toHaveText('RSVP CONFIRMED')
  await expect(dinner).toContainText('Confirmed · 2 attending')
  await expect(dinner).toContainText('Test Companion')
  await expect(party).toContainText('Confirmed · 2 attending')
  await expect(party).toContainText('Party Companion')
  await button(page, 'View details for Ceremony').click()
  await expect(page.getByRole('dialog')).toContainText('Ceremony')
  await button(page, 'Back to RSVP').click()
  await expect(saved(page)).toBeVisible()
  await expect(dinner.getByRole('link', { name: 'Google Calendar' })).toHaveCount(0)
  expect(calls.slice(3)).toEqual(['rpc-save', 'rpc-save'])
  expect(saves[0] === saves[1]).toBe(true)
  expect(tracker.state.writes).toHaveLength(1)
  expect(await landscape(page).evaluate(svg => Reflect.get(svg, 'phases').filter((phase: string) => phase !== 'idle')))
    .toEqual(['settled'])
  await expect(page.getByRole('link', { name: /Back to Austin/ })).toHaveAttribute('href', 'https://awoliver335.github.io/graduation-rsvp/')
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
})

test('backup rejects a rotated code, then accepts a fresh one without replaying the old lookup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { tracker, calls, resumeLookup, code } = await offerBackup(page, 'Saturday')
  await codeInput(page).fill(code + 'X')
  await expect(button(page, 'Continue to RSVP')).toHaveCount(0)
  await codeInput(page).fill(code)
  await openBlankBackup(page, calls)
  const saturday = code + 'Z'
  expect(tracker.changeCodes('', saturday).ok).toBe(true)
  resumeLookup()
  await codeInput(page).fill(code)
  await button(page, 'RSVP').click()
  await expect(page.getByRole('alert')).toContainText('That code didn’t work')
  await expect(landscape(page)).toHaveAttribute('data-lit', 'false')
  await expect(page.locator('#rsvp, .backup')).toHaveCount(0)
  await codeInput(page).fill(saturday)
  await button(page, 'RSVP').click()
  await expect(ticket(page, 'Party')).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(landscape(page)).toHaveAttribute('data-phase', 'settled')
  await expect(landscape(page)).toHaveAttribute('data-lit', 'true')
  await expect(page.getByLabel('Email address')).toHaveValue('')
  expect(calls).toEqual(['lookup', 'open', 'rpc-lookup', 'rpc-lookup'])
  expect(tracker.state.writes).toHaveLength(0)
})
