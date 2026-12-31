import { randomBytes, randomUUID } from 'node:crypto'
import { test, expect, type Page, type Route } from '@playwright/test'
import { createTracker } from '../tests/backend-fixture.mjs'
import type { Submission } from '../src/protocol'
import { scriptRoute, testEndpoint } from '../tests/urls'
import { button, codeInput, saved, ticket } from './locators'

const plan = 'Test-only planning note'
const privateNote = 'Test-only guest note'
const contact = 'a.b+test@example.com'
const deadline = '2029-03-01 12:00'
type Fault = 'timeout' | 'lost receipt' | 'wrong ID' | 'extra event'
type Cell = number | string | boolean

// Each browser context shares a disposable, in-memory tracker across its pages.
// Only Google services and transport are simulated. Code.gs handles each POST.
async function setup(page: Page) {
  const tracker = createTracker()
  const { codes } = tracker
  const data = tracker.data as Record<string, Cell[][]>
  const [, ceremony, dinner, party] = data.Events
  Object.assign(ceremony, { 5: 'Test hall', 6: 'Sample address', 11: plan, 14: true, 17: 'Meet at the south door.' })
  const rows = () => data.RSVPs.slice(1)
  const totals = () => [5, 7, 9].map(column => rows().reduce((n, row) => n + Number(row[column]), 0))
  const saves: Submission[] = []
  const faults: Fault[] = []

  await page.context().route(scriptRoute, async route => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    expect(request.url() === testEndpoint).toBe(true)
    const headers = request.headers()
    expect(headers['content-type']).toMatch(/^application\/x-www-form-urlencoded/i)
    expect(headers.referer || headers.cookie || headers.authorization).toBeFalsy()
    const body = new URLSearchParams(request.postData() || '')
    const fields = Object.fromEntries(body)
    const saving = fields.action === 'save'
    expect([...body.keys()].sort()).toEqual(saving ? ['action', 'credential', 'payload'] : ['action', 'credential'])
    let fault: Fault | undefined
    if (saving) {
      // The simulated server hasn't acknowledged this save yet.
      await expect(request.frame().page().locator('.receipt-stamp')).toHaveCount(0)
      const submission: Submission = JSON.parse(fields.payload)
      saves.push(submission)
      fault = faults.shift()
      if (fault === 'timeout') return route.abort('timedout')
      if (fault === 'extra event') {
        fields.payload = JSON.stringify({
          ...submission, answers: [...submission.answers, { id: 'dinner', status: 'Yes', count: 1, companion: '' }],
        })
      }
    }
    const json = tracker.post(fields)
    if (fault === 'lost receipt') return route.abort('failed')
    if (fault === 'wrong ID') json.requestId = randomUUID()
    const reply = JSON.stringify(json)
    const privateFields = saves.flatMap(s => [s.editKey, s.name, s.email, s.note, ...s.answers.map(a => a.companion)])
    expect([codes.Friday, codes.Saturday, plan, ...privateFields].some(value => value && reply.includes(value))).toBe(false)
    await route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } })
  })
  await page.goto('./')
  return { tracker, codes, ceremony, dinner, party, rows, totals, saves, faults }
}

const yes = (page: Page, event: string) => ticket(page, event).getByRole('radio', { name: 'Count me in' })
const no = (page: Page, event: string) => ticket(page, event).getByRole('radio', { name: 'Can’t make it' })
const count = (page: Page, event: string) => ticket(page, event).getByRole('spinbutton', { name: 'How many people, including you?' })
const companion = (page: Page, event: string) => ticket(page, event).getByLabel('Companion’s full name')
const details = (page: Page, event: string) => button(page, 'View details for ' + event)
const save = (page: Page) => button(page, 'Save RSVP')
const error = (page: Page) => page.locator('#rsvp [role=alert]')

