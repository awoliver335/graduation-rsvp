import { expect, test, type Locator, type Page } from '@playwright/test'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { QRCode } from 'jsqr'
import { createTracker } from '../tests/backend-fixture.mjs'

const baseUrl = 'https://awoliver335.github.io/graduation-rsvp/'
const dialog = readFileSync('google-apps-script/Print.html', 'utf8')
const decoder = createRequire(import.meta.url).resolve('jsqr')

type Method = 'hostUpdate' | 'hostStatus'
type Fault = 'timeout' | 'lost' | 'malformed' | 'misdirected' | 'blocked'
type Callback = (value: unknown) => void

// Render the actual bound menu's template data. Only Google services, template
// attribute escaping and RPC delivery are simulated. Never print code values.
async function openDialog(page: Page, mode: 'codes' | 'correct' | 'print', tracker = createTracker()) {
  const calls: Method[] = []
  const updates: Record<string, unknown>[] = []
  const checks: Record<string, unknown>[] = []
  const faults: Fault[] = []
  await page.exposeFunction('boundScript', (method: Method, request: Record<string, unknown>) => {
    calls.push(method)
    if (method === 'hostUpdate') updates.push(request)
    else checks.push(request)
    const fault = faults.shift()
    if (fault === 'timeout') return { timeout: true }
    if (fault === 'blocked') throw new Error('The call failed before reaching the handler')
    const reply = tracker.context[method](request)
    if (fault === 'lost') throw new Error('Simulated lost acknowledgment')
    if (fault === 'misdirected') return { reply: { ...reply, requestId: randomUUID() } }
    return { reply: fault === 'malformed' ? { ok: true } : reply }
  })
  await page.addInitScript(() => {
    function runner(success?: Callback, failure?: Callback) {
      const invoke = (method: Method) => async (request: object) => {
        let result
        try { result = await Reflect.get(window, 'boundScript')(method, request) }
        catch (error) { return failure?.(error) }
        if (!result.timeout) success?.(result.reply)
      }
      return {
        withFailureHandler: (callback: Callback) => runner(success, callback),
        withSuccessHandler: (callback: Callback) => runner(callback, failure),
        hostUpdate: invoke('hostUpdate'), hostStatus: invoke('hostStatus'),
      }
    }
    Reflect.set(window, 'google', { script: { run: runner() } })
    window.print = () => window.dispatchEvent(new Event('beforeprint'))
  })
  const url = 'https://dialog.invalid/'
  await page.route('**/*', route => {
    if (route.request().url() !== url) return route.abort()
    const handler = mode === 'codes' ? tracker.state.menu.get('Generate codes (web form)') : mode + '_'
    tracker.context[handler]()
    const template = Reflect.get(tracker.state, 'dialog')
    expect(template.name).toBe('Print')
    const data = JSON.stringify(template.hostData).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
    return route.fulfill({ contentType: 'text/html; charset=utf-8',
      body: dialog.replace('<?= JSON.stringify(hostData) ?>', () => data) })
  })
  await page.goto(url)
  return { tracker, calls, updates, checks, faults }
}

// Read actual pixels from a print-media screenshot, independently of the SVG encoder.
async function scan(label: Locator) {
  const png = (await label.locator('svg').screenshot()).toString('base64')
  return label.evaluate(async (_, png) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const { width, height } = image
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const { data } = ctx.getImageData(0, 0, width, height)
    const decode: (pixels: Uint8ClampedArray, width: number, height: number) => QRCode | null = Reflect.get(window, 'jsQR')
    return decode(data, width, height)?.data
  }, png)
}

test.use({ viewport: { width: 670, height: 680 }, deviceScaleFactor: 2 })

