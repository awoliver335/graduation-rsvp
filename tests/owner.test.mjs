import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createTracker } from './backend-fixture.mjs'

const change = (t, fields = {}) => ({
  action: 'codes', confirmed: true, requestId: randomUUID(),
  revision: t.props.sharedCodes ? JSON.parse(t.props.sharedCodes).revision : 0,
  epoch: Number(t.props.hostEpoch || 0), friday: randomUUID(), saturday: randomUUID(), ...fields,
})
const status = (t, { action, requestId, revision, epoch }) =>
  t.context.hostStatus({ action, requestId, revision, epoch })
const lookup = (t, credential) => t.post({ action: 'lookup', credential })

test('an interrupted two-key write can never expose a mixed pair to either transport', () => {
  const t = createTracker()
  const next = change(t)
  const store = t.context.PropertiesService.getScriptProperties()
  store.setProperties = fields => {
    t.props.fridayHash = fields.fridayHash
    throw new Error('interrupted after first field')
  }
  store.setProperty = () => { throw new Error('before commit') }
  t.context.PropertiesService.getScriptProperties = () => store
  const before = JSON.stringify(t.props)
  assert.equal(t.changeCodes(next.friday, next.saturday).ok, false)
  assert.equal(JSON.stringify(t.props) === before, true)
  assert.equal(t.state.held, false)
  for (const day of ['Friday', 'Saturday']) {
    assert.equal(lookup(t, t.codes[day]).group, day)
    assert.equal(t.context.guestRequest({ action: 'lookup', credential: next[day.toLowerCase()] }).ok, false)
  }
})

test('a write ignored by the store cannot be acknowledged as saved', () => {
  const t = createTracker()
  const store = t.context.PropertiesService.getScriptProperties()
  store.setProperties = store.setProperty = () => store
  t.context.PropertiesService.getScriptProperties = () => store
  const result = t.changeCodes(randomUUID())
  assert.equal(result.ok, false)
  assert.equal(result.error, 'uncertain')
  assert.equal(lookup(t, t.codes.Friday).group, 'Friday')
})

test('unexpected failures are correlated without disclosing exception text', () => {
  const t = createTracker()
  const secret = [t.props.sharedKey, t.codes.Saturday, 'private@example.org'].join(' ')
  t.context.Utilities.computeHmacSha256Signature = () => { throw new Error(secret) }
  const result = t.changeCodes(randomUUID())
  assert.equal(result.ok, false)
  assert.equal(t.state.held, false)
  assert.equal(JSON.stringify([result, t.state.alerts, t.state.logs]).includes(secret), false)
  assert.equal(t.state.logs.length, 1)
  const event = JSON.parse(t.state.logs[0])
  assert.deepEqual(Object.keys(event).sort(), ['category', 'correlationId', 'stage'])
  assert.match(event.correlationId, /^[a-f0-9-]{36}$/i)
  assert.ok(result.message.includes(event.correlationId))
})

test('first save and owner-only receipt are one durable update even after an acknowledgment is lost', () => {
  const t = createTracker(false)
  t.context.setup_()
  t.context.codeDialog_()
  const opened = () => t.state.dialog.hostData
  assert.equal(opened().revision, 0)
  assert.equal(opened().fridaySet || opened().saturdaySet, false)
  const next = change(t)
  const store = t.context.PropertiesService.getScriptProperties()
  const commit = store.setProperty
  let writes = 0
  store.setProperty = (key, value) => {
    assert.ok(t.state.held)
    writes++
    commit(key, value)
    throw new Error('lost acknowledgment')
  }
  t.context.PropertiesService.getScriptProperties = () => store
  const first = t.context.hostUpdate(next)
  assert.equal(first.error, 'uncertain')
  assert.equal(t.state.held, false)
  const receipt = status(t, next)
  assert.ok(receipt.ok)
  assert.equal(receipt.requestId, next.requestId)
  assert.equal(receipt.revision, 1)
  assert.deepEqual(t.context.hostUpdate(next), receipt)
  assert.equal(t.context.hostUpdate({ ...next, friday: randomUUID() }).ok, false)
  assert.equal(writes, 1)
  t.context.codeDialog_()
  assert.equal(opened().fridaySet && opened().saturdaySet, true)
  assert.equal(opened().revision, 1)
  assert.equal(opened().changedAt, '2030-01-19 18:00 PT')
  const exposed = JSON.stringify([opened(), receipt, t.state.logs])
  for (const value of [next.friday, next.saturday, t.props.sharedKey, 'v2:']) {
    assert.ok(!exposed.includes(value))
  }
})

test('a malformed handler result never confirms an update or leaks private diagnostics', () => {
  for (const response of [undefined, null, {}, { ok: true }, { ok: true, message: 'wrong response' }]) {
    const t = createTracker()
    t.context.rotate_ = () => response
    const next = change(t)
    const result = t.context.hostUpdate(next)
    assert.equal(result.error, 'uncertain')
    assert.equal(result.ok, false)
    assert.equal(status(t, next).error, 'uncommitted')
    assert.equal(t.state.held, false)
  }
})

test('rechecking the active owner under lock prevents an intervening account or binding change', () => {
  for (const kind of ['owner', 'file']) {
    const t = createTracker()
    const before = t.props.sharedCodes
    const lock = t.context.LockService.getScriptLock()
    const take = lock.tryLock
    lock.tryLock = () => {
      if (kind === 'owner') t.state.user = ''
      else t.props.trackerId = 'different'
      return take()
    }
    t.context.LockService.getScriptLock = () => lock
    assert.equal(t.context.hostUpdate(change(t)).error, 'access')
    assert.equal(t.props.sharedCodes === before, true)
    assert.equal(t.state.held, false)
  }
})