async function unlock(page: Page, code: string) {
  await codeInput(page).fill(code)
  await button(page, 'RSVP').click()
  await expect(page.getByRole('heading', { name: 'Your RSVP' })).toBeVisible()
  await expect(page.locator('#guest-name')).toBeFocused()
  await expect(page.locator('#guest-name')).toBeInViewport({ ratio: 1 })
}
async function identify(page: Page, email = contact) {
  await page.getByLabel('Full name', { exact: true }).fill('Sample Person')
  await page.getByLabel('Email address').fill(email)
}
async function submit(page: Page) {
  await save(page).click()
  await expect(saved(page)).toBeVisible()
}
async function requestTwo(page: Page, event: 'Dinner' | 'Party', name: string) {
  await yes(page, event).check()
  await count(page, event).fill('3')
  await expect(ticket(page, event)).toContainText('Choose a count of 2 or fewer.')
  await save(page).click()
  await expect(count(page, event)).toBeFocused()
  await expect(count(page, event)).toHaveAccessibleDescription('Choose a count of 2 or fewer.')
  await count(page, event).fill('2')
  await save(page).click()
  const field = companion(page, event)
  await expect(field).toBeFocused()
  await expect(field).toHaveAccessibleName('Companion’s full name for ' + event)
  await expect(field).toHaveAccessibleDescription('Enter your companion’s full name.')
  await field.fill(name)
}

test.use({ reducedMotion: 'reduce' })

test('guests can check their code without submitting it and the next code starts hidden', async ({ page }) => {
  const { codes } = await setup(page)
  const field = codeInput(page)
  await expect(field).toHaveAttribute('type', 'password')
  await field.fill(codes.Saturday)
  await button(page, 'Show code').click()
  await expect(field).toHaveAttribute('type', 'text')
  expect(await field.inputValue() === codes.Saturday).toBe(true)
  await button(page, 'Hide code').press('Space')
  await expect(field).toHaveAttribute('type', 'password')
  await button(page, 'Show code').press('Enter')
  await expect(field).toHaveAttribute('type', 'text')
  await expect(page.locator('#rsvp')).toHaveCount(0)
  await field.press('Enter')
  await expect(ticket(page, 'Party')).toBeVisible()
  await button(page, 'Enter another code').click()
  await expect(field).toHaveValue('')
  await expect(field).toHaveAttribute('type', 'password')
})

