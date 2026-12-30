import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createTracker } from '../tests/backend-fixture.mjs'

const guest = readFileSync('google-apps-script/Guest.html', 'utf8')
const endpoint = 'https://script.google.com/macros/s/test-deployment/exec'

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })

for (const lostReceipt of [false, true]) {
  test(lostReceipt ? 'backup reads a committed reply without replaying the save' :
    'explicit form POST opens Google backup, which retries via callbacks', async ({ page, context }) => {
    const tracker = createTracker()
    const { token } = tracker.invitations[0]
    const operations: string[] = []
    let failOnce = !lostReceipt
    await page.exposeFunction('simulateScript', (request: { action: string }) => {
      operations.push('rpc-' + request.action)
      if (request.action === 'save' && failOnce) {
        failOnce = false
        return null
      }
      return tracker.context.guestRequest(request)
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
    await page.route('https://script.google.com/**', async route => {
      const req = route.request()
      const body = new URLSearchParams(req.postData() || '')
      expect(req.method()).toBe('POST')
      expect(req.url() === endpoint).toBeTruthy()
      const action = body.get('action')!
      operations.push(action)
      if (action !== 'open') {
        if (!lostReceipt) return route.fulfill({ contentType: 'text/html', body: '<h1>Blocked</h1>' })
        const reply = tracker.post(Object.fromEntries(body))
        if (action === 'save') return route.abort()
        return route.fulfill({ json: reply, headers: { 'Access-Control-Allow-Origin': '*' } })
      }
      expect(req.isNavigationRequest()).toBe(true)
      expect([...body.keys()].sort()).toEqual(['action', 'credential'])
      expect(body.get('credential') === token).toBe(true)
      const shell = tracker.post(Object.fromEntries(body))
      expect(shell.name).toBe('Guest')
      const html = guest.replace('<?= credential ?>', shell.credential).replace('<?= baseUrl ?>', shell.baseUrl)
      await route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    })
    await page.goto('./#invite=' + token)
    if (lostReceipt) {
      await page.getByRole('radio', { name: 'Count me in' }).check()
      await page.getByRole('button', { name: 'Save RSVP' }).click()
      await expect(page.locator('.confirmed')).toHaveCount(0)
    }
    await expect(page.getByText(/Google’s script domain/)).toBeVisible()
    expect(operations).toEqual(lostReceipt ? ['lookup', 'save'] : ['lookup'])
    await page.getByRole('button', { name: 'Continue to RSVP' }).click()
    await expect(page).toHaveURL(endpoint)
    await expect(page.getByText(tracker.invitations[0].name, { exact: false })).toBeVisible()
    expect(context.pages()).toHaveLength(1)
    expect(operations.slice(-2)).toEqual(['open', 'rpc-lookup'])
    if (!lostReceipt) {
      await page.getByRole('radio', { name: 'Count me in' }).check()
      await page.getByRole('button', { name: 'Save RSVP' }).click()
      await expect(page.getByRole('alert')).toBeVisible()
      await expect(page.locator('.confirmed')).toHaveCount(0)
      await page.getByRole('button', { name: 'Check saved RSVP' }).click()
      await expect(page.getByRole('radio', { name: 'Count me in' })).toBeChecked()
      await page.getByRole('button', { name: 'Save RSVP' }).click()
      expect(operations.slice(-3)).toEqual(['rpc-save', 'rpc-lookup', 'rpc-save'])
    }
    await expect(page.getByText(/Confirmed · 1 attending/)).toBeVisible()
    await expect(page.getByRole('link', { name: /Back to Austin/ })).toHaveAttribute('href', tracker.props.baseUrl)
    expect(tracker.state.writes).toHaveLength(1)
    if (lostReceipt) expect(operations).not.toContain('rpc-save')
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  })
}
