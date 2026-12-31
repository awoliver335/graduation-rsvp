import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createTracker } from './backend-fixture.mjs'

const answer = (id, count) => ({
  id, count, status: count ? 'Yes' : 'No',
  companion: count === 2 && id !== 'ceremony' ? 'Jordan Guest' : '',
})
const reply = (group, answers, mode = 'Test') => ({
  name: 'Alex Guest', email: 'alex@example.org', note: '', mode, group, answers,
  requestId: randomUUID(), editKey: randomBytes(32).toString('base64url'), revision: 0,
})
const submit = (t, data) => t.post({
  action: 'save', credential: t.codes[data.group], payload: JSON.stringify(data),
})

test('damaged shared Events headers cannot trigger a household migration or reset Live mode', () => {
  const t = createTracker()
  t.data.Events[1][19] = 'Live'
  t.data.Events[1][15] = 5
  t.data.Events[0][15] = 'Seats'
  t.data.Events[0][19] = 'Status'
  const before = structuredClone(t.data)
  t.context.setup_()
  assert.equal(t.data.Events[1][19], 'Live')
  assert.deepEqual(t.data, before)
  assert.equal(t.state.writes.length, 0)
})

test('setup cannot silently rebind an existing shared tracker after losing its tracker ID', () => {
  const t = createTracker()
  delete t.props.trackerId
  t.context.setup_()
  assert.equal(t.props.trackerId, undefined)
  assert.equal(t.state.writes.length, 0)
})

test('setup cannot regenerate a missing signing key underneath existing code digests', () => {
  const t = createTracker()
  t.data.RSVPs.length = 0
  delete t.props.sharedKey
  t.context.setup_()
  assert.ok(!t.props.sharedKey)
  assert.equal(t.state.writes.length, 0)
})

test('a manual change to a selected row during a save cannot be silently overwritten', () => {
  const t = createTracker()
  const data = reply('Saturday', [answer('party', 2)])
  assert.ok(submit(t, data).saved)
  t.state.onRead = (sheet, row) => {
    if (sheet === 'RSVPs' && row === 2) {
      t.data.RSVPs[1][11] = 'Intervening change'
      t.state.onRead = undefined
    }
  }
  const update = { ...data, requestId: randomUUID(), revision: 1, answers: [answer('party', 1)] }
  assert.equal(submit(t, update).error, 'stale')
  assert.equal(t.data.RSVPs[1][11], 'Intervening change')
  assert.equal(t.data.RSVPs[1][9], 2)
  assert.equal(t.state.writes.length, 1)
})

test('equivalent Date values returned by separate Sheets reads do not block a valid edit', () => {
  const t = createTracker()
  const data = reply('Saturday', [answer('party', 2)])
  assert.ok(submit(t, data).saved)
  const first = new t.context.Date()
  t.data.RSVPs[1][12] = first
  t.state.onRead = (sheet, row) => {
    if (sheet === 'RSVPs' && row === 2) t.data.RSVPs[1][12] = new t.context.Date(first.getTime())
  }
  const update = { ...data, requestId: randomUUID(), revision: 1, answers: [answer('party', 1)] }
  assert.ok(submit(t, update).saved)
  assert.equal(t.data.RSVPs[1][12].getTime(), first.getTime())
  assert.equal(t.data.RSVPs[1][9], 1)
})

// Interpret only the aggregates emitted by summary_ against the mocked grid.
// Column references and criteria come from the installed formulas themselves.
function aggregate(rows, formula) {
  const column = ref => {
    const [, letter] = /^RSVPs!\$([A-Z])\$2:\$\1$/.exec(ref)
    return letter.charCodeAt(0) - 65
  }
  const [, fn, raw] = /^=(SUMIFS|COUNTIFS|COUNTUNIQUEIFS|MAXIFS)\((.+)\)$/.exec(formula)
  const args = raw.split(',')
  const value = fn === 'COUNTIFS' ? null : column(args.shift())
  let matches = rows.slice(1)
  while (args.length) {
    const index = column(args.shift())
    const [, negate, text] = /^"(<>)?([^"]*)"$/.exec(args.shift())
    matches = matches.filter(row => ((row[index] ?? '') === text) !== Boolean(negate))
  }
  if (fn === 'COUNTIFS') return matches.length
  const values = matches.map(row => row[value])
  if (fn === 'COUNTUNIQUEIFS') return new Set(values).size
  if (fn === 'MAXIFS') return Math.max(0, ...values)
  return values.reduce((sum, n) => sum + n, 0)
}