test('event guides preserve drafts, include declined events and follow tracker edits on the next lookup', async ({ page }) => {
  const { codes, tracker, dinner, party, saves } = await setup(page)
  const data = tracker.data as Record<string, Cell[][]>
  const [, hallGuide, dinnerGuide, partyGuide] = data.Guides
  const photo = 'https://example.com/venue.png'
  const requests: string[] = []
  await page.route('https://example.com/**', route => {
    requests.push(route.request().url())
    expect(route.request().headers().referer).toBeUndefined()
    if (route.request().url() === photo) return route.fulfill({ path: 'public/preview.png' })
    return route.abort()
  })
  Object.assign(hallGuide, { 1: 'Doors open an hour early.', 3: photo, 4: 'Example Photographer' })
  Object.assign(dinner, { 5: 'Test cafe', 6: 'Dinner address', 7: 'Follow the footpath.', 8: 'North garage.',
    9: 'Ramp at the main door.', 14: true, 17: 'Ask for the group.\nJoin us upstairs.' })
  Object.assign(dinnerGuide, { 1: 'Outdoor seating.', 2: 'https://example.com/menu', 5: 'https://example.com/gallery' })
  Object.assign(party, { 5: 'Test terrace', 14: true, 17: 'Meet on the patio.' })
  Object.assign(partyGuide, { 1: 'Ball games outside.' })
  const guide = page.getByRole('dialog')
  await unlock(page, codes.Friday)
  await identify(page)
  await no(page, 'Ceremony').check()
  await yes(page, 'Dinner').check()
  await count(page, 'Dinner').fill('2')
  await companion(page, 'Dinner').fill('Dinner Guest')
  await no(page, 'Party').check()
  await details(page, 'Ceremony').press('Enter')
  await expect(guide).toContainText('Meet at the south door.')
  await expect(guide).toContainText('Doors open an hour early.')
  await expect(guide).not.toContainText('North garage.')
  await expect(guide.getByRole('link', { name: 'USC Viterbi guest information' })).toHaveAttribute('href', /^https:\/\/viterbigrad\.usc\.edu\//)
  const image = guide.locator('img')
  await expect(image).toHaveAttribute('src', photo)
  await expect(image).toHaveAttribute('alt', /\S/)
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  await expect(guide).toContainText('Example Photographer')
  await page.keyboard.press('Escape')
  await expect(guide).toBeHidden()
  await expect(details(page, 'Ceremony')).toBeFocused()
  await details(page, 'Dinner').press('Enter')
  for (const text of ['Follow the footpath.', 'North garage.', 'Ramp at the main door.',
    'Ask for the group.', 'Join us upstairs.', 'Outdoor seating.']) {
    await expect(guide).toContainText(text)
  }
  await expect(guide.locator('a[href="https://example.com/menu"]')).toBeVisible()
  await expect(guide.locator('a[href="https://example.com/gallery"]')).toBeVisible()
  await button(page, 'Back to RSVP').click()
  await expect(details(page, 'Dinner')).toBeFocused()
  await expect(companion(page, 'Dinner')).toHaveValue('Dinner Guest')
  await expect(count(page, 'Dinner')).toHaveValue('2')
  await expect(page.getByLabel('Email address')).toHaveValue(contact)
  expect(saves).toHaveLength(0)
  await submit(page)
  // Access follows the invitation, even when the guest declined.
  await details(page, 'Party').click()
  await expect(guide).toContainText('Meet on the patio.')
  await expect(guide).toContainText('Ball games outside.')
  await button(page, 'Back to RSVP').click()
  await expect(saved(page)).toBeVisible()
  await details(page, 'Dinner').click()
  await expect(guide).toContainText('North garage.')
  await button(page, 'Back to RSVP').click()
  expect(saves).toHaveLength(1)
  await button(page, 'Enter another code').click()
  requests.length = 0
  party[17] = 'Meet by the entrance.'
  await unlock(page, codes.Saturday)
  await expect(page.getByRole('button', { name: /View details/ })).toHaveCount(1)
  await details(page, 'Party').click()
  await expect(guide).toContainText('Meet by the entrance.')
  await expect(guide).not.toContainText(/Meet on the patio|Dinner|Ceremony|North garage/)
  expect(requests).toEqual([])
  await button(page, 'Back to RSVP').click()
  await button(page, 'Enter another code').click()
  party[17] = '   '
  await unlock(page, codes.Saturday)
  await details(page, 'Party').click()
  await expect(guide).toContainText('Ball games outside.')
  await expect(guide).not.toContainText(/When you arrive|Meet by the entrance/i)
})

test('a failed venue photo leaves directions, gallery and RSVP usable', async ({ page }) => {
  const { codes, tracker, party } = await setup(page)
  const data = tracker.data as Record<string, Cell[][]>
  Object.assign(party, { 5: 'Sample venue', 7: 'Use the east gate.', 14: true })
  const missing = 'https://example.com/unavailable.png'
  Object.assign(data.Guides[3], { 3: missing, 4: 'Example Photographer', 5: 'https://example.com/venue' })
  await page.route(missing, route => route.abort())
  const failed = page.waitForEvent('requestfailed', request => request.url() === missing)
  await unlock(page, codes.Saturday)
  await details(page, 'Party').click()
  await failed
  const guide = page.getByRole('dialog')
  await expect(guide).toContainText('Use the east gate.')
  await expect(guide.locator('a[href="https://example.com/venue"]')).toBeVisible()
  await button(page, 'Back to RSVP').click()
  await identify(page)
  await yes(page, 'Party').check()
  await submit(page)
})

test('a late lookup after timeout cannot replace a newer invitation', async ({ page }) => {
  await page.clock.install()
  const { codes, tracker, rows } = await setup(page)
  let capture!: (route: Route) => void
  const waiting = new Promise<Route>(resolve => { capture = resolve })
  await page.route(testEndpoint, capture, { times: 1 })
  await codeInput(page).fill(codes.Friday)
  await button(page, 'RSVP').click()
  const delayed = await waiting
  const reply = tracker.post(Object.fromEntries(new URLSearchParams(delayed.request().postData() || '')))
  expect(reply.group).toBe('Friday')
  await expect(button(page, 'RSVP')).toBeDisabled()
  await page.clock.fastForward(20_100)
  await expect(page.getByRole('alert')).toContainText('couldn’t read your invitation')
  expect(await codeInput(page).inputValue() === codes.Friday).toBe(true)
  await expect(page.locator('#rsvp')).toHaveCount(0)
  await unlock(page, codes.Saturday)
  await delayed.fulfill({ json: reply, headers: { 'access-control-allow-origin': '*' } })
  await identify(page)
  await no(page, 'Party').check()
  await submit(page)
  await expect(ticket(page, 'Ceremony')).toHaveCount(0)
  await expect(ticket(page, 'Dinner')).toHaveCount(0)
  expect(rows().map(row => row[1])).toEqual(['Saturday'])
})

test('Family saves three independent counts and two companions, then Party cannot book Saturday again', async ({ page }) => {
  const { codes, rows, saves, totals } = await setup(page)
  await expect(page.locator('body')).not.toContainText(/dinner|party/i)
  await unlock(page, ' ' + codes.Friday.slice(0, 5).toUpperCase() + '- ' + codes.Friday.slice(5))
  await expect(page.locator('#rsvp')).toContainText('Test mode')
  await expect(page.getByRole('article')).toHaveCount(3)
  const ceremony = ticket(page, 'Ceremony')
  const dinner = ticket(page, 'Dinner')
  const party = ticket(page, 'Party')
  await expect(ceremony).toContainText('Test hall')
  await expect(ceremony.getByRole('link', { name: 'Sample address' })).toHaveAttribute('href', /maps\/search\/.*Sample%20address/)
  await expect(dinner).toContainText('7 PM PT')
  await identify(page, '  A.B+Test@EXAMPLE.com ')
  await yes(page, 'Ceremony').check()
  await count(page, 'Ceremony').fill('3')
  await requestTwo(page, 'Dinner', 'Dinner Companion')
  await requestTwo(page, 'Party', 'Party Companion')
  await expect(page.getByLabel(/Dietary or accessibility/)).toHaveCount(0)
  await expect(page.locator('.privacy')).not.toContainText('note')
  expect(saves).toHaveLength(0)
  await submit(page)
  await expect(ceremony).toContainText('3 attending')
  await expect(ceremony.getByRole('link', { name: 'Download .ics' })).toBeVisible()
  await expect(ceremony.getByRole('link', { name: 'Google Calendar' })).toBeVisible()
  await expect(dinner).toContainText('2 attending')
  await expect(dinner).toContainText('Dinner Companion')
  await expect(dinner.getByRole('link', { name: /Google Calendar|Download/ })).toHaveCount(0)
  await expect(party).toContainText('2 attending')
  await expect(party).toContainText('Party Companion')
  expect(rows()[0].slice(3, 12)).toEqual([contact, 'Yes', 3, 'Yes', 2, 'Yes', 2, 'Dinner Companion', ''])
  expect(rows()[0][20]).toBe('Party Companion')
  expect(totals()).toEqual([3, 2, 2])
  await button(page, 'Edit my RSVP').click()
  await expect(page.getByLabel('Email address')).not.toBeEditable()
  await expect(page.getByLabel('Email address')).toHaveAccessibleDescription('Contact Austin to change your email address.')
  await expect(count(page, 'Party')).toHaveValue('2')
  await party.getByRole('button', { name: 'Remove one guest' }).click()
  await expect(companion(page, 'Party')).toHaveCount(0)
  await expect(companion(page, 'Dinner')).toHaveValue('Dinner Companion')
  await submit(page)
  expect(totals()).toEqual([3, 2, 1])
  expect(rows()).toHaveLength(1)
  expect(rows()[0][10]).toBe('Dinner Companion')
  expect(rows()[0][20]).toBe('')
  expect(rows()[0][14]).toBe(2)
  expect(saves[0].editKey === saves[1].editKey).toBe(true)

  await button(page, 'Enter another code').click()
  await expect(page.locator('#rsvp')).toHaveCount(0)
  await unlock(page, codes.Saturday)
  await expect(ceremony).toHaveCount(0)
  await expect(dinner).toHaveCount(0)
  await expect(page.getByLabel('Email address')).toHaveValue('')
  await identify(page)
  await requestTwo(page, 'Party', 'Another Companion')
  await save(page).click()
  await expect(error(page)).toContainText('contact Austin')
  await expect(saved(page)).toHaveCount(0)
  await expect(page.locator('#rsvp')).not.toContainText(/Dinner Companion|Confirmed/)
  expect(totals()).toEqual([3, 2, 1])
  expect(rows()).toHaveLength(1)
  expect(saves[0].editKey !== saves[2].editKey).toBe(true)
  const visibleData = await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage, document.body.innerHTML]))
  expect([codes.Friday, codes.Saturday, ...saves.map(s => s.editKey)].some(secret => visibleData.includes(secret))).toBe(false)
})

