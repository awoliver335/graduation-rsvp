import { test, expect, type Page } from '@playwright/test'
import { createTracker } from '../tests/backend-fixture.mjs'
import type { Submission } from '../src/protocol'

const endpoint = 'https://script.google.com/macros/s/test-deployment/exec'
const privateNote = 'Test-only guest note'
const plan = 'Test-only planning note'
type Fault = 'unsent' | 'lost receipt' | 'extra event'
type Household = 'both' | 'party' | 'dinner'
type Cell = string | number | boolean

// Each browser context gets a private, disposable Sheet. Only the Google runtime
// and its transport are simulated. Requests go through Code.gs's real doPost.
async function setup(page: Page, household: Household = 'both') {
  const tracker = createTracker()
  const { state } = tracker
  const data = tracker.data as Record<string, Cell[][]>
  const row = data['Guest List'].findIndex(r => r[6] === 'TEST · ' + household)
  const guest = tracker.invitations[row - 1]
  const id = data['Guest List'][row][4]
  const response = data.RSVPs.find(r => r[0] === id)!
  const [, dinner, party] = data.Events
  Object.assign(dinner, {
    2: '2031-09-05', 3: '18:00', 4: '20:00', 5: 'Test hall', 6: 'Test street',
    11: plan, 12: true, 13: true,
  })
  Object.assign(party, { 2: '2031-09-06', 11: plan, 12: true })
  const faults: Fault[] = []
  const actions: string[] = []
  const saves: Submission[] = []
  await page.context().route('https://script.google.com/**', async route => {
    const request = route.request()
    const headers = request.headers()
    expect(request.method()).toBe('POST')
    expect(request.url() === endpoint).toBe(true)
    expect(headers['content-type']).toMatch(/^application\/x-www-form-urlencoded/i)
    expect(headers.referer || headers.cookie || headers.authorization).toBeFalsy()
    const body = new URLSearchParams(request.postData() || '')
    const fields = Object.fromEntries(body)
    const saving = fields.action === 'save'
    expect([...body.keys()].sort()).toEqual(saving ? ['action', 'credential', 'payload'] : ['action', 'credential'])
    actions.push(fields.action)
    let fault: Fault | undefined
    if (saving) {
      const submission: Submission = JSON.parse(fields.payload)
      saves.push(submission)
      fault = faults.shift()
      if (fault === 'unsent') return route.abort('failed')
      if (fault === 'extra event') {
        fields.payload = JSON.stringify({
          ...submission,
          answers: [...submission.answers, { id: 'dinner', status: 'Yes', count: 1 }],
        })
      }
    }
    const json = tracker.post(fields)
    if (fault === 'lost receipt') return route.abort('failed')
    const reply = JSON.stringify(json)
    expect([guest.token, guest.code, id, privateNote, plan].some(value => reply.includes(value))).toBe(false)
    if (household === 'party') expect(reply).not.toMatch(/dinner/i)
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json })
  })
  return {
    tracker, data, guest, response, dinner, party, faults, actions, saves,
    open: (target = page) => target.goto('./#invite=' + guest.token),
    replace() {
      Object.assign(state, { selection: tracker.book.getSheetByName('Guest List').getRange(row + 1, 1) })
      tracker.context.replaceLink_()
      return tracker.print()[row - 1]
    },
  }
}

