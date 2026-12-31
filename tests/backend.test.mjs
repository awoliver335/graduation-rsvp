import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { runInContext } from 'node:vm'
import { createTracker } from './backend-fixture.mjs'

const invitation = (t, group = 'Friday') => ({ action: 'lookup', credential: t.codes[group] })
const lookup = (t, group) => t.post(invitation(t, group))
const save = (t, data, credential = t.codes[data.group]) =>
  t.post({ action: 'save', credential, payload: JSON.stringify(data) })
const freshKey = () => randomBytes(32).toString('base64url')
const answer = (id, count, companion = '') => ({ id, status: count ? 'Yes' : 'No', count, companion })
const friday = () => ({
  group: 'Friday', mode: 'Test', name: 'Sam Rivera', email: '  Sa.m+R@example.com ', note: 'Quiet space please',
  revision: 0, requestId: randomUUID(), editKey: freshKey(),
  answers: [answer('ceremony', 3), answer('dinner', 2, 'Lee Thomas'), answer('party', 0)],
})
const saturday = () => ({ ...friday(), group: 'Saturday', answers: [answer('party', 2, 'Alex Cohen')] })
const edit = data => ({ ...data, requestId: randomUUID(), revision: data.revision + 1 })
const codes = (t, friday, saturday = '', confirmed = true) =>
  t.changeCodes(friday, saturday, confirmed)
const select = (t, row) => {
  t.state.selection = t.book.getSheetByName('RSVPs').getRange(row, 1)
  t.context.correct_()
  return t.state.dialog.hostData
}
const correct = (t, record) => t.context.hostUpdate({
  action: 'correct', confirmed: true, requestId: randomUUID(), epoch: t.state.dialog.hostData.epoch, ...record,
})
const clone = value => JSON.parse(JSON.stringify(value))
const records = t => t.data.RSVPs.slice(1).filter(row => row[0])
const totals = (t, mode = 'Test') => {
  const rows = records(t).filter(row => row[18] === mode)
  return [4, 6, 8].map(col => rows.reduce((n, row) => n + (row[col] === 'Yes' ? row[col + 1] : 0), 0))
}

function legacyTracker() {
  const t = createTracker(false)
  const headers = JSON.parse(runInContext('JSON.stringify(LEGACY_)', t.context))
  for (const [name, header] of Object.entries(headers)) {
    t.book.insertSheet(name).getRange(1, 1, 1, header.length).setValues([header])
  }
  t.props.signingKey = freshKey()
  t.data['Guest List'].push(['Prior entry'])
  t.data.RSVPs.push(['prior-id', 'Prior entry', 'Yes', 3])
  t.data.Events[0][15] = 'Do not overwrite'
  t.book.getSheetByName('Events').getRange(1, 1, 1000, 15).createFilter()
  t.data.Events.push(['dinner', 'Custom heading', '2031-09-05', '19:00', '', '', '', '', '', '', '',
    'Private dinner note', true, true, false, 'Additional detail'])
  t.data.Events.push(['party', 'Party', '2031-09-06', '11:00', '13:00', '', '', '', '', '', '',
    'Private party note', false, true, false])
  t.book.insertSheet('Unrelated').getRange(1, 1).setValues([['Unchanged']])
  return t
}

function singleCompanionTracker() {
  const t = createTracker()
  t.data.RSVPs[0].splice(20, 1)
  t.data.RSVPs[0][10] = 'Companion'
  t.book.getSheetByName('RSVPs').getRange(1, 1, 1000, 20).createFilter()
  t.book.getSheetByName('Guides').setName('Unrelated')
  return t
}

test('existing shared invitations work before setup and upgrade without losing replies, credentials or owner columns', () => {
  const t = singleCompanionTracker()
  const family = friday(), party = saturday()
  family.answers.pop()
  party.answers[0].companion = '=Literal'
  Object.assign(t.data.Events[2], { 14: true, 17: { display: '6:30 PM' } })
  t.data.RSVPs[0][20] = 'Owner column'
  assert.deepEqual(lookup(t).events.map(e => e.id), ['ceremony', 'dinner'])
  assert.equal(lookup(t).events[1].arrival, undefined)
  assert.equal(save(t, friday()).error, 'validation')
  assert.ok(save(t, family).saved)
  assert.ok(save(t, party).saved)
  assert.ok(t.state.writes.every(write => write.width === 20))
  t.data.RSVPs[2][20] = 'Keep this cell'
  assert.deepEqual(clone(select(t, 3).record.answers), party.answers)
  const original = structuredClone(t.data.RSVPs)
  const settings = structuredClone(t.props)
  t.state.confirm = () => 'no'
  t.context.setup_()
  assert.deepEqual(t.data.RSVPs, original)
  t.state.confirm = undefined
  t.context.setup_()
  const archive = Object.keys(t.data).find(title => title.startsWith('Archive RSVPs '))
  assert.deepEqual(t.data[archive], original)
  assert.deepEqual(t.props, settings)
  assert.deepEqual(t.data.RSVPs[0].slice(20), ['Party companion', 'Owner column'])
  assert.deepEqual(t.data.RSVPs[1].slice(0, 20), original[1])
  assert.deepEqual(t.data.RSVPs[2].slice(11, 20), original[2].slice(11, 20))
  assert.equal(t.data.RSVPs[2][10], '')
  assert.deepEqual(t.data.RSVPs[2].slice(20), ['=Literal', 'Keep this cell'])
  assert.equal(t.book.getSheetByName('RSVPs').getFilter().width, 21)
  assert.deepEqual(lookup(t).events.map(e => e.id), ['ceremony', 'dinner', 'party'])
  assert.equal(lookup(t).events[1].arrival, '6:30 PM')
  assert.deepEqual(t.data.Guides.slice(1).map(row => row[0]), ['ceremony', 'dinner', 'party'])
  assert.deepEqual(clone(select(t, 2).record.answers), family.answers)
  assert.deepEqual(clone(select(t, 3).record.answers), party.answers)
  assert.ok(save(t, party).saved)
  assert.equal(save(t, family).partyUnchanged, undefined)
  assert.ok(save(t, edit(family)).partyUnchanged)
  assert.ok(save(t, { ...edit(party), answers: [answer('party', 1)] }).saved)
  assert.deepEqual(totals(t), [3, 2, 1])
  t.context.setup_()
  assert.equal(Object.keys(t.data).filter(title => title.startsWith('Archive RSVPs ')).length, 1)
  t.context.clearTests_()
  assert.deepEqual(records(t), [])
  assert.equal(t.data.RSVPs[2][21], 'Keep this cell')
})