test('Party first, then Family preserves Saturday across a lost receipt, retry and Friday edits', async ({ page }) => {
  const { codes, party, rows, totals, faults, saves } = await setup(page)
  await unlock(page, codes.Saturday)
  await identify(page)
  await yes(page, 'Party').check()
  await count(page, 'Party').fill('2')
  await companion(page, 'Party').fill('Original Companion')
  await submit(page)
  const original = [...rows()[0]]
  await button(page, 'Enter another code').click()
  await unlock(page, codes.Friday)
  await identify(page, 'A.B+test@EXAMPLE.COM')
  await no(page, 'Ceremony').check()
  await yes(page, 'Dinner').check()
  await yes(page, 'Party').check()
  // Saturday has filled since lookup. This must not block the other events.
  party[15] = 2
  faults.push('lost receipt')
  await save(page).click()
  await expect(error(page)).toContainText('couldn’t confirm the save')
  await button(page, 'Retry same RSVP').click()
  await expect(saved(page)).toBeVisible()
  const saturday = ticket(page, 'Party')
  await expect(ticket(page, 'Dinner')).toContainText('Confirmed · 1 attending')
  await expect(saturday).toContainText('No change to Saturday')
  await expect(saturday).not.toContainText(/Confirmed|attending|Original Companion/)
  await expect(saturday.getByRole('link', { name: /Google Calendar|Download/ })).toHaveCount(0)
  await expect(details(page, 'Party')).toBeVisible()
  expect(JSON.stringify(saves[1]) === JSON.stringify(saves[2])).toBe(true)
  expect(rows()).toHaveLength(2)
  expect(totals()).toEqual([0, 1, 2])
  await button(page, 'Edit my RSVP').click()
  await expect(saturday.getByRole('radio')).toHaveCount(0)
  await yes(page, 'Ceremony').check()
  await submit(page)
  await expect(saturday).toContainText('No change to Saturday')
  expect(saves.at(-1)!.answers.map(a => a.id)).toEqual(['ceremony', 'dinner'])
  expect(rows()).toHaveLength(2)
  expect(rows()[0]).toEqual(original)
  expect(totals()).toEqual([1, 1, 2])
})