test('save and both lookup transports agree at both normalized length boundaries', () => {
  const t = createTracker()
  const friday = randomUUID().slice(0, 6)
  const saturday = randomUUID().replaceAll('-', '')
  const formatted = raw => raw.split('').join(' ‑').toUpperCase()
  const next = change(t, { friday: formatted(friday), saturday })
  assert.ok(t.context.hostUpdate(next).ok)
  for (const credential of [friday, formatted(friday), saturday, formatted(saturday)]) {
    const fields = { action: 'lookup', credential }
    const result = t.post(fields)
    assert.equal(result.group, credential.length <= 16 ? 'Friday' : 'Saturday')
    assert.deepEqual(structuredClone(t.context.guestRequest(fields)), result)
  }
})

test('a status check before commit invalidates delayed writes, then a deliberate retry can save', () => {
  const t = createTracker()
  const delayed = change(t)
  const result = status(t, delayed)
  assert.equal(result.error, 'uncommitted')
  assert.equal(result.epoch, delayed.epoch + 1)
  assert.equal(t.context.hostUpdate(delayed).ok, false)
  assert.equal(lookup(t, t.codes.Friday).group, 'Friday')
  const retry = { ...delayed, epoch: result.epoch, requestId: randomUUID() }
  assert.ok(t.context.hostUpdate(retry).ok)
  assert.equal(status(t, delayed).ok, false)
  assert.ok(status(t, retry).ok)
  assert.equal(lookup(t, retry.friday).group, 'Friday')
})

test('stale dialogs and concurrent updates cannot replace a newer revision or infer success', () => {
  const t = createTracker()
  const one = change(t), two = change(t)
  t.state.held = true
  assert.equal(t.context.hostUpdate(two).error, 'busy')
  assert.equal(status(t, one).error, 'busy')
  assert.ok(t.state.held)
  t.state.held = false
  assert.ok(t.context.hostUpdate(one).ok)
  assert.equal(t.context.hostUpdate(two).error, 'stale')
  assert.equal(status(t, two).error, 'stale')
  assert.equal(lookup(t, one.friday).group, 'Friday')
  assert.equal(lookup(t, two.saturday).ok, false)
  assert.ok(t.changeCodes(randomUUID()).ok)
  assert.equal(t.context.hostUpdate(one).error, 'stale')
  assert.equal(status(t, one).error, 'stale')
})

test('strict owner, original tracker, setup, shape, normalization and Boolean confirmation checks', () => {
  const t = createTracker()
  const valid = change(t)
  const previous = JSON.stringify(t.props)
  for (const confirmed of [false, 'true', 1, null, undefined]) {
    assert.equal(t.context.hostUpdate({ ...valid, confirmed }).error, 'confirmation')
  }
  for (const fields of [
    { action: 'unknown' }, { requestId: '' }, { revision: null }, { extra: true }, { epoch: -1 },
    { friday: 'a'.repeat(5) }, { saturday: 'b'.repeat(33) }, { friday: valid.saturday.toUpperCase().replaceAll('-', ' ') },
  ]) assert.equal(t.context.hostUpdate({ ...valid, ...fields }).ok, false)
  for (const user of ['', 'editor']) {
    t.state.user = user
    assert.equal(t.context.hostUpdate(valid).error, 'access')
    assert.equal(status(t, valid).error, 'access')
  }
  t.state.user = 'owner'
  t.state.active = false
  assert.equal(t.context.hostUpdate(valid).error, 'access')
  assert.equal(status(t, valid).error, 'access')
  t.state.active = true
  assert.equal(JSON.stringify(t.props) === previous, true)
  t.props.trackerId = 'different-file'
  assert.equal(t.context.hostUpdate(valid).error, 'access')
  t.props.trackerId = t.book.getId()
  t.props.sharedReady = 'no'
  assert.equal(t.context.hostUpdate(valid).error, 'setup')
  const fresh = createTracker(false)
  assert.equal(fresh.context.hostUpdate(valid).error, 'setup')
  assert.equal(fresh.state.held, false)
})

test('existing individual hashes work without migration, corrupt new state cannot reactivate them', () => {
  const t = createTracker()
  delete t.props.sharedCodes
  const digest = code => t.context.digest_(t.props.sharedKey, 'shared', t.context.normalize_(code))
  t.props.fridayHash = digest(t.codes.Friday)
  t.props.saturdayHash = digest(t.codes.Saturday)
  t.props.signingKey = randomUUID()
  const original = { ...t.props }
  t.context.setup_()
  t.context.codeDialog_()
  assert.deepEqual(t.props, original)
  assert.equal(t.state.dialog.hostData.revision, 0)
  assert.equal(t.state.dialog.hostData.fridaySet, true)
  assert.equal(lookup(t, t.codes.Friday).group, 'Friday')
  const next = change(t, { saturday: '' })
  assert.ok(t.context.hostUpdate(next).ok)
  assert.equal(lookup(t, t.codes.Friday).ok, false)
  assert.equal(lookup(t, next.friday).group, 'Friday')
  assert.equal(lookup(t, t.codes.Saturday).group, 'Saturday')
  for (const key of ['signingKey', 'sharedKey', 'trackerId', 'reconcile', 'sharedReady']) {
    assert.ok(t.props[key] === original[key])
  }
  const active = JSON.parse(t.props.sharedCodes)
  for (const invalid of ['', '{', '{}', JSON.stringify({ ...active, saturdayHash: original.fridayHash })]) {
    t.props.sharedCodes = invalid
    assert.equal(lookup(t, t.codes.Friday).error, 'unavailable')
    assert.equal(lookup(t, next.friday).error, 'unavailable')
    assert.equal(t.context.hostUpdate(next).ok, false)
  }
})