test('an interrupted companion upgrade resumes safely and keeps pre-upgrade correction receipts valid', () => {
  const t = singleCompanionTracker()
  const party = saturday()
  assert.ok(save(t, party).saved)
  const { record, epoch } = select(t, 2)
  const verify = { action: 'correct', id: record.id, revision: record.revision, requestId: randomUUID(), epoch }
  assert.ok(correct(t, { ...record, ...verify, name: 'Edited guest' }).ok)
  const sheet = t.book.getSheetByName('RSVPs')
  const getRange = sheet.getRange
  sheet.getRange = (...args) => {
    const range = getRange(...args)
    if (args[0] === 1 && args[1] === 11) range.setValues = () => { throw new Error('interrupted') }
    return range
  }
  t.context.setup_()
  assert.equal(t.props.sharedReady, 'no')
  assert.equal(lookup(t).error, 'unavailable')
  sheet.getRange = getRange
  t.context.setup_()
  assert.equal(t.props.sharedReady, 'yes')
  assert.equal(t.data.RSVPs[1][10], '')
  assert.equal(t.data.RSVPs[1][20], party.answers[0].companion)
  assert.ok(t.context.hostStatus(verify).ok)
  assert.equal(Object.keys(t.data).filter(title => title.startsWith('Archive RSVPs ')).length, 1)
})

test('owner setup previews, starts closed and remains safe to run after going Live', () => {
  const t = createTracker(false)
  assert.deepEqual([...t.state.menu.values()], ['setup_', 'codes_', 'codeDialog_', 'print_', 'correct_', 'clearTests_'])
  t.state.confirm = () => 'no'
  t.context.setup_()
  assert.deepEqual(t.data, {})
  assert.deepEqual(t.props, {})
  t.state.confirm = undefined
  t.context.setup_()
  assert.deepEqual(Object.keys(t.data), ['Events', 'RSVPs', 'Guides', 'Summary'])
  assert.deepEqual(t.data.Guides[0], ['Event ID', 'Guest details', 'More information URL', 'Venue photo URL', 'Photo credit', 'Photo gallery URL'])
  assert.deepEqual(t.data.Guides.slice(1).map(row => row[0]), ['ceremony', 'dinner', 'party'])
  assert.equal(t.data.RSVPs[0][10], 'Dinner companion')
  assert.equal(t.data.RSVPs[0][20], 'Party companion')
  assert.equal(t.book.getSheetByName('RSVPs').getFilter().width, 21)
  assert.equal(t.book.getSheetByName('Guides').getFilter().width, 6)
  assert.equal(t.data.Events[1][19], 'Test')
  assert.equal(t.data.Summary[8][1], '=Events!$T$2')
  assert.deepEqual(t.data.Events.slice(1).map(row => row[0]), ['ceremony', 'dinner', 'party'])
  assert.equal(lookup(t).error, 'unavailable')
  assert.equal(codes(t, t.codes.Friday).ok, false)
  assert.equal(codes(t, t.codes.Friday, t.codes.Saturday).ok, true)
  assert.equal(lookup(t).error, 'unavailable')
  t.configure()
  t.data.Events[1][19] = 'Live'
  t.data.Events[1][11] = 'Keep this'
  assert.ok(save(t, { ...friday(), mode: 'Live' }).ok)
  t.data.RSVPs[1][21] = 'Manual note'
  t.data.Summary[2][14] = 'Owner calculation'
  const before = clone(t.data)
  const props = clone(t.props)
  t.state.writes = []
  t.context.setup_()
  assert.match(t.state.alerts.at(-1), /current in Live mode/)
  assert.deepEqual(t.state.writes, [])
  assert.deepEqual(clone(t.data), before)
  assert.deepEqual(t.props, props)
  assert.equal(t.book.getSheetByName('RSVPs').getConditionalFormatRules().length, 1)
})

test('setup reports both time zones, warns on either mismatch and never changes the settings', () => {
  const pacific = 'America/Los_Angeles'
  for (const [zone, scriptZone] of [[pacific, pacific], ['Asia/Tokyo', pacific], [pacific, 'UTC']]) {
    const t = createTracker(false)
    Object.assign(t.state, { zone, scriptZone })
    t.context.setup_()
    const preview = t.state.alerts[0]
    assert.ok(preview.includes('Spreadsheet time zone · ' + zone))
    assert.ok(preview.includes('Apps Script time zone · ' + scriptZone))
    assert.equal(preview.includes('Check both settings'), zone !== pacific || scriptZone !== pacific)
    assert.equal(t.state.zone, zone)
    assert.equal(t.state.scriptZone, scriptZone)
    t.state.writes = []
    t.context.setup_()
    assert.ok(t.state.alerts.at(-1).includes(preview.split('\n\n')[0]))
    assert.deepEqual(t.state.writes, [])
  }
  const t = legacyTracker()
  const before = structuredClone(t.data)
  t.state.confirm = () => { t.state.scriptZone = 'UTC'; return 'yes' }
  t.context.setup_()
  assert.match(t.state.alerts.at(-1), /changed/)
  assert.deepEqual(t.data, before)
})

test('legacy preview preserves old tabs, additional columns, private notes and settings, blocks release until review', () => {
  const t = legacyTracker()
  const prior = structuredClone(t.data)
  const oldKey = t.props.signingKey
  t.context.setup_()
  assert.match(t.state.alerts[0], /1 old replies/)
  for (const name of ['Guest List', 'RSVPs', 'Events', 'Summary']) {
    const backup = Object.keys(t.data).find(title => title.startsWith('Archive ' + name + ' '))
    assert.deepEqual(t.data[backup], prior[name], name)
  }
  assert.deepEqual(t.data['Guest List'], prior['Guest List'])
  assert.match(t.book.getSheetByName('Guest List').getRange(1, 1).getNote(), /Archived/)
  assert.deepEqual(t.data.Unrelated, prior.Unrelated)
  assert.equal(t.props.signingKey, oldKey)
  assert.equal(t.props.reconcile, 'yes')
  assert.equal(t.data.Events[1][0], 'ceremony')
  assert.deepEqual(t.data.Events[2].slice(0, 15), prior.Events[1].slice(0, 15))
  assert.equal(t.data.Events[2][20], 'Additional detail')
  assert.equal(t.book.getSheetByName('Events').getFilter().width, 18)
  assert.equal(t.data.Events[3][11], 'Private party note')
  assert.equal(t.data.Events[3][12], false)
  assert.equal(t.data.RSVPs.length, 1)
  assert.doesNotMatch(JSON.stringify(t.data.Summary), /Guest List|Archive/)
  t.configure()
  assert.ok(lookup(t).ok)
  t.data.Events[1][19] = 'Live'
  assert.equal(lookup(t).error, 'unavailable')
  const after = structuredClone(t.data)
  t.state.writes = []
  let first = true
  t.state.confirm = () => { if (first) { first = false; return 'yes' } return 'no' }
  t.context.setup_()
  assert.equal(lookup(t).error, 'unavailable')
  t.state.confirm = undefined
  t.context.setup_()
  assert.ok(lookup(t).ok)
  assert.equal(t.props.reconcile, 'no')
  assert.deepEqual(t.data, after)
  assert.deepEqual(t.state.writes, [])
})