test('requirements apply to declines and either Friday event may be attended alone', async ({ page }) => {
  const { codes, ceremony, rows, saves } = await setup(page)
  ceremony[16] = 4
  const stamp = page.locator('.receipt-stamp')
  await expect(stamp).toHaveCount(0)
  await unlock(page, codes.Friday)
  await expect(stamp).toHaveCount(0)
  await save(page).click()
  await expect(yes(page, 'Ceremony')).toHaveAccessibleDescription('Please choose an answer.')
  await expect(no(page, 'Dinner')).toHaveAccessibleDescription('Please choose an answer.')
  await expect(no(page, 'Party')).toHaveAccessibleDescription('Please choose an answer.')
  await no(page, 'Ceremony').check()
  await no(page, 'Dinner').check()
  await no(page, 'Party').check()
  await save(page).click()
  await expect(page.getByLabel('Full name', { exact: true })).toBeFocused()
  await expect(page.getByLabel('Full name', { exact: true })).toHaveAccessibleDescription('Enter your full name.')
  await identify(page, 'invalid')
  await save(page).click()
  await expect(page.getByLabel('Email address')).toBeFocused()
  await expect(page.getByLabel('Email address')).toHaveAccessibleDescription('Enter a valid email address.')
  expect(saves).toHaveLength(0)
  await expect(stamp).toHaveCount(0)
  await identify(page)
  await submit(page)
  await expect(stamp).toHaveText('RSVP SAVED')
  await expect(stamp).toHaveAttribute('aria-hidden', 'true')
  await expect(page.locator('#rsvp')).toContainText('You’ll be missed')
  await expect(page.getByRole('link', { name: 'Google Calendar' })).toHaveCount(0)
  expect(rows()[0].slice(4, 10)).toEqual(['No', 0, 'No', 0, 'No', 0])
  await button(page, 'Edit my RSVP').click()
  await expect(stamp).toHaveCount(0)
  await yes(page, 'Dinner').check()
  await submit(page)
  await expect(stamp).toHaveText('RSVP CONFIRMED')
  await expect(stamp).toHaveAttribute('aria-hidden', 'true')
  expect(rows()[0].slice(4, 8)).toEqual(['No', 0, 'Yes', 1])
  await button(page, 'Edit my RSVP').click()
  await count(page, 'Dinner').fill('2')
  await page.getByLabel('Companion’s full name').fill('Hidden Companion')
  await no(page, 'Dinner').check()
  await yes(page, 'Ceremony').check()
  await count(page, 'Ceremony').fill('5')
  await expect(ticket(page, 'Ceremony')).toContainText('Choose a count of 4 or fewer.')
  await count(page, 'Ceremony').fill('4')
  await submit(page)
  expect(rows()).toHaveLength(1)
  expect(rows()[0].slice(4, 8)).toEqual(['Yes', 4, 'No', 0])
  expect(rows()[0][10]).toBe('')
})