const event = (page: Page, name: string) => page.getByRole('article', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const save = (page: Page) => button(page, 'Save RSVP').click()
const edit = (page: Page) => button(page, 'Edit RSVP').click()
const received = (page: Page) => page.getByRole('heading', { name: 'See you there! Fight On!' })
const note = (page: Page) => page.getByRole('textbox', { name: /Dietary or access needs/ })

test('both invitations share one confirmed row across a mixed reply and a later edit', async ({ page }) => {
  const { open, guest, tracker, data, response, actions } = await setup(page)
  await open()
  const dinner = event(page, 'Dinner')
  const party = event(page, 'Party')
  await expect(page.getByText(guest.name, { exact: false })).toBeVisible()
  await expect(page.getByLabel('Enter invitation code')).toHaveCount(0)
  await expect(page.locator('input:checked')).toHaveCount(0)
  await button(page, 'RSVP').click()
  await expect(dinner.getByRole('radio').first()).toBeFocused()
  await dinner.getByRole('radio', { name: 'Count me in' }).check()
  const plus = dinner.getByRole('button', { name: 'Add one guest' })
  await plus.click()
  await expect(plus).toBeDisabled()
  await save(page)
  await expect(party.getByRole('radio').first()).toBeFocused()
  expect(actions).toEqual(['lookup'])
  await party.getByRole('radio', { name: 'Can’t make it' }).check()
  await note(page).fill(privateNote)
  await save(page)
  await expect(received(page)).toBeVisible()
  await expect(dinner).toContainText('Confirmed · 2 attending')
  await expect(party).toContainText('Can’t make it · 0 attending')
  await expect(dinner.getByRole('link', { name: 'Google Calendar' })).toBeVisible()
  await expect(dinner.getByRole('link', { name: /Download/ })).toBeVisible()
  await expect(party.getByRole('link')).toHaveCount(0)
  expect(response.slice(2, 9)).toEqual(['Yes', 2, 2, 'No', 0, 4, privateNote])
  const firstResponse = Number(response[9])
  expect(firstResponse).toBeTruthy()
  tracker.state.now += 120_000
  await page.reload()
  await expect(received(page)).toBeVisible()
  await expect(page.locator('body')).not.toContainText(privateNote)
  await edit(page)
  await expect(page.getByLabel('Saved note')).toHaveValue('keep')
  await expect(note(page)).toHaveCount(0)
  await expect(party.getByRole('radio', { name: 'Can’t make it' })).toBeChecked()
  await party.getByRole('radio', { name: 'Count me in' }).check()
  const more = party.getByRole('button', { name: 'Add one guest' })
  await more.click()
  await more.click()
  await save(page)
  await expect(received(page)).toBeVisible()
  await expect(party).toContainText('Confirmed · 3 attending')
  await expect(party.getByRole('link')).toHaveCount(0)
  expect(response.slice(2, 9)).toEqual(['Yes', 2, 2, 'Yes', 3, 4, privateNote])
  expect(response[9]).toBe(firstResponse)
  expect(response[10]).toBeGreaterThan(firstResponse)
  const rows = data.RSVPs.slice(1)
  expect(rows.filter(r => r[0] === response[0])).toHaveLength(1)
  const totals = [2, 5].map(col => rows.reduce((sum: number, r) =>
    sum + (r[col] === 'Yes' ? Number(r[col + 1]) : 0), 0))
  expect(totals).toEqual([2, 3])
  expect(actions).toEqual(['lookup', 'save', 'lookup', 'save'])
  tracker.context.removeTests_()
  expect(data.RSVPs.slice(1).every(r => !r[0])).toBe(true)
})

test('invalid and revoked credentials stay private, party-only cannot add dinner', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { open, replace, guest, faults, response } = await setup(page, 'party')
  const replacement = replace()
  const enter = async (value: string) => {
    await page.getByLabel('Enter invitation code').fill(value)
    await button(page, 'RSVP').click()
  }
  const rejected = async () => {
    await expect(page.getByRole('alert')).toContainText('That code didn’t work')
    await expect(page.getByRole('heading', { name: 'Austin Oliver' })).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(0)
  }
  await open()
  await rejected()
  await page.goto('./')
  await enter('wrong')
  await rejected()
  await enter(guest.code)
  await rejected()
  await enter(replacement.code.toLowerCase().replaceAll('-', ''))
  const party = event(page, 'Party')
  await expect(party).toBeVisible()
  await expect(page.locator('body')).not.toContainText(/dinner/i)
  await expect(page.getByRole('article')).toHaveCount(1)
  await party.getByRole('radio', { name: 'Can’t make it' }).check()
  faults.push('extra event')
  await save(page)
  await expect(page.getByRole('alert')).toContainText('Please check your answers')
  expect(response.slice(2, 7)).toEqual(['Not invited', 0, 0, 'Pending', 0])
  await button(page, 'Check saved RSVP').click()
  await expect(party.getByRole('radio', { name: 'Can’t make it' })).toBeChecked()
  await save(page)
  await expect(page.getByRole('heading', { name: 'Thanks for letting me know. You’ll be missed!' })).toBeVisible()
  expect(response.slice(2, 7)).toEqual(['Not invited', 0, 0, 'No', 0])
})

test('one seat skips the count, saved notes can be replaced or cleared explicitly', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const { open, response } = await setup(page, 'dinner')
  await open()
  await page.getByRole('radio', { name: 'Count me in' }).check()
  await expect(page.getByRole('button', { name: 'Add one guest' })).toHaveCount(0)
  await note(page).fill(privateNote)
  await save(page)
  await expect(received(page)).toBeVisible()
  expect(response[3]).toBe(1)
  await edit(page)
  const mode = page.getByLabel('Saved note')
  await mode.selectOption('replace')
  await expect(note(page)).toHaveValue('')
  await expect(button(page, 'Save RSVP')).toBeDisabled()
  await note(page).fill('New test note')
  await save(page)
  await expect(received(page)).toBeVisible()
  expect(response[8]).toBe('New test note')
  await edit(page)
  await mode.selectOption('clear')
  await save(page)
  await expect(received(page)).toBeVisible()
  expect(response[8]).toBe('')
  await edit(page)
  await expect(mode).toHaveCount(0)
})