test('conflicts, cancelled previews and intervening changes abort migration without replacing a sheet', () => {
  for (const failure of ['header', 'duplicate', 'missing', 'cancel', 'concurrent']) {
    const t = legacyTracker()
    if (failure === 'header') t.data.Summary[0][0] = 'Not tracker data'
    if (failure === 'duplicate') t.data.Events[1][0] = 'party'
    if (failure === 'missing') t.data.Events[1][0] = ''
    if (failure === 'cancel') t.state.confirm = () => 'no'
    if (failure === 'concurrent') t.state.confirm = () => {
      t.data.RSVPs.push(['later-id', 'Another', 'No', 0])
      return 'yes'
    }
    const before = structuredClone(t.data)
    t.context.setup_()
    if (failure === 'concurrent') before.RSVPs.push(['later-id', 'Another', 'No', 0])
    assert.deepEqual(t.data, before)
    assert.equal(t.props.sharedReady, undefined)
  }
})

test('only a bound owner can perform administrative actions, with explicit confirmation', () => {
  const t = createTracker()
  t.context.print_()
  assert.deepEqual(clone(t.state.dialog.hostData), { mode: 'print', baseUrl: 'https://awoliver335.github.io/graduation-rsvp/' })
  assert.equal(t.state.menu.get('Generate codes (web form)'), 'codeDialog_')
  t.context.codeDialog_()
  assert.deepEqual(clone(t.state.dialog.hostData), {
    mode: 'codes', fridaySet: true, saturdaySet: true, revision: 1, changedAt: '2030-01-19 18:00 PT', epoch: 0,
  })
  const settings = structuredClone(t.props)
  t.state.dialog = null
  assert.equal(codes(t, randomUUID(), '', false).ok, false)
  t.state.user = 'editor'
  assert.equal(codes(t, randomUUID()).ok, false)
  for (const handler of t.state.menu.values()) t.context[handler]()
  assert.equal(t.state.dialog, null)
  assert.equal(t.state.writes.length, 0)
  t.state.user = 'owner'
  t.state.active = false
  assert.equal(codes(t, randomUUID()).ok, false)
  assert.deepEqual(t.props, settings)
  assert.equal(t.context.guestRequest({ action: 'codes' }).error, 'invalid')
  assert.equal(t.post({ action: 'correct' }).error, 'invalid')
  t.state.active = true
  t.props.trackerId = 'another-file'
  assert.equal(codes(t, randomUUID()).ok, false)
})

test('two normalized codes only, keyed digests, no day labels, cross-assignment or legacy credentials', () => {
  const t = createTracker()
  const original = t.codes.Friday
  const formatted = original.slice(0, 6).toUpperCase() + ' \u2011 ' + original.slice(6)
  assert.deepEqual(t.post({ action: 'lookup', credential: formatted }), lookup(t))
  assert.ok(save(t, friday()).ok)
  const saved = clone(t.data.RSVPs)
  for (const bad of [' ', 'Friday', ' Sa-tUr Day', 'ab', '\u212A'.repeat(8), 'w'.repeat(33), formatted]) {
    assert.equal(codes(t, bad, original).ok, false)
  }
  assert.equal(codes(t, t.codes.Saturday, original).ok, false)
  const next = randomUUID()
  assert.ok(codes(t, next).ok)
  assert.equal(lookup(t).error, 'invalid')
  assert.equal(t.post({ action: 'lookup', credential: next }).group, 'Friday')
  assert.equal(lookup(t, 'Saturday').group, 'Saturday')
  assert.deepEqual(t.data.RSVPs, saved)
  const stored = JSON.stringify([t.props, t.data, t.state.alerts, Array.from(t.cache)])
  for (const code of [original, t.codes.Saturday, next.replaceAll('-', '').toUpperCase()]) {
    assert.ok(!stored.toUpperCase().includes(code.toUpperCase()))
  }
  for (const credential of ['', 'Friday', 'Saturday', freshKey(), randomBytes(8).toString('hex')]) {
    assert.deepEqual(t.post({ action: 'lookup', credential }), { ok: false, error: 'invalid' })
  }
  assert.equal(t.post({ action: 'lookup', code: original }).ok, false)
  assert.equal(t.post({ action: 'lookup', credential: next, spreadsheetId: 'x' }).ok, false)
  assert.equal(save(t, { group: 'Friday', household: 'Prior entry' }, next).error, 'validation')
})

test('form POST and backup RPC accept only the narrow protocol', () => {
  const t = createTracker()
  const fields = invitation(t)
  assert.deepEqual(clone(t.context.guestRequest(fields)), lookup(t))
  const open = t.post({ action: 'open' })
  assert.equal(open.name, 'Guest')
  assert.equal(open.credential, undefined)
  assert.equal(open.baseUrl, 'https://awoliver335.github.io/graduation-rsvp/')
  assert.deepEqual(t.post({ ...fields, action: 'open' }), { ok: false, error: 'invalid' })
  assert.deepEqual(t.post({ action: 'open', payload: JSON.stringify(friday()) }), { ok: false, error: 'invalid' })
  assert.deepEqual(t.post(fields, { queryString: 'x' }), { ok: false, error: 'invalid' })
  for (const extra of [
    { postData: { type: 'application/json' } },
    { postData: { type: 'application/x-www-form-urlencoded', length: 16385 } },
    { parameters: { action: ['lookup', 'save'] } },
  ]) assert.equal(t.post(fields, extra).error, 'invalid')
  for (const payload of ['{', 'null', '1', 'x'.repeat(4097)]) {
    assert.equal(t.post({ ...fields, action: 'save', payload }).error, 'validation')
  }
})