test('a shared code opens a blank form and an email cannot read or overwrite someone else’s reply', async ({ page, context }) => {
  const { codes, rows } = await setup(page)
  await unlock(page, codes.Saturday)
  await identify(page)
  await yes(page, 'Party').check()
  await submit(page)
  // Older replies may still have a private note in the tracker.
  rows()[0][11] = privateNote
  const other = await context.newPage()
  await other.goto('./')
  await unlock(other, codes.Saturday)
  await expect(other.getByLabel('Full name')).toHaveValue('')
  await expect(other.getByLabel('Email address')).toHaveValue('')
  await expect(yes(other, 'Party')).not.toBeChecked()
  await expect(no(other, 'Party')).not.toBeChecked()
  await identify(other)
  await no(other, 'Party').check()
  await save(other).click()
  await expect(error(other)).toContainText('contact Austin')
  await expect(saved(other)).toHaveCount(0)
  await expect(other.locator('body')).not.toContainText(privateNote)
  expect(rows()).toHaveLength(1)
  expect(rows()[0].slice(8, 12)).toEqual(['Yes', 1, '', privateNote])
})

test('a cutoff during editing cannot partially save Friday or prevent a dinner response', async ({ page }) => {
  const { codes, ceremony, dinner, rows, saves } = await setup(page)
  await unlock(page, codes.Friday)
  await identify(page)
  await yes(page, 'Ceremony').check()
  await yes(page, 'Dinner').check()
  await no(page, 'Party').check()
  ceremony[10] = deadline
  await save(page).click()
  await expect(error(page)).toContainText('window has closed')
  await expect(ticket(page, 'Ceremony')).toContainText('RSVP closed')
  await expect(ticket(page, 'Ceremony')).toContainText('No answer on this form.')
  await expect(ticket(page, 'Ceremony')).not.toContainText('0 attending')
  await expect(yes(page, 'Dinner')).toBeChecked()
  expect(rows()).toHaveLength(0)
  await submit(page)
  expect(saves[1].answers.map(a => a.id)).toEqual(['dinner', 'party'])
  expect(rows()[0].slice(4, 8)).toEqual(['Closed', 0, 'Yes', 1])
  await expect(ticket(page, 'Ceremony')).toContainText('No answer on this form.')

  await button(page, 'Enter another code').click()
  Object.assign(dinner, { 5: 'Changed venue', 14: true })
  await unlock(page, codes.Friday)
  await expect(yes(page, 'Ceremony')).toHaveCount(0)
  await expect(ticket(page, 'Dinner')).toContainText('Changed venue')
  await expect(yes(page, 'Dinner')).toBeEnabled()
})

for (const original of ['Yes', 'No'] as const) {
  test('a closed ceremony keeps its saved ' + original + ' when dinner changes', async ({ page }) => {
    const { codes, ceremony, rows, saves } = await setup(page)
    await unlock(page, codes.Friday)
    await identify(page)
    const attending = original === 'Yes'
    const choice = attending ? yes : no
    const opposite = attending ? no : yes
    const expectedCount = attending ? 3 : 0
    const expectedText = attending ? 'Confirmed · 3 attending' : 'Can’t make it · 0 attending'
    await choice(page, 'Ceremony').check()
    if (attending) await count(page, 'Ceremony').fill('3')
    await no(page, 'Dinner').check()
    await no(page, 'Party').check()
    await submit(page)

    await button(page, 'Edit my RSVP').click()
    await opposite(page, 'Ceremony').check()
    await yes(page, 'Dinner').check()
    ceremony[10] = deadline
    await save(page).click()
    await expect(error(page)).toContainText('window has closed')
    await expect(ticket(page, 'Ceremony')).toContainText('Your saved answer stays the same.')
    await expect(ticket(page, 'Ceremony')).toContainText(expectedText)
    await expect(ticket(page, 'Ceremony').getByRole('radio')).toHaveCount(0)
    await expect(yes(page, 'Dinner')).toBeChecked()
    expect(rows()[0].slice(4, 8)).toEqual([original, expectedCount, 'No', 0])

    await submit(page)
    await expect(ticket(page, 'Ceremony')).toContainText(expectedText)
    expect(saves[2].answers.map(a => a.id)).toEqual(['dinner', 'party'])
    expect(rows()).toHaveLength(1)
    expect(rows()[0].slice(4, 8)).toEqual([original, expectedCount, 'Yes', 1])
  })
}