test('next lookup reflects independently approved logistics and a newly locked event', async ({ page }) => {
  const { open, dinner, party, saves, response } = await setup(page)
  await open()
  const first = event(page, 'Dinner')
  const second = event(page, 'Party')
  await expect(first).toContainText('Location to come')
  await expect(first).not.toContainText('Test hall')
  await expect(second).toContainText('Time to come')
  await first.getByRole('radio', { name: 'Count me in' }).check()
  await second.getByRole('radio', { name: 'Can’t make it' }).check()
  await save(page)
  await expect(received(page)).toBeVisible()
  dinner[10] = '2029-03-01 12:00'
  dinner[14] = true
  party[2] = '2031-09-04'
  await page.reload()
  await expect(page.getByRole('article').first()).toHaveAccessibleName('Party')
  await expect(first.getByRole('link', { name: 'Test street' })).toBeVisible()
  await expect(first).toContainText('RSVP closed')
  await edit(page)
  await expect(first.getByRole('radio')).toHaveCount(0)
  await second.getByRole('radio', { name: 'Count me in' }).check()
  await save(page)
  await expect(received(page)).toBeVisible()
  expect(saves[1].answers).toEqual([{ id: 'party', status: 'Yes', count: 1 }])
  expect(response.slice(2, 7)).toEqual(['Yes', 1, 2, 'Yes', 1])
  party[10] = '2029-03-01 12:00'
  await page.reload()
  await expect(second).toContainText('RSVP closed')
  await expect(button(page, 'Edit RSVP')).toHaveCount(0)
})

test('a cutoff during editing prevents stale answers and removes Save after a recheck', async ({ page }) => {
  const { open, party, response } = await setup(page, 'party')
  await open()
  await page.getByRole('radio', { name: 'Count me in' }).check()
  party[10] = '2029-03-01 12:00'
  await save(page)
  await button(page, 'Check saved RSVP').click()
  await expect(event(page, 'Party')).toContainText('RSVP closed')
  await expect(page.getByRole('alert')).toContainText('window has closed')
  await expect(button(page, 'Save RSVP')).toHaveCount(0)
  await expect(button(page, 'Edit RSVP')).toHaveCount(0)
  expect(response[11]).toBe(0)
})

test('a failed save and a lost receipt both require rechecking before another write', async ({ page }) => {
  const { open, faults, saves, actions, response } = await setup(page, 'party')
  faults.push('unsent', 'lost receipt')
  await open()
  await page.getByRole('radio', { name: 'Count me in' }).check()
  await button(page, 'Add one guest').click()
  await note(page).fill(privateNote)
  await save(page)
  const recheck = button(page, 'Check saved RSVP')
  await expect(recheck).toBeVisible()
  await expect(received(page)).toHaveCount(0)
  await expect(button(page, 'Save RSVP')).toHaveCount(0)
  expect(response[11]).toBe(0)
  await recheck.click()
  await expect(button(page, 'Save RSVP')).toBeEnabled()
  await expect(note(page)).toHaveValue(privateNote)
  await expect(page.getByLabel('Number attending')).toHaveText('2')
  expect(actions).toEqual(['lookup', 'save', 'lookup'])
  await save(page)
  await expect(recheck).toBeVisible()
  await expect(received(page)).toHaveCount(0)
  expect(response[11]).toBe(1)
  expect(saves[1].requestId === saves[0].requestId).toBe(true)
  await recheck.click()
  await expect(received(page)).toBeVisible()
  expect(actions).toEqual(['lookup', 'save', 'lookup', 'save', 'lookup'])
  expect(response[11]).toBe(1)
  expect(response.slice(5, 9)).toEqual(['Yes', 2, 2, privateNote])
})

test('concurrent tabs cannot silently overwrite a newer RSVP', async ({ page, context }) => {
  const { open, response, saves } = await setup(page, 'dinner')
  const other = await context.newPage()
  await Promise.all([open(), open(other)])
  await page.getByRole('radio', { name: 'Count me in' }).check()
  await other.getByRole('radio', { name: 'Can’t make it' }).check()
  await Promise.all([save(page), save(other)])
  await expect.poll(() => saves.length).toBe(2)
  const stale = saves[0].answers[0].status === 'Yes' ? other : page
  await expect(stale.getByRole('alert')).toContainText('Your invitation changed')
  await button(stale, 'Check saved RSVP').click()
  await expect(button(stale, 'Edit RSVP')).toBeVisible()
  expect(saves.map(save => save.revision)).toEqual([0, 0])
  expect(response[11]).toBe(1)
  expect(response[2]).toBe(saves[0].answers[0].status)
  await expect(event(stale, 'Dinner')).toContainText(response[2] === 'Yes' ? 'Confirmed' : 'Can’t make it')
})