test('failed attempts slow only repeat misses, never valid lookups, saves, retries or other visitors', () => {
  const t = createTracker()
  const visitor = t.state.visitor = randomUUID()
  const miss = () => ({ action: 'lookup', credential: randomUUID() })
  for (let i = 0; i < 8; i++) assert.deepEqual(t.post(miss()), { ok: false, error: 'invalid' })
  assert.deepEqual(clone(t.context.guestRequest(miss())), { ok: false, error: 'limited' })
  assert.deepEqual(t.state.delays, [300])
  assert.ok(!JSON.stringify([...t.cache]).includes(visitor))
  assert.ok(lookup(t).ok)
  const first = friday()
  assert.ok(save(t, first).ok)
  assert.ok(save(t, first).ok)
  assert.ok(lookup(t, 'Saturday').ok)
  assert.deepEqual(t.state.delays, [300])
  t.state.visitor = randomUUID()
  assert.equal(t.post(miss()).error, 'invalid')
  t.state.visitor = visitor
  assert.equal(t.post(miss()).error, 'limited')
  t.state.now += 61000
  assert.equal(t.post(miss()).error, 'invalid')
})

test('anonymous fallback buckets normalized guesses without storing their values or blocking a later rotation', () => {
  const t = createTracker()
  const wrong = randomUUID()
  const fail = credential => t.post({ action: 'lookup', credential })
  for (let i = 0; i < 8; i++) assert.equal(fail(wrong).error, 'invalid')
  t.context.Session.getTemporaryActiveUserKey = () => { throw new Error('unavailable') }
  const normalized = wrong.toUpperCase().replaceAll('-', ' ')
  assert.equal(fail(normalized).error, 'limited')
  assert.equal(fail(randomUUID()).error, 'invalid')
  assert.ok(!JSON.stringify([...t.cache]).toUpperCase().includes(normalized.replaceAll(' ', '')))
  assert.ok(lookup(t).ok)
  assert.ok(codes(t, wrong).ok)
  assert.equal(fail(normalized).group, 'Friday')
  assert.deepEqual(t.state.delays, [300])
})

test('both lookups and save receipts redact guest details, unconfirmed logistics and unrelated events', () => {
  const t = createTracker()
  Object.assign(t.data.Events[1], { 5: 'Unconfirmed venue', 11: 'Private host note', 12: false, 13: false, 17: 'Arrival note' })
  Object.assign(t.data.Events[2], { 5: 'Visible venue', 6: 'Visible street', 14: true })
  const data = friday()
  const before = lookup(t)
  assert.deepEqual(before, {
    ok: true, group: 'Friday', mode: 'Test', revision: 0,
    events: [
      { id: 'ceremony', title: 'Ceremony', closed: false },
      { id: 'dinner', title: 'Dinner', closed: false, date: '2031-09-05', start: '19:00', limit: 2,
        venue: 'Visible venue', address: 'Visible street' },
      { id: 'party', title: 'Party', closed: false, date: '2031-09-06', start: '11:00', end: '13:00', limit: 2 },
    ],
  })
  assert.deepEqual(save(t, data), { ...before, revision: 1, requestId: data.requestId, saved: true })
  assert.deepEqual(lookup(t), before)
  assert.deepEqual(lookup(t, 'Saturday').events.map(e => e.id), ['party'])
  assert.doesNotMatch(JSON.stringify(lookup(t, 'Saturday')), /Visible|Unconfirmed|Private|Dinner/)
  const other = { ...friday(), email: 'different@example.com' }
  assert.ok(save(t, other).ok)
  assert.equal(records(t).length, 2)
  assert.ok(!JSON.stringify(t.data).includes(data.editKey))
  t.data.Events[1][13] = true
  assert.equal(lookup(t).events[0].arrival, undefined)
  t.data.Events[1][14] = true
  assert.equal(lookup(t).events[0].arrival, 'Arrival note')
})

test('arrival and guide fields are tied to the invited event ID and confirmed time and location', () => {
  const t = createTracker()
  const fields = ['arrival', 'details', 'infoUrl', 'photoUrl', 'photoCredit', 'galleryUrl']
  for (let i = 1; i <= 3; i++) {
    const id = t.data.Events[i][0]
    Object.assign(t.data.Events[i], { 11: 'Private host instructions', 17: '  Enter ' + id + '\nSecond line  ' })
    t.data.Guides[i] = [id, 'Details ' + id, 'https://example.org/' + id,
      'https://images.example.org/' + id + '.jpg?x=2', 'Credit ' + id, 'https://example.org/photos#' + id,
      'Unrelated owner data']
  }
  t.data.Guides.push(t.data.Guides.splice(1, 1)[0])
  for (const [time, place] of [[false, false], [false, true], [true, false], [true, true]]) {
    t.data.Events.slice(1).forEach(v => { v[13] = time; v[14] = place })
    for (const group of ['Friday', 'Saturday']) {
      const view = lookup(t, group)
      assert.doesNotMatch(JSON.stringify(view), /Private host|Unrelated owner/)
      if (group === 'Saturday') assert.doesNotMatch(JSON.stringify(view), /ceremony|dinner/i)
      for (const event of view.events) {
        const id = event.id
        const guide = t.data.Guides.find(row => row[0] === id)
        assert.deepEqual(fields.map(field => event[field]), time && place
          ? ['Enter ' + id + '\nSecond line', ...guide.slice(1, 6)] : fields.map(() => undefined))
      }
    }
  }
  const party = saturday()
  assert.deepEqual(save(t, party).events, lookup(t, 'Saturday').events)
  assert.deepEqual(save(t, friday()).events, lookup(t).events)
  t.data.Events[3][13] = false
  assert.ok(fields.every(field => save(t, party).events[0][field] === undefined))
})