test('double click, timeout, lost receipt and unrelated acknowledgment keep the original retry identity', async ({ page }) => {
  const { codes, faults, saves, rows } = await setup(page)
  await unlock(page, codes.Saturday)
  await identify(page)
  await yes(page, 'Party').check()
  faults.push('timeout', 'lost receipt', 'wrong ID')
  await save(page).evaluate((el: HTMLButtonElement) => { el.click(); el.click() })
  const retry = button(page, 'Retry same RSVP')
  for (let n = 1; n <= 3; n++) {
    await expect(error(page)).toContainText('couldn’t confirm the save')
    await expect(saved(page)).toHaveCount(0)
    await expect(yes(page, 'Party')).toBeChecked()
    await expect(page.getByLabel('Email address')).toBeDisabled()
    expect(saves).toHaveLength(n)
    expect(rows()).toHaveLength(n === 1 ? 0 : 1)
    await retry.click()
  }
  await expect(saved(page)).toBeVisible()
  expect(saves).toHaveLength(4)
  expect(new Set(saves.map(s => JSON.stringify(s))).size).toBe(1)
  expect(rows()).toHaveLength(1)
  expect(rows()[0][14]).toBe(1)
})

test('invalid and rotated codes stay private, extra answers fail validation and stale edits cannot overwrite a correction', async ({ page }) => {
  const { codes, tracker, faults, rows } = await setup(page)
  const replacement = randomBytes(6).toString('hex')
  const result = tracker.changeCodes(replacement, codes.Saturday)
  expect(result.ok).toBe(true)
  for (const code of ['Friday', codes.Friday]) {
    await codeInput(page).fill(code)
    await codeInput(page).press('Enter')
    await expect(page.getByText(/That code didn’t work/)).toBeVisible()
    await expect(page.locator('#rsvp')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(/dinner|party/i)
  }
  await unlock(page, codes.Saturday)
  await identify(page)
  await yes(page, 'Party').check()
  faults.push('extra event')
  await save(page).click()
  await expect(error(page)).toContainText('check your details')
  await expect(yes(page, 'Party')).toBeChecked()
  expect(rows()).toHaveLength(0)
  await submit(page)
  rows()[0][14] = 2
  await button(page, 'Edit my RSVP').click()
  await no(page, 'Party').check()
  await save(page).click()
  await expect(error(page)).toContainText('couldn’t update this reply')
  await expect(saved(page)).toHaveCount(0)
  expect(rows()[0][8]).toBe('Yes')
})

test('competing claims preserve both Friday choices and allow a smaller count without overbooking', async ({ page, context }) => {
  const { codes, dinner, rows, totals } = await setup(page)
  dinner[15] = 3
  const other = await context.newPage()
  await other.goto('./')
  const guests = [page, other]
  await Promise.all(guests.map(async (guest, i) => {
    await unlock(guest, codes.Friday)
    await identify(guest, 'sample-' + i + '@example.com')
    await yes(guest, 'Ceremony').check()
    await count(guest, 'Ceremony').fill('3')
    await yes(guest, 'Dinner').check()
    await count(guest, 'Dinner').fill('2')
    await guest.getByLabel('Companion’s full name').fill('Sample Companion')
    await no(guest, 'Party').check()
  }))
  await Promise.all(guests.map(guest => save(guest).click()))
  await Promise.all(guests.map(guest => expect(saved(guest).or(error(guest))).toBeVisible()))
  const loser = await saved(page).isVisible() ? other : page
  await expect(error(loser)).toContainText('space available has changed')
  await expect(count(loser, 'Ceremony')).toHaveValue('3')
  await expect(count(loser, 'Dinner')).toHaveValue('2')
  await expect(ticket(loser, 'Dinner')).toContainText('Only 1 person')
  expect(rows()).toHaveLength(1)
  expect(totals()).toEqual([3, 2, 0])
  await count(loser, 'Dinner').fill('1')
  await submit(loser)
  expect(rows()).toHaveLength(2)
  expect(totals()).toEqual([6, 3, 0])
})