test('single universal print label has a blank code line and no private data', async ({ page }) => {
  const { calls, tracker } = await openDialog(page, 'print')
  await page.addScriptTag({ path: decoder })
  await page.getByRole('button', { name: 'Print site QR' }).click()
  await page.emulateMedia({ media: 'print' })
  const ticket = page.locator('#ticket')
  await expect(ticket).toBeVisible()
  await expect(page.locator('svg')).toHaveCount(1)
  await expect(ticket.locator('.blank')).toHaveText('Invitation code')
  const html = await page.content()
  expect(Object.values(tracker.codes).some(code => html.includes(code))).toBe(false)
  await expect(page.locator('input, form')).toHaveCount(0)
  await expect(page.locator('button:visible')).toHaveCount(0)
  expect(await scan(ticket)).toBe(baseUrl)
  expect(calls).toEqual([])
})

test('the optional generator masks codes, rejects equivalent values and requires confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const tracker = createTracker(false)
  tracker.context.setup_()
  const { calls, updates } = await openDialog(page, 'codes', tracker)
  await expect(page.getByRole('heading')).toHaveText('Generate codes (web form)')
  const friday = page.locator('#friday')
  const saturday = page.locator('#saturday')
  const confirm = page.getByRole('checkbox')
  const save = page.getByRole('button', { name: 'Save invitation codes' })
  await page.getByRole('button', { name: 'Generate Friday code' }).click()
  await expect(friday).toHaveAttribute('type', 'password')
  const generated = await friday.inputValue()
  expect(/^([A-HJ-NP-Z2-9]{4}-){2}[A-HJ-NP-Z2-9]{4}$/.test(generated)).toBe(true)
  await page.getByRole('button', { name: 'Show Friday code' }).click()
  await expect(friday).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Hide Friday code' }).click()
  await saturday.fill(generated.toLowerCase().replaceAll('-', ' ‑ '))
  await confirm.check()
  await save.click()
  await expect(page.getByRole('status')).toContainText('distinct')
  await expect(confirm).toBeChecked()
  await saturday.fill('Saturday')
  await confirm.check()
  await save.click()
  await expect(page.getByRole('status')).toContainText('day names')
  await confirm.check()
  await page.getByRole('button', { name: 'Generate Saturday code' }).click()
  await expect(confirm).not.toBeChecked()
  await save.click()
  expect(calls).toEqual([])
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  await confirm.check()
  await save.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
  await expect(page.getByRole('status')).toContainText('Invitation codes saved')
  await expect(page.locator('input')).toHaveCount(0)
  expect(calls).toEqual(['hostUpdate'])
  const [request] = updates
  expect(request.action).toBe('codes')
  expect(request.confirmed).toBe(true)
  expect(request.friday === generated && request.friday !== request.saturday).toBe(true)
  expect(request.requestId).toMatch(/^[a-f0-9-]{36}$/i)
  expect(request.revision).toBe(0)
  expect(request.epoch).toBe(0)
  await page.reload()
  await expect(page.locator('#code-status')).toContainText(/Friday.*configured.*Saturday.*configured/i)
  await expect(page.locator('#code-status')).toContainText(/Revision 1/i)
  expect((await page.content()).includes(generated)).toBe(false)
  expect(await friday.inputValue() === '' && await saturday.inputValue() === '').toBe(true)
})

async function prepareRotation(page: Page) {
  await page.getByRole('button', { name: 'Generate Saturday code' }).click()
  await page.getByRole('checkbox').check()
  return page.locator('#saturday').inputValue()
}

test('a returned owner denial keeps the entered values and confirmation without a second call', async ({ page }) => {
  const { tracker, calls } = await openDialog(page, 'codes')
  const next = await prepareRotation(page)
  tracker.state.user = 'editor'
  await page.locator('#save').click()
  await expect(page.getByRole('status')).toContainText(/owner/i)
  await expect(page.getByRole('checkbox')).toBeChecked()
  await expect(page.locator('#save')).toBeEnabled()
  expect(await page.locator('#saturday').inputValue() === next).toBe(true)
  expect(calls).toEqual(['hostUpdate'])
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('form')).toBeHidden()
})