test('empty instructions, unsafe guide URLs and missing optional guide data never block an RSVP', () => {
  const t = createTracker()
  Object.assign(t.data.Events[2], { 14: true, 17: '   ' })
  t.data.Guides[2] = ['dinner', 'Visible instructions', 'javascript:alert(1)', 'http://example.org/photo.jpg',
    '', 'https://user:password@example.org/private']
  const dinner = () => lookup(t).events[1]
  assert.deepEqual(dinner(), { id: 'dinner', title: 'Dinner', closed: false, date: '2031-09-05', start: '19:00',
    limit: 2, details: 'Visible instructions' })
  t.data.Guides[0][1] = 'Unrelated private heading'
  assert.equal(dinner().details, undefined)
  t.book.getSheetByName('Guides').setName('Other')
  assert.equal(dinner().details, undefined)
  assert.ok(save(t, friday()).saved)
})

test('3 / 2 / 2, then 3 / 2 / 1 under one email, one write per group and separate summary formulas', () => {
  const t = createTracker()
  const first = friday(), second = saturday()
  assert.ok(save(t, second).ok)
  assert.ok(save(t, first).partyUnchanged)
  assert.deepEqual(totals(t), [3, 2, 2])
  const [b, a] = records(t)
  assert.equal(a[3], 'sa.m+r@example.com')
  assert.deepEqual(a.slice(4, 12), ['Yes', 3, 'Yes', 2, 'Not applicable', 0, 'Lee Thomas', first.note])
  assert.deepEqual(b.slice(4, 12), ['Not applicable', 0, 'Not applicable', 0, 'Yes', 2, '', second.note])
  assert.equal(b[20], 'Alex Cohen')
  const id = b[0], original = b[12]
  assert.equal(original, Date.parse('2030-01-19T18:00:00Z') / 86400000 + 25569)
  t.state.now += 120000
  assert.ok(save(t, { ...edit(second), answers: [answer('party', 1)] }).ok)
  assert.equal(records(t).length, 2)
  assert.deepEqual(totals(t), [3, 2, 1])
  assert.deepEqual(totals(t, 'Live'), [0, 0, 0])
  assert.equal(b[0], id)
  assert.equal(b[10], '')
  assert.equal(b[20], '')
  assert.equal(b[12], original)
  assert.ok(b[13] > b[12])
  assert.equal(b[14], 2)
  assert.equal(new Set(records(t).map(row => row[3])).size, 1)
  assert.deepEqual(t.state.writes.map(w => [w.name, w.row, w.col, w.width, w.height]),
    [['RSVPs', 2, 1, 21, 1], ['RSVPs', 3, 1, 21, 1], ['RSVPs', 2, 1, 21, 1]])
  for (const [i, [col, count, event]] of [['E', 'F', 'ceremony'], ['G', 'H', 'dinner'], ['I', 'J', 'party']].entries()) {
    for (const [offset, mode] of [[1, 'Live'], [4, 'Test']]) {
      const row = t.data.Summary[i + offset]
      const condition = 'RSVPs!$S$2:$S,"' + mode + '",RSVPs!$' + col + '$2:$' + col
      assert.equal(row[2], '=SUMIFS(RSVPs!$' + count + '$2:$' + count + ',' + condition + ',"Yes")')
      assert.equal(row[3], '=COUNTIFS(' + condition + ',"Yes")')
      assert.equal(row[4], '=COUNTIFS(' + condition + ',"No")')
      assert.ok(row[5].includes('MATCH("' + event + '",Events!$A$2:$A,0)'))
      assert.ok(row[6].includes('MAXIFS(RSVPs!$N$2:$N,' + condition + ',"<>Not applicable"'))
    }
  }
  assert.equal(t.data.Summary[1][9], '=COUNTUNIQUEIFS(RSVPs!$D$2:$D,RSVPs!$S$2:$S,"Live",RSVPs!$D$2:$D,"<>")')
  assert.match(t.data.Summary[2][10], /"Test".*"Friday"/)
  assert.match(t.data.Summary[2][11], /"Test".*"Saturday"/)
})

test('independent decisions include declines and remove companion data when the count changes', () => {
  const t = createTracker()
  const first = friday()
  for (const [i, [c, d]] of [[3, 0], [0, 1], [0, 0]].entries()) {
    const data = { ...first, revision: i, requestId: randomUUID(),
      answers: [answer('ceremony', c), answer('dinner', d), answer('party', 0)] }
    assert.ok(save(t, data).ok)
    assert.deepEqual(records(t)[0].slice(4, 8), [c ? 'Yes' : 'No', c, d ? 'Yes' : 'No', d])
    assert.equal(records(t)[0][10], '')
  }
  assert.equal(save(t, { ...saturday(), answers: [answer('party', 0)] }).error, 'contact')
  assert.deepEqual(totals(t), [0, 0, 0])
})

test('Family companions are independent on save, closed-event edits and owner corrections', () => {
  const t = createTracker()
  const data = friday()
  data.answers[2] = answer('party', 2, 'Separate Guest')
  const receipt = save(t, data)
  assert.equal(receipt.saved, true)
  assert.equal(receipt.partyUnchanged, undefined)
  assert.doesNotMatch(JSON.stringify(receipt), /Lee Thomas|Separate Guest|Sam Rivera|example\.com/)
  assert.deepEqual(totals(t), [3, 2, 2])
  const [row] = records(t)
  assert.deepEqual([row[10], row[20]], ['Lee Thomas', 'Separate Guest'])
  assert.deepEqual(clone(select(t, 2).record.answers), data.answers)
  t.data.Events[3][10] = '2030-01-19 18:00'
  const change = { ...edit(data), answers: [answer('dinner', 1), answer('ceremony', 2)] }
  assert.ok(save(t, change).saved)
  assert.deepEqual([row[10], row[20]], ['', 'Separate Guest'])
  const { record, epoch } = select(t, 2)
  const requestId = randomUUID()
  assert.ok(correct(t, { ...record, requestId,
    answers: [answer('ceremony', 0), answer('dinner', 2, 'Edited Dinner'), answer('party', 2, 'Edited Party')] }).ok)
  assert.deepEqual([row[10], row[20]], ['Edited Dinner', 'Edited Party'])
  const verify = { action: 'correct', id: record.id, revision: record.revision, requestId, epoch }
  assert.ok(t.context.hostStatus(verify).ok)
  row[20] = 'Manual change'
  assert.equal(t.context.hostStatus(verify).ok, false)
})

