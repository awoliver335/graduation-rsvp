import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createTracker } from './backend-fixture.mjs'

const lookup = (tracker, credential) => tracker.post({ action: 'lookup', credential })
const submit = (credential, payload) => ({ action: 'save', credential, payload: JSON.stringify(payload) })
const change = (revision, answers, note) => ({ revision, requestId: randomUUID(), answers, note })
const yes = (id, count) => ({ id, status: 'Yes', count })
const no = id => ({ id, status: 'No', count: 0 })
const both = [yes('dinner', 2), no('party')]
const invalid = { ok: false, error: 'invalid' }
const validation = { ok: false, error: 'validation' }

// Evaluate the generated COUNTIFS/SUMIFS/MAXIFS expressions against the simulated
// response table. Verify the exact IF expressions before applying the guards.
function totals(t, row) {
  const table = t.book.getSheetByName('RSVPs')
  const rows = table.getRange(2, 1, table.getLastRow() - 1, 18).getValues()
  const formulas = t.data.Summary[row - 1]
  function index(ref) {
    const [, col] = /^RSVPs!([A-Z])2:\1$/.exec(ref)
    return col.charCodeAt(0) - 65
  }
  function evaluate(formula) {
    const [, fn, args] = /^=(COUNTIFS|SUMIFS|MAXIFS)\((.+)\)$/.exec(formula)
    const criteria = args.split(',')
    const field = fn === 'COUNTIFS' ? null : index(criteria.shift())
    let matched = rows
    while (criteria.length) {
      const col = index(criteria.shift()), expression = criteria.shift()
      matched = matched.filter(record => expression === 'TRUE' ? record[col] === true
        : expression === '">0"' ? record[col] > 0 : record[col] === JSON.parse(expression))
    }
    if (fn === 'COUNTIFS') return matched.length
    if (fn === 'MAXIFS') return Math.max(...matched.map(record => Number(record[field])))
    return matched.reduce((sum, record) => sum + record[field], 0)
  }
  const [invited, attending, people, declined, pending] = formulas.slice(1, 6).map(evaluate)
  assert.equal(formulas[6], '=IF(B' + row + '=0,0,(C' + row + '+E' + row + ')/B' + row + ')')
  const lastPrefix = '=IF(C' + row + '+E' + row + '=0,"",'
  assert.ok(formulas[7].startsWith(lastPrefix) && formulas[7].endsWith('))'))
  const last = attending + declined ? evaluate('=' + formulas[7].slice(lastPrefix.length, -1)) : ''
  return { invited, attending, people, declined, pending, rate: invited ? (attending + declined) / invited : 0, last }
}