test('a server-side code conflict leaves the form ready for a corrected value', async ({ page }) => {
  const { tracker, calls } = await openDialog(page, 'codes')
  await page.locator('#saturday').fill(tracker.codes.Friday)
  await page.getByRole('checkbox').check()
  await page.locator('#save').click()
  await expect(page.getByRole('status')).toContainText(/distinct/i)
  await expect(page.getByRole('checkbox')).toBeChecked()
  await expect(page.locator('#save')).toBeEnabled()
  expect(calls).toEqual(['hostUpdate'])
  await prepareRotation(page)
  await page.locator('#save').click()
  await expect(page.getByRole('status')).toContainText('Invitation codes saved')
  expect(calls).toEqual(['hostUpdate', 'hostUpdate'])
})

test('a stale owner dialog cannot replace a concurrent change', async ({ page }) => {
  const { tracker, calls } = await openDialog(page, 'codes')
  const next = await prepareRotation(page)
  const concurrent = randomUUID()
  expect(tracker.changeCodes('', concurrent).ok).toBe(true)
  await page.locator('#save').click()
  await expect(page.getByRole('status')).toContainText(/changed/i)
  expect(calls).toEqual(['hostUpdate'])
  expect(tracker.post({ action: 'lookup', credential: concurrent }).group).toBe('Saturday')
  expect(tracker.post({ action: 'lookup', credential: next }).error).toBe('invalid')
})

for (const fault of ['lost', 'malformed', 'misdirected'] as const) {
  test('a ' + fault + ' acknowledgment after a rotation triggers verification and no second write', async ({ page }) => {
    const { tracker, calls, updates, checks, faults } = await openDialog(page, 'codes')
    const next = await prepareRotation(page)
    faults.push(fault)
    await page.locator('#save').click()
    await expect(page.getByRole('status')).toContainText('Invitation codes saved')
    expect(calls).toEqual(['hostUpdate', 'hostStatus'])
    expect(updates[0].friday === '' && updates[0].saturday === next).toBe(true)
    expect(Object.keys(checks[0]).sort()).toEqual(['action', 'epoch', 'requestId', 'revision'])
    expect(checks[0].requestId).toBe(updates[0].requestId)
    const lookup = (credential: string) => tracker.post({ action: 'lookup', credential })
    expect(lookup(tracker.codes.Friday).group).toBe('Friday')
    expect(lookup(tracker.codes.Saturday).error).toBe('invalid')
    expect(lookup(next).group).toBe('Saturday')
    await page.reload()
    await expect(page.locator('#code-status')).toContainText(/Revision 2/i)
  })
}

test('a timeout before commit verifies the request before allowing another save', async ({ page }) => {
  await page.clock.install()
  const { tracker, calls, updates, faults } = await openDialog(page, 'codes')
  const next = await prepareRotation(page)
  faults.push('timeout')
  await page.locator('#save').click()
  await expect(page.locator('#save')).toBeDisabled()
  await page.clock.fastForward(20_100)
  await expect(page.getByRole('status')).toContainText(/No changes saved/i)
  expect(calls).toEqual(['hostUpdate', 'hostStatus'])
  // Deliver the timed-out write late, before the user retries it.
  expect(tracker.context.hostUpdate(updates[0]).ok).toBe(false)
  expect(tracker.post({ action: 'lookup', credential: tracker.codes.Saturday }).group).toBe('Saturday')
  expect(await page.locator('#saturday').inputValue() === next).toBe(true)
  await expect(page.getByRole('checkbox')).toBeChecked()
  await page.locator('#save').click()
  await expect(page.getByRole('status')).toContainText('Invitation codes saved')
  expect(calls).toEqual(['hostUpdate', 'hostStatus', 'hostUpdate'])
  expect(tracker.post({ action: 'lookup', credential: next }).group).toBe('Saturday')
})

test('a blocked dialog points to the Sheets menu without resending either code', async ({ page }) => {
  const { calls, faults, tracker } = await openDialog(page, 'codes')
  const original = Reflect.get(tracker.props, 'sharedCodes')
  const next = await prepareRotation(page)
  faults.push('blocked', 'blocked', 'blocked')
  await page.locator('#save').click()
  await expect(page.locator('#verify')).toBeVisible()
  await page.locator('#verify').click()
  await expect(page.locator('#verify')).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Graduation → Manage invitation codes')
  await expect(page.locator('#save')).toBeDisabled()
  expect(await page.locator('#saturday').inputValue() === next).toBe(true)
  expect(Reflect.get(tracker.props, 'sharedCodes') === original).toBe(true)
  expect(calls).toEqual(['hostUpdate', 'hostStatus', 'hostStatus'])
})