test('a Family party Yes or No owns Saturday even after cutoff, with no disclosure or second save', () => {
  for (const count of [0, 1]) {
    const t = createTracker()
    t.data.Events[3][15] = count
    const family = friday()
    family.answers[2] = answer('party', count)
    assert.ok(save(t, family).saved)
    const previous = clone(t.data.RSVPs)
    const duplicate = { ...saturday(), email: family.email.trim().toLowerCase() }
    const rejected = { ok: false, error: 'contact' }
    assert.deepEqual(save(t, duplicate), rejected)
    t.data.Events[3][10] = '2030-01-19 18:00'
    assert.deepEqual(save(t, duplicate), rejected)
    assert.deepEqual(t.data.RSVPs, previous)
    assert.equal(lookup(t, 'Saturday').partyUnchanged, undefined)
    t.data.Events[3][10] = ''
    t.data.Events[3][15] = 2
    t.data.Events[1][19] = 'Live'
    assert.ok(save(t, { ...duplicate, mode: 'Live' }).saved)
    assert.deepEqual(totals(t, 'Live'), [0, 0, 2])
    assert.deepEqual(totals(t, 'Test'), [3, 2, count])
  }
})

test('a party-only Yes or No survives full or closed Family saves, retries, Friday edits and corrections', () => {
  for (const count of [0, 2]) {
    const t = createTracker()
    const party = saturday()
    if (!count) party.answers[0] = answer('party', 0)
    assert.ok(save(t, party).saved)
    const original = clone(records(t)[0])
    t.data.Events[3][15] = count
    const family = { ...friday(), email: party.email.trim().toLowerCase() }
    family.answers[2] = answer('party', 2, 'Never saved')
    if (count) t.data.Events[3][10] = '2030-01-19 18:00'
    t.state.onFlush = () => { throw new Error('lost acknowledgment') }
    assert.deepEqual(save(t, family), { ok: false, error: 'uncertain' })
    t.state.onFlush = undefined
    const receipt = save(t, family)
    assert.deepEqual(receipt, { ...lookup(t), saved: true, requestId: family.requestId, revision: 1, partyUnchanged: true })
    assert.equal(lookup(t).partyUnchanged, undefined)
    assert.equal(lookup(t, 'Saturday').partyUnchanged, undefined)
    assert.deepEqual(save(t, family), receipt)
    assert.equal(save(t, { ...family, answers: family.answers.slice(0, 2) }).error, 'stale')
    assert.equal(t.state.writes.length, 2)
    const change = { ...edit(family), answers: [answer('ceremony', 1), answer('dinner', 0)] }
    assert.ok(save(t, change).partyUnchanged)
    assert.equal(save(t, { ...edit(change), editKey: party.editKey }).error, 'contact')
    const { record } = select(t, 3)
    assert.deepEqual(clone(record.answers), change.answers)
    assert.equal(correct(t, { ...record, answers: family.answers }).ok, false)
    assert.ok(correct(t, { ...record, name: 'Corrected guest' }).ok)
    assert.deepEqual(records(t)[0], original)
    assert.deepEqual(records(t)[1].slice(8, 10), ['Not applicable', 0])
    assert.equal(records(t)[1][20], '')
    assert.deepEqual(totals(t), [1, 0, count])
    assert.ok(!JSON.stringify(t.data.RSVPs).includes('Never saved'))
  }
})

test('Saturday shares capacity across both groups, and corrections cannot combine two party answers', () => {
  const t = createTracker()
  t.data.Events[3][15] = 2
  const family = friday()
  family.answers[2] = answer('party', 1)
  assert.ok(save(t, family).saved)
  const party = { ...saturday(), email: 'separate@example.com' }
  assert.deepEqual(save(t, party), { ok: false, error: 'capacity', eventId: 'party', remaining: 1 })
  party.answers = [answer('party', 1)]
  assert.ok(save(t, party).saved)
  assert.equal(lookup(t).events[2].remaining, 0)
  assert.equal(lookup(t, 'Saturday').events[0].remaining, 0)
  const more = edit(family)
  more.answers = [answer('ceremony', 1), answer('dinner', 0), answer('party', 2, 'New Guest')]
  assert.deepEqual(save(t, more), { ok: false, error: 'capacity', eventId: 'party', remaining: 1 })
  assert.equal(correct(t, { ...select(t, 2).record, email: party.email }).ok, false)
  assert.equal(correct(t, { ...select(t, 3).record, email: family.email }).ok, false)
  assert.deepEqual(totals(t), [3, 2, 2])
  assert.equal(t.state.writes.length, 2)
})

test('a closed or unoffered party never claims Saturday and a skipped party alone cannot create an empty response', () => {
  const t = createTracker()
  const family = friday()
  family.answers.pop()
  t.data.Events[3][10] = '2030-01-19 18:00'
  assert.ok(save(t, family).saved)
  assert.equal(records(t)[0][8], 'Closed')
  t.data.Events[3][10] = ''
  assert.ok(save(t, saturday()).saved)
  assert.ok(save(t, edit(family)).partyUnchanged)
  assert.deepEqual(records(t)[0].slice(8, 10), ['Not applicable', 0])
  t.data.Events[1][10] = t.data.Events[2][10] = '2030-01-19 18:00'
  const party = { ...saturday(), email: 'separate@example.com' }
  assert.ok(save(t, party).saved)
  assert.deepEqual(save(t, { ...friday(), email: party.email, answers: [answer('party', 0)] }),
    { ok: false, error: 'contact' })
  assert.equal(records(t).length, 3)
})

test('the host can still correct Friday after a closed party reopens and gets a separate answer', () => {
  const t = createTracker()
  const family = friday()
  family.answers.pop()
  t.data.Events[3][10] = '2030-01-19 18:00'
  assert.ok(save(t, family).saved)
  t.data.Events[3][10] = ''
  assert.ok(save(t, saturday()).saved)
  const { record } = select(t, 2)
  assert.equal(record.answers[2].status, 'Closed')
  assert.equal(correct(t, { ...record, answers: friday().answers }).ok, false)
  assert.ok(correct(t, { ...record, name: 'New name' }).ok)
  assert.deepEqual(clone(select(t, 2).record.answers), family.answers)
  assert.deepEqual(totals(t), [3, 2, 2])
})