test('setup is owner-bound and repeatable, preserving unrelated data, responses, URL and key', () => {
  const t = createTracker(false)
  const { state, context, book, data, props } = t
  book.insertSheet('Other').getRange(2, 2).setValues([['stay']])
  state.user = ''
  context.setup_()
  state.user = 'someone else'
  context.setup_()
  state.user = 'owner'
  state.active = false
  context.setup_()
  assert.deepEqual(props, {})
  state.active = true
  context.setup_()
  assert.equal(props.baseUrl, 'https://awoliver335.github.io/graduation-rsvp/')
  assert.equal(props.trackerId, book.getId())
  for (const name of ['Set up tracker', 'Prepare invitations', 'Add test households', 'Remove test households',
    'View & print invitations', 'Replace selected link', 'Change invitation URL']) {
    assert.match(state.menu.get(name), /_$/)
  }
  for (const name of ['Events', 'Guest List', 'RSVPs', 'Summary']) assert.ok(book.getSheetByName(name).filtered)
  assert.equal(data.Events.length, 3)
  assert.equal(data.Events[1][2], '')
  assert.equal(data.Events[2][2], '')
  const original = props.signingKey
  state.url = 'https://example.org/?leak=1'
  context.changeUrl_()
  assert.ok(props.baseUrl.endsWith('/graduation-rsvp/'))
  state.url = 'https://example.org/new'
  context.changeUrl_()
  context.addTests_()
  const token = t.print()[0].token
  assert.ok(t.post(submit(token, change(0, [no('dinner')]))).ok)
  data.Events[1][24] = 'untouched'
  data.Events[2][11] = 'private'
  const before = structuredClone(data.RSVPs)
  context.setup_()
  context.addTests_()
  assert.equal(data.Events.length, 3)
  assert.deepEqual(data.RSVPs, before)
  assert.equal(data.Other[1][1], 'stay')
  assert.equal(data.Events[1][24], 'untouched')
  assert.equal(data.Events[2][11], 'private')
  assert.equal(book.getSheetByName('RSVPs').getConditionalFormatRules().length, 8)
  assert.ok(original === props.signingKey && props.baseUrl === 'https://example.org/new/')
  assert.equal(lookup(t, token).events[0].status, 'No')
  state.user = 'visitor'
  state.dialog = undefined
  context.viewInvitations_()
  assert.equal(state.dialog, undefined)
  const source = readFileSync(new URL('../google-apps-script/Code.gs', import.meta.url), 'utf8')
  const exposed = Array.from(source.matchAll(/^function (\w+)\(/gm), m => m[1]).filter(n => !n.endsWith('_'))
  assert.deepEqual(exposed, ['onOpen', 'doPost', 'guestRequest'])
})

test('header conflicts block all setup writes', () => {
  const t = createTracker(false)
  t.book.insertSheet('Events').getRange(1, 1).setValues([['Unrelated table']])
  t.state.writes = []
  t.context.setup_()
  assert.match(t.state.alerts.at(-1), /Header conflict/)
  assert.deepEqual(t.state.writes, [])
  assert.deepEqual(t.props, {})
  assert.equal(t.data.Events[0][0], 'Unrelated table')
  assert.equal(t.state.held, false)
})

test('prepare validates counts, assigns stable IDs and credentials, and follows IDs after independent sorts', () => {
  const t = createTracker(false)
  t.context.setup_()
  const roster = t.data['Guest List']
  roster.push(['Same name', 1, 0], ['Same name', 0, 1.5])
  t.context.prepareInvitations_()
  assert.match(t.state.alerts.at(-1), /Guest List row 3/)
  assert.equal(roster[1][4], undefined)
  roster[2][2] = 2
  t.context.prepareInvitations_()
  assert.ok(roster[1][4] && roster[1][4] !== roster[2][4])
  assert.equal(roster[1][3], true)
  const [first, second] = t.print()
  assert.ok(/^[a-zA-Z0-9_-]{43}$/.test(first.token))
  assert.ok(/^([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-){3}[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/.test(first.code))
  const cells = JSON.stringify(t.data)
  assert.ok(![first.token, first.code.replaceAll('-', ''), t.props.signingKey].some(v => cells.includes(v)))
  roster[1][0] = 'Updated name'
  roster[1][1] = 3
  roster.push(roster.splice(1, 1)[0])
  t.context.prepareInvitations_()
  assert.ok(t.print()[1].token === first.token)
  assert.equal(lookup(t, first.code).household, 'Updated name')
  assert.equal(lookup(t, first.token).events[0].seats, 3)
  assert.equal(lookup(t, second.code).events[0].seats, 2)
  assert.equal(t.data.RSVPs.length, 3)
  t.data.RSVPs.push(t.data.RSVPs.splice(1, 1)[0])
  assert.ok(t.post(submit(second.token, change(0, [yes('party', 1)]))).ok)
  assert.equal(t.data.RSVPs[1][5], 'Yes')
  assert.equal(t.data.RSVPs[2][2], 'Pending')
  roster[1][4] = roster[2][4]
  assert.deepEqual(lookup(t, first.token), invalid)
  t.context.prepareInvitations_()
  assert.match(t.state.alerts.at(-1), /Restore the generated/)
})

test('two-event edit updates one row, preserves first response and private note, and drives separate totals', () => {
  const t = createTracker()
  const { token, code } = t.invitations[2]
  const initial = lookup(t, token)
  assert.deepEqual(initial.events.map(e => [e.seats, e.status, e.count]), [[2, 'Pending', 0], [4, 'Pending', 0]])
  assert.equal(t.data.RSVPs[3][9], '')
  assert.equal(totals(t, 2).last, '')
  const note = '=private formula-like text'
  const first = t.post(submit(token, change(0, both, note)))
  assert.equal(first.hasNote, true)
  assert.equal(t.state.writes.length, 1)
  const written = t.state.writes[0]
  assert.deepEqual([written.name, written.height, written.width], ['RSVPs', 1, 18])
  assert.equal(written.values[0][8], "'" + note)
  const firstTime = t.data.RSVPs[3][9]
  assert.ok(firstTime > 0)
  assert.deepEqual(totals(t, 3), {
    invited: 2, attending: 0, people: 0, declined: 1, pending: 1, rate: 0.5, last: firstTime,
  })
  const reopened = lookup(t, code.toLowerCase().replaceAll('-', ' '))
  assert.deepEqual(reopened, first)
  assert.equal(JSON.stringify(reopened).includes(note), false)
  t.state.now += 60000
  const next = t.post(submit(token, change(reopened.revision, [yes('dinner', 2), yes('party', 3)])))
  assert.equal(next.revision, 2)
  assert.equal(next.hasNote, true)
  assert.equal(t.data.RSVPs.filter(r => r[0] === t.data['Guest List'][3][4]).length, 1)
  assert.equal(t.data.RSVPs[3][9], firstTime)
  assert.equal(t.data.RSVPs[3][8], note)
  const last = t.data.RSVPs[3][10]
  assert.ok(last > firstTime)
  assert.deepEqual(totals(t, 2), { invited: 2, attending: 1, people: 2, declined: 0, pending: 1, rate: 0.5, last })
  assert.deepEqual(totals(t, 3), { invited: 2, attending: 1, people: 3, declined: 0, pending: 1, rate: 0.5, last })
  assert.ok(t.post(submit(token, change(2, [no('dinner'), no('party')], 'replacement'))).ok)
  assert.equal(t.data.RSVPs[3][8], 'replacement')
  assert.equal(t.post(submit(token, change(3, [no('dinner'), no('party')], ''))).hasNote, false)
  assert.equal(t.data.RSVPs[3][8], '')
  assert.equal(totals(t, 3).people, 0)
  t.data['Guest List'][3][3] = false
  assert.deepEqual(lookup(t, token), invalid)
  assert.deepEqual(totals(t, 2), { invited: 1, attending: 0, people: 0, declined: 0, pending: 1, rate: 0, last: '' })
})

test('party-only scope hides and rejects dinner, tampered payloads and unauthorized actions', () => {
  const t = createTracker()
  const { token } = t.invitations[1]
  const view = lookup(t, token)
  assert.deepEqual(view.events.map(e => e.id), ['party'])
  assert.doesNotMatch(JSON.stringify(view), /dinner|mock-book|requestId|signingKey|householdId/i)
  const changeSet = change(0, [yes('party', 2)])
  for (const data of [
    change(0, [no('dinner')]), change(0, both), change(0, []), change(0, [no('party'), no('party')]),
    change(0, [yes('party', 3)]), change(0, [yes('party', 0)]), change(0, [yes('party', 0.5)]),
    change(0, [yes('party', '1')]), change(0, [{ ...no('party'), count: 1 }]),
    change(0, [{ ...no('party'), seats: 900 }]), change(0, [no('party')], 'x'.repeat(501)),
    { ...changeSet, requestId: 'short' }, { ...changeSet, role: 'admin' }, { ...changeSet, revision: '0' },
  ]) assert.deepEqual(t.post(submit(token, data)), validation)
  for (const action of ['list', 'removeTests_', 'export', 'print', 'setup_', 'delete']) {
    assert.deepEqual(t.post({ action, credential: token }), invalid)
  }
  const request = { action: 'lookup', credential: token }
  assert.deepEqual(t.post(request, { queryString: 'credential=forbidden' }), invalid)
  assert.deepEqual(t.post(request, { parameters: { action: ['lookup', 'save'] } }), invalid)
  assert.deepEqual(t.post(request, { postData: { type: 'application/json', length: 5000 } }), invalid)
  assert.deepEqual(t.post({ ...request, role: 'owner' }), validation)
  assert.deepEqual(t.post({ ...request, action: 'save', payload: '{' }), validation)
  assert.deepEqual(t.post({ ...request, action: 'save', payload: 'x'.repeat(5000) }), validation)
  assert.equal(t.state.writes.length, 0)
  assert.ok(t.post(submit(token, changeSet)).ok)
})

test('confirmed fields are released independently, in date order with Pacific cutoff and no planning notes', () => {
  const t = createTracker()
  const { token } = t.invitations[2]
  const [, dinner, party] = t.data.Events
  dinner.splice(2, 10, '2031-02-07', '18:00', '20:00', 'Venue', 'Street', 'Directions', 'Parking', 'Access', '', 'Never show')
  party[2] = '2031-02-06'
  let view = lookup(t, token)
  assert.doesNotMatch(JSON.stringify(view), /2031|18:00|Venue|Street|Directions|Parking|Access|Never show/)
  dinner[13] = true
  assert.equal(lookup(t, token).events[0].start, '18:00')
  dinner[12] = dinner[14] = party[12] = true
  dinner[10] = '2030-01-19 18:01'
  view = lookup(t, token)
  assert.deepEqual(view.events.map(e => e.id), ['party', 'dinner'])
  assert.equal(view.events[1].address, 'Street')
  assert.equal(view.events[1].access, 'Access')
  assert.equal(view.events[1].date, '2031-02-07')
  assert.equal(view.events[1].closed, false)
  assert.match(view.events[1].cutoff, /PT$/)
  assert.doesNotMatch(JSON.stringify(view), /Never show/)
  assert.ok(t.post(submit(token, change(0, both))).ok)
  const prior = t.data.RSVPs[3][13]
  t.state.now += 60000
  assert.equal(lookup(t, token).events[1].closed, true)
  assert.deepEqual(t.post(submit(token, change(1, both))), validation)
  const changed = t.post(submit(token, change(1, [yes('party', 3)])))
  assert.equal(changed.events[1].count, 2)
  assert.equal(totals(t, 2).last, prior)
  assert.ok(totals(t, 3).last > prior)
  party[10] = dinner[10]
  assert.deepEqual(t.post(submit(token, change(2, [no('party')]))), validation)
  dinner[10] = '2030-03-10 02:15'
  assert.equal(lookup(t, token).error, 'unavailable') // nonexistent DST time fails closed
  dinner[10] = '2030-07-10 19:00'
  t.state.now = Date.parse('2030-07-11T02:00:00Z')
  assert.equal(lookup(t, token).events[1].closed, true)
})

test('concurrent and duplicate submissions cannot overwrite, double count or claim unverified success', () => {
  const t = createTracker()
  const { token } = t.invitations[2]
  const data = change(0, both)
  const original = submit(token, data)
  const competing = submit(token, change(0, [no('dinner'), no('party')]))
  let overlap
  t.state.onFlush = () => {
    overlap = t.post(competing)
    throw new Error('simulated loss of receipt')
  }
  assert.deepEqual(t.post(original), { ok: false, error: 'unavailable' })
  assert.deepEqual(overlap, { ok: false, error: 'busy' })
  assert.equal(t.state.held, false)
  t.state.onFlush = null
  const reloaded = lookup(t, token)
  assert.equal(reloaded.revision, 1)
  assert.deepEqual(t.post(original), reloaded)
  assert.deepEqual(t.post(competing), { ok: false, error: 'stale' })
  assert.equal(t.post(submit(token, { ...data, note: 'changed' })).error, 'stale')
  assert.equal(t.state.writes.length, 1)
  assert.equal(totals(t, 2).people, 2)
  t.state.onFlush = () => { t.data.RSVPs[3][16] = 'damaged' }
  assert.equal(t.post(submit(token, change(1, both))).error, 'unavailable')
  assert.equal(t.state.held, false)
})

test('event times use the displayed wall clock and sheet dates retain their intended day across zones', () => {
  const t = createTracker()
  const dinner = t.data.Events[1]
  t.state.zone = 'Asia/Tokyo'
  dinner[2] = new t.context.Date('2031-02-06T15:00:00Z')
  dinner[3] = { display: '18:00' }
  dinner[4] = { display: '20:30' }
  dinner[10] = new t.context.Date('2030-01-19T09:00:00Z')
  dinner[12] = dinner[13] = true
  const event = lookup(t, t.invitations[0].token).events[0]
  assert.equal(event.date, '2031-02-07')
  assert.equal(event.start, '18:00')
  assert.equal(event.end, '20:30')
  assert.equal(event.closed, true)
})

test('a manual sort during a save fails safely before another household can be overwritten', () => {
  const t = createTracker()
  const { token } = t.invitations[2]
  t.state.onRead = (name, row) => {
    if (name !== 'RSVPs' || row !== 4) return
    t.data.RSVPs.splice(1, 0, t.data.RSVPs.pop())
    t.state.onRead = null
  }
  const request = submit(token, change(0, both))
  assert.equal(t.post(request).error, 'stale')
  assert.equal(t.state.writes.length, 0)
  assert.ok(t.post(request).ok)
  assert.equal(t.data.RSVPs[1][2], 'Yes')
  assert.equal(t.data.RSVPs[3][5], 'Pending')
})

test('replacing a selected link revokes both credentials, retains replies and honors selection after sorting', () => {
  const t = createTracker()
  const { token, code } = t.invitations[2]
  const original = t.post(submit(token, change(0, both)))
  t.state.selection = t.book.getSheetByName('Guest List').getRange(4, 1)
  t.state.confirm = () => 'no'
  t.context.replaceLink_()
  assert.deepEqual(lookup(t, token), original)
  t.state.confirm = () => {
    const roster = t.data['Guest List']
    roster.splice(1, 0, roster.pop())
    return 'yes'
  }
  t.context.replaceLink_()
  assert.deepEqual(lookup(t, token), invalid)
  assert.deepEqual(lookup(t, code), invalid)
  assert.deepEqual(t.post(submit(token, change(1, both))), invalid)
  const replacement = t.print()[0]
  assert.deepEqual(lookup(t, replacement.code), original)
  assert.deepEqual(lookup(t, replacement.token), original)
  assert.ok(lookup(t, t.invitations[0].token).ok)
  assert.ok(lookup(t, t.invitations[1].code).ok)
})

test('seat reductions and event removal are reviewed before any existing response can change', () => {
  const t = createTracker()
  const { token } = t.invitations[2]
  assert.ok(t.post(submit(token, change(0, both))).ok)
  const before = structuredClone(t.data.RSVPs)
  const guests = t.data['Guest List']
  guests[1][1] = 2
  guests[3][1] = 1
  t.context.prepareInvitations_()
  assert.match(t.state.alerts.at(-1), /Review Dinner seats/)
  assert.deepEqual(t.data.RSVPs, before)
  assert.equal(t.post(submit(token, change(1, both))).error, 'unavailable')
  guests[3][1] = 2
  guests[3][2] = 0
  t.context.prepareInvitations_()
  assert.match(t.state.alerts.at(-1), /Review Party seats/)
  assert.deepEqual(t.data.RSVPs, before)
  guests[3][2] = 3
  t.context.prepareInvitations_()
  assert.equal(lookup(t, token).events[1].seats, 3)
  assert.equal(t.post(submit(token, change(1, both))).error, 'stale')
})

test('test removal clears only signed and tagged rows and invalidates credentials across re-additions', () => {
  const t = createTracker()
  const old = t.invitations[1].token
  const roster = t.data['Guest List']
  roster.push(['[TEST] Unrelated household', 1, 1])
  roster[1][19] = 'other data'
  t.data.RSVPs[3][22] = 'keep'
  t.context.prepareInvitations_()
  const unrelated = t.print().at(-1)
  assert.ok(t.post(submit(unrelated.code, change(0, [no('dinner'), no('party')]))).ok)
  t.context.removeTests_()
  t.context.removeTests_()
  assert.deepEqual(lookup(t, old), invalid)
  assert.equal(lookup(t, unrelated.token).events[0].status, 'No')
  assert.equal(t.print().length, 1)
  assert.equal(roster[1][19], 'other data')
  assert.equal(t.data.RSVPs[3][22], 'keep')
  t.context.addTests_()
  t.context.addTests_()
  assert.deepEqual(lookup(t, old), invalid)
  assert.equal(t.print().length, 4)
  t.context.removeTests_()
  roster[4][3] = false
  assert.deepEqual(totals(t, 3), { invited: 0, attending: 0, people: 0, declined: 0, pending: 0, rate: 0, last: '' })
})

test('backup open is an explicit POST shell, with authoritative lookup and identical guestRequest validation', () => {
  const t = createTracker()
  const { code } = t.invitations[0]
  const shell = t.post({ action: 'open', credential: code })
  assert.equal(shell.name, 'Guest')
  assert.ok(shell.credential === code.replaceAll('-', ''))
  assert.ok(shell.baseUrl === t.props.baseUrl)
  assert.equal(shell.printData, undefined)
  assert.deepEqual(t.post({ action: 'open', credential: code, payload: '{}' }), invalid)
  assert.equal(t.post({ action: 'open', credential: '<script>' }).credential, '')
  t.state.active = false
  const rpc = request => JSON.parse(JSON.stringify(t.context.guestRequest(request)))
  assert.deepEqual(rpc({ action: 'lookup', credential: shell.credential }), lookup(t, code))
  assert.deepEqual(rpc(submit(code, change(0, [yes('party', 1)]))), validation)
  const saved = rpc(submit(code, change(0, [yes('dinner', 1)])))
  assert.equal(saved.revision, 1)
  assert.deepEqual(saved, lookup(t, code))
  assert.equal(t.state.writes.length, 1)
})

test('anonymous failed lookups are generic, bounded and stored only as an expiring counter', () => {
  const t = createTracker()
  for (let n = 0; n < 60; n++) assert.deepEqual(lookup(t, 'wrong code'), invalid)
  assert.equal(lookup(t, 'wrong code').error, 'limited')
  assert.equal(t.cache.size, 1)
  assert.equal(Array.from(t.cache.values())[0], '60')
  t.state.now += 60000
  assert.ok(lookup(t, t.invitations[0].token).ok)
})