test('when verification also fails only a status check is available', async ({ page }) => {
  const { calls, faults } = await openDialog(page, 'codes')
  await prepareRotation(page)
  faults.push('lost', 'lost')
  await page.locator('#save').click()
  await expect(page.locator('#verify')).toBeVisible()
  await expect(page.locator('#save')).toBeDisabled()
  await expect(page.getByRole('checkbox')).toBeChecked()
  await page.locator('#verify').click()
  await expect(page.getByRole('status')).toContainText('Invitation codes saved')
  expect(calls).toEqual(['hostUpdate', 'hostStatus', 'hostStatus'])
})

test('owner corrections bind the selected ID and revision and clear hidden companions', async ({ page }) => {
  const tracker = createTracker()
  const data = tracker.data as Record<string, unknown[][]>
  data.Events[1][10] = '2029-03-01 12:00'
  const guest = {
    group: 'Friday', mode: 'Test', revision: 0, requestId: randomUUID(), editKey: randomBytes(32).toString('base64url'),
    name: 'Test <img> Guest', email: 'sample@example.org', note: 'Test "note" & details',
    answers: [{ id: 'dinner', status: 'Yes', count: 2, companion: 'Test Companion' },
      { id: 'party', status: 'Yes', count: 2, companion: 'Party Companion' }],
  }
  expect(tracker.post({ action: 'save', credential: tracker.codes.Friday, payload: JSON.stringify(guest) }).ok).toBe(true)
  const row = data.RSVPs[1]
  Reflect.set(tracker.state, 'selection', tracker.book.getSheetByName('RSVPs').getRange(2, 1))
  const { calls, updates, faults } = await openDialog(page, 'correct', tracker)
  await expect(page.locator('#record-info')).toContainText('Test · Friday')
  await expect(page.locator('#record-info img')).toHaveCount(0)
  await expect(page.locator('#answers fieldset')).toHaveCount(3)
  const ceremony = page.getByRole('group', { name: 'Ceremony' })
  const dinner = page.getByRole('group', { name: 'Dinner' })
  await ceremony.getByRole('combobox').selectOption('Yes')
  await ceremony.getByRole('spinbutton').fill('3')
  await dinner.getByRole('spinbutton').fill('3')
  expect(await dinner.locator('input[type=number]').evaluate(el => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true)
  await dinner.getByRole('spinbutton').fill('2')
  const companion = dinner.getByLabel('Companion’s full name')
  const partyCompanion = page.getByRole('group', { name: 'Party' }).getByLabel('Companion’s full name')
  await expect(partyCompanion).toHaveValue('Party Companion')
  await expect(companion).toHaveValue('')
  await companion.fill('New Companion')
  await dinner.getByRole('combobox').selectOption('No')
  await expect(companion).toBeHidden()
  await page.getByRole('checkbox').check()
  faults.push('lost')
  await page.getByRole('button', { name: 'Save correction' }).click()
  await expect(page.getByRole('status')).toContainText('Correction saved')
  expect(calls).toEqual(['hostUpdate', 'hostStatus'])
  expect(updates).toEqual([{
    action: 'correct', confirmed: true, id: row[0], revision: 1, epoch: 0, requestId: expect.any(String),
    name: guest.name, email: guest.email, group: guest.group, note: guest.note,
    answers: [{ id: 'ceremony', status: 'Yes', count: 3, companion: '' },
      { id: 'dinner', status: 'No', count: 0, companion: '' },
      { id: 'party', status: 'Yes', count: 2, companion: 'Party Companion' }],
  }])
  expect(row.slice(4, 11)).toEqual(['Yes', 3, 'No', 0, 'Yes', 2, ''])
  expect(row[20]).toBe('Party Companion')
  expect(row[14]).toBe(2)
  expect(tracker.state.writes).toHaveLength(2)
})