test('untrusted payloads cannot bypass server validation or partially save Friday', () => {
  const t = createTracker()
  const data = friday(), other = saturday()
  const [c, d, p] = data.answers
  const shortDinner = answer('dinner', 1)
  const invalid = [
    { editKey: '' }, { requestId: '' }, { revision: -1 }, { note: 'x'.repeat(501) }, { name: ' ' },
    { email: 'no-domain' }, { email: 'a'.repeat(251) + '@b.co' }, { name: 'x'.repeat(121) },
    { note: '\0' }, { role: 'admin' }, { id: 'forced' }, { answers: [] }, { answers: [c] },
    { answers: [c, d] }, { answers: [c, c, p] }, { answers: [d, other.answers[0]] }, { answers: [c, { ...d, other: true }, p] },
    { answers: [c, { ...shortDinner, status: 'Closed', count: 0 }, p] },
    { answers: [c, { ...shortDinner, status: 'No' }, p] }, { answers: [c, answer('dinner', 3), p] },
    { answers: [c, answer('dinner', 2), p] }, { answers: [c, answer('dinner', 2, '  '), p] },
    { answers: [c, answer('dinner', 2, 'x'.repeat(121)), p] }, { answers: [c, answer('dinner', 1, 'Hidden'), p] },
    { answers: [c, answer('dinner', 0, 'Hidden'), p] }, { answers: [{ ...c, companion: 'Hidden' }, d, p] },
    { answers: [c, d, answer('party', 2)] }, { answers: [c, d, answer('party', 3)] },
    { answers: [c, d, answer('party', 1, 'Hidden')] }, { answers: [c, d, p, p] },
    ...[0, '1', -1, 1.5, null, true, Number.MAX_SAFE_INTEGER + 1].map(count => ({ answers: [{ ...c, count }, d, p] })),
  ]
  for (const change of invalid) assert.equal(save(t, { ...data, ...change }).error, 'validation', JSON.stringify(change))
  assert.equal(save(t, other, t.codes.Friday).error, 'validation')
  assert.equal(save(t, { ...other, answers: [answer('party', 3)] }).error, 'validation')
  assert.equal(save(t, { ...other, answers: [answer('party', 2)] }).error, 'validation')
  t.data.Events[1][16] = 2
  assert.equal(save(t, data).error, 'validation')
  assert.equal(t.state.writes.length, 0)
  t.data.Events[1][16] = ''
  assert.ok(save(t, { ...data, answers: [answer('ceremony', 150), shortDinner, p] }).ok)
})

test('email and group alone never authorize edits, changed payload retries fail, stale revisions cannot overwrite', () => {
  const t = createTracker()
  const data = friday()
  const receipt = save(t, data)
  assert.deepEqual(save(t, data), receipt)
  assert.deepEqual(save(t, { ...data, editKey: freshKey() }), { ok: false, error: 'contact' })
  assert.deepEqual(save(t, { ...friday(), email: data.email.trim().toLowerCase() }), { ok: false, error: 'contact' })
  assert.equal(save(t, { ...edit(data), editKey: freshKey() }).error, 'contact')
  assert.equal(save(t, { ...edit(data), email: 'different@example.com' }).error, 'contact')
  assert.equal(save(t, { ...data, note: 'Changed attempt' }).error, 'stale')
  assert.equal(save(t, { ...friday(), requestId: data.requestId, email: 'different@example.com' }).error, 'contact')
  assert.equal(t.state.writes.length, 1)
  const next = { ...edit(data), name: 'Another Name' }
  assert.ok(save(t, next).ok)
  assert.equal(save(t, edit(data)).error, 'stale')
  assert.equal(save(t, data).error, 'stale')
  assert.equal(records(t)[0][2], next.name)
  assert.equal(t.state.writes.length, 2)
  const newCode = randomUUID()
  assert.ok(codes(t, newCode).ok)
  assert.equal(save(t, edit(next)).error, 'invalid')
  assert.ok(save(t, edit(next), newCode).ok)
})

test('one lock covers last-seat claims, total capacity is independent, edits credit existing seats', () => {
  const t = createTracker()
  t.data.Events[1][15] = 6
  t.data.Events[2][15] = 2
  const data = friday(), competitor = { ...friday(), email: 'different@example.com' }
  let concurrent
  t.state.onFlush = () => { concurrent = save(t, competitor) }
  const result = save(t, data)
  t.state.onFlush = undefined
  assert.deepEqual(concurrent, { ok: false, error: 'busy' })
  assert.deepEqual(result.events.map(e => e.remaining), [6, 2, undefined])
  assert.deepEqual(lookup(t).events.map(e => e.remaining), [3, 0, undefined])
  assert.deepEqual(save(t, competitor), { ok: false, error: 'capacity', eventId: 'dinner', remaining: 0 })
  assert.equal(records(t).length, 1)
  const reduce = { ...edit(data), answers: [answer('ceremony', 3), answer('dinner', 1), answer('party', 0)] }
  assert.ok(save(t, reduce).ok)
  assert.deepEqual(save(t, competitor), { ok: false, error: 'capacity', eventId: 'dinner', remaining: 1 })
  assert.ok(save(t, { ...competitor, answers: reduce.answers }).ok)
  assert.deepEqual(totals(t), [6, 2, 0])
  assert.deepEqual(save(t, { ...edit(reduce), answers: data.answers }),
    { ok: false, error: 'capacity', eventId: 'dinner', remaining: 1 })
  assert.deepEqual(totals(t), [6, 2, 0])
})

test('uncertain write can be acknowledged with identical retry after cutoff without rewriting', () => {
  const t = createTracker()
  const data = friday()
  t.state.onFlush = () => { throw new Error(data.email) }
  assert.deepEqual(save(t, data), { ok: false, error: 'uncertain' })
  t.state.onFlush = undefined
  t.data.Events[1][10] = '2030-01-19 18:00'
  t.data.Events[2][10] = '2030-01-19 18:00'
  t.data.Events[3][10] = '2030-01-19 18:00'
  const retry = save(t, data)
  assert.equal(retry.requestId, data.requestId)
  assert.equal(retry.revision, 1)
  assert.ok(retry.events.every(e => e.closed))
  assert.equal(t.state.writes.length, 1)
  assert.equal(save(t, edit(data)).error, 'closed')
})

