import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { validName, validEmail, limitFor, readResponse, requestBody, guideLink } from '../src/protocol.ts'
import { createTracker } from './backend-fixture.mjs'
import { testEndpoint } from './urls.ts'
import { googleRequest } from '../src/network.ts'

test('transport sends codes in a form POST only, aborts at 20 seconds and never replays a write automatically', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const credential = randomBytes(6).toString('hex')
  const request = googleRequest(testEndpoint)
  const fetchMock = t.mock.method(globalThis, 'fetch', (url, init) => {
    assert.equal(url === testEndpoint, true)
    assert.equal(init.method, 'POST')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.equal(init.body.get('action'), 'save')
    assert.equal(init.body.get('credential') === credential, true)
    return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))
  })
  const pending = assert.rejects(request(credential, { requestId: randomUUID() }), { name: 'AbortError' })
  t.mock.timers.tick(20000)
  await pending
  t.mock.timers.tick(60000)
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('name and email checks allow international names and email tags, reject control characters and excess length', () => {
  for (const name of ['Zoë Ng', ' 李 明 ', 'a'.repeat(120)]) assert.ok(validName(name))
  for (const name of ['  ', 'a ', 'Alice\nNg', 'a'.repeat(121)]) assert.equal(validName(name), false)
  assert.ok(validEmail('  a.b+test@example.com '))
  for (const email of ['bad', 'test @example.com', 'a@b', 'a@b@c.d', 'ab\0@example.com', 'a'.repeat(251) + '@b.c']) {
    assert.equal(validEmail(email), false)
  }
})

test('only ceremony can exceed two and available capacity can further restrict each event', () => {
  assert.equal(limitFor({ id: 'ceremony' }), Infinity)
  assert.equal(limitFor({ id: 'ceremony', limit: 9, remaining: 6 }), 6)
  assert.equal(limitFor({ id: 'ceremony', limit: 8, remaining: 10 }), 8)
  for (const id of ['dinner', 'party']) {
    assert.equal(limitFor({ id, remaining: 20 }), 2)
    assert.equal(limitFor({ id, remaining: 1 }), 1)
    assert.equal(limitFor({ id, remaining: 0 }), 0)
  }
})

test('signed-out POST and fallback RPC agree on both groups, edits, retries and privacy', () => {
  const tracker = createTracker()
  tracker.state.active = false
  tracker.state.user = ''
  const post = fields => readResponse(tracker.post(fields))
  const rpc = fields => readResponse(structuredClone(tracker.context.guestRequest(fields)))
  for (const [group, credential] of Object.entries(tracker.codes)) {
    const lookup = requestBody(credential)
    assert.deepEqual(Object.keys(lookup).sort(), ['action', 'credential'])
    const initial = post(lookup)
    assert.deepEqual(rpc(lookup), initial)
    assert.equal(initial.group, group)
    assert.equal(initial.revision, 0)
    const editKey = randomBytes(32).toString('base64url')
    for (const revision of [0, 1]) {
      const data = {
        name: 'Example Person', email: 'a.b+' + group + '@example.com', note: '', group, mode: 'Test', editKey,
        requestId: randomUUID(), revision,
        answers: initial.events.map(({ id }) => ({ id, status: 'Yes', count: 1, companion: '' })),
      }
      const fields = requestBody(credential, data)
      assert.deepEqual(Object.keys(fields).sort(), ['action', 'credential', 'payload'])
      assert.equal(fields.payload === JSON.stringify(data), true)
      const saved = revision === 0 ? post(fields) : rpc(fields)
      assert.equal(saved.saved, true)
      assert.equal(saved.revision, revision + 1)
      assert.equal(saved.requestId, data.requestId)
      const writes = tracker.state.writes.length
      assert.deepEqual(revision === 0 ? rpc(fields) : post(fields), saved)
      const next = { ...data, revision: saved.revision, requestId: randomUUID() }
      const overLimit = next.answers.map(a => a.id === 'ceremony' ? a : { ...a, count: 3 })
      for (const send of [post, rpc]) {
        const attempt = change => send(requestBody(credential, { ...next, ...change }))
        assert.equal(attempt({ answers: overLimit }).error, 'validation')
        assert.equal(attempt({ editKey: randomBytes(32).toString('base64url') }).error, 'contact')
        assert.deepEqual(send(lookup), initial)
      }
      assert.equal(tracker.state.writes.length, writes)
    }
  }
})

test('only a saved three-event Family receipt can leave Saturday unchanged', () => {
  const events = ['ceremony', 'dinner', 'party'].map(id => ({ id, title: id, closed: false }))
  const family = { ok: true, mode: 'Test', group: 'Friday', events, revision: 0 }
  const ack = { ...family, saved: true, requestId: randomUUID(), revision: 1, partyUnchanged: true }
  for (const data of [family, ack, { ...family, events: events.slice(0, 2) }]) {
    assert.equal(readResponse(data), data)
  }
  for (const data of [{ ...family, partyUnchanged: true }, { ...ack, partyUnchanged: false },
    { ...ack, group: 'Saturday', events: events.slice(-1) }, { ...ack, events: events.slice(0, 2) },
    { ...ack, events: [...events, events[2]] }]) assert.throws(() => readResponse(data), /Unreadable/)
})

test('optional guide links must be absolute HTTPS URLs without credentials', () => {
  assert.equal(guideLink('https://example.org/entrance.jpg'), 'https://example.org/entrance.jpg')
  for (const input of ['http://example.org/', '//other.example', 'data:text/html,example',
    'javascript:alert(1)', 'https://user:secret@example.org/', 'https://', '', undefined]) {
    assert.equal(guideLink(input), undefined)
  }
})

test('reject sign-in HTML, legacy fields, personal details, malformed dates and unauthorized events', () => {
  const party = { id: 'party', title: 'Party', closed: false }
  const data = { ok: true, mode: 'Live', group: 'Saturday', events: [party], revision: 0 }
  const receipt = { ...data, revision: 1, saved: true, requestId: randomUUID() }
  assert.equal(readResponse(data), data)
  assert.equal(readResponse(receipt), receipt)
  assert.equal(readResponse({ ok: false, error: 'capacity', eventId: 'party', remaining: 0 }).remaining, 0)
  for (const invalid of [
    '<html>Sign in</html>', null, {}, { ok: false, error: 'constructor' }, { ok: true, household: {} },
    { ok: false, error: 'invalid', name: 'Guest' }, { ...data, guest: 'Guest' }, { ...data, revision: 1 },
    { ...receipt, saved: false }, { ...receipt, requestId: '' }, { ...receipt, revision: 0 },
    { ...data, group: 'Friday' }, { ...data, events: [] }, { ...data, events: [party, party] },
    { ...data, events: [party, { ...party, id: 'dinner' }] },
    ...[{ name: 'Guest' }, { date: '2028-02-30' }, { remaining: -1 }, { start: '25:00' }, { closed: null }]
      .map(field => ({ ...data, events: [{ ...party, ...field }] })),
  ]) assert.throws(() => readResponse(invalid), /Unreadable response/)
})