test('installed Summary aggregates track both modes through a failed edit, a retry and a confirmed test clear', () => {
  const t = createTracker()
  const { Events, RSVPs, Summary } = t.data
  const totals = mode => Summary.filter(row => row[0] === mode)
    .map(row => row.slice(2, 5).map(formula => aggregate(RSVPs, formula)))
  const contacts = mode => Summary.find(row => row[8] === mode)
    .slice(9, 12).map(formula => aggregate(RSVPs, formula))
  const friday = reply('Friday', [answer('ceremony', 3), answer('dinner', 2), answer('party', 0)])
  const saturday = reply('Saturday', [answer('party', 2)])
  assert.ok(submit(t, saturday).saved)
  assert.ok(submit(t, friday).partyUnchanged)
  assert.deepEqual(totals('Test'), [[3, 1, 0], [2, 1, 0], [2, 1, 0]])
  assert.deepEqual(contacts('Test'), [1, 1, 1])
  assert.deepEqual(contacts('Live'), [0, 0, 0])
  const change = { ...saturday, requestId: randomUUID(), revision: 1, answers: [answer('party', 1)] }
  const original = structuredClone(RSVPs)
  t.state.held = true
  assert.equal(submit(t, change).error, 'busy')
  t.state.held = false
  assert.deepEqual(RSVPs, original)
  t.state.now += 60000
  assert.ok(submit(t, change).saved)
  assert.equal(RSVPs.length - 1, 2)
  assert.deepEqual(totals('Test'), [[3, 1, 0], [2, 1, 0], [1, 1, 0]])
  Events[1][19] = 'Live'
  t.state.now += 60000
  assert.ok(submit(t, reply('Friday', [answer('ceremony', 0), answer('dinner', 1), answer('party', 0)], 'Live')).saved)
  assert.deepEqual(totals('Live'), [[0, 0, 1], [1, 1, 0], [0, 0, 1]])
  assert.deepEqual(contacts('Live'), [1, 1, 0])
  const latest = Summary.slice(4, 7).map(row => aggregate(RSVPs, '=' + row[6].match(/MAXIFS\([^)]+\)/)[0]))
  assert.deepEqual(latest, [RSVPs[2][13], RSVPs[2][13], RSVPs[1][13]])
  assert.ok(latest[2] > latest[1])
  RSVPs[2][22] = 'Owner notes'
  let approved = false
  t.state.confirm = () => {
    assert.equal(t.state.held, false)
    approved = true
    return 'yes'
  }
  t.context[t.state.menu.get('Clear test replies')]()
  assert.equal(approved, true)
  assert.deepEqual(totals('Test'), [[0, 0, 0], [0, 0, 0], [0, 0, 0]])
  assert.deepEqual(contacts('Test'), [0, 0, 0])
  assert.deepEqual(totals('Live'), [[0, 0, 1], [1, 1, 0], [0, 0, 1]])
  assert.deepEqual(contacts('Live'), [1, 1, 0])
  assert.equal(RSVPs[2][22], 'Owner notes')
})

test('a selected correction updates the right Summary totals after sorting and changing mode', () => {
  const t = createTracker()
  const { Events, RSVPs, Summary } = t.data
  const ceremony = reply('Friday', [answer('ceremony', 3), answer('dinner', 0), answer('party', 0)])
  assert.ok(submit(t, ceremony).saved)
  t.state.selection = t.book.getSheetByName('RSVPs').getRange(2, 2)
  t.context[t.state.menu.get('Correct selected RSVP')]()
  const { record } = t.state.dialog.hostData
  Events[1][19] = 'Live'
  assert.ok(submit(t, reply('Friday', [answer('ceremony', 1), answer('dinner', 1), answer('party', 0)], 'Live')).saved)
  const live = structuredClone(RSVPs[2])
  RSVPs.push(RSVPs.splice(1, 1)[0])
  const change = {
    ...record, action: 'correct', confirmed: true, requestId: randomUUID(), epoch: t.state.dialog.hostData.epoch,
    answers: [answer('ceremony', 0), answer('dinner', 2), answer('party', 2)],
  }
  assert.ok(t.context.hostUpdate(change).ok)
  assert.equal(RSVPs[2][0], record.id)
  assert.equal(RSVPs[2][14], record.revision + 1)
  assert.deepEqual(RSVPs[1], live)
  assert.deepEqual(Summary.slice(1, 7).map(row => aggregate(RSVPs, row[2])), [1, 1, 0, 0, 2, 2])
  assert.deepEqual(Summary.slice(4, 7).map(row => aggregate(RSVPs, row[4])), [1, 0, 0])
  Events[1][19] = 'Test'
  const edit = { ...ceremony, requestId: randomUUID(), revision: record.revision + 1 }
  assert.equal(submit(t, edit).error, 'contact')
  assert.equal(t.state.writes.length, 3)
})

test('Pacific cutoff dates retain sheet wall time across winter and summer with different script and sheet zones', () => {
  const t = createTracker()
  t.state.zone = 'Asia/Tokyo'
  t.state.scriptZone = 'UTC'
  t.data.Events[2][12] = false
  t.data.Events[2][13] = true
  t.data.Events[2][14] = false
  const lookup = () => t.post({ action: 'lookup', credential: t.codes.Friday }).events
  for (const [date, utcHour] of [['2030-01-19', '20'], ['2030-07-19', '19']]) {
    // The sheet shows 12:00 Tokyo; the cutoff is 12:00 in Los Angeles.
    t.data.Events[1][10] = new t.context.Date(date + 'T03:00:00Z')
    t.state.now = Date.parse(date + 'T' + utcHour + ':00:00Z') - 1
    const [ceremony, dinner] = lookup()
    assert.equal(ceremony.closed, false)
    assert.equal(dinner.date, undefined)
    assert.equal(dinner.start, '19:00')
    assert.equal(dinner.end, undefined)
    t.state.now++
    assert.deepEqual(lookup().map(event => event.closed), [true, false, false])
  }
})