test('Pacific cutoff is inclusive and a closed event cannot be changed by editing another event', () => {
  const t = createTracker()
  const first = friday()
  t.state.zone = 'Asia/Tokyo'
  t.data.Events[1][10] = new t.context.Date('2030-01-19T09:01:00Z') // 18:01 on sheet
  t.data.Events[1][3] = { display: '9:00' }
  assert.equal(lookup(t).events[0].start, '09:00')
  assert.ok(save(t, first).ok)
  t.state.now += 60000
  const events = lookup(t).events
  assert.deepEqual(events.map(e => e.closed), [true, false, false])
  assert.match(events[0].cutoff, /PT$/)
  assert.deepEqual(save(t, edit(first)), { ok: false, error: 'closed', eventId: 'ceremony' })
  const onlyDinner = [answer('dinner', 0), answer('party', 0)]
  assert.ok(save(t, { ...edit(first), answers: onlyDinner }).ok)
  assert.deepEqual(records(t)[0].slice(4, 8), ['Yes', 3, 'No', 0])
  assert.ok(save(t, { ...friday(), email: 'different@example.com', answers: onlyDinner }).ok)
  assert.deepEqual(records(t)[1].slice(4, 8), ['Closed', 0, 'No', 0])
  t.state.now = Date.parse('2030-07-20T01:00:00Z')
  t.data.Events[2][10] = '2030-07-19 18:00'
  assert.equal(lookup(t).events[1].closed, true)
})

test('a closed dinner keeps the original companion when only the ceremony is edited', () => {
  const t = createTracker()
  const first = friday()
  assert.ok(save(t, first).ok)
  t.data.Events[2][10] = '2030-01-19 18:00'
  const change = edit(first)
  change.answers = [answer('ceremony', 0), answer('dinner', 0)]
  assert.deepEqual(save(t, change), { ok: false, error: 'closed', eventId: 'dinner' })
  assert.deepEqual(totals(t), [3, 2, 0])
  assert.ok(save(t, { ...change, answers: [answer('ceremony', 0), answer('party', 0)] }).ok)
  assert.deepEqual(totals(t), [0, 2, 0])
  assert.equal(records(t)[0][10], first.answers[1].companion)
})

test('free text stays literal and safe on resave', () => {
  const t = createTracker()
  const data = { ...friday(), name: '=1+1', email: '+tag@example.org', note: ' \t@formula\nnext line',
    answers: [answer('ceremony', 0), answer('dinner', 2, "'Quoted"), answer('party', 2, '=1+1')] }
  assert.ok(save(t, data).ok)
  assert.ok(save(t, edit(data)).ok)
  for (const write of t.state.writes) {
    for (const i of [2, 3, 10, 11, 20]) assert.equal(write.values[0][i], "'" + records(t)[0][i])
  }
  assert.equal(records(t)[0][11], data.note)
})

test('wrong mode, malformed sheet, duplicate IDs and concurrent manual sorts fail closed', () => {
  const t = createTracker()
  for (const [i, col, value] of [[1, 19, 'unknown'], [1, 15, -1], [2, 16, 2], [1, 4, ''],
    [3, 4, ''], [1, 0, 'dinner'], [2, 2, '2030-02-30'], [3, 3, '19:30']]) {
    const old = t.data.Events[i][col]
    t.data.Events[i][col] = value
    assert.deepEqual(lookup(t), { ok: false, error: 'unavailable' })
    t.data.Events[i][col] = old
  }
  t.data.Events[1][19] = 'Live'
  assert.equal(save(t, friday()).error, 'stale')
  t.data.Events[1][19] = 'Test'
  const first = friday()
  assert.ok(save(t, first).ok)
  assert.ok(save(t, { ...saturday(), email: 'other@example.org' }).ok)
  t.state.onRead = (sheet, row) => {
    if (sheet === 'RSVPs' && row === 2) t.data.RSVPs.push(t.data.RSVPs.splice(1, 1)[0])
  }
  assert.equal(save(t, edit(first)).error, 'stale')
  assert.equal(t.state.writes.length, 2)
})

test('owner corrections follow stable IDs, keep the original mode, check limits and invalidate old session edits', () => {
  const t = createTracker()
  t.data.Events[2][15] = 3
  const first = friday(), second = { ...friday(), email: 'other@example.org',
    answers: [answer('ceremony', 0), answer('dinner', 1), answer('party', 0)] }
  assert.ok(save(t, first).ok)
  assert.ok(save(t, second).ok)
  const selection = select(t, 2)
  assert.ok(selection.test)
  assert.equal(selection.mode, 'correct')
  const record = selection.record
  assert.equal(correct(t, { ...record, confirmed: false }).ok, false)
  assert.equal(correct(t, { ...record, email: second.email }).ok, false)
  assert.equal(correct(t, { ...record, answers: [answer('ceremony', 1), answer('dinner', 3), answer('party', 0)] }).ok, false)
  t.data.Events[1][19] = 'Live'
  assert.ok(save(t, { ...friday(), mode: 'Live' }).ok)
  t.data.Events[1][10] = '2030-01-01 12:00'
  t.data.RSVPs.push(t.data.RSVPs.splice(1, 1)[0])
  assert.ok(correct(t, { ...record, name: 'Corrected Name', note: 'Corrected note',
    answers: [answer('ceremony', 7), answer('dinner', 2, 'Edited Companion'), answer('party', 0)] }).ok)
  assert.deepEqual(totals(t), [7, 3, 0])
  assert.deepEqual(totals(t, 'Live'), [3, 2, 0])
  assert.equal(correct(t, record).ok, false)
  const row = records(t).at(-1)
  assert.equal(row[0], record.id)
  assert.equal(row[2], 'Corrected Name')
  assert.equal(row[15], '')
  t.data.Events[1][19] = 'Test'
  assert.equal(save(t, edit(first)).error, 'contact')
})

test('clear test replies requires approval, verifies tags and revisions and leaves real rows and unrelated cells intact', () => {
  const t = createTracker()
  assert.ok(save(t, friday()).ok)
  t.data.Events[1][19] = 'Live'
  assert.ok(save(t, { ...friday(), mode: 'Live' }).ok)
  const testRow = records(t)[0]
  testRow[21] = 'Manual note'
  const marker = testRow[19]
  const live = clone(records(t)[1])
  t.state.confirm = () => 'no'
  t.context.clearTests_()
  assert.equal(records(t).length, 2)
  t.state.confirm = () => { testRow[14]++; return 'yes' }
  t.context.clearTests_()
  assert.equal(records(t).length, 2)
  t.state.confirm = undefined
  testRow[19] = 'forged'
  t.context.clearTests_()
  assert.equal(records(t).length, 2)
  testRow[19] = marker
  t.context.clearTests_()
  assert.deepEqual(records(t), [live])
  assert.equal(testRow[21], 'Manual note')
  assert.ok(lookup(t).ok)
})
